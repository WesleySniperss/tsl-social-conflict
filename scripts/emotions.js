/**
 * tsl-social-conflict | emotions.js
 *
 * v3 — EMOTIONS (design: docs/v3-design.md §3).
 *
 * Five emotions: Angry, Frightened, Guilty, Ashamed, Grieving (three that lift —
 * Proud, Joyful, Hopeful — were built for 3.26 and dropped before release: the
 * user, 2026-12-27: «позитивні прибери, вони якось не пасують»; since 3.23 —
 * the user's own Anger and Fear, 2026-11-20: «гнів — розбити щось, зламати чи
 * образити… переляк — перевага на персепшн, дізенгейдж за бонус…»; Shame for
 * Insecurity, «невпевненість — приниження… необхідна якась підтримка»; Grief
 * for Hopelessness). Anyone can carry one — a player character or an NPC — as
 * a real ActiveEffect with a token status icon, toward everyone. An emotion is
 * a CHARACTER FOR A WHILE, like a compulsion in Vampire (the user: «це може
 * працювати десь як компульсія в втм»):
 *   • it gives a STRENGTH and takes something — D&D's advantage and
 *     disadvantage on the sheet by itself (`edge` / `flaw`; Shame's −1 is the
 *     user's own number), in a talk and in a fight alike: a talk rolls a
 *     skill, and the skill carries it;
 *   • some give a POWER once per short rest (`power`): Anger one attack with
 *     advantage, Guilt a hit taken for an ally, Shame a Hide as a bonus action;
 *   • it DRIVES to one thing, as a compulsion does (`drive`, `clear`):
 *     Outburst, Escape, Atonement, Support, Mourning — done, it ends;
 *   • whoever plays on it rolls that way with advantage (`opens`;
 *     TSLTalk.relationFor) — against their wall it cancels out;
 *   • ONE at a time: a new one pushes the old out; the same one again stays
 *     as it is (a second stage, "taking hold", was built and dropped before
 *     release — the user, 2026-11-30: «другий ступінь нам не потрібен мабуть»);
 *   • it goes when its drive is done — the GM says so, and the character takes
 *     D&D's Inspiration — or it calms down by itself after a long rest, with no
 *     reward. A player can't shed one: they ask the GM.
 *
 * Fear's flaw counts only while what frightened them is in sight (`flawSight`):
 * the active GM keeps a second, silent effect (`emotionPart`) while the one
 * who frightened them has a token on the same map (TSLEmotions.refreshSight,
 * from the bond refresh pass).
 *
 * One status, not two (the user, 2026-12-25: «вони мають об'єднуватися»): where
 * the system has a condition that IS an emotion of ours — Fear, its Frightened —
 * the emotion is that very condition (`condition`): the system's id, name, icon
 * and text, ours added to it. Put on from the Token HUD, from the Chronicle or by
 * a spell, it's the same status (`adopt`); a spell's own effect the module reads
 * and adds to, but never takes off by itself (`foreign`). The system's Charmed
 * is no emotion, but D&D gives the charmer advantage on social checks: it counts
 * in a talk (`charmed`), and a Seduce that works leaves it (`charm`).
 *
 * Where they come from — rarely (the user's pick, 2026-11-20: «Провал і ва-банк»):
 *   • a bad miss (5 under the DC, or a 1): the one you faced hits back with
 *     their nature's emotion; any miss of an all-in or a Provoke too;
 *   • a no before witnesses (Ashamed), a win against someone close (Guilty),
 *     a broken heart (Grieving), an NPC's move refused;
 *   • on an NPC: Blackmail (Frightened), a lie brought out (Angry);
 *   • the talk itself, when the words truly land: the GM marks it (mark).
 */

console.log("TSL | Loading emotions.js...");

const EMOTION_SCOPE = "tsl-social-conflict";

/**
 * Whether one of our effects shows on the token. Foundry v14 draws an effect
 * there only if it has a duration or its `showIcon` says ALWAYS; v13 drew any
 * effect with a status. Ours — an emotion, a String pulled, a bond in reach, a
 * signature's moment — have no duration (the story ends them), so they say
 * ALWAYS; NEVER keeps one off the token. v13 has no such field: nothing to add.
 */
function tslShowIcon(show = true) {
  const S = globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON;
  return { ...(S ? { showIcon: show ? S.ALWAYS : S.NEVER } : {}), ...(show ? tslSystemStatus() : {}) };
}
/**
 * What makes an effect of ours one of the SYSTEM's statuses — listed where the
 * system lists its own, with no window of the module's (the user, 2026-11-14:
 * «ВШИТИ ЦЕ В СИСТЕМУ ДО ЗВИЧАЙНИХ СТАТУСІВ НА ПЛАТФОРМІ»).
 *  • a5e: its Effects Panel (the corner of the screen, for the token you control)
 *    lists conditions, on-use and timed effects only — a plain passive effect
 *    never shows there. A status the system toggles itself is created with
 *    `system.effectType: "condition"`; ours say the same.
 *  • dnd5e: nothing to add — the token and the sheet's Effects tab show any effect.
 */
function tslSystemStatus() {
  return globalThis.game?.system?.id === "a5e" ? { system: { effectType: "condition" } } : {};
}
/**
 * A status id no system knows (a bond in reach, a String pulled, a signature's
 * moment) travels with this second one: a5e's Effects Panel removes an effect
 * with ONE status through Actor#toggleStatusEffect, which throws for an id that
 * isn't in CONFIG.statusEffects; with two it simply deletes the effect.
 */
const TSL_STATUS_MARK = "tsl-social";
/** Bumped when what an emotion puts on a sheet or says changes: older effects are written anew on the GM's load. */
const EMOTION_FX_VERSION = 7;
/** The system's own status with this id (CONFIG.statusEffects), or null. */
function tslCondition(sid) {
  const list = globalThis.CONFIG?.statusEffects;
  if (!sid || !list) return null;
  return (Array.isArray(list) ? list.find(s => s?.id === sid) : list[sid]) ?? null;
}
/** Our status icons: one badge each, drawn for the 20 px a token gives a status. */
const TSL_ICONS = "modules/tsl-social-conflict/icons/glyphs";

