/**
 * tsl-social-conflict | talk.js
 *
 * v3 — the roll (design: docs/v3-design.md).
 *
 * A conversation is PLAYED, not clicked: the players talk in character, the
 * GM answers as the NPC — and plays their hidden nature, so the table can read
 * it from how they take what is said. What the talk reveals, and the emotions
 * it leaves, the GM marks with no roll (TSLEmotions.mark, the known facts).
 * The module rolls only when the GM calls for it — usually once, when the ask
 * is made; at most two or three times a conversation — and that roll counts
 * everything the talk established. Nobody declares a goal; no turns, no tracks.
 *
 * Ten MANEUVERS, under the four social checks of D&D: what the words really
 * were. Each is a pair of D&D skills: the better one rolls, through the
 * system's own check; the other backs it (+ your proficiency if you're trained in it).
 *   I PERSUADE   — an Appeal (Heart) or an Argument (Reason), sized by what it
 *                  costs THEM; all in: Seduce (Heart). Reason has no all-in:
 *                  the Deal went on 2026-11-15 (the user: «Сам концепт
 *                  баргаіну для мене дуже складний тут і не має особливого
 *                  сенсу» → «Прибрати угоду») — a promise is part of the talk,
 *                  and what it's worth is the GM's call;
 *   I INTIMIDATE — a Demand (Pressure), sized the same; all in: Blackmail;
 *   I LIE        — Deceive. Not a way of coming at someone, but something you
 *                  can tell any way — a threat, a plea, proof: it takes the
 *                  approach it was told in, and their nature meets that one;
 *   I READ THEM  — when the talk doesn't show it: four ways (watch, provoke,
 *                  confide, question), each finding its own.
 *
 * The stake of every roll is a String: a strong win (5 over, or a 20) gives
 * the speaker one on them; a bad miss (5 under, or a 1) gives them one on the
 * speaker. Some wins cost one back whatever the grade:
 *   Pressure — they give in without a price, but remember it: a String on you;
 *   a price that is a debt.
 * A roll never touches the bond between them: who they are to each other is
 * the GM's (or the player's, investing a String); a bond's type works per ●.
 *
 * The NPC's hidden nature shapes every roll:
 *   KEY   — the approach that works best on them: a second d20, the better.
 *   WALL  — the approach that works worst: a second d20, the worse.
 *           (Both are rolled AFTER the first die, so only the result gives
 *           the nature away. On screen they are never "key" and "wall", but
 *           what works best and what works worst — the user, 2026-12-27.)
 *   PRICE — what they want for a "yes, but".
 *   PRESS — how they hit back when you miss.
 *   HURTS — the emotion a BAD miss leaves on whoever missed against them
 *           (emotions.js) — and any miss of an all-in or a Provoke. Whether
 *           they'll hear you again is the GM's call, as at any table.
 *   AUDIENCE — what witnesses do to an ask: with some natures it goes easier
 *           before an audience (+2), with some harder (−2). Applied after the roll, like the
 *           key and the wall. A no before witnesses shames you (Ashamed).
 *
 * Rolls happen on the speaker's client; what follows (emotions, Strings,
 * bonds, party knowledge, lies) is applied on the GM client through the
 * TSLGMActions relay, which posts ONE card per roll. Every word on screen
 * goes through _t() (i18n.js); the data texts below are translated in place.
 */

console.log("TSL | Loading talk.js...");

const TALK_SCOPE = "tsl-social-conflict";

/** Burning a String after a miss. */
const STRING_SPEND_BONUS = 5;
/** Playing on their known Desire or Fear. */
const LEVER_BONUS = 2;
/** On their guard after a Question that missed: the DC of that speaker's next roll against them. */
const WARY_DC = 2;

/** The module's own dark dialog look. A fresh object each call (Foundry merges options). */
function tslDialogOptions(extra = {}) {
  return { classes: ["dialog", "tsl-dialog", "tsl-m3"], width: 460, ...extra };
}

/** The skills a line can use (dnd5e & a5e share the keys). */
const SKILL_LABELS = {
  per: "Persuasion", dec: "Deception", itm: "Intimidation", prf: "Performance",
  ins: "Insight", inv: "Investigation", his: "History", ath: "Athletics",
  rel: "Religion", arc: "Arcana",
};
const SKILL_ORDER = Object.keys(SKILL_LABELS);

/** The ability each rolls with, when the sheet doesn't say. */
const SKILL_ABILITY = { per: "cha", dec: "cha", itm: "cha", prf: "cha", ins: "wis", inv: "int", his: "int", ath: "str", rel: "int", arc: "int" };

/** How big the ask is — by what it costs THEM. Shifts the DC. */
const ASK_SIZES = {
  small:   { id: "small",   dc: -4, label: "A small ask",   short: "Small",   hint: "a small favour, something they won't miss" },
  costly:  { id: "costly",  dc: 0,  label: "A costly ask",  short: "Costly",  hint: "something it costs them to give" },
  against: { id: "against", dc: 4,  label: "Against them",  short: "Against", hint: "something against their interests or loyalties — say what makes them listen" },
};
const ASK_ORDER = ["small", "costly", "against"];

/** What a maneuver does: the ask, the all-in gamble, or a read. */
const TECH_JOBS = {
  read:   { id: "read",   label: "Read",   icon: "fa-eye",          hint: "When the talk itself doesn't show it. Four ways: watch, provoke, confide, question. Each tells something of its own, and a miss costs its own, too." },
  ask:    { id: "ask",    label: "Ask",    icon: "fa-hand-holding", hint: "You ask for something: will they do it? Its size is what it costs them; the approach decides what a “yes” costs you." },
  gambit: { id: "gambit", label: "All in", icon: "fa-dice",         hint: "You stake it all on what you know about them. Ask for anything you like, but it will cost you." },
};
const JOB_ORDER = ["read", "ask", "gambit"];

/**
 * The ten maneuvers: an Ask for each approach; an All-in for Pressure and
 * Heart (Reason has none since the Deal went); the lie, told any way
 * (`anyWay`: no approach of its own, it takes the one it was told in); four
 * ways to read someone.
 * `skills` — the PAIR of D&D skills it is: the better one rolls (through the
 * system's own check), the other backs it (+ proficiency if trained). `line` — what it
 * looks like in a scene; `win` / `miss` — what happens either way, in plain
 * words; `rule` — the whole of it.
 */
const TECHNIQUES = {
  // ── Four ways to read someone (the user, 2026-11-14: «Мало прийомів на інсайт, вони одноманітні і не цікаві») ──
  // Each way reaches its own few things (`asks`): threats bring out fear, openness brings out longing —
  // one list of every question was «важко і не зрозуміло» (the user, 2026-11-19). WHICH of them, the
  // player picks (the user, 2026-12-28: «хай гравець сам обирає що саме»; 3.21–3.26 took the first one
  // unknown): a hit tells that, a strong hit one more of the same way — straight, on the card. Who is
  // good at it (the pair), whether their nature meets it (an approach: the key/wall die — and the dice
  // show it), and what a miss costs (`missCost`) are the way's own. A hit also notices a sign of who
  // they are. None wins a String.
  read:      { approach: null,       job: "read",   label: "Watch", skills: ["ins", "inv"],
    asks: ["truth", "intent"], missCost: null,
    line: "say little, and watch how they answer",
    win: "you pick: whether they're telling the truth, or what they want right now; a strong hit tells both — and a sign of who they are",
    miss: "they notice you watching, and that's all: watching is safe",
    rule: "No approach, so their nature neither helps nor hinders. A miss costs nothing: they only notice you watching." },
  provoke:   { approach: "pressure", job: "read",   label: "Provoke", skills: ["itm", "ins"],
    asks: ["wall", "fear"], missCost: "emotion",
    line: "needle them until they say too much",
    win: "you pick: what works worst on them, or what they fear; a strong hit tells both — and a sign of who they are",
    miss: "they don't take the bait, and it's you who's left with an emotion — which one depends on who they are",
    rule: "You read them through Pressure: advantage if it works best on them, disadvantage if worst — and the dice tell you which. A miss leaves you with an emotion." },
  confide:   { approach: "heart",    job: "read",   label: "Confide", skills: ["per", "ins"],
    asks: ["key", "desire"], missCost: "string",
    line: "tell them something about yourself, so that they tell you something back",
    win: "you pick: what works best on them, or what they long for; a strong hit tells both — and a sign of who they are",
    miss: "you've told them about yourself, and they've told you nothing — they take a String on you",
    rule: "You read them through Heart: advantage if it works best on them, disadvantage if worst — and the dice tell you which. A miss: a String on you." },
  question:  { approach: "reason",   job: "read",   label: "Question", skills: ["inv", "his"],
    asks: ["audience", "price", "line"], missCost: "wary",
    line: "keep asking, and catch them where the answers don't fit",
    win: "you pick: how they act before witnesses, what they'd want in return, or what they'd never do; a strong hit tells two — and a sign of who they are",
    miss: "they see what you're digging for: on their guard — your next roll against them is harder",
    rule: "You read them through Reason: advantage if it works best on them, disadvantage if worst — and the dice tell you which. A miss: they're on their guard, and your next roll against them is harder." },
  demand:    { approach: "pressure", job: "ask",    label: "Demand",    skills: ["itm", "ath"],
    line: "do it — or else",
    win: "they give in — no price; but they remember who made them: they take a String on you",
    miss: "a no; a bad miss also leaves you with an emotion, and gives them a String on you",
    rule: "Works: they give in with no price, but they take a String on you. Doesn't: a no; a bad miss also leaves you with an emotion, and gives them a String on you." },
  appeal:    { approach: "heart",    job: "ask",    label: "Appeal",    skills: ["per", "prf"],
    line: "ask from the heart",
    win: "they do it — at their price; a strong hit wins you a String too: give it up, and there's no price to pay",
    miss: "they take a String on you: now they know how you feel; a bad miss also leaves you with an emotion",
    rule: "Works: they do it, at their price; a strong hit wins a String on them — keep it, or pay the price with it. Doesn't: they take a String on you, for now they know how you feel; a bad miss also leaves you with an emotion." },
  argument:  { approach: "reason",   job: "ask",    label: "Argument",  skills: ["per", "his"],
    line: "explain why: the facts, the law, what they get out of it",
    win: "they see it your way and do it — at their price; a strong hit wins you a String too: give it up, and there's no price to pay",
    miss: "they out-argue you; a bad miss also leaves you with an emotion, and gives them a String on you",
    rule: "Works: they do it, at their price; a strong hit wins a String on them — keep it, or pay the price with it. Doesn't: they out-argue you; a bad miss also leaves you with an emotion, and gives them a String on you." },
  blackmail: { approach: "pressure", job: "gambit", label: "Blackmail", skills: ["itm", "inv"], needs: "fear",
    line: "threaten them with what you know: their Fear, a secret, a debt",
    win: "they do it out of fear: they're Frightened, and they take a String on you",
    miss: "they think you're bluffing, and you're left with an emotion; a bad miss also gives them a String on you",
    rule: "Say what you hold over them — a secret from anyone will do: the GM decides if it bites. Their Fear, once the party knows it, adds +2. Either way they may be your Enemy now: the GM says." },
  seduce:    { approach: "heart",    job: "gambit", label: "Seduce",    skills: ["per", "prf"], needs: "desire",
    line: "promise what they long for, or lean on what's between you",
    win: "they do it for you: they're Charmed, and they take a String on you",
    miss: "they turn it down: you're left with an emotion, and they take a String on you; if you leaned on a bond of ●● or more, the emotion is Grieving",
    rule: "Their Desire, once the party knows it, adds +2. Closeness has its price: whatever the dice say, they take a String on you." },
  deceive:   { approach: null, anyWay: true, job: "gambit", label: "Deceive", skills: ["dec", "prf"], icon: "fa-mask", color: "#a9b4c0",
    line: "say something untrue, so that they believe it",
    win: "they believe it and act on it: no price, and no String either; the module remembers the lie until the truth comes out",
    miss: "they don't believe it; a bad miss means you're caught: you're left with an emotion, and they take a String on you",
    rule: "It works until the truth comes out: the GM brings it out, or a bad miss of yours against them does. Then you lose your String on them, and they take one on you." },
};
for (const [id, t] of Object.entries(TECHNIQUES)) t.id = id;
const TECHNIQUE_ORDER = Object.keys(TECHNIQUES);
/** The ways to read someone: watching (no approach), then one by each approach. */
const READ_WAYS = TECHNIQUE_ORDER.filter(id => TECHNIQUES[id].job === "read");

/** The technique an approach uses for a job. */
function techniqueFor(approach, job) {
  return approach ? TECHNIQUE_ORDER.find(id => TECHNIQUES[id].approach === approach && TECHNIQUES[id].job === job) ?? null : null;
}

/** The way a maneuver comes at them: its own — or, for a lie, the way it was told. */
function approachOf(technique, told = null) {
  const t = TECHNIQUES[technique];
  return t?.approach ?? (t?.anyWay && APPROACHES[told] ? told : null);
}

/**
 * What a Read finds. Two ways to know a person:
 *   • the talk — anything, no roll: the GM plays it, the players name it, the
 *     GM marks it known;
 *   • a Read — the player picks what to find out, among the things its way can
 *     reach (TECHNIQUES[way].asks), and it's told straight on the card (3.16–3.20
 *     only SHOWED what they hide and had the players name it — one step too many).
 * Every answer comes with a line of what the players see: how that very fact
 * shows, when it came off the dossier's dice (DOSSIER_TABLES); else a standard
 * one (READ_HINTS: twenty for each nature and each question) — so there is
 * always something to go on, however little the GM wrote about this person.
 * Where the dossier says nothing of what they want, fear or won't do, their
 * nature answers; of what they're after right now — that line is the answer.
 * Whatever is known is the party's from then on.
 * (No "after a no" and no mask since 3.18 — the user, 2026-11-14.)
 */
const READ_QUESTIONS = {
  desire:   { id: "desire",   label: "What do they really want?",       short: "Desire" },
  fear:     { id: "fear",     label: "What do they fear?",              short: "Fear" },
  line:     { id: "line",     label: "What will they never do?",        short: "What they won't do" },
  key:      { id: "key",      label: "What works best on them?",        short: "What works best" },
  wall:     { id: "wall",     label: "What works worst on them?",       short: "What works worst" },
  price:    { id: "price",    label: "What would they want in return?", short: "Price of a “yes”" },
  audience: { id: "audience", label: "Is it easier or harder before witnesses?", short: "Before witnesses" },
};
/** Asked of the moment, not of the person: always open, and nothing to keep. */
READ_QUESTIONS.intent = { id: "intent", label: "What do they want from us right now?", short: "What they want now" };
READ_QUESTIONS.truth = { id: "truth", label: "Are they telling the truth?", short: "Are they lying" };
const READ_MOMENT = ["intent", "truth"];
const READ_ORDER = ["desire", "fear", "line", "key", "wall", "price", "audience"];
/** The questions that have standard hints (READ_HINTS): everything but "is it true?", which only the GM can answer. */
const READ_HINTED = ["desire", "fear", "line", "price", "key", "wall", "audience", "intent"];

/** The four grades of an ask, as the table reads them. */
const TALK_GRADES = {
  strong:  { label: "They do it",                tone: "good" },
  success: { label: "They do it — for a price",  tone: "good" },
  failure: { label: "No",                        tone: "bad" },
  botch:   { label: "No — and it costs you",     tone: "bad" },
};

/** The grade in words, by what the technique was doing. */
const JOB_GRADES = {
  read:   { strong: "They show you a lot", success: "You see something",  failure: "They notice",           botch: "They notice at once" },
  gambit: { strong: "It works",            success: "It works",           failure: "It blows up",           botch: "It blows up — badly" },
};

class TSLTalk {

  // ── Settings ──────────────────────────────────────────────────────────────

  static _setting(key, fallback) {
    try { return game.settings.get(TALK_SCOPE, key) ?? fallback; } catch { return fallback; }
  }

  /**
   * The system rolls the check itself where it can (a5e: its expertise dice
   * and effects count), in its own window by default — already set to the
   * maneuver's skill and bonus; the ability or extra dice change there.
   */
  static usesSystemRoll(actor) {
    return typeof actor?.rollSkillCheck === "function"
      || (globalThis.game?.system?.id === "dnd5e" && typeof actor?.rollSkill === "function");
  }

  /** The check, rolled by the system with the module's bonus on top — its Roll, or null when the window was closed. */
  static async _systemCheck(actor, skill, extra) {
    const show = TSLTalk.showsSystemDialog();
    if (typeof actor.rollSkillCheck === "function") {   // a5e
      const msg = await actor.rollSkillCheck(skill, { skipRollDialog: !show, situationalMods: extra ? `${extra >= 0 ? "+" : ""}${extra}` : "" });
      return msg?.rolls?.[0] ?? null;
    }
    const rolls = await actor.rollSkill({ skill, rolls: [extra ? { parts: ["@tslBonus"], data: { tslBonus: extra } } : {}] }, { configure: show });
    return (Array.isArray(rolls) ? rolls[0] : rolls) ?? null;
  }

  /**
   * The d20 of a roll the system made: every face, the one that stands, the
   * one rolled first, and how it was rolled (+1 advantage, −1 disadvantage).
   * dnd5e 6 and a5e 1.5 mark the die `adv` / `dis`, older ones `kh` / `kl`.
   * `worth` — what a face counts for (Reliable Talent: never under 10).
   */
  static _readDie(roll) {
    const die = roll?.dice?.[0];
    const results = die?.results ?? [];
    const mods = (die?.modifiers ?? []).map(String);
    const marked = (re) => results.length > 1 && mods.some(m => re.test(m));
    const live = results.find(x => x.active !== false && !x.discarded) ?? results[0];
    const first = results.find(x => !x.rerolled) ?? results[0];
    const floor = Number(mods.map(m => /^min(\d+)/.exec(m)?.[1]).find(Boolean)) || 0;
    return {
      dice: results.map(x => x.result), natural: live?.result ?? null, first: first?.result ?? null,
      mode: marked(/^(adv|kh)/i) ? 1 : marked(/^(dis|kl)/i) ? -1 : 0,
      worth: (face) => Math.max(face, floor),
    };
  }
  static showsSystemDialog() { return !!TSLTalk._setting("systemRollDialog", true); }

  /** Trained in a skill? (a5e: `proficient`; dnd5e: the proficiency multiplier.) */
  static proficient(actor, key) {
    const e = actor?.system?.skills?.[key];
    if (!e) return false;
    return Number(e.proficient ?? e.prof ?? e.value ?? 0) >= 1;
  }

  // ── Numbers ───────────────────────────────────────────────────────────────

  static profBonus(actor) {
    const sys = actor?.system ?? {};
    let prof = sys.attributes?.prof;
    if (typeof prof !== "number") prof = prof?.value;
    if (typeof prof !== "number") {
      const tier = sys.details?.level ?? sys.details?.cr ?? 1;
      prof = 2 + Math.floor((Math.max(1, Number(tier) || 1) - 1) / 4);
    }
    return prof;
  }

  static abilityMod(actor, key) {
    const ab = actor?.system?.abilities?.[key];
    if (typeof ab?.mod === "number") return ab.mod;
    if (typeof ab?.value === "number") return Math.floor((ab.value - 10) / 2);
    return 0;
  }

  /**
   * A skill's modifier, as the system rolls it. dnd5e computes `.total`. a5e
   * keeps it in two: `skill.mod` is the PROFICIENCY alone (doubled for
   * expertise), `skill.deterministicBonus` that plus every flat bonus on the
   * check — and the ability stands apart. (Until 3.24 the module took `mod`
   * for the ability and counted proficiency twice.)
   */
  static skillMod(actor, key) {
    const entry = actor?.system?.skills?.[key];
    if (!entry) return 0;
    if (typeof entry.total === "number") return entry.total;
    const own = typeof entry.deterministicBonus === "number" ? entry.deterministicBonus : Number(entry.mod) || 0;
    return own + TSLTalk.abilityMod(actor, entry.ability || SKILL_ABILITY[key]);
  }

  /** a5e's expertise die on a skill check (its own and its ability's, one step each): the faces, or 0. */
  static expertiseDie(actor, key) {
    const entry = actor?.system?.skills?.[key];
    const steps = (Number(entry?.expertiseDice) || 0) + (Number(actor?.system?.abilities?.[entry?.ability]?.check?.expertiseDice) || 0);
    return [0, 4, 6, 8, 10, 12][Math.max(0, Math.min(5, steps))];
  }

  /** What a skill is worth on average: its modifier, and its expertise die. */
  static skillWorth(actor, key) {
    const die = TSLTalk.expertiseDie(actor, key);
    return TSLTalk.skillMod(actor, key) + (die ? (die + 1) / 2 : 0);
  }

  /**
   * Advantage or disadvantage already on the sheet for this skill's check —
   * whoever put it there: an emotion, a bond's power, a condition. The skill's
   * own and its ability's, as each system adds them up.
   */
  static sheetMode(actor, key) {
    const sys = actor?.system, entry = sys?.skills?.[key];
    if (!entry) return { adv: false, dis: false };
    const check = sys.abilities?.[entry.ability]?.check, all = sys.rolls?.ability;
    const modes = [entry.rollMode, check?.rollMode,                                          // a5e
      entry.roll?.mode, check?.roll?.mode, all?.check?.mode, all?.skill?.mode];              // dnd5e
    return { adv: modes.includes(1), dis: modes.includes(-1) };
  }

  static bestSkill(actor, keys = SKILL_ORDER) {
    let best = keys[0], top = -Infinity;
    for (const k of keys) {
      const v = TSLTalk.skillWorth(actor, k);
      if (v > top) { top = v; best = k; }
    }
    return best;
  }

  /**
   * How hard this person is to move: 10 + proficiency + the better of WIS
   * and INT (reading people, refusing to be fooled). An average NPC is 14.
   */
  static baseDC(actor) {
    return 10 + TSLTalk.profBonus(actor)
      + Math.max(TSLTalk.abilityMod(actor, "wis"), TSLTalk.abilityMod(actor, "int"));
  }