/**
 * The five emotions — each a strength without something:
 *   `edge` / `flaw` — what it gives and takes, as specs the sheet understands
 *     (`skill:<key>`, `save:<ability>`, `attack` or `attack:melee`, `init`,
 *     `death`, `immune:<condition>`): advantage on the edge, disadvantage on
 *     the flaw; `num:<attack|save>:<n>` is a plain number (Shame's −1);
 *     `edgeText` / `flawText` say it, `edgeShort` / `flawShort` name it on a tile.
 *   `condition` — the system's own condition it is, where the system has one.
 *   `flawSight` — the flaw counts only while the one who caused it is in sight.
 *   `power` — once per short rest (`fx: "attack"`: one attack with advantage;
 *     no fx — the table plays it).
 *   `opens` — the approach that plays on it in someone else: advantage, for
 *     anyone; `opensWhy` — why that one (`opensText` says both).
 *   `comfort` — a friend's comfort IS its drive done (Shame, Grief): Inspiration.
 *   `drive` — what it pushes you to, as a compulsion does; `clear` — when it's
 *     done (the GM says so: it goes, with Inspiration).
 */
const EMOTIONS = {
  angry: {
    id: "angry", label: "Angry", img: `${TSL_ICONS}/emo-angry.svg`, color: "#e8553d",
    theme: "strength without sight",
    edge: ["skill:itm"],               edgeText: "Intimidation with advantage",
    flaw: ["skill:ins", "skill:prc"],  flawText: "Insight and Perception with disadvantage — you see only the one who angered you",
    edgeShort: "Intimidation", flawShort: "Insight, Perception",
    power: { label: "Fury", text: "one attack with advantage", fx: "attack" },
    opens: "pressure", opensWhy: "they bite at the bait",
    drive: "Outburst", clear: "Smash or break something — or insult the one who angered you.",
  },
  frightened: {
    id: "frightened", label: "Frightened", img: `${TSL_ICONS}/emo-frightened.svg`, color: "#9fb4c8",
    condition: "frightened",
    theme: "eyes without nerve",
    edge: ["skill:prc"],               edgeText: "Perception with advantage, and Disengage as a bonus action",
    flaw: ["save:wis"],                flawText: "Wisdom saves with disadvantage while what frightened you is in sight",
    flawSight: true,
    edgeShort: "Perception, Disengage", flawShort: "Wisdom saves",
    opens: "pressure", opensWhy: "threats land",
    drive: "Escape", clear: "Get away from what frightened you, somewhere safe — or give in to it.",
  },
  guilty: {
    id: "guilty", label: "Guilty", img: `${TSL_ICONS}/emo-guilty.svg`, color: "#c9a25b",
    theme: "sincerity without lies",
    edge: ["skill:ins"],               edgeText: "Insight with advantage — you hear others' pain",
    flaw: ["skill:dec"],               flawText: "Deception with disadvantage — the lie sticks in your throat",
    edgeShort: "Insight", flawShort: "Deception",
    power: { label: "Take the blow", text: "as a reaction, take a hit meant for an ally within 5 ft" },
    opens: "heart", opensWhy: "they want to make amends",
    drive: "Atonement", clear: "Do something real for the one you wronged: confess, repay, protect them.",
  },
  insecure: {
    id: "insecure", label: "Ashamed", img: `${TSL_ICONS}/emo-insecure.svg`, color: "#b58fd6",
    theme: "unseen without footing",
    edge: ["skill:ste"],               edgeText: "Stealth with advantage — you want to vanish, and you do",
    flaw: ["num:attack:-1", "num:save:-1"], flawText: "−1 to attack rolls and saving throws — you doubt your every move",
    edgeShort: "Stealth", flawShort: "attacks −1, saves −1",
    power: { label: "Vanish", text: "Hide as a bonus action" },
    opens: "heart", opensWhy: "they crave approval",
    comfort: true,
    drive: "Support", clear: "Someone close stands by you — in word or deed.",
  },
  hopeless: {
    id: "hopeless", label: "Grieving", img: `${TSL_ICONS}/emo-hopeless.svg`, color: "#7d8a99",
    theme: "fearlessness without strength",
    edge: ["immune:frightened"],       edgeText: "nothing can frighten you — the worst has happened; immune to the Frightened condition",
    flaw: ["init", "skill:per"],       flawText: "initiative and Persuasion with disadvantage — no strength left, no faith in your words",
    edgeShort: "can't be frightened", flawShort: "initiative, Persuasion",
    opens: "reason", opensWhy: "they'll take any way out",
    comfort: true,
    drive: "Mourning", clear: "Let someone comfort you — or honour what you lost.",
  },
};
const EMOTION_ORDER = ["angry", "frightened", "guilty", "insecure", "hopeless"];
for (const e of Object.values(EMOTIONS)) Object.defineProperty(e, "opensText", {
  get() { return _t("{approach} against them rolls with advantage — {why}", { approach: APPROACHES[this.opens].label, why: this.opensWhy }); },
});

/** A system condition's own part of an effect — its fixed id (so its HUD and panels know it), name, icon — and its rule as text: a5e's comes as a key, dnd5e's as a page of its rules. */
function tslConditionData(c) {
  const loc = (s) => globalThis.game?.i18n?.localize?.(s ?? "") ?? s ?? "";
  return {
    data: { ...(c._id ? { _id: c._id } : {}), name: loc(c.name), img: c.img, statuses: [c.id, ...(c.statuses ?? [])] },
    said: c.description ? loc(c.description) : c.reference ? `@Embed[${c.reference} inline]` : "",
  };
}

/** Creation data as an update: v14 keeps the changes in `system`, each with a `type` instead of a `mode`. */
function tslEffectUpdate({ changes, ...data }) {
  if (!globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON) return { ...data, changes };
  const TYPES = ["custom", "multiply", "add", "downgrade", "upgrade", "override"];
  return { ...data, system: { ...(data.system ?? {}), changes: (changes ?? []).map(({ mode, ...ch }) => ({ ...ch, type: TYPES[mode] })) } };
}

/** The skills an emotion's spec names (the talk rolls one of them). */
function tslSpecSkill(spec) { return spec.startsWith("skill:") ? spec.slice(6) : null; }

class TSLEmotions {

  /** The status it shows as: the system's own condition where there is one, else ours. */
  static statusId(id) { return tslCondition(EMOTIONS[id]?.condition)?.id ?? `tsl-emo-${id}`; }

  /** Which emotion an effect is: by our flag, by our status — or by the system's condition (a HUD toggle, a spell). */
  static idOf(fx) {
    const own = fx?.flags?.[EMOTION_SCOPE]?.emotion?.id;
    if (EMOTIONS[own]) return own;
    if (!fx || fx.disabled) return null;
    const st = [...(fx.statuses ?? [])];
    return EMOTION_ORDER.find(id => st.includes(`tsl-emo-${id}`) || (EMOTIONS[id].condition && st.includes(EMOTIONS[id].condition))) ?? null;
  }

  /** Someone else's effect — a spell's, an ability's: read, never taken off by the module itself. */
  static _foreign(fx) {
    const f = fx?.flags?.[EMOTION_SCOPE]?.emotion;
    return f ? !!f.foreign : ![...(fx?.statuses ?? [])].some(s => typeof s === "string" && s.startsWith("tsl-emo-"));
  }

  /**
   * Who carries their statuses: the one on the map. An unlinked token has its
   * own copy of the actor, and a status put on from its HUD (or by a spell)
   * lands on that copy alone — so with exactly one such token of theirs on this
   * map, that is who they are. Several (five guards), or none: the actor itself.
   */
  static _body(actor) {
    if (!actor || actor.isToken) return actor;
    const theirs = (globalThis.canvas?.tokens?.placeables ?? []).filter(t => t?.document?.actorLink === false && (t.document.actorId ?? actor.id) === actor.id && t.actor && t.actor !== actor && t.actor.id === actor.id);
    return theirs.length === 1 ? theirs[0].actor : actor;
  }

  /** Whose spell or ability an effect came from (an actor's id), when the system says so. */
  static _caster(fx) {
    const o = fx?.system?.origin;
    for (const u of [fx?.origin, o?.actor, o?.item, o?.activity, o?.effect, fx?.flags?.core?.originText]) {
      const m = typeof u === "string" ? u.match(/(?:^|\.)Actor\.([^.]+)/) : null;
      if (m) return m[1];
    }
    return null;
  }

  /** Nothing can make them feel it: the system says they're immune to that condition (Grief to Fear; a construct). */
  static immune(actor, id) { return TSLEmotions._immuneTo(actor, EMOTIONS[id]?.condition); }

  /** …to one of the system's conditions, by its id. */
  static _immuneTo(actor, sid) {
    const t = sid ? TSLEmotions._body(actor)?.system?.traits : null;
    return !!t && [...(t.conditionImmunities ?? t.ci?.value ?? [])].includes(sid);
  }

  /**
   * One spec as the system's own Active Effect changes, with `mode` +1
   * (advantage) or −1 (disadvantage) — ADD, so the system counts them as D&D
   * does: advantage and disadvantage on one roll cancel out. dnd5e 6 and a5e
   * keep a roll mode on each skill, save, attack type, initiative and death save.
   */
  static modeChanges(spec, mode) {
    const [kind, key] = String(spec).split(":");
    const add = (k, v = mode) => ({ key: k, mode: 2, value: v, priority: 20 });
    if (globalThis.game?.system?.id === "a5e") {
      const attacks = key === "melee" ? ["meleeWeaponAttack", "meleeSpellAttack"] : ["meleeWeaponAttack", "rangedWeaponAttack", "meleeSpellAttack", "rangedSpellAttack"];
      switch (kind) {
        case "skill":  return [add(`system.skills.${key}.rollMode`)];
        case "save":   return [add(`system.abilities.${key}.save.rollMode`)];
        case "attack": return attacks.map(t => add(`system.rolls.attack.${t}.outgoing.rollMode`));
        case "init":   return [add("system.attributes.initiative.rollMode")];
        case "death":  return [add("system.rolls.death.rollMode")];
        case "immune": return [add("system.traits.conditionImmunities", key)];
      }
      return [];
    }
    switch (kind) {
      case "skill":  return [add(`system.skills.${key}.roll.mode`)];
      case "save":   return [add(`system.abilities.${key}.save.roll.mode`)];
      case "attack": return key === "melee" ? ["mwak", "msak"].map(t => add(`system.rolls.attack.${t}.mode`)) : [add("system.rolls.attack.mode")];
      case "init":   return [add("system.attributes.init.roll.mode")];
      case "death":  return [add("system.attributes.death.roll.mode")];
      case "immune": return [add("system.traits.ci.value", key)];
    }
    return [];
  }

  /** Specs as changes: advantage (+1) or disadvantage (−1) — and `num:` specs as plain numbers (through the bond aura's writer). */
  static specChanges(specs, mode, label) {
    const tally = {};
    const out = [];
    for (const s of specs) {
      if (s.startsWith("num:")) { const [, k, v] = s.split(":"); tally[k] = (tally[k] ?? 0) + Number(v); }
      else out.push(...TSLEmotions.modeChanges(s, mode));
    }
    if (Object.keys(tally).length && typeof TSLBondAuras !== "undefined") out.push(...TSLBondAuras.changes(tally, label));
    return out;
  }

  /**
   * An emotion's strength and weakness as Active Effect changes. `sight`:
   * false leaves out a flaw that counts only while its cause is in sight (a
   * second effect carries it then — `partData`).
   */
  static sheetChanges(id, { sight = true } = {}) {
    const e = EMOTIONS[id];
    if (!e || !globalThis.game?.system) return [];
    try {
      const flaw = e.flawSight && !sight ? [] : e.flaw;
      return [...TSLEmotions.specChanges(e.edge, 1, e.label), ...TSLEmotions.specChanges(flaw, -1, e.label)];
    } catch { return []; }
  }