  /**
   * The DC: the person, the table's dial, the size of an ask. The GM's to know
   * (the user, 2026-12-27: «прибери складність, щоб видно лише ДМу»): players
   * read what makes it easier or harder in words — never a number, nor the odds
   * it could be worked out from. Each part says its `kind`.
   */
  static dcFor(npc, size = null) {
    const base = TSLTalk.baseDC(npc);
    const mods = [];
    const dial = Number(TSLTalk._setting("socialDcBonus", 0)) || 0;
    if (dial) mods.push({ kind: "dial", label: _t("table difficulty"), value: dial });
    const ask = size ? ASK_SIZES[size] : null;
    if (ask?.dc) mods.push({ kind: "size", label: ask.label.toLowerCase(), value: ask.dc });
    return { base, mods, dc: base + mods.reduce((sum, m) => sum + m.value, 0) };
  }

  static isNpc(actor) { return !!actor && !SocialArchetypeManager.isPC(actor); }

  /**
   * The GM declared this scene public — a court, a feast, Elysium: every ask
   * and gambit here starts before witnesses (a speaker can still go private).
   */
  static publicScene(scene = globalThis.canvas?.scene) { return !!scene?.getFlag?.(TALK_SCOPE, "public"); }

  static async setPublicScene(on, scene = globalThis.canvas?.scene) {
    if (game.user.isGM && scene) await scene.setFlag(TALK_SCOPE, "public", !!on);
  }

  /**
   * How this person is KNOWN to take an approach — "key" (advantage), "wall"
   * (disadvantage), "plain" (a normal roll, for sure) or "unknown". Null for a
   * Read (no approach). Only what the party has learned; never the truth.
   */
  static knownRelation(npc, approach) {
    if (!APPROACHES[approach]) return null;
    const arch = SocialArchetypeManager.getArchetype(npc);
    const k = SocialArchetypeManager.getKnown(npc);
    if (arch && k.key && arch.key === approach) return "key";
    if (arch && k.wall && arch.wall === approach) return "wall";
    return k.key && k.wall ? "plain" : "unknown";
  }

  /**
   * The chance of a hit with d20 + mod against the DC: a 20 always hits, a 1
   * never does; advantage keeps the better of two dice. `die` — the faces of
   * an expertise die rolled beside it (a5e).
   */
  static hitChance(mod, dc, mode = "normal", die = 0) {
    if (die) {
      let sum = 0;
      for (let f = 1; f <= die; f++) sum += TSLTalk.hitChance(mod + f, dc, mode);
      return sum / die;
    }
    let n = 0;
    for (let f = 1; f <= 20; f++) if (f === 20 || (f !== 1 && f + mod >= dc)) n++;
    const p = n / 20;
    return mode === "adv" ? 1 - (1 - p) ** 2 : mode === "dis" ? p * p : p;
  }

  /**
   * Advantage and disadvantage, as D&D counts them: any of each on one roll
   * cancel out to a normal roll; neither adds up. "adv" | "dis" | "normal".
   */
  static rollMode(adv, dis) { return adv && dis ? "normal" : adv ? "adv" : dis ? "dis" : "normal"; }

  /**
   * Your odds with a technique, from what the party knows: the visible math,
   * advantage on their known key, disadvantage on their known wall, your own
   * emotion on the skill you roll, and the room once the party knows
   * how they take witnesses. { pv, rel, mode, down, open, emo, cancel, p }.
   */
  static chance(src, npc, opts = {}) {
    const pv = TSLTalk.preview(src, npc, opts);
    const known = TSLTalk.knownRelation(npc, pv.approach);
    // Not known — but the party has a guess at who they are: the odds follow the guess, marked as one.
    const guess = known === "unknown" ? TSLTalk.guessRelation(npc, pv.approach) : null;
    const said = guess ?? known;
    // An emotion on them that opens this way (visible to all: it's on them) gives advantage — against a known wall, a normal roll.
    const opened = TSLEmotions.opening(src, npc, pv.approach);
    const down = said === "wall" ? opened : null;
    const rel = down ? "plain" : said;
    const open = !down && rel !== "key" && rel !== "wall" ? opened : null;
    // …and what the speaker carries: their emotion's strength or weakness, on the skill that rolls.
    const emo = pv.emo ?? { adv: [], dis: [] };
    const adv = rel === "key" || !!open || !!down || emo.adv.length > 0, dis = rel === "wall" || !!down || emo.dis.length > 0;
    const mode = TSLTalk.rollMode(adv, dis);
    const audience = pv.witnesses && SocialArchetypeManager.getKnown(npc).audience ? SocialArchetypeManager.audienceOf(npc) : 0;
    const lost = rel === "wall" && pv.backed ? TSLTalk.profBonus(src) : 0;   // no backing against their wall
    return { pv, rel, mode, down, open, emo, cancel: adv && dis, guessed: !!guess && guess !== "plain", p: TSLTalk.hitChance(pv.mod + audience - lost, pv.dc, mode, pv.die) };
  }

  /**
   * How they'd take an approach IF the party's guess at their nature is right:
   * "key" | "wall" | "plain" — null with no guess, or once the nature is named.
   * A theory (v1.7–v2's "Read as"): the form's marks and odds follow it; the
   * roll follows the truth, so a wrong guess corrects itself on the dice.
   */
  static guessRelation(npc, approach) {
    const g = SocialArchetypeManager.getGuess(npc);
    if (!g || !APPROACHES[approach]) return null;
    return g.key === approach ? "key" : g.wall === approach ? "wall" : "plain";
  }

  /** The party puts a guess forward — or takes it back (`guessId` null). Any player's client: it goes through the GM. */
  static async guess(src, npc, guessId) {
    return TSLGMActions.request("natureGuess", { pcId: src?.id ?? null, npcId: npc.id, guess: guessId || null });
  }

  /** …and the GM's client writes it. Nothing is said back: whether it's right shows on the dice, or the GM says. */
  static async setGuess(npcId, guessId) {
    if (!game.user.isGM) return;
    const npc = game.actors.get(npcId);
    if (npc) await SocialArchetypeManager.setGuess(npc, guessId);
  }