  /** Whose words caused it — a real other actor, so "in sight" means something (null, or themselves: no one to watch for). */
  static _source(by, on) { return by && by !== on ? by : null; }

  /** What it says, on the effect and in a tooltip. */
  static describe(id) {
    const e = EMOTIONS[id];
    const power = e.power ? `<br>${_t("Once per short rest:")} <b>${e.power.label}</b> — ${e.power.text}.` : "";
    const same = tslCondition(e.condition) ? `<br>${_t("This is the system's own condition — its rule counts too.")}` : "";
    return `<b>${e.theme}</b><br>${_t("Gives:")} ${e.edgeText}.<br>${_t("Takes:")} ${e.flawText}.${power}${same}<br>${_t("For others:")} ${e.opensText}.<br><i>${_t("Drives to:")} <b>${e.drive}</b> — ${e.clear} ${_t("Done, it goes. Or after a long rest, by itself.")}</i>`;
  }

  /**
   * Everything an emotion is, as Active Effect data (ours, and the Token HUD's
   * toggle: the same effect). `on` — the actor it goes on (a source other than
   * them makes Fear's flaw wait for sight); `used` — kept on a rewrite.
   */
  static effectData(id, { by = null, on = null, used = false } = {}) {
    const e = EMOTIONS[id];
    const sourced = !!TSLEmotions._source(by, on);
    // The system's own condition, where it is one: its part first, with ours after it.
    const c = tslCondition(e.condition);
    const own = c ? tslConditionData(c) : null;
    return {
      ...(own?.data ?? { name: e.label, statuses: [`tsl-emo-${id}`] }), img: own?.data.img ?? e.img, ...tslShowIcon(),
      description: [own?.said, TSLEmotions.describe(id)].filter(Boolean).join("<hr>"),
      changes: [...(c?.changes ?? []), ...TSLEmotions.sheetChanges(id, { sight: !sourced })],
      flags: { [EMOTION_SCOPE]: { emotion: { id, by, used: !!used, fx: EMOTION_FX_VERSION } } },
    };
  }

  /**
   * The system puts its own Frightened on someone — the Token HUD, a spell, an
   * ability, another module: the same status as ours, so it gets what ours has
   * (`preCreateActiveEffect`, on the client that makes it: no second write).
   * A bare toggle is ours from then on. A spell's own effect keeps its life:
   * `foreign`, with whoever cast it as the one they fear.
   */
  static adopt(fx) {
    if (fx?.parent?.documentName !== "Actor" || fx.flags?.[EMOTION_SCOPE] || fx.disabled || !fx.updateSource) return false;
    const id = TSLEmotions.idOf(fx);
    if (!id || !EMOTIONS[id].condition || TSLEmotions.of(fx.parent).some(e => e.id === id)) return false;
    const c = tslCondition(EMOTIONS[id].condition);
    const by = TSLEmotions._caster(fx);
    const bare = !by && [...(fx.statuses ?? [])].length === 1 && (!c?._id || fx.id === c._id);
    const mine = TSLEmotions.sheetChanges(id, { sight: !TSLEmotions._source(by, fx.parent.id) });
    const loc = (s) => globalThis.game?.i18n?.localize?.(s ?? "") ?? s ?? "";
    const patch = {
      description: [loc(fx.description), TSLEmotions.describe(id)].filter(Boolean).join("<hr>"),
      flags: { [EMOTION_SCOPE]: { emotion: { id, by, used: false, fx: EMOTION_FX_VERSION, ...(bare ? {} : { foreign: true }) } } },
    };
    // v14 keeps the changes in `system`, each with a `type` instead of a `mode`.
    if (globalThis.CONST?.ACTIVE_EFFECT_SHOW_ICON) {
      const TYPES = ["custom", "multiply", "add", "downgrade", "upgrade", "override"];
      const had = foundry.utils.deepClone(fx._source?.system?.changes ?? []);
      patch.system = { changes: [...had, ...mine.map(({ mode, ...ch }) => ({ ...ch, type: TYPES[mode] }))] };
    } else patch.changes = [...foundry.utils.deepClone(fx._source?.changes ?? []), ...mine];
    fx.updateSource(patch);
    return true;
  }

  /** The flaw that waits for sight, as its own silent effect — no status, nothing on the token. */
  static partData(id) {
    const e = EMOTIONS[id];
    return {
      name: _t("{emotion}: what frightened you is in sight", { emotion: e.label }), img: e.img, ...tslShowIcon(false),
      description: `${_t("Takes:")} ${e.flawText}.`,
      changes: TSLEmotions.specChanges(e.flaw, -1, e.label),
      flags: { [EMOTION_SCOPE]: { emotionPart: { id, fx: EMOTION_FX_VERSION } } },
    };
  }

  /**
   * The emotions on the Token HUD's status palette. A toggle there makes the
   * very effect the module makes: its sheet changes, its text, its flag. One
   * that is the system's own condition is there already — no second tile; ours
   * takes the system's icon, so it looks the same everywhere.
   */
  static registerStatuses() {
    if (!Array.isArray(CONFIG?.statusEffects)) return;
    for (const id of EMOTION_ORDER) {
      const own = tslCondition(EMOTIONS[id].condition);
      if (own) { if (own.img) EMOTIONS[id].img = own.img; continue; }
      const sid = TSLEmotions.statusId(id);
      const { statuses: _own, ...data } = TSLEmotions.effectData(id);
      const entry = { id: sid, ...data };
      const at = CONFIG.statusEffects.findIndex(s => s.id === sid);
      if (at >= 0) CONFIG.statusEffects[at] = entry; else CONFIG.statusEffects.push(entry);
    }
  }

  /**
   * Bring an actor's emotions up to date (the active GM, on load): ones made
   * before are written anew, with what they give, take and drive to now — one
   * at a time (of several, the newest stays), keeping who caused it and
   * whether its power is spent. The scars of 3.18–3.21 go, and any emotion the
   * module no longer has. Returns how many were rewritten or dropped.
   */
  static async sync(actor) {
    const old = [], fresh = [];
    const emos = (actor?.effects?.contents ?? [...(actor?.effects ?? [])]).filter(fx => EMOTIONS[fx.flags?.[EMOTION_SCOPE]?.emotion?.id] && !TSLEmotions._foreign(fx));
    const keep = emos.at(-1) ?? null;   // effects keep their creation order: the last one is the newest
    for (const fx of emos) {
      const f = fx.flags[EMOTION_SCOPE].emotion;
      if (fx !== keep) { old.push(fx.id); continue; }
      if (f.fx === EMOTION_FX_VERSION) continue;
      old.push(fx.id); fresh.push(TSLEmotions.effectData(f.id, { by: f.by ?? null, on: actor.id, used: !!f.used }));
      // The same condition toggled by hand beside it, from when they were two: one status now.
      const twin = fresh[0]._id;
      if (twin && twin !== fx.id && [...(actor.effects ?? [])].some(x => x.id === twin)) old.push(twin);
    }
    for (const fx of actor?.effects ?? []) {
      const f = fx.flags?.[EMOTION_SCOPE];
      if (f?.scar || (f?.emotion && !EMOTIONS[f.emotion.id]) || (f?.emotionPart && f.emotionPart.fx !== EMOTION_FX_VERSION)) old.push(fx.id);
    }
    if (!old.length) return 0;
    await actor.deleteEmbeddedDocuments("ActiveEffect", old);
    for (const data of fresh) await TSLEmotions._create(actor, data);
    return old.length;
  }

  /**
   * What they feel — [{ id, by, effectId, used, foreign }], from their
   * ActiveEffects: ours, a HUD toggle, or a spell's (`foreign`).
   */
  static of(actor) {
    const out = [];
    for (const fx of TSLEmotions._body(actor)?.effects ?? []) {
      const id = TSLEmotions.idOf(fx);
      if (!id) continue;
      const flag = fx.flags?.[EMOTION_SCOPE]?.emotion;
      const one = { id, by: flag?.by ?? null, effectId: fx.id, used: !!flag?.used, foreign: TSLEmotions._foreign(fx) };
      const at = out.findIndex(o => o.id === id);
      if (at < 0) out.push(one);
      else if (out[at].foreign && !one.foreign) out[at] = one;   // two of one kind: ours speaks for both
    }
    return out;
  }

  /** Put one on; the system's own condition keeps its fixed id. */
  static async _create(actor, data) {
    return actor.createEmbeddedDocuments("ActiveEffect", [data], data._id ? { keepId: true } : {});
  }

  /** Put one on the actor — and on their token's copy, when it was taken off there before and still hides it (`landed` says no). */
  static async _put(actor, data, landed) {
    await TSLEmotions._create(actor, data);
    const body = TSLEmotions._body(actor);
    if (body !== actor && !landed()) await TSLEmotions._create(body, data);
  }

  /**
   * Take these emotions off — from the actor, and from the copy their token
   * carries. `all: false` leaves a spell's own effect alone (what the module
   * does by itself: a new emotion, a long rest). Returns how many went.
   */
  static async _drop(actor, ids, { all = true, keep = null } = {}) {
    let n = 0;
    for (const holder of new Set([actor, TSLEmotions._body(actor)])) {
      const gone = [...new Set(ids.flatMap(id => TSLEmotions._effectIds(holder, id, { all })))].filter(id => id !== keep);
      if (gone.length) { await holder.deleteEmbeddedDocuments("ActiveEffect", gone); n += gone.length; }
    }
    return n;
  }

  /** Of the emotions a new one pushes out, the effect it can be written into: ours, on the actor itself, with no fixed id. */
  static _spare(actor, out) {
    for (const x of out) {
      const fx = EMOTIONS[x.id].condition ? null : TSLEmotions._fx(actor, x.effectId);
      if (fx?.flags?.[EMOTION_SCOPE]?.emotion) return fx.id;
    }
    return null;
  }

  /** One of their effects by id (a Collection in Foundry, a list elsewhere). */
  static _fx(actor, id) { return actor?.effects?.get?.(id) ?? [...(actor?.effects ?? [])].find(e => e.id === id) ?? null; }

  static has(actor, id) { return TSLEmotions.of(actor).some(e => e.id === id); }

  /** Every effect that IS this emotion — ours, a HUD toggle, or its silent part; two can exist if two rolls landed at once. */
  static _effectIds(actor, id, { all = true } = {}) {
    return (actor?.effects ?? []).filter(fx => fx.flags?.[EMOTION_SCOPE]?.emotionPart?.id === id
      || (TSLEmotions.idOf(fx) === id && (all || !TSLEmotions._foreign(fx)))).map(fx => fx.id);
  }

  /** Who may put one on someone: the GM, or that character's owner. */
  static canEdit(actor) { return !!actor && (game.user.isGM || !!actor.isOwner); }

  /**
   * Who may take this one off quietly: the GM — or a player, only one they put
   * on their own character themselves (an emotion the table gave them goes
   * through the GM: acted out, or calmed after a long rest).
   */
  static canDrop(actor, id) {
    if (!actor) return false;
    if (game.user.isGM) return true;
    return !!actor.isOwner && TSLEmotions.of(actor).find(e => e.id === id)?.by === actor.id;
  }

  /**
   * Make them feel it. One at a time: a new emotion pushes out the one they
   * carried (never a spell's own effect); the same one again stays as it is.
   * Someone immune to the system's condition can't feel it. Returns { id,
   * added, immune, replaced }.
   * GM client, or the actor's owner.
   */
  static async add(actor, id, { by = null } = {}) {
    const e = EMOTIONS[id];
    if (!actor || !e) return null;
    const feels = TSLEmotions.of(actor);
    if (feels.some(x => x.id === id)) return { id, added: false, replaced: null };
    if (TSLEmotions.immune(actor, id)) return { id, added: false, immune: true, replaced: null };
    const out = feels.filter(x => !x.foreign);
    const data = TSLEmotions.effectData(id, { by, on: actor.id });
    // Another one in its place: the same effect, rewritten — one change on the actor instead of two
    // (each one rebuilds every token of theirs on the map). Not where a system condition's fixed id is in it.
    const spare = data._id ? null : TSLEmotions._spare(actor, out);
    // …and any copy of this one left on the actor when it was taken off the token alone: its fixed id must be free.
    await TSLEmotions._drop(actor, [...out.map(x => x.id), id], { all: false, keep: spare });
    if (spare) {
      await actor.updateEmbeddedDocuments("ActiveEffect", [{ ...tslEffectUpdate(data), _id: spare }]);
      const body = TSLEmotions._body(actor);
      if (body !== actor && !TSLEmotions.has(actor, id)) await TSLEmotions._create(body, data);
    } else await TSLEmotions._put(actor, data, () => TSLEmotions.has(actor, id));
    return { id, added: true, replaced: out[0]?.id ?? null };
  }