  /**
   * The GM lets a sign show in the talk — no roll (the talk gives anything):
   * the party notices it, and the table gets one slim line. `line` is an English
   * key: a sign of their nature, a standard line, or how a rolled fact shows.
   */
  static async showSign(npc, line) {
    if (!game.user.isGM || !npc || !line) return false;
    if (!(await SocialArchetypeManager.addSign(npc, line))) return false;
    const esc = foundry.utils.escapeHTML;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: npc }),
      content: `<div class="tsl-x-card tsl-x-card--slim">
        <div class="tsl-x-head"><i class="fas fa-fingerprint"></i><span class="tsl-x-title">${esc(_t("You notice — {name}", { name: npc.name }))}</span></div>
        <div class="tsl-x-flavour tsl-x-sign">${esc(_t(line))}</div>
      </div>`,
    });
    return true;
  }

  /** The truth: is this approach their key, their wall, or neither (a normal roll)? */
  static relation(npc, approach) {
    const arch = SocialArchetypeManager.getArchetype(npc);
    if (!arch || !APPROACHES[approach]) return "plain";
    return arch.key === approach ? "key" : arch.wall === approach ? "wall" : "plain";
  }

  /**
   * The truth for THIS speaker, right now: { rel, down, open }. An emotion on
   * them that opens this way (Frightened: a threat; Guilty, Insecure: a plea;
   * Hopeless: an argument) gives ADVANTAGE (the user's pick, 2026-11-19). Their
   * key gives advantage too — the two don't add up. Against their wall it
   * cancels out, as in D&D: a normal roll, `down` = that emotion. On a way
   * that is neither, `open` = that emotion: advantage. The talk that left the
   * emotion did it — no roll for it.
   */
  static relationFor(src, npc, approach) {
    const rel = TSLTalk.relation(npc, approach);
    const opened = TSLEmotions.opening(src, npc, approach);
    if (rel === "wall" && opened) return { rel: "plain", down: opened, open: null };
    return { rel, down: null, open: rel === "plain" ? opened : null };
  }

  /**
   * Your bond toward them gives +● when your approach runs the way it does. A
   * hostile one costs −● on anything else: they won't hear you out.
   */
  /**
   * What the bond adds to a roll against them (`src`'s bond toward `tgt`), per
   * ●: +1 on its approach; +1 when its edge skill rolls (not on top of the
   * approach's); −1 when its cost skill rolls; a hostile one −1 on any other
   * approach. Parts for the visible math; a Stranger adds nothing.
   */
  static bondParts(src, tgt, approach, skill) {
    const bond = TSLBondStore.find(src?.id, tgt?.id);
    const type = bond ? SocialArchetypeManager.getBondType(bond.type) : null;
    const n = bond ? TSLBondStore.getStrength(src.id, tgt.id) : 0;
    if (!type || type.id === "stranger" || !n) return [];
    const out = [];
    const runs = !!approach && SocialArchetypeManager.bondApproach(type.id) === approach;
    if (runs) out.push({ label: _t("bond — {type}", { type: type.label }), value: n });
    else if (approach && type.hostile) out.push({ label: _t("bond — {type}", { type: type.label }), value: -n });
    if (!runs && type.edge && skill === type.edge) out.push({ label: _t("bond — {type} ({skill})", { type: type.label, skill: SKILL_LABELS[skill] }), value: n });
    if (type.cost && skill === type.cost) out.push({ label: _t("bond — {type} ({skill})", { type: type.label, skill: SKILL_LABELS[skill] }), value: -n });
    return out;
  }

  /** The bond's ● on this approach alone (+ its own, − a hostile one's elsewhere) — what counts as leverage. */
  static bondBonus(src, tgt, approach) {
    const bond = TSLBondStore.find(src?.id, tgt?.id);
    if (!bond || !approach) return 0;
    const strength = TSLBondStore.getStrength(src.id, tgt.id);
    if (SocialArchetypeManager.bondApproach(bond.type) === approach) return strength;
    return SocialArchetypeManager.getBondType(bond.type).hostile ? -strength : 0;
  }

  /** What a nature asks in return for a "yes, but". */
  static priceOf(npc) {
    const arch = SocialArchetypeManager.getArchetype(npc);
    return arch?.price ?? { text: _t("Something in return — the GM names it."), string: false };
  }

  /** Only an appeal or an argument ends in "yes, but" — a demand just gets its way. */
  static hasPrice(technique) { return technique === "appeal" || technique === "argument"; }

  /** How big it is, in the words of the maneuver: an ask, a demand or a lie — the same DC shifts. */
  static sizeOf(technique, id) {
    const a = ASK_SIZES[id];
    if (!a) return null;
    if (TECHNIQUES[technique]?.anyWay) return TSLTalk.lieSize(id);
    if (TECHNIQUES[technique]?.approach !== "pressure") return a;
    return { ...a, label: { small: _t("Something small"), costly: _t("Something costly"), against: a.label }[id] };
  }

  /** A lie is sized like an ask (the same DC shifts), in its own words. */
  static lieSize(id) {
    return {
      small:   { label: _t("A small lie"), short: _t("Small lie"), hint: _t("easy to believe, and it costs them little to act on it") },
      costly:  { label: _t("A big lie"),   short: _t("Big lie"),   hint: _t("they'd pay dearly if it isn't true") },
      against: { label: _t("A bold lie"),  short: _t("Bold lie"),  hint: _t("it goes against what they know or want, and still they have to believe it") },
    }[id] ?? null;
  }

  /** The grade in words for this technique. */
  static gradeLabel(technique, grade) {
    const tech = TECHNIQUES[technique];
    if (!tech) return grade;
    if (technique === "deceive") return { strong: _t("They believe it"), success: _t("They believe it"), failure: _t("They don't believe it"), botch: _t("Caught — and it costs you") }[grade] ?? grade;
    if (tech.job === "ask") return technique === "demand" && grade === "success" ? _t("They give in") : (TALK_GRADES[grade]?.label ?? grade);
    return JOB_GRADES[tech.job]?.[grade] ?? grade;
  }

  // ── Lies (on the NPC) ─────────────────────────────────────────────────────

  /** The lies they believe — [{ id, byId, at }]. */
  static lies(npc) {
    const l = npc?.getFlag?.(TALK_SCOPE, "lies");
    return Array.isArray(l) ? l : [];
  }

  /** The GM brings a lie out: the liar's hold burns, they take a String on the liar — and strangers become Enemies (a relationship is the GM's to change). */
  static async exposeLie(npc, lieId) {
    if (!game.user.isGM || !npc) return;
    const lies = TSLTalk.lies(npc);
    const lie = lies.find(l => l.id === lieId);
    if (!lie) return;
    await npc.setFlag(TALK_SCOPE, "lies", lies.filter(l => l.id !== lieId));
    const liar = game.actors.get(lie.byId);
    if (!liar) return;
    const esc = foundry.utils.escapeHTML;
    const lines = [];
    if (await TSLStringStore.spend(liar.id, npc.id)) lines.push(_t("{liar} loses their String on them.", { liar: esc(liar.name) }));
    if (await TSLStringStore.add(npc.id, liar.id, 1)) lines.push(_t("They take a <b>String</b> on {liar}.", { liar: esc(liar.name) }));
    const s = await TSLBondStore.begin(npc.id, liar.id, "enemy", 2);
    lines.push(s ? TSLTalk._bondLine(npc, liar, s) : _t("What they are to each other now is the GM's call (Bonds)."));
    const a = await TSLEmotions.add(npc, "angry", { by: liar.id });
    if (a?.added) lines.push(_t("{who} is <b>Angry</b>.", { who: esc(npc.name) }));
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: npc }),
      content: `<div class="tsl-x-card tsl-x--botch">
        <div class="tsl-x-head"><i class="fas fa-mask"></i><span class="tsl-x-title">${_t("The lie comes out")}</span></div>
        <div class="tsl-x-who">${_t("{who} learns what {liar} told them was a lie.", { who: esc(npc.name), liar: esc(liar.name) })}</div>
        <ul class="tsl-x-after">${lines.map(l => `<li class="tsl-x-after-item tsl-x-after--bad">${l}</li>`).join("")}</ul>
      </div>`,
    });
    TSLTalk._pulse({ srcId: npc.id, tgtId: liar.id, technique: "deceive", approach: null, job: "gambit", grade: "botch", rel: "plain" });
  }

  // ── The speaker's view, before the roll ───────────────────────────────────

  /**
   * Everything a roll is made of before the dice, built only from what is
   * VISIBLE (skills, bonds, levers, emotions) — and the DC, which the form
   * shows the GM alone. It never consults the key, the wall or how they take
   * witnesses — those show in the result.
   */
  static preview(src, npc, { technique = null, approach = null, size = "costly", skill = null, lever = null, witnesses = false } = {}) {
    // An older caller may name only an approach (or "read"): use that approach's ask (or the Read).
    if (!TECHNIQUES[technique]) technique = approach === "read" ? "read" : (techniqueFor(approach, "ask") ?? "appeal");
    const tech = TECHNIQUES[technique];
    const job = tech.job, ap = approachOf(technique, approach);
    const sized = job === "ask" || job === "gambit";
    size = sized ? (ASK_SIZES[size] ? size : "costly") : null;
    skill = skill && SKILL_LABELS[skill] ? skill : TSLTalk.bestSkill(src, tech.skills);

    const known = SocialArchetypeManager.getKnown(npc);
    const points = SocialArchetypeManager.getCharacterNotes(npc).points;
    const strings = TSLStringStore.countOn(src.id, npc.id);
    const bond = ap ? TSLTalk.bondBonus(src, npc, ap) : 0;
    const tie = TSLBondStore.find(src.id, npc.id) ? TSLBondStore.getStrength(src.id, npc.id) : 0;

    // A lever is a known Desire or Fear: you play on it in an ask; a gambit
    // plays on its own (Blackmail on their Fear, Seduce on their Desire).
    const leverOk = { desire: job === "ask" && !!known.desire, fear: job === "ask" && !!known.fear };
    if (job === "gambit") lever = tech.needs && known[tech.needs] ? tech.needs : null;
    else lever = lever && leverOk[lever] ? lever : null;

    // The maneuver's other skill backs the roll: your proficiency, when you're trained in it — it grows with you.
    const support = tech.skills.find(k => k !== skill) ?? null;
    const backed = !!support && TSLTalk.proficient(src, support);
    const parts = [{ label: SKILL_LABELS[skill] ?? skill, value: TSLTalk.skillMod(src, skill), base: true }];
    if (backed) parts.push({ label: _t("{skill} backs it", { skill: SKILL_LABELS[support] ?? support }), value: TSLTalk.profBonus(src) });
    { // The archetype: +1 a dot on its way — or −1 on a way with no dots while leaning elsewhere (as before).
      const lean = ap ? SocialArchetypeManager.leaningMod(src, ap) : 0;
      if (lean > 0) parts.push({ label: _t("your archetype: {approach}", { approach: APPROACHES[ap].label }), value: lean });
      else if (lean < 0) parts.push({ label: _t("{approach} isn't your way", { approach: APPROACHES[ap].label }), value: lean }); }
    parts.push(...TSLTalk.bondParts(src, npc, ap, skill));
    if (lever) parts.push({ label: lever === "desire" ? _t("their Desire") : _t("their Fear"), value: LEVER_BONUS });
    const mod = parts.reduce((sum, p) => sum + p.value, 0);
    // What the speaker carries is no number: their emotion's strength or weakness on this skill — advantage or disadvantage.
    const emo = TSLEmotions.skillMode(src, skill);
    // …and whatever else is on the sheet for this check: a bond's power, a condition, a feature.
    const sheet = TSLTalk.sheetMode(src, skill);
    if (sheet.adv && !emo.adv.length) emo.adv.push(_t("the sheet"));
    if (sheet.dis && !emo.dis.length) emo.dis.push(_t("the sheet"));

    const dcInfo = TSLTalk.dcFor(npc, size);
    // THEIR bond toward the speaker is their guard (as before): a friend's is
    // down for you (DC −●), an enemy is wary (DC +●).
    { const theirs = TSLBondStore.find(npc.id, src.id);
      const gType = theirs ? SocialArchetypeManager.getBondType(theirs.type) : null;
      const n = theirs ? TSLBondStore.getStrength(npc.id, src.id) : 0;
      const g = (gType?.guard ?? 0) * n;
      if (g) {
        const data = { type: gType.label, dots: "●".repeat(n) };
        dcInfo.mods.push({ kind: "guard", label: g < 0 ? _t("their guard is down for you — {type} {dots}", data) : _t("they're wary of you — {type} {dots}", data), value: g });
        dcInfo.dc += g;
      } }
    // On their guard after a Question of yours that missed: your next roll against them, whatever it is.
    if (SocialArchetypeManager.isWary(npc, src.id)) {
      dcInfo.mods.push({ kind: "wary", label: _t("on their guard — your questions"), value: WARY_DC });
      dcInfo.dc += WARY_DC;
    }
    // Shut out (the Hermit's Silence): until a truth is brought them, every ask is 4 harder.
    if (sized && typeof TSLAbilities !== "undefined" && TSLAbilities.silenced(npc, src.id)) {
      dcInfo.mods.push({ kind: "silence", label: _t("their silence"), value: 4 });
      dcInfo.dc += 4;
    }

    let blocked = null;
    if (!TSLTalk.isNpc(npc)) blocked = _t("You talk to NPCs — pick someone the GM plays.");
    // Nothing is locked (the user, 2026-11-13: «замок на шантажу лишній — вони ж можуть дізнатися цю
    // інформацію і від когось іншого»; 2026-11-14, of the ask against their interests: «Так, зніми замки»):
    // what you hold over someone, what they long for, why they'd act against themselves may have come
    // from anyone — the table knows, the module needn't. Whether it bites is the GM's call; what IS on
    // record (their Fear, Desire, Price) adds its +2. `bare` / `bareAsk`: nothing of it on record yet —
    // the form says so, and what the record would add.
    const bare = (technique === "blackmail" && !known.fear && !strings) || (technique === "seduce" && !known.desire && tie < 2);
    const bareAsk = job === "ask" && size === "against" && !lever && !strings && bond < 2;

    return {
      technique, job, approach: ap, isRead: job === "read", sized, size, skill, support, backed, parts, mod, die: TSLTalk.expertiseDie(src, skill), emo, witnesses: sized && !!witnesses,
      lever, leverOk, strings, known, points, tie, bare, bareAsk,
      dc: dcInfo.dc, dcBase: dcInfo.base, dcMods: dcInfo.mods, blocked,
    };
  }

  // ── The roll (speaker's client) ───────────────────────────────────────────

  static _grade(total, natural, dc) {
    if (natural === 20 || total >= dc + 5) return "strong";
    if (natural !== 1 && total >= dc) return "success";
    if (natural === 1 || total <= dc - 5) return "botch";
    return "failure";
  }

  /**
   * Use a technique. Returns the payload (also relayed to the GM) or null
   * when nothing happened (blocked, or the roll dialog was cancelled).
   */
  static async roll(src, npc, opts = {}) {
    const pv = TSLTalk.preview(src, npc, opts);
    if (pv.blocked) { ui.notifications?.warn?.(pv.blocked); return null; }
    if (!game.user.isGM && !game.users?.activeGM) {
      ui.notifications?.warn?.(_t("A GM must be connected to resolve a social roll — nothing was rolled or spent."));
      return null;
    }

    // 1) The d20 — through the system's own skill dialog when set, else ours.
    //    The system's own roll already carries what the sheet says — the
    //    speaker's emotion on this skill among it; ours counts it below.
    let total, dice, natural, first = null, worth = (face) => face, systemRoll = false, rollData = null, sysMode = 0;
    if (TSLTalk.usesSystemRoll(src)) {
      const r = await TSLTalk._systemCheck(src, pv.skill, pv.mod - pv.parts[0].value);   // the system adds the skill itself
      if (!r) return null;                        // cancelled — nothing spent
      systemRoll = true;
      total = r.total;
      // Rolled with advantage or disadvantage? The system decided it, from the sheet or in its window.
      ({ dice, natural, first, worth, mode: sysMode } = TSLTalk._readDie(r));
    } else {
      const r = new Roll(`1d20 + ${pv.mod}`);
      await r.evaluate();
      dice = r.dice[0].results.map(x => x.result);
      natural = dice[0];
      total = r.total;
      rollData = r.toJSON?.() ?? null;
    }

    // 2) Their nature — known only now. The key opens them (a second die,
    //    keep the better); the wall closes them (a second die, keep the worse).
    //    An emotion on them that opens this way is advantage too; against
    //    their wall the two cancel out — a normal roll. What the speaker
    //    carries counts the same way: advantage and disadvantage, as in D&D —
    //    any of each cancel out; neither adds up.
    const { rel, open, down } = TSLTalk.relationFor(src, npc, pv.approach);
    const natAdv = rel === "key" || !!open || !!down, natDis = rel === "wall" || !!down;   // `down` is one of each
    // Both at once on the speaker's own sheet: the system rolled one die — and nothing more adds to it.
    const ownBoth = pv.emo.adv.length > 0 && pv.emo.dis.length > 0 && sysMode === 0;
    const ownAdv = systemRoll ? sysMode > 0 || ownBoth : pv.emo.adv.length > 0;
    const ownDis = systemRoll ? sysMode < 0 || ownBoth : pv.emo.dis.length > 0;
    const finalMode = TSLTalk.rollMode(natAdv || ownAdv, natDis || ownDis);
    const cancel = (natAdv || ownAdv) && (natDis || ownDis);
    let natureDie = null, dieWhy = null;
    if (systemRoll && sysMode !== 0 && finalMode === "normal") {
      // The system rolled two and kept one; the other side cancels it: the first die stands, as one d20 would.
      total += worth(first) - worth(natural); natural = first;
    } else if (finalMode !== "normal" && !(systemRoll && sysMode !== 0)) {
      const nr = new Roll("1d20");
      await nr.evaluate();
      natureDie = nr.total;
      dieWhy = rel === "key" ? "key" : rel === "wall" ? "wall" : open ? "open" : finalMode === "adv" ? "emo-adv" : "emo-dis";
      const stands = finalMode === "dis" ? natureDie < natural : natureDie > natural;
      if (stands) { total += worth(natureDie) - worth(natural); natural = natureDie; }
    }
    // Against their wall your second skill doesn't back you — known, like the die, only now.
    const wallLost = rel === "wall" && pv.backed ? TSLTalk.profBonus(src) : 0;
    total -= wallLost;
    // Before witnesses it's easier with some natures, harder with others — also known only now.
    const audience = pv.witnesses ? SocialArchetypeManager.audienceOf(npc) : 0;
    total += audience;

    // 3) The grade, and the gamble: burn a String for +5 after a miss.
    let grade = TSLTalk._grade(total, natural, pv.dc);
    let stringSpent = false;
    //    Asked only where +5 changes the answer: a player can't see the DC, so
    //    a String must never burn for nothing.
    if ((grade === "failure" || grade === "botch") && natural !== 1 && pv.strings > 0) {
      const would = TSLTalk._grade(total + STRING_SPEND_BONUS, natural, pv.dc);
      if (would !== grade && await TSLTalk.promptStringBurn(src, npc, { technique: pv.technique, total, dc: pv.dc, grade, would })
          && await TSLStringStore.spend(src.id, npc.id)) {
        stringSpent = true;
        total += STRING_SPEND_BONUS;
        grade = would;
      }
    }

    // 4) What a read finds (the speaker picked it: `ask`), or whether to pay
    //    their price (a "yes, but") — the speaker decides that, too.
    let questions = [], paid = null, terms = false;
    if (pv.job === "read") {
      questions = TSLTalk.readFinds(npc, pv.technique, grade, opts.ask);
    } else if (grade === "success" && TSLTalk.hasPrice(pv.technique)) {
      paid = await TSLTalk.promptPrice(npc, TSLTalk.priceOf(npc));
    } else if (grade === "strong" && TSLTalk.hasPrice(pv.technique)) {
      // A strong yes still has their price on it: pay it and keep the String the win is worth —
      // or give that String up and pay nothing. With no String to win (one on them already, or
      // one spent on this roll), the win itself settles it: no price.
      const noString = stringSpent || TSLStringStore.isCapped(src.id, npc.id);
      paid = noString ? false : await TSLTalk.promptPrice(npc, TSLTalk.priceOf(npc), { strong: true });
      terms = !paid;
    }

    const payload = {
      srcId: src.id, npcId: npc.id, technique: pv.technique, approach: pv.approach, job: pv.job,
      size: pv.size, skill: pv.skill, lever: pv.lever, parts: pv.parts, mod: pv.mod,
      total, natural, dice, natureDie, dieWhy, rel, open, dc: pv.dc, grade, stringSpent, systemRoll, rollData,
      emoAdv: ownAdv ? pv.emo.adv : [], emoDis: ownDis ? pv.emo.dis : [], cancel,
      questions, paid, terms, witnesses: pv.witnesses, audience, support: pv.support, wallLost,
    };
    // The GM applies it (directly when the GM rolled, through the relay for a player).
    await TSLGMActions.request("talkResolve", payload);
    return payload;
  }

  // ── Prompts ───────────────────────────────────────────────────────────────

  /** After a miss: burn your String on them? In words — what they say now, and what they'd say with it; the numbers are the GM's. */
  static async promptStringBurn(src, npc, { technique, total, dc, grade, would }) {
    const esc = foundry.utils.escapeHTML;
    const said = (g) => `<b>${esc(TSLTalk.gradeLabel(technique, g))}</b>`;
    return new Promise(resolve => {
      new Dialog({
        title: _t("{name}: spend a String?", { name: src.name }),
        content: `<div class="tsl-dlg">
          <p>${_t("So far: {grade}.", { grade: said(grade) })}</p>
          <p>${_t("You have a String on {name}. Spend it for +{bonus}, and it becomes: {grade}.", { name: esc(npc.name), bonus: STRING_SPEND_BONUS, grade: said(would) })}</p>
          ${game.user.isGM ? `<p class="notes"><span class="tsl-gm-tag">${_t("GM")}</span> ${_t("{total} against DC {dc}", { total, dc })}</p>` : ""}</div>`,
        buttons: {
          burn: { icon: '<i class="fas fa-masks-theater"></i>', label: _t("Spend the String (+{bonus})", { bonus: STRING_SPEND_BONUS }), callback: () => resolve(true) },
          keep: { label: _t("Let it stand"), callback: () => resolve(false) },
        },
        default: would === "success" || would === "strong" ? "burn" : "keep",
        close: () => resolve(false),
      }, tslDialogOptions()).render(true);
    });
  }

  /** One pick among labelled options; resolves to the option (default: the first). */
  static async _pickOne(title, intro, options) {
    if (!options.length) return null;
    return new Promise(resolve => {
      const buttons = {};
      options.forEach((o, i) => { buttons[`o${i}`] = { label: o.label, callback: () => resolve(o) }; });
      new Dialog({
        title,
        content: `<div class="tsl-dlg"><p>${intro}</p></div>`,
        buttons,
        default: "o0",
        close: () => resolve(options[0]),
      }, tslDialogOptions()).render(true);
    });
  }

  /**
   * What a Read can still find about them. With a `technique`: only what THAT
   * way of reading reaches (its `asks`, in its order) — you learn what closes
   * them by pushing, what they long for by opening up.
   */
  static openQuestions(npc, technique = null) {
    const known = SocialArchetypeManager.getKnown(npc);
    const all = [...READ_ORDER.filter(q => !known[q]), ...READ_MOMENT];
    const asks = TECHNIQUES[technique]?.asks;
    return asks ? asks.filter(q => all.includes(q)) : all;
  }

  /**
   * What a Read of this way finds, by its grade: a hit — what the player picked
   * (`pick`; the first one unknown, when they picked none or know it already);
   * a strong hit — one more of the same way.
   */
  static readFinds(npc, technique, grade, pick = null) {
    const open = TSLTalk.openQuestions(npc, technique);
    const list = open.includes(pick) ? [pick, ...open.filter(q => q !== pick)] : open;
    return list.slice(0, grade === "strong" ? 2 : grade === "success" ? 1 : 0);
  }

  /**
   * The price of a yes: they name it — pay it, or walk away.
   * `strong`: a big win — give up the String it's worth and pay nothing, or
   * pay and keep the String.
   * Resolves true when the price is paid.
   */
  static async promptPrice(npc, price, { strong = false } = {}) {
    const esc = foundry.utils.escapeHTML;
    if (strong) return new Promise(resolve => {
      new Dialog({
        title: _t("{name}: the price of a yes", { name: npc.name }),
        content: `<div class="tsl-dlg"><p>${_t("A strong hit: you win a <b>String</b> on them. But for their yes they want this:")}</p>
          <p class="tsl-dlg-price">${esc(price.text)}</p>
          <p>${price.string ? _t("Pay, and the String is yours — but they take one on you, too. Or give yours up and pay nothing.")
            : _t("Pay, and the String is yours. Or give up the String and pay nothing.")}</p></div>`,
        buttons: {
          terms: { icon: '<i class="fas fa-crown"></i>', label: _t("Give up the String"), callback: () => resolve(false) },
          pay:   { icon: '<i class="fas fa-handshake"></i>', label: _t("Pay the price"), callback: () => resolve(true) },
        },
        default: "terms",
        close: () => resolve(false),
      }, tslDialogOptions()).render(true);
    });
    return new Promise(resolve => {
      new Dialog({
        title: _t("{name}: the price of a yes", { name: npc.name }),
        content: `<div class="tsl-dlg"><p>${_t("They'll do it — for a price:")}</p>
          <p class="tsl-dlg-price">${esc(price.text)}</p>
          <p class="notes">${price.string ? `${_t("Paying it hands them a String on you.")} ` : ""}${_t("Walk away, and they won't do it.")}</p></div>`,
        buttons: {
          pay:  { icon: '<i class="fas fa-handshake"></i>', label: _t("Pay the price"), callback: () => resolve(true) },
          walk: { label: _t("Walk away"), callback: () => resolve(false) },
        },
        default: "pay",
        close: () => resolve(false),
      }, tslDialogOptions()).render(true);
    });
  }

  // ── Consequences (GM client) ──────────────────────────────────────────────

  /** The answer to a read question, from the dossier first, then the nature. */
  static answerFor(npc, q) {
    const arch = SocialArchetypeManager.getArchetype(npc);
    const pts  = SocialArchetypeManager.getCharacterNotes(npc).points;
    switch (q) {
      case "truth": return _t("The GM says on the card whether it's true.");
      case "intent": return SocialArchetypeManager.getCharacterNotes(npc).intent || _t("The GM tells you what they want.");
      case "desire": return pts.desire || arch?.craves || _t("Nothing they let show — the GM describes it.");
      case "fear":   return pts.fear   || arch?.dreads || _t("Nothing they let show — the GM describes it.");
      case "line":   return pts.line   || arch?.never  || _t("Nothing they let show — the GM describes it.");
      case "key":    return arch ? `${APPROACHES[arch.key].label} — ${arch.keyText}` : _t("Nothing in particular — no approach works better than another.");
      case "wall":   return arch ? `${APPROACHES[arch.wall].label} — ${arch.wallText}` : _t("Nothing in particular — no approach works worse than another.");
      case "price":  return TSLTalk.priceOf(npc).text;
      case "audience": {
        if (!arch) return _t("Witnesses change nothing for them.");
        return arch.audience > 0 ? _t("Before witnesses it's easier: {why}.", { why: arch.audienceWhy })
             : arch.audience < 0 ? _t("Before witnesses it's harder: {why}.", { why: arch.audienceWhy })
             : _t("Witnesses change nothing: {why}.", { why: arch.audienceWhy });
      }
    }
    return "";
  }

  /**
   * Apply a roll. GM client only — players reach it through the relay.
   * Emotions, Strings, bonds, lies and party knowledge change here; one card
   * is posted.
   */
  static async resolve(p) {
    if (!game.user.isGM) return;
    const src = game.actors.get(p?.srcId), npc = game.actors.get(p?.npcId);
    const tech = TECHNIQUES[p?.technique];
    if (!src || !npc || !tech) return;
    const esc = foundry.utils.escapeHTML;
    const ap = approachOf(tech.id, p.approach), job = tech.job;
    const { rel, down: wallDown, open: openedBy } = TSLTalk.relationFor(src, npc, ap);   // the truth, not the payload's word
    p.open = openedBy;
    const arch = SocialArchetypeManager.getArchetype(npc);
    const known = SocialArchetypeManager.getKnown(npc);
    const knownPatch = {};
    const lines = [];
    const note = (html, tone = "") => lines.push({ html, tone });
    const sized = job === "ask" || job === "gambit";

    // Their hold on the speaker: the triad's move at the roll — the GM's call,
    // after the dice. Emotion's and Order's bite only a win that stands; Order's
    // only where no price was paid already.
    let npcMove = null;
    if (sized && arch && typeof TRIAD_MOVES !== "undefined" && TSLStringStore.countOn(npc.id, src.id) > 0) {
      const move = TRIAD_MOVES[arch.triad];
      // A price is in play on a plain yes — and on a strong one the speaker chose to pay.
      const priced = TSLTalk.hasPrice(tech.id) && (p.grade === "success" || (p.grade === "strong" && !!p.paid));
      const won = (p.grade === "strong" || p.grade === "success") && !(priced && !p.paid);
      // Strike back only where −5 changes the result: never on a natural 20, nor on a miss that's as bad as it gets.
      const bites = move?.id !== "strike-back" || TSLTalk._grade(p.total - 5, p.natural, p.dc) !== p.grade;
      const fits = move && bites && (move.on === "any" || (move.id === "my-terms" ? won && !priced : won));
      if (fits && await TSLAbilities.promptMove(npc, src, move, p) && await TSLStringStore.spend(npc.id, src.id)) {
        npcMove = move.id;
        note(_t("{npc} spends their String on {you}: <b>{move}</b>.", { npc: esc(npc.name), you: esc(src.name), move: esc(move.name) }), "bad");
        if (move.id === "strike-back") {
          const was = p.grade;
          p.total -= 5;
          p.grade = TSLTalk._grade(p.total, p.natural, p.dc);
          // A strong yes cut to a plain one: they name their price now, and it's paid.
          if (was === "strong" && p.grade === "success" && TSLTalk.hasPrice(tech.id)) p.paid = true;
        }
      }
    }
    const hit = p.grade === "strong" || p.grade === "success";
    const ask = sized ? ASK_SIZES[p.size] ?? ASK_SIZES.costly : null;
    const big = !!ask && ask.dc >= 0;   // costly or against
    const witnesses = sized && !!p.witnesses;
    const who = esc(npc.name), you = esc(src.name);
    let granted = false;
    let truth = false;       // a Watch that hit: the GM says on the card whether it's true
    let wary = false;         // a Question that missed: they're on their guard against this speaker
    const wasWary = SocialArchetypeManager.isWary(npc, src.id);
    const noticed = [];       // what a Read showed (lines of READ_HINTS or DOSSIER_TABLES, English keys), kept with the signs the party has noticed
    let onTerms = false;      // a strong yes with no price paid: the String it was worth given up for it
    // A Seduce that leaned on what's between you (a bond of ●●+, their Desire not played on): refused, it's heartbreak.
    const heartbreak = tech.id === "seduce" && p.lever !== "desire" && TSLBondStore.getStrength(src.id, npc.id) >= 2;
    let stringOnYou = null;   // why they take a String on the speaker — at most one per roll
    let stringOnThem = null;  // why the speaker takes one on them — at most one per roll
    // An emotion lands: what it gives and takes, said once on the card. One at a time — it pushes out the one before.
    const feel = async (actor, emo, opts = {}) => {
      const r = await TSLEmotions.add(actor, emo, opts);
      if (r?.added) note(TSLEmotions.landedLine(actor, emo), "bad");
      if (r?.immune) note(TSLEmotions.immuneLine(actor), "");
      return r;
    };

    // The die showed their nature — now the party knows it.
    if (rel === "key") {
      if (!known.key) knownPatch.key = true;
      note(p.cancel ? _t("{icon} <b>{approach}</b> works best on them: advantage.", { icon: `<i class="fas fa-arrow-up"></i>`, approach: APPROACHES[ap].label })
        : _t("{icon} <b>{approach}</b> works best on them: advantage, the better of two dice.", { icon: `<i class="fas fa-arrow-up"></i>`, approach: APPROACHES[ap].label }), "good");
    } else if (rel === "wall") {
      if (!known.wall) knownPatch.wall = true;
      note(p.cancel ? _t("{icon} <b>{approach}</b> works worst on them: disadvantage.", { icon: `<i class="fas fa-arrow-down"></i>`, approach: APPROACHES[ap].label })
        : _t("{icon} <b>{approach}</b> works worst on them: disadvantage, the worse of two dice.", { icon: `<i class="fas fa-arrow-down"></i>`, approach: APPROACHES[ap].label }), "bad");
    } else if (wallDown) {
      // Their emotion promised advantage, and one die was rolled: the card says why — and that tells the party what works worst.
      if (!known.wall) knownPatch.wall = true;
      note(_t("{icon} <b>{approach}</b> works worst on them — but they're {emotion}: advantage and disadvantage cancel out. A normal roll.", { icon: `<i class="fas fa-equals"></i>`, approach: APPROACHES[ap].label, emotion: TSLEmotions.openerLabel(wallDown) }), "good");
    }
    if (openedBy) {
      note(p.cancel ? _t("{icon} They're <b>{emotion}</b>, and {approach} plays on it: advantage.", { icon: `<i class="fas fa-arrow-up"></i>`, approach: APPROACHES[ap].label, emotion: TSLEmotions.openerLabel(openedBy) })
        : _t("{icon} They're <b>{emotion}</b>, and {approach} plays on it: advantage, the better of two dice.", { icon: `<i class="fas fa-arrow-up"></i>`, approach: APPROACHES[ap].label, emotion: TSLEmotions.openerLabel(openedBy) }), "good");
    }
    // What the speaker carried into it: their emotion's strength or weakness on this skill.
    { const skill = SKILL_LABELS[p.skill] ?? p.skill;
      if ((p.emoAdv ?? []).length) note(_t("{icon} {who}: {skill} with advantage ({from}).", { icon: `<i class="fas fa-arrow-up"></i>`, who: esc(src.name), skill, from: esc(p.emoAdv.join(", ")) }), "good");
      if ((p.emoDis ?? []).length) note(_t("{icon} {who}: {skill} with disadvantage ({from}).", { icon: `<i class="fas fa-arrow-down"></i>`, who: esc(src.name), skill, from: esc(p.emoDis.join(", ")) }), "bad");
      if (p.cancel && !wallDown) note(_t("Advantage and disadvantage cancel out — a normal roll."), ""); }
    // And so did the room.
    if (witnesses && arch) {
      if (!known.audience) knownPatch.audience = true;
      const icon = `<i class="fas fa-users"></i>`;
      if (p.audience > 0) note(_t("{icon} Before witnesses it went easier (+{n}): {why}.", { icon, n: p.audience, why: arch.audienceWhy }), "good");
      else if (p.audience < 0) note(_t("{icon} Before witnesses it went harder (−{n}): {why}.", { icon, n: -p.audience, why: arch.audienceWhy }), "bad");
      else note(_t("{icon} Witnesses changed nothing: {why}.", { icon, why: arch.audienceWhy }), "");
    }

    switch (job) {
      case "read": {
        if (hit) {
          const seen = SocialArchetypeManager.getSigns(npc);
          const eye = `<i class="fas fa-eye"></i>`;
          for (const q of (p.questions ?? []).filter(id => READ_QUESTIONS[id])) {
            // Told straight (since 3.21 — no "name it yourself"): the answer, and what the players see of it —
            // how this very fact shows, off the dossier's dice; a standard line of their nature's, where the
            // dossier is empty; nothing beside the GM's own words.
            const own = !!SocialArchetypeManager.ownFact(npc, q);
            const hint = own ? SocialArchetypeManager.tellOf(npc, q) || null
              : arch && READ_HINTED.includes(q) ? SocialArchetypeManager.pickHintKey(arch.id, q, [...seen, ...noticed]) : null;
            if (hint) noticed.push(hint);
            // Whether it's true only the GM knows: one click on the card says it, to everyone (bindTruthCard).
            if (q === "truth") {
              truth = true;
              note(`${eye} <b>${READ_QUESTIONS[q].label}</b> <span class="tsl-x-truth" data-tsl-truth>${_t("The GM is about to say…")}</span>`, "good");
              continue;
            }
            const shown = hint ? `<div class="tsl-x-hint">${esc(_t(hint))}</div>` : "";
            if (!READ_MOMENT.includes(q)) knownPatch[q] = true;
            // A plain answer first: the dossier's, or — where it's empty — their nature's (the same the party's
            // panel then shows). What they want right now no nature says: there the standard line IS the answer.
            const answer = !own && hint && q === "intent" ? _t("By the look of it:") : esc(TSLTalk.answerFor(npc, q));
            note(`${eye} <b>${READ_QUESTIONS[q].label}</b> ${answer}${shown}`, "good");
          }
          if (!(p.questions ?? []).length) note(`${eye} ${_t("Nothing new this way: the party already knows what it shows. Read them another way.")}`, "");
        } else {
          // What a miss costs is the way you read them: watching, nothing; needling, their emotion;
          // opening up, a String on you; prying, they're on their guard against you.
          const cost = tech.missCost;
          note(cost === "emotion" ? _t("They don't take the bait.")
            : cost === "string" ? _t("You told them about yourself, and they told you nothing.")
            : cost === "wary" ? _t("They see what you're digging for — they're on their guard: your next roll against them is harder.")
            : _t("They notice you watching — nothing more comes of it."), "bad");
          if (cost === "emotion" && arch?.press) note(`<i>${esc(arch.press)}</i>`, "");
          if (cost === "string") stringOnYou = _t("Now they know how you feel");
          if (cost === "wary") wary = true;
        }
        break;
      }

      case "ask": {
        if (p.grade === "strong") {
          granted = true;
          if (!TSLTalk.hasPrice(tech.id)) {
            note(_t("{who} does it.", { who }), "good");
          } else {
            // Their price stands on a strong yes too: paid — and the String kept; or the String put on it.
            const price = TSLTalk.priceOf(npc);
            if (!known.price) knownPatch.price = true;
            if (p.paid) {
              note(_t("{who} does it — for a price: <i>{price}</i>", { who, price: esc(price.text) }), "good");
              if (price.string) stringOnYou = _t("Paid — a debt to them");
              else note(_t("{you} pays it — and keeps the String.", { you }), "");
            } else if (npcMove === "my-terms") {
              note(_t("{who} does it.", { who }), "good");   // their move sets the terms — said below
            } else {
              onTerms = true;
              note(p.stringSpent || TSLStringStore.isCapped(src.id, npc.id)   // none to win, none to give up
                ? _t("{who} does it and asks no price — the win was that strong. They wanted: <i>{price}</i>", { who, price: esc(price.text) })
                : _t("{who} does it and asks no price: {you} gave up the String just won. They wanted: <i>{price}</i>", { who, you, price: esc(price.text) }), "good");
            }
          }
        } else if (p.grade === "success") {
          if (!TSLTalk.hasPrice(tech.id)) {
            granted = true;
            note(_t("{who} gives in — no price.", { who }), "good");
          } else {
            const price = TSLTalk.priceOf(npc);
            if (!known.price) knownPatch.price = true;
            if (p.paid) {
              granted = true;
              note(_t("{who} does it — for a price: <i>{price}</i>", { who, price: esc(price.text) }), "good");
              if (price.string) stringOnYou = _t("Paid — a debt to them");
              else note(_t("{you} pays it.", { you }), "");
            } else {
              note(_t("{who} named a price — <i>{price}</i> — and {you} walked away.", { who, you, price: esc(price.text) }), "");
            }
          }
        } else {
          note(_t("{who} says no.", { who }), "bad");
          if (arch?.press) note(`<i>${esc(arch.press)}</i>`, "");
          if (ap === "heart") stringOnYou = _t("Now they know how you feel");
          else if (p.lever === "fear") stringOnYou = _t("They won't forget the threat");
        }
        if (granted && ap === "pressure") {
          note(_t("They gave in — and they will remember who made them."), "");
          stringOnYou = _t("They'll pay you back");
        }
        break;
      }

      case "gambit": {
        if (hit) {
          granted = true;
          if (tech.id === "blackmail") {
            note(_t("{who} does it — out of fear.", { who }), "good");
            note(_t("They'll never forgive it. If they're your Enemy now, the GM sets it in Bonds."), "bad");
            await feel(npc, "frightened", { by: src.id });
            stringOnYou = _t("They'll pay you back");
          } else if (tech.id === "seduce") {
            note(_t("{who} does it — for you.", { who }), "good");
            // As Blackmail leaves fear, this leaves the system's Charmed.
            const charm = await TSLEmotions.charm(npc, src);
            const heart = CONFIG.statusEffects?.find?.(s => s.id === "charmed")?.img ?? "";
            if (charm?.added) note(_t("{img} {who} is <b>Charmed</b>: {you} talks to them with advantage, whatever the approach, and they won't attack {you} — until {you} or a friend harms them. The GM takes it off.", { img: `<img class="tsl-emo-ico" src="${heart}" alt="">`, who, you }), "good");
            if (charm?.immune) note(_t("{who} can't be charmed: this yes is all there is.", { who }), "");
            // All in always binds you: closeness cuts both ways.
            stringOnYou = _t("You let them close");
          } else {
            note(_t("{who} believes it — and acts on it.", { who }), "good");
            const lies = TSLTalk.lies(npc);
            lies.push({ id: foundry.utils.randomID(), byId: src.id, at: Date.now() });
            await npc.setFlag(TALK_SCOPE, "lies", lies);
            note(`<i class="fas fa-mask"></i> ${_t("The lie holds — for now. (The GM can bring it out later.)")}`, "");
          }
        } else {
          if (arch?.press) note(`<i>${esc(arch.press)}</i>`, "");
          if (tech.id === "blackmail") {
            note(_t("{who} isn't scared: they think you're bluffing.", { who }), "bad");
            stringOnYou = _t("They know you'd stoop to it");
          } else if (tech.id === "seduce") {
            // Played on what they want: they turn it down. Leaned on what's between you: heartbreak. On charm alone: a no.
            note(heartbreak ? _t("{who} pulls away — heartbreak.", { who })
              : p.lever === "desire" ? _t("{who} sees what you're holding out — and turns it down.", { who })
              : _t("{who} isn't charmed.", { who }), "bad");
            stringOnYou = _t("Now they know how you feel");
          } else {
            note(p.grade === "botch" ? _t("{who} catches the lie.", { who }) : _t("{who} doesn't believe it.", { who }), "bad");
            stringOnYou = _t("Caught lying");
          }
        }
        break;
      }
    }

    // Pressure on someone close — a friend, your own, a lover — wins, and leaves you Guilty.
    // So does getting them to act against themselves, whatever the way: you used what's between you.
    const tie = TSLBondStore.find(src.id, npc.id);
    const close = SocialArchetypeManager.getBondType(tie?.type).guilt && TSLBondStore.getStrength(src.id, npc.id) > 0;
    if (granted && close && (ap === "pressure" || (sized && p.size === "against"))) {
      note(ap === "pressure" ? _t("You pressed someone close to you.") : _t("You had someone close to you act against themselves."), "bad");
      await feel(src, "guilty", { by: npc.id });
    }

    // Their move at the roll, when the win stands: the price, or the emotion.
    if (granted && npcMove === "my-terms") {
      if (!known.price) knownPatch.price = true;
      note(_t("On their terms — {who} names their price, and it's paid: <i>{price}</i>", { who, price: esc(TSLTalk.priceOf(npc).text) }), "bad");
    }
    if (granted && npcMove === "feel-it" && arch?.hurts) await feel(src, arch.hurts, { by: npc.id });

    // A miss: whether they'll hear you again is the GM's call. An emotion comes only at a big moment
    // (the user's pick, 2026-11-20: «Провал і ва-банк»): a bad miss (5 under, or a 1) — the nature hits
    // back; any miss of an all-in (Blackmail, Seduce) or of a Provoke. A plain miss leaves none. Before
    // witnesses, a no costs face. A bad miss costs a String too.
    if (!hit) {
      const allIn = job === "gambit" && !tech.anyWay;
      const big = p.grade === "botch" || allIn || (job === "read" && tech.missCost === "emotion");
      // The nature hits back with its own emotion — of the reads, only a Provoke (watching, confiding and questioning cost their own).
      // A Seduce that leaned on what's between you breaks your heart; one that played on their Desire, or went on charm alone, is just a no.
      const emo = !big ? null : heartbreak ? "hopeless" : job === "read" ? (tech.missCost === "emotion" ? arch?.hurts : null) : arch?.hurts;
      if (emo) await feel(src, emo, { by: npc.id });
      else if (witnesses) {
        note(tech.id === "deceive" ? _t("Caught lying in front of everyone — {you} is shamed.", { you }) : _t("Refused in front of everyone — {you} is shamed.", { you }), "bad");
        await feel(src, "insecure", { by: npc.id });
      }
      if (p.grade === "botch" && !stringOnYou) stringOnYou = _t("It costs you");
    }
    // ── Strings: the stake of the roll, the same for both sides ──
    // A strong win (5 over, or a 20) gives the speaker one on them; a bad miss
    // (5 under, or a 1) gives them one on the speaker. A win's own cost — they
    // remember a threat, you let them close, a price that is a debt — hands
    // them one on any win. A roll on which either side spent a String moves
    // none: it was used. A Read moves none. One each way, one at a time.
    // Three ways, three costs: Pressure pays when it wins (they remember), Reason
    // pays the price — and the heart pays when it loses: any miss of an ask or an
    // all-in from the heart shows them yours. A lie that works is no hold on
    // anyone: they believe something false, and that isn't leverage.
    const spentHere = !!p.stringSpent || !!npcMove;
    const exposed = !hit && tech.approach === "heart";
    // A read wins no String, and loses one only by opening up (Confide) and missing.
    const readCost = job === "read" && !hit && tech.missCost === "string" && !spentHere;
    if (!sized || spentHere) { stringOnThem = null; if (!readCost) stringOnYou = null; }
    else if (granted) { if (p.grade === "strong" && !onTerms && tech.id !== "deceive") stringOnThem = TSLTalk._winHold(tech.id); }
    else if (!hit) stringOnYou = p.grade === "botch" ? (stringOnYou ?? _t("They have something on you now")) : exposed ? _t("Now they know how you feel") : null;
    if (stringOnThem) {
      const n = await TSLStringStore.add(src.id, npc.id, 1);
      note(n ? _t("{why} — {you} takes a <b>String</b> on them.", { why: stringOnThem, you })
        : _t("{why} — but {you} already has a String on them: one at a time.", { why: stringOnThem, you }), n ? "good" : "");
    }
    let second = false;   // they'd have taken one — and hold one already
    if (stringOnYou) {
      const n = await TSLStringStore.add(npc.id, src.id, 1);
      second = !n;
      note(n ? _t("{why}: they take a <b>String</b> on {you}.", { why: stringOnYou, you })
        : _t("{why} — but they already have a String on {you}: one at a time.", { why: stringOnYou, you }), n ? "bad" : "");
    }
    if (p.stringSpent) note(_t("{you} spent a String on them (+{bonus}), so nobody gets a new one for this roll.", { you, bonus: STRING_SPEND_BONUS }), "");
    else if (sized && spentHere) note(_t("A String was spent on this roll, so nobody gets a new one for it."), "");

    // The dice against the party's guess at who they are: evidence, for or against it. Only what the
    // card already shows (a key, a wall, or neither) is compared with the guess — nothing new is told.
    { const shown = wallDown ? "wall" : rel, guessed = ap ? TSLTalk.guessRelation(npc, ap) : null;
      const g = guessed ? SocialArchetypeManager.getGuess(npc) : null;
      if (g && (shown !== "plain" || guessed !== "plain")) {
        const data = { icon: `<i class="fas fa-pencil"></i>`, nature: esc(g.label) };
        note(shown === guessed ? _t("{icon} That fits your guess: {nature}.", data) : _t("{icon} That doesn't fit your guess ({nature}) — think again.", data), shown === guessed ? "good" : "bad");
      } }

    // What the party learned — and once they know the key AND the wall, the
    // nature is named to the table.
    // One write for all of it: each change on an NPC rebuilds every token of theirs on the map.
    const learned = {};
    if (Object.keys(knownPatch).length) learned.known = { ...(SocialArchetypeManager.getActorData(npc).known ?? {}), ...knownPatch };
    const nowKnown = { ...SocialArchetypeManager.getKnown(npc), ...knownPatch };
    if (arch && nowKnown.key && nowKnown.wall && !SocialArchetypeManager.isRevealed(npc)) {
      learned.revealed = true;
      note(_t("{icon} Figured out: they're a <b>{nature}</b> — {description}", { icon: `<i class="fas fa-user-check"></i>`, nature: esc(arch.label), description: esc(arch.description) }), "good");
    }
    // On their guard: it weighed on this roll (it was in the DC) and drops — unless this very roll raised it.
    if (wary !== wasWary) learned.wary = [...(SocialArchetypeManager.getActorData(npc).wary ?? []).filter(id => id !== src.id), ...(wary ? [src.id] : [])];

    // How it looks when that way works best on them — where they do something for you: an ask, a Seduce, a lie.
    // (A Read shows its own signs; Blackmail leaves fear, and the card says so.)
    const reaction = rel === "key" && hit && arch && job !== "read" && tech.id !== "blackmail" ? SocialArchetypeManager.pickReaction(arch.id) : null;
    // A Read that hits also notices one thing they can't help showing — a sign of who they really are
    // (one of 40 per nature). Evidence for the table, never the name. The party keeps it (its English
    // line, so every client reads it in its own language), and what each answer showed with it: signs
    // add up to a guess.
    const signKey = job === "read" && hit && arch ? SocialArchetypeManager.pickTellKey(arch.id, SocialArchetypeManager.getSigns(npc)) : null;
    { const had = SocialArchetypeManager.getSigns(npc), add = [...new Set([...noticed, signKey])].filter(l => l && !had.includes(l));
      if (add.length) learned.signs = [...had, ...add].slice(-SocialArchetypeManager.SIGNS_KEPT); }
    if (Object.keys(learned).length) await SocialArchetypeManager.setActorData(npc, learned);
    const sign = signKey ? _t(signKey) : null;
    let rolls = [];
    if (!p.systemRoll && p.rollData) {
      try { rolls = [Roll.fromData(p.rollData)]; } catch { rolls = []; }
    }
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: src }),
      content: TSLTalk._card({ p, tech, src, npc, rel, lines, reaction, sign }),
      flags: { [TALK_SCOPE]: { dc: p.dc, ...(truth ? { truth: { npcId: npc.id, done: null } } : {}) } },
      rolls,
    });
    TSLTalk._pulse({ srcId: src.id, tgtId: npc.id, technique: tech.id, approach: ap, job, grade: p.grade, paid: p.paid, rel, granted, witnesses });
    // A lie they believe unravels when its teller slips badly in front of them: a bad miss against
    // them brings it out by itself — the GM needn't remember to (reading them stays safe).
    if (p.grade === "botch" && job !== "read") {
      const lie = TSLTalk.lies(npc).find(l => l.byId === src.id);
      if (lie) await TSLTalk.exposeLie(npc, lie.id);
    }
    // A second String would burn for nothing: the GM is asked whether they use the one they hold —
    // after the card, and not awaited: the roll is done, whatever the GM answers.
    if (second) TSLAbilities.promptPull(npc, src).catch(err => console.error("TSL | promptPull", err));
  }

  /**
   * How hard it was is for the GM alone: the card in the chat says nothing of
   * the DC, and the GM's own screen adds it. (A card from before 3.26 has it
   * in its text: a player's screen takes it off.)
   */
  static bindDc(message, html) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root?.querySelectorAll) return;
    if (!game.user.isGM) { root.querySelectorAll(".tsl-x-vs").forEach(n => n.remove()); return; }
    const dc = message?.flags?.[TALK_SCOPE]?.dc, line = root.querySelector(".tsl-x-roll");
    if (!Number.isFinite(dc) || !line || line.querySelector(".tsl-x-vs")) return;
    line.insertAdjacentHTML("beforeend", TSLTalk.dcTag(dc));
  }

  /** The DC on a GM's screen, marked as theirs. */
  static dcTag(dc) {
    return `<span class="tsl-x-vs" data-tooltip="${foundry.utils.escapeHTML(_t("Only you see this: the DC is the GM's."))}"><span class="tsl-gm-tag">${_t("GM")}</span> ${_t("vs DC {dc}", { dc })}</span>`;
  }

  /**
   * "Are they telling the truth?" — on a Watch's card the GM has three buttons:
   * true, a lie, true but not all of it. One click tells everyone, with a line
   * of what they saw. (Until 3.26 the card only said "the GM answers straight":
   * a Read that hit and showed nothing.)
   */
  static bindTruthCard(message, html) {
    const f = message?.flags?.[TALK_SCOPE]?.truth;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const spot = f && !f.done ? root?.querySelector?.("[data-tsl-truth]") : null;
    if (!spot || !game.user.isGM) return;
    const btn = (id, icon, label) => `<button type="button" class="tsl-btn" data-truth="${id}"><i class="fas ${icon}"></i> ${label}</button>`;
    spot.innerHTML = `<span class="tsl-x-choices">${btn("yes", "fa-check", _t("True"))}${btn("no", "fa-xmark", _t("A lie"))}${btn("part", "fa-circle-half-stroke", _t("Not all of it"))}</span>`;
    spot.querySelectorAll("[data-truth]").forEach(b => b.addEventListener("click", async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      spot.querySelectorAll("button").forEach(x => { x.disabled = true; });
      await TSLTalk.tellTruth(message, b.dataset.truth);
    }));
  }

  /** What the GM says goes on the card, for everyone. */
  static async tellTruth(message, answer) {
    if (!game.user.isGM || !TRUTH_HINTS[answer]) return false;
    const esc = foundry.utils.escapeHTML;
    const said = { yes: _t("It's true."), no: _t("It's a lie."), part: _t("It's true — but not all of it.") }[answer];
    const line = SocialArchetypeManager.pickTruthKey(answer);
    const html = `<span class="tsl-x-truth">${said}</span><div class="tsl-x-hint">${esc(_t(line))}</div>`;
    const content = String(message.content ?? "").replace(/<span class="tsl-x-truth" data-tsl-truth[^>]*>[^<]*<\/span>/, () => html);
    await message.update({ content, [`flags.${TALK_SCOPE}.truth.done`]: answer });
    return true;
  }

  /** Why a win gives the speaker a String on them. */
  static _winHold(id) {
    switch (id) {
      case "demand":    return _t("They gave in to you");
      case "blackmail": return _t("You have them by the throat");
      case "appeal":    return _t("They opened up to you");
      case "seduce":    return _t("They let you in");
      case "argument":  return _t("They took your word for it");
      case "deceive":   return _t("They believe you");
      default:          return _t("It cost them more than they show");
    }
  }

  static _bondLine(a, b, s) {
    const esc = foundry.utils.escapeHTML;
    const type = SocialArchetypeManager.getBondType(s.type).label;
    const dots = "●".repeat(s.strength) || "○";
    const data = { a: esc(a.name), b: esc(b.name), type: esc(type), dots };
    if (s.turned) return _t("{a} and {b}: <b>{type}</b> now ({dots}).", data);
    if (s.created) return _t("A bond begins: <b>{type}</b> ({dots}).", data);
    if (s.delta > 0) return s.hostile ? _t("Their bond ({type}) hardens to {dots}.", data) : _t("Their bond ({type}) deepens to {dots}.", data);
    return s.hostile ? _t("Their bond ({type}) eases to {dots}.", data) : _t("Their bond ({type}) cools to {dots}.", data);
  }

  // ── The card ──────────────────────────────────────────────────────────────

  static _card({ p, tech, src, npc, rel, lines, reaction, sign }) {
    const esc = foundry.utils.escapeHTML;
    const ap = APPROACHES[approachOf(tech.id, p.approach)];
    const sized = tech.job === "ask" || tech.job === "gambit";
    const how = [ap?.label, sized ? (tech.anyWay ? TSLTalk.lieSize(p.size) : ASK_SIZES[p.size])?.short : null].filter(Boolean).join(" · ");
    const tag = rel === "key" ? `<span class="tsl-x-tag tsl-x-tag--key"><i class="fas fa-arrow-up"></i> ${_t("Works best")}</span>`
      : rel === "wall" ? `<span class="tsl-x-tag tsl-x-tag--wall"><i class="fas fa-arrow-down"></i> ${_t("Works worst")}</span>`
      : p.open && TSLEmotions.openerLabel(p.open) ? `<span class="tsl-x-tag tsl-x-tag--open"><i class="fas fa-arrow-up"></i> ${esc(TSLEmotions.openerLabel(p.open))}</span>` : "";
    let kept = false;
    const die = (d, extra = "") => {
      const k = !kept && d === p.natural;
      if (k) kept = true;
      return `<span class="tsl-x-die ${k ? "" : "tsl-x-die--dropped"} ${extra}">${d}</span>`;
    };
    const why = p.dieWhy ?? (rel === "key" ? "key" : rel === "wall" ? "wall" : "open");
    const diceHTML = [
      ...(p.dice ?? []).map(d => die(d)),
      ...(p.natureDie != null ? [die(p.natureDie, `tsl-x-die--${why}`)] : []),
    ].join("");
    const base = (p.parts ?? []).find(x => x.base);
    const pill = (value, label) => `<span class="tsl-x-bonus ${value < 0 ? "tsl-x-bonus--neg" : ""}">${value >= 0 ? "+" : "−"}${Math.abs(value)} ${esc(label)}</span>`;
    const bonus = (p.parts ?? []).filter(x => !x.base).map(x => pill(x.value, x.label)).join("")
      + (p.wallLost ? pill(-p.wallLost, _t("{skill} doesn't help here", { skill: SKILL_LABELS[p.support] ?? p.support })) : "")
      + (p.audience ? pill(p.audience, _t("before witnesses")) : "")
      + (p.stringSpent ? pill(STRING_SPEND_BONUS, _t("String")) : "");
    return `<div class="tsl-x-card tsl-x--${p.grade}">
      <div class="tsl-x-head"><i class="fas ${ap?.icon ?? TECH_JOBS[tech.job]?.icon ?? "fa-comments"}"></i><span class="tsl-x-title">${esc(tech.label)}${how ? `<small>${esc(how)}</small>` : ""}</span>${tag}${p.witnesses ? `<span class="tsl-x-tag tsl-x-tag--public" data-tooltip="${esc(_t("Before witnesses"))}"><i class="fas fa-users"></i></span>` : ""}</div>
      <div class="tsl-x-who">${esc(src.name)} → ${esc(npc.name)}</div>
      <div class="tsl-x-roll">${diceHTML}
        <span class="tsl-x-mod">${p.systemRoll ? _t("system check") : `${(base?.value ?? 0) >= 0 ? "+" : "−"}${Math.abs(base?.value ?? 0)} ${esc(SKILL_LABELS[p.skill] ?? p.skill)}`}</span>
        <span class="tsl-x-eq">=</span><span class="tsl-x-total">${p.total}</span></div>
      ${bonus ? `<div class="tsl-x-bonuses">${bonus}</div>` : ""}
      <div class="tsl-x-outcome">${esc(TSLTalk.gradeLabel(tech.id, p.grade))}</div>
      ${reaction ? `<div class="tsl-x-flavour">${esc(reaction)}</div>` : ""}
      ${sign ? `<div class="tsl-x-flavour tsl-x-sign"><i class="fas fa-fingerprint"></i> <b>${_t("You notice:")}</b> ${esc(sign)}</div>` : ""}
      ${lines.length ? `<ul class="tsl-x-after">${lines.map(l => `<li class="tsl-x-after-item ${l.tone ? `tsl-x-after--${l.tone}` : ""}">${l.html}</li>`).join("")}</ul>` : ""}
    </div>`;
  }

  /** Tell the Scene (every client) what just happened. */
  static _pulse(data) {
    try { if (typeof TSLSocket !== "undefined") TSLSocket.broadcastPulse(data); }
    catch (err) { console.warn("TSL | pulse failed:", err); }
  }
}