  /** "{name} can't be frightened." — for a card, when an emotion doesn't take. */
  static immuneLine(actor) { return _t("{name} can't be frightened.", { name: foundry.utils.escapeHTML(actor?.name ?? "") }); }

  /** An emotion that landed, in full, for a card: what it gives and takes, and where it drives. */
  static landedLine(actor, id) {
    const esc = foundry.utils.escapeHTML, e = EMOTIONS[id];
    return _t("{img} {name} is <b>{emotion}</b> — {what} It drives to <b>{drive}</b>: {clear} Until that's done, or a long rest.", {
      img: `<img class="tsl-emo-ico" src="${e.img}" alt="">`, name: esc(actor.name), emotion: e.label, what: esc(TSLEmotions.effectLine(id)),
      drive: esc(e.drive), clear: esc(e.clear) });
  }

  /** What it does, in one line for a card: "{theme}: {edge}; {flaw}." */
  static effectLine(id) {
    const e = EMOTIONS[id];
    return e ? `${e.theme}: ${e.edgeText}; ${e.flawText}.` : "";
  }

  /** What it drives you to, and when it's done: "Outburst — smash or break something…". */
  static driveLine(id) {
    const e = EMOTIONS[id];
    return e ? `${e.drive} — ${e.clear}` : "";
  }

  /**
   * Let it go. `how` — "act" (acted out in the scene: the GM's word) or a
   * friend's actor id (their comfort). Acting it out is the point of carrying
   * one: a character who does what the emotion pushes them to — lash out, run,
   * make amends — takes D&D's Inspiration, as the game rewards playing a
   * flaw. A friend's comfort lets it go with no reward — unless comfort is
   * what it drove to (Shame, Grief): then it IS done. Posts one line.
   * `{ inspired }` says whether it gave one. The GM's client.
   */
  static async clear(actor, id, how = "act") {
    if (!(await TSLEmotions._drop(actor, [id]))) return false;
    const esc = foundry.utils.escapeHTML;
    const friend = how !== "act" ? game.actors.get(how) : null;
    const done = !friend || EMOTIONS[id].comfort;
    const inspired = done && SocialArchetypeManager.isPC(actor) && typeof TSLAbilities !== "undefined"
      ? await TSLAbilities.inspire(actor) : "";
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="tsl-x-card tsl-x--success tsl-x-card--slim">
        <div class="tsl-x-head"><img class="tsl-emo-ico" src="${EMOTIONS[id].img}" alt=""><span class="tsl-x-title">${_t("{who} lets go of {emotion}", { who: esc(actor.name), emotion: esc(EMOTIONS[id].label) })}</span></div>
        <div class="tsl-x-who">${friend ? _t("{friend} comforts them.", { friend: esc(friend.name) }) : esc(EMOTIONS[id].clear)}${inspired ? ` <b>${inspired}</b>` : ""}</div>
      </div>`,
    });
    return { inspired: !!inspired };
  }

  /** Take it off without a word — a correction (no chat line). */
  static async unset(actor, id) {
    return (await TSLEmotions._drop(actor, [id])) > 0;
  }

  /**
   * A long rest: whatever they carry, not acted out, calms down by itself —
   * no reward (a spell's own effect ends when the spell does). One slim line.
   * The client that took the rest.
   */
  static async restCalm(actor) {
    const feels = TSLEmotions.of(actor).filter(e => !e.foreign);
    if (!feels.length) return 0;
    await TSLEmotions._drop(actor, feels.map(e => e.id), { all: false });
    const esc = foundry.utils.escapeHTML;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="tsl-x-card tsl-x-card--slim">
        <div class="tsl-x-head"><i class="fas fa-bed"></i><span class="tsl-x-title">${_t("{who}: {emotion} calms down after the rest", { who: esc(actor.name), emotion: esc(feels.map(e => EMOTIONS[e.id].label).join(", ")) })}</span></div>
        <div class="tsl-x-who">${_t("Not acted out — so no Inspiration.")}</div>
      </div>`,
    });
    return feels.length;
  }

  /** Any rest, short or long: an emotion's power is ready again. The client that took the rest. */
  static async restReady(actor) {
    const ups = TSLEmotions.of(actor).filter(e => e.used && TSLEmotions._fx(actor, e.effectId)?.flags?.[EMOTION_SCOPE]?.emotion)
      .map(e => ({ _id: e.effectId, [`flags.${EMOTION_SCOPE}.emotion.used`]: false }));
    if (ups.length) await actor.updateEmbeddedDocuments("ActiveEffect", ups);
    return ups.length;
  }

  /**
   * Use the emotion's power — once per short rest (the character's owner, or
   * the GM). Anger's goes on the sheet: advantage on the next attack roll,
   * gone once it's rolled. The others the table plays: a card says what it is.
   */
  static async usePower(actor, id) {
    const e = EMOTIONS[id];
    const f = TSLEmotions.of(actor).find(x => x.id === id);
    if (!e?.power || !f || f.used || !TSLEmotions.canEdit(actor)) return false;
    const fx = TSLEmotions._fx(actor, f.effectId);
    if (fx?.flags?.[EMOTION_SCOPE]?.emotion) await actor.updateEmbeddedDocuments("ActiveEffect", [{ _id: fx.id, [`flags.${EMOTION_SCOPE}.emotion.used`]: true }]);
    else if (fx) {   // a HUD toggle: made ours, spent
      await actor.deleteEmbeddedDocuments("ActiveEffect", [fx.id]);
      await actor.createEmbeddedDocuments("ActiveEffect", [TSLEmotions.effectData(id, { on: actor.id, used: true })]);
    }
    if (e.power.fx === "attack" && typeof TSLBondMoments !== "undefined")
      await TSLBondMoments.apply(actor, { name: e.power.label, gifts: { attack: true } });
    const esc = foundry.utils.escapeHTML;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="tsl-x-card tsl-x--success tsl-x-card--slim">
        <div class="tsl-x-head"><img class="tsl-emo-ico" src="${e.img}" alt=""><span class="tsl-x-title">${_t("{who}: {power}", { who: esc(actor.name), power: esc(e.power.label) })}</span></div>
        <div class="tsl-x-who">${_t("{emotion} — {text}.", { emotion: esc(e.label), text: esc(e.power.text) })} ${_t("Ready again after a short rest.")}</div>
      </div>`,
    });
    return true;
  }

  /**
   * A player says their character acted it out: a card the GM confirms (the
   * player can't shed an emotion on their own — the user, 2026-11-19: «Інакше
   * вони будуть кидати аби що щоб позбавитися емоції»). The player's client.
   */
  static async requestLetGo(actor, id) {
    const e = EMOTIONS[id];
    if (!actor || !e || !TSLEmotions.has(actor, id)) return false;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: TSLEmotions._letGoCardHTML(actor, id, null),
      flags: { [EMOTION_SCOPE]: { letGo: { actorId: actor.id, emotion: id, done: null } } },
    });
    return true;
  }

  /** The request card: what acting it out looks like, and the GM's two buttons (or what the GM said). */
  static _letGoCardHTML(actor, id, done) {
    const esc = foundry.utils.escapeHTML;
    const e = EMOTIONS[id];
    const tail = done === "yes" ? `<div class="tsl-tell-done"><i class="fas fa-check"></i> ${_t("The GM agrees: acted out.")}</div>`
      : done === "no" ? `<div class="tsl-tell-done">${_t("The GM says: not yet.")}</div>`
      : `<div class="tsl-letgo-btns"><button type="button" class="tsl-tell-btn" data-tsl-letgo="yes"><i class="fas fa-check"></i> ${_t("Acted out — Inspiration")}</button>
         <button type="button" class="tsl-tell-btn" data-tsl-letgo="no">${_t("Not yet")}</button></div>`;
    return `<div class="tsl-x-card tsl-x-card--slim">
      <div class="tsl-x-head"><img class="tsl-emo-ico" src="${e.img}" alt=""><span class="tsl-x-title">${_t("{who} acts out {emotion}", { who: esc(actor.name), emotion: esc(e.label) })}</span></div>
      <div class="tsl-x-who"><b>${esc(e.drive)}</b> — ${esc(e.clear)} ${_t("Did they? The GM says.")}</div>
      ${tail}
    </div>`;
  }

  /** The request card's buttons — the GM's alone. */
  static bindLetGoCard(message, html) {
    const f = message?.getFlag?.(EMOTION_SCOPE, "letGo");
    const root = typeof HTMLElement !== "undefined" && html instanceof HTMLElement ? html : (html?.[0] ?? html);
    if (!f || !root?.querySelectorAll) return;
    const actor = game.actors.get(f.actorId);
    root.querySelectorAll("[data-tsl-letgo]").forEach(btn => {
      if (!game.user.isGM || !actor || f.done) { btn.remove(); return; }
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        root.querySelectorAll("[data-tsl-letgo]").forEach(b => { b.disabled = true; });
        const yes = btn.dataset.tslLetgo === "yes";
        if (yes) await TSLEmotions.clear(actor, f.emotion, "act");
        await message.update({ content: TSLEmotions._letGoCardHTML(actor, f.emotion, yes ? "yes" : "no"), [`flags.${EMOTION_SCOPE}.letGo.done`]: yes ? "yes" : "no" });
      });
    });
  }

  /**
   * The talk itself landed: the GM marks what it left on someone — an NPC, or
   * a character their words hit. No roll. Marking what they already feel takes
   * it back (a correction). One chat line when it lands, so
   * the table sees what it gives, takes and opens. `by`: whose words left it
   * (a player marking their own character: that character — theirs to undo).
   * Returns "added" | "removed" | null.
   */
  static async mark(actor, id, { by = null, title = null } = {}) {
    const e = EMOTIONS[id];
    if (!TSLEmotions.canEdit(actor) || !e) return null;
    if (TSLEmotions.has(actor, id)) {
      if (!TSLEmotions.canDrop(actor, id)) return null;
      await TSLEmotions.unset(actor, id);
      return "removed";
    }
    const r = await TSLEmotions.add(actor, id, { by });
    if (r?.immune) { ui.notifications?.warn?.(TSLEmotions.immuneLine(actor)); return null; }
    const esc = foundry.utils.escapeHTML;
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="tsl-x-card tsl-x--success tsl-x-card--slim">
        <div class="tsl-x-head"><i class="fas fa-comments"></i><span class="tsl-x-title">${title ? esc(title) : _t("The words landed")}</span></div>
        <div class="tsl-x-who">${_t("{img} {who} is <b>{emotion}</b> — {what}", { img: `<img class="tsl-emo-ico" src="${e.img}" alt="">`,
          who: esc(actor.name), emotion: esc(e.label), what: esc(TSLEmotions.effectLine(id)) })}${SocialArchetypeManager.isPC(actor) ? "" : ` ${esc(e.opensText)}.`}</div>
      </div>`,
    });
    return "added";
  }

  /**
   * What the speaker's own emotion does to the skill a talk rolls:
   * { adv: [labels], dis: [labels] } — the same advantage and disadvantage the
   * sheet carries (the module counts it itself where it rolls its own d20).
   */
  static skillMode(actor, skill) {
    const out = { adv: [], dis: [] };
    if (!actor || !skill) return out;
    for (const e of TSLEmotions.of(actor)) {
      const d = EMOTIONS[e.id];
      if (d.edge.some(s => tslSpecSkill(s) === skill)) out.adv.push(d.label);
      if (d.flaw.some(s => tslSpecSkill(s) === skill)) out.dis.push(d.label);
    }
    return out;
  }

  /**
   * The emotion on `tgt` that opens this way of talking for `src` (its id), or
   * null: that way rolls with advantage while they carry it — and against
   * their wall it cancels out, a normal roll (TSLTalk.relationFor). Fear lets
   * a threat through, guilt a plea, grief an argument — whoever talks.
   */
  static opening(src, tgt, approach) {
    if (!approach || !tgt) return null;
    for (const e of TSLEmotions.of(tgt)) {
      if (EMOTIONS[e.id]?.opens !== approach) continue;
      return e.id;
    }
    return TSLEmotions.charmed(tgt, src) ? "charmed" : null;
  }

  /**
   * Charmed — the system's own condition: D&D gives whoever charmed them
   * advantage on every check to deal with them, so every way of talking opens.
   * Cast by someone the system names: theirs alone. Put on by hand, it has no
   * name on it: whoever talks to them. `src` null: is anyone's charm on them.
   */
  static charmed(tgt, src = null) { return TSLEmotions.charms(tgt).some(c => !c.by || !src || c.by === src.id); }

  /** Every Charmed on them — [{ by, ours }]: who did it (null — put on by hand), and whether a Seduce of ours left it. */
  static charms(actor) {
    return [...(TSLEmotions._body(actor)?.effects ?? [])].filter(TSLEmotions._isCharm).map(fx => {
      const ours = fx.flags?.[EMOTION_SCOPE]?.charm;
      return { by: ours?.by ?? TSLEmotions._caster(fx), ours: !!ours };
    });
  }
  static _isCharm(fx) { return !fx.disabled && [...(fx.statuses ?? [])].includes("charmed"); }

  /**
   * A Seduce that worked: they're Charmed by `src` — the system's own
   * condition, with whose charm it is. The last one who charmed them that way
   * holds it; a spell's, or one the GM put on by hand, is left as it is. It
   * ends when the GM says so (`uncharm`, or the system's own HUD): the
   * charmer or a friend harmed them. Returns { added, immune }, or null.
   * GM client.
   */
  static async charm(actor, src) {
    const c = tslCondition("charmed");
    if (!c || !actor || !src) return null;
    if (TSLEmotions._immuneTo(actor, "charmed")) return { added: false, immune: true };
    const on = TSLEmotions.charms(actor);
    if (on.some(x => !x.by || x.by === src.id)) return { added: false };
    await TSLEmotions.uncharm(actor, { all: false });
    const { data, said } = tslConditionData(c);
    await TSLEmotions._put(actor, {
      ...data, ...tslShowIcon(), changes: [...(c.changes ?? [])],
      description: [said, TSLEmotions.charmText(src.name)].filter(Boolean).join("<hr>"),
      flags: { [EMOTION_SCOPE]: { charm: { by: src.id } } },
    }, () => TSLEmotions.charms(actor).some(x => x.by === src.id));
    return { added: true };
  }

  /** Take Charmed off, wherever they carry it. `all: false` — only what a Seduce of ours left. */
  static async uncharm(actor, { all = true } = {}) {
    let n = 0;
    for (const holder of new Set([actor, TSLEmotions._body(actor)])) {
      const gone = [...(holder?.effects ?? [])].filter(fx => TSLEmotions._isCharm(fx) && (all || fx.flags?.[EMOTION_SCOPE]?.charm)).map(fx => fx.id);
      if (gone.length) { await holder.deleteEmbeddedDocuments("ActiveEffect", gone); n += gone.length; }
    }
    return n;
  }

  /** What our Charmed says, on the effect and in a tooltip. */
  static charmText(name) {
    return _t("Whoever charmed them ({name}) talks to them with advantage, whatever the way — and they won't turn on that one. It ends when {name} or a friend harms them: the GM takes it off.", { name: foundry.utils.escapeHTML(name ?? "") });
  }

  /** What opens a way, by name: an emotion — or the system's Charmed (on `tgt`: with who charmed them). */
  static openerLabel(id, tgt = null) {
    if (EMOTIONS[id]) return EMOTIONS[id].label;
    if (id !== "charmed") return "";
    const who = tgt ? TSLEmotions.charms(tgt).map(c => game.actors.get(c.by)?.name).filter(Boolean) : [];
    return _t("Charmed") + (who.length ? ` (${who.join(", ")})` : "");
  }

  /**
   * Fear's flaw while its cause is in sight (the active GM, from the bond
   * refresh pass): whoever is frightened by someone with a token on this map
   * — both of them on it, neither hidden — carries the silent part; anyone
   * else doesn't. `tokens`: the tokens on this map nobody hid.
   */
  static async refreshSight(tokens) {
    const here = new Set(tokens.map(t => t.actor?.id).filter(Boolean));
    for (const a of game.actors?.contents ?? [...(game.actors ?? [])]) {
      const parts = (a.effects?.contents ?? [...(a.effects ?? [])]).filter(fx => fx.flags?.[EMOTION_SCOPE]?.emotionPart);
      if (!parts.length && !here.has(a.id)) continue;   // not on this map, and nothing to take off
      const f = TSLEmotions.of(a).find(e => EMOTIONS[e.id].flawSight && TSLEmotions._source(e.by, a.id));
      const want = f && here.has(a.id) && here.has(f.by) ? f.id : null;
      if (!want && !parts.length) continue;
      const keep = want ? parts.find(fx => fx.flags[EMOTION_SCOPE].emotionPart.id === want) : null;
      const drop = parts.filter(fx => fx !== keep).map(fx => fx.id);
      try {
        if (drop.length) await TSLBondAuras._drop(a, drop);
        if (want && !keep) await a.createEmbeddedDocuments("ActiveEffect", [TSLEmotions.partData(want)]);
      } catch (err) { console.error(`TSL | Fear in sight failed on ${a.name}:`, err); }
    }
  }
}
