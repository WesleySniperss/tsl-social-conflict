/**
 * tools/harness.js — stubbed-Foundry smoke test for tsl-social-conflict (v3).
 *
 * Runs OUTSIDE Foundry: stubs the globals the scripts touch, concatenates the
 * manifest's classic scripts into ONE `new Function` scope (they share a lexical
 * env exactly like <script> tags), then drives the real logic and prints
 * ok/FAIL lines. Ends with "DONE — pipeline clean" on success.
 *
 * Run:  node tools/harness.js
 * It only needs Node built-ins. Not in module.json — never loads in Foundry.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "module.json"), "utf8"));

// ── Foundry stubs ────────────────────────────────────────────────────────────
const settingsMap = new Map([
  ["tsl-social-conflict.systemRollDialog", false],
  ["tsl-social-conflict.socialDcBonus", 0],
  ["tsl-social-conflict.dataVersion", 0],
]);
globalThis.__settings = settingsMap;

const getProperty = (obj, key) => key.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const setProperty = (obj, key, val) => {
  const parts = key.split("."); let o = obj;
  while (parts.length > 1) { const k = parts.shift(); o = (o[k] ??= {}); }
  o[parts[0]] = val; return true;
};
const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
// Foundry's mergeObject merges deeply by default — so must the stub.
const mergeObject = (a, b) => {
  const out = JSON.parse(JSON.stringify(a ?? {}));
  for (const [k, v] of Object.entries(b ?? {})) out[k] = isObj(v) && isObj(out[k]) ? mergeObject(out[k], v) : v;
  return out;
};
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

globalThis.foundry = {
  utils: {
    mergeObject, deepClone: clone, duplicate: clone,
    getProperty, setProperty, hasProperty: (o, k) => getProperty(o, k) !== undefined,
    isEmpty: (o) => !o || Object.keys(o).length === 0,
    randomID: () => "id" + Math.random().toString(36).slice(2, 10),
    escapeHTML: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    debounce: (fn) => fn,
  },
  appv1: { api: {} },
};

// jQuery-ish shim: our apps do `$(html)` in _renderInner and `html[0]` elsewhere.
globalThis.$ = (x) => (typeof x === "string" ? [{ innerHTML: x, querySelector: () => null, querySelectorAll: () => [] }] : x);

class StubApplication {
  constructor(options = {}) { this.options = options; this.element = null; this.rendered = false; }
  static get defaultOptions() { return {}; }
  async render() { this.rendered = true; return this; }
  activateListeners() {}
  async minimize() {}
  async maximize() {}
  async close() { this.rendered = false; }
}
globalThis.Application = StubApplication;

globalThis.Roll = class Roll {
  constructor(formula) {
    this.formula = formula;
    if (!/^\s*\d+d\d+(k[hl]1)?\s*(\+\s*-?\d+)?\s*$/.test(formula)) throw new Error(`Roll stub: bad formula "${formula}"`);
  }
  async evaluate() {
    const m = this.formula.match(/(\d+)d(\d+)(k[hl]1)?(?:\s*\+\s*(-?\d+))?/);
    const [, n, faces, keep, mod] = m;
    // `globalThis.__forceDice = [..]` feeds exact faces (consumed in order).
    const face = () => (globalThis.__forceDice?.length ? globalThis.__forceDice.shift() : 1 + Math.floor(Math.random() * +faces));
    const results = Array.from({ length: +n }, () => ({ result: face() }));
    let kept = results.map((r) => r.result);
    if (keep === "kh1") kept = [Math.max(...kept)];
    if (keep === "kl1") kept = [Math.min(...kept)];
    this.dice = [{ results }];
    this.total = kept.reduce((s, v) => s + v, 0) + +(mod ?? 0);
    return this;
  }
  toJSON() { return { formula: this.formula, total: this.total, dice: this.dice }; }
  static fromData(d) { const r = Object.create(Roll.prototype); return Object.assign(r, d); }
};

let CARD_SUSPECT = 0;
globalThis.__cards = [];
const suspect = (c) => { if (typeof c === "string" && /undefined|NaN|\[object Object\]/.test(c)) { CARD_SUSPECT++; console.log("CARD SUSPECT:", c.slice(0, 300)); } };
globalThis.ChatMessage = {
  create: async (data) => {
    suspect(data.content);
    const msg = { content: data.content, whisper: data.whisper, rolls: data.rolls, flags: data.flags ?? {}, getFlag: (sc, k) => msg.flags?.[sc]?.[k],
      update: async (p) => { if ("content" in p) { suspect(p.content); msg.content = p.content; } return msg; } };
    globalThis.__cards.push(msg);
    return msg;
  },
  getSpeaker: ({ actor } = {}) => (actor ? { actor: actor.id, alias: actor.name } : {}),
};

// Dialog stub: auto-press a chosen button (default: the `default`), or a queue
// of picks `__dialogQueue` consumed one per dialog. Radio forms read
// `__formPick = { <input name>: value }`.
globalThis.__dialogPick = null;
globalThis.__dialogQueue = [];
globalThis.__formPick = null;
globalThis.__dialogCount = 0;
globalThis.__dialogs = [];
globalThis.Dialog = class Dialog {
  constructor(cfg, opts) { this.cfg = cfg; this.opts = opts; }
  render() {
    const cfg = this.cfg;
    globalThis.__dialogCount++;
    globalThis.__dialogs.push(cfg);
    const fakeRoot = {
      querySelectorAll: () => [],
      querySelector: (sel) => {
        const m = String(sel).match(/input\[name="?([\w-]+)"?\]:checked/);
        const v = m ? globalThis.__formPick?.[m[1]] : undefined;
        return v != null ? { value: v } : null;
      },
    };
    const keys = Object.keys(cfg.buttons ?? {});
    const queued = globalThis.__dialogQueue.length ? globalThis.__dialogQueue.shift() : null;
    const want = queued ?? globalThis.__dialogPick;
    const key = (want && keys.includes(want)) ? want : (cfg.default ?? keys[0]);
    const cb = cfg.buttons?.[key]?.callback;
    if (cb) cb([fakeRoot]); else cfg.close?.();
    return this;
  }
};

globalThis.HTMLElement = class HTMLElement {};
globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
globalThis.canvas = { tokens: { placeables: [], get: () => null }, stage: {}, app: {}, grid: {}, dimensions: {}, scene: { id: "scene1" } };

const onceHooks = {};
const hookFns = {};
let hookSeq = 0;
globalThis.Hooks = {
  on: (n, fn) => { (hookFns[n] ??= new Map()).set(++hookSeq, fn); return hookSeq; },
  once: (n, fn) => { (onceHooks[n] ??= []).push(fn); return 1; },
  off: (n, id) => { hookFns[n]?.delete(id); },
  callAll: (n, ...a) => { for (const fn of [...(hookFns[n]?.values() ?? [])]) fn(...a); return true; },
  call: () => true,
  _fire: (n, ...a) => { for (const fn of onceHooks[n] ?? []) try { fn(...a); } catch (e) {} },
};
globalThis.CONFIG = { statusEffects: [], A5E: { ROLL_MODE: { NORMAL: 0, ADVANTAGE: 1, DISADVANTAGE: -1 } } };
globalThis.CONST = { ACTIVE_EFFECT_MODES: { CUSTOM: 0, MULTIPLY: 1, ADD: 2, DOWNGRADE: 3, UPGRADE: 4, OVERRIDE: 5 }, ACTIVE_EFFECT_SHOW_ICON: { NEVER: 0, CONDITIONAL: 1, ALWAYS: 2 } };   // as on v14

// ── Actor factory (dnd5e/a5e-ish) ────────────────────────────────────────────
const actorStore = {};
globalThis.__fxSeq = 0;
function makeActor(id, { cha = 0, wis = 0, con = 0, int = 0 } = {}, { npc = false, prof = 2, skills = {} } = {}) {
  const flags = {};
  const effects = [];
  const a = {
    id, name: id, img: "", type: npc ? "npc" : "character", isOwner: true, hasPlayerOwner: !npc,
    system: { abilities: { cha: { mod: cha }, wis: { mod: wis }, con: { mod: con }, int: { mod: int } },
      attributes: { prof }, skills: clone(skills) },
    effects, flags, token: null,
    testUserPermission: () => true,
    getFlag: (scope, key) => getProperty(flags, `${scope}.${key}`),
    // Foundry stores a copy — so does the stub (a forgotten save shows up).
    setFlag: async (scope, key, val) => { setProperty(flags, `${scope}.${key}`, clone(val)); return a; },
    unsetFlag: async (scope, key) => { const s = flags[scope]; if (s) delete s[key]; return a; },
    update: async (patch) => { for (const [k, v] of Object.entries(patch)) setProperty(a, k, v); return a; },
    createEmbeddedDocuments: async (_t, arr, opts = {}) => {
      for (const e of arr) {
        // As the server does: a kept id must be free.
        if (opts.keepId && e._id) { if (effects.some((x) => x.id === e._id)) throw new Error(`stub: effect ${e._id} already exists`); e.id = e._id; }
        e.id ??= "fx" + (++globalThis.__fxSeq);
        e.statuses = new Set(e.statuses ?? []);
        effects.push(e);
      }
      return arr;
    },
    deleteEmbeddedDocuments: async (_t, ids) => { for (const i of ids) { const idx = effects.findIndex((e) => e.id === i); if (idx >= 0) effects.splice(idx, 1); } },
    updateEmbeddedDocuments: async (_t, arr) => {
      for (const u of arr) {
        const e = effects.find((x) => x.id === u._id);
        if (!e) continue;
        const { _id, ...rest } = clone(u);
        // Foundry expands "a.b.c" keys into nested data — so does the stub.
        for (const [k, v] of Object.entries(rest)) { if (k.includes(".")) setProperty(e, k, v); else e[k] = v; }
        if (rest.statuses) e.statuses = new Set(rest.statuses);
      }
      return arr;
    },
  };
  actorStore[id] = a;
  return a;
}

globalThis.game = {
  system: { id: "a5e" },
  user: { id: "gm1", isGM: true, name: "GM" },
  users: { activeGM: { isSelf: true, id: "gm1" }, filter: () => [], find: () => null, get: () => ({ name: "?" }) },
  actors: {
    get: (id) => actorStore[id],
    get contents() { return Object.values(actorStore); },
    [Symbol.iterator]: function* () { for (const k of Object.keys(actorStore)) yield actorStore[k]; },
  },
  settings: { get: (s, k) => settingsMap.get(`${s}.${k}`), set: async (s, k, v) => settingsMap.set(`${s}.${k}`, v), register: () => {} },
  socket: { on: () => {}, emit: () => {} },
  i18n: { localize: (s) => s },
  modules: { get: () => undefined },
  scenes: Object.assign([], { active: { id: "scene1" } }),
};

// ── Load: concatenate manifest scripts into one scope ────────────────────────
const combined = manifest.scripts.map((rel) => fs.readFileSync(path.join(ROOT, rel), "utf8")).join("\n;\n");
const EXPORTS = ["SocialArchetypeManager", "TSLTalk", "TSLStringStore", "TSLBondStore", "SocialFencingApp",
  "SocialFencingDialog", "TSLGMActions", "TSLSocket", "TSLSceneVisualizer", "TSLHudButton",
  "SOCIAL_ARCHETYPES", "SOCIAL_TRIADS", "APPROACHES", "APPROACH_ORDER", "ASK_SIZES", "ASK_ORDER",
  "TECHNIQUES", "TECH_JOBS", "JOB_ORDER", "LEVER_BONUS",
  "TSLEmotions", "EMOTIONS", "EMOTION_ORDER",
  "READ_QUESTIONS", "READ_ORDER", "ARCHETYPE_TELLS", "ARCHETYPE_REACTIONS", "BOND_TYPES", "PROFILE_POINTS",
  "SKILL_LABELS", "STRING_CAP", "migrateToV3", "TSL_I18N", "TSLi18n", "TSL_UK", "TALK_GRADES", "JOB_GRADES",
  "TSLAbilities", "TRIAD_MOVES", "NPC_ABILITIES", "TSLBondAuras", "TSLBondNear", "TSLBondMoments", "TSLBondPowers", "BOND_ABILITIES", "BOND_SIGNATURES", "tidyStringsAndLeanings", "READ_WAYS", "tslSystemStatus",
  "READ_HINTS", "DOSSIER_TABLES", "DOSSIER_ORDER", "KNOWN_FACTS", "PERSONAL_FACTS", "TRUTH_HINTS", "READ_MOMENT", "READ_HINTED", "WARY_DC", "EMOTION_FX_VERSION", "TSL_ICONS", "_t"];
let api;
try {
  api = new Function(combined + "\nreturn { " + EXPORTS.map((e) => `${e}: typeof ${e} !== "undefined" ? ${e} : undefined`).join(", ") + " };")();
} catch (e) {
  console.log("PARSE/LOAD FAIL:", e.stack);
  process.exit(1);
}
console.log("All scripts loaded.");

// Reusable by tools/preview.js (require() skips the test run).
module.exports = { api, makeActor, actorStore, settingsMap };

if (require.main === module) (async () => {
  const R = api;
  let pass = true;
  const ok = (name, cond) => { console.log(`${cond ? "ok  " : "FAIL"} ${name}`); if (!cond) pass = false; };

  { // A class with two methods of one name: the second silently wins (a helper of 3.27 was shadowed so for a day).
    const twice = manifest.scripts.flatMap((rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").split(/^(?=class )/m).slice(1).flatMap((cls) => {
      const names = [...cls.matchAll(/^  ((?:static )?)(?:async )?(?:(?:get|set) )?([A-Za-z_$][\w$]*)\s*\([^\n]*\{\s*(?:\/\/.*|.*\})?$/gm)].filter((m) => !/^  (?:static )?(?:get|set) /.test(m[0]) && !["if", "for", "while", "switch", "catch"].includes(m[2])).map((m) => m[1] + m[2]);
      return names.filter((n, i) => names.indexOf(n) !== i).map((n) => `${rel}: ${cls.match(/^class (\w+)/)[1]}.${n}`); }));
    ok(`no class has two methods of the same name${twice.length ? ` — ${twice.join(", ")}` : ""}`, !twice.length);
  }
  const T = R.TSLTalk, SAM = R.SocialArchetypeManager, BS = R.TSLBondStore, SS = R.TSLStringStore;
  const SCOPE = "tsl-social-conflict";
  // A face: Persuasion +7, Deception +6, Insight +4 …
  const face = { per: { total: 7, proficient: 1 }, dec: { total: 6, proficient: 1 }, itm: { total: 3 }, prf: { total: 4 },
    ins: { total: 4, proficient: 1 }, inv: { total: 2 }, his: { total: 1 }, ath: { total: 0 } };
  const npcSkills = { per: { total: 5 }, dec: { total: 4 }, itm: { total: 6 }, prf: { total: 2 }, ins: { total: 4 } };
  const pc  = (id, abil = { cha: 3, wis: 1, int: 1 }) => makeActor(id, abil, { skills: face, prof: 3 });
  const npc = (id, arch, abil = { cha: 2, wis: 2, int: 1 }) => {          // base DC 14
    const a = makeActor(id, abil, { npc: true, prof: 2, skills: npcSkills });
    if (arch) a.flags[SCOPE] = { socialFencing: { archetypeId: arch } };
    return a;
  };
  // Roll with fixed dice (the first d20, then the nature die if any); queue dialog picks.
  const roll = async (src, tgt, opts, dice, picks = []) => {
    globalThis.__forceDice = [...dice];
    globalThis.__dialogQueue = [...picks];
    const p = await T.roll(src, tgt, opts);
    globalThis.__forceDice = null;
    globalThis.__dialogQueue = [];
    return p;
  };
  const lastCard = () => globalThis.__cards[globalThis.__cards.length - 1]?.content ?? "";
  const bond = (a, b) => { const x = BS.find(a, b); return x ? `${x.type}${x.attitude}` : "none"; };

  // ═══ Data ═══════════════════════════════════════════════════════════════════
  {
    const A = R.SOCIAL_ARCHETYPES;
    ok(`nine natures, each with a key ≠ wall, a price, how they hit back, what they crave and dread`,
      A.length === 9 && A.every((a) => R.APPROACHES[a.key] && R.APPROACHES[a.wall] && a.key !== a.wall && a.keyText && a.wallText
        && a.press && a.price?.text && typeof a.price.string === "boolean" && a.craves && a.dreads && a.never && !("pressed" in a)));
    ok(`inside each triad all three key/wall pairs differ (the triad alone never tells you)`,
      Object.keys(R.SOCIAL_TRIADS).every((t) => new Set(A.filter((a) => a.triad === t).map((a) => `${a.key}|${a.wall}`)).size === 3));
    ok(`no approach is safe blind: each is the wall of exactly three natures`,
      R.APPROACH_ORDER.every((ap) => A.filter((a) => a.wall === ap).length === 3));
    ok(`prices differ: ${A.filter((a) => a.price.string).length} of 9 hand them a String on you`, new Set(A.map((a) => a.price.text)).size === 9 && A.filter((a) => a.price.string).length === 4);
    const tells = Object.values(R.ARCHETYPE_TELLS), reacts = Object.values(R.ARCHETYPE_REACTIONS);
    ok(`the pools came over intact: 9 × 40 tells, 9 × 20 reactions`,
      tells.length === 9 && tells.every((p) => p.length === 40) && reacts.length === 9 && reacts.every((p) => p.length === 20));
    const labels = A.map((a) => a.label.toLowerCase());
    const leak = [...tells.flat(), ...reacts.flat()].find((l) => labels.some((x) => l.toLowerCase().includes(x)));
    ok(`every pool line is veiled — no line names a nature${leak ? ` (leak: "${leak}")` : ""}`, !leak);
    const TE = Object.values(R.TECHNIQUES);
    ok(`ten maneuvers: every approach asks once and reads once; Pressure and Heart go all in, Reason doesn't — the Deal is gone (the user, 2026-11-15); a lie belongs to no approach; watching has none; each a pair of different skills`, TE.length === 10 && !R.TECHNIQUES.bargain && !TE.some((t) => t.approach === "reason" && t.job === "gambit")
      && R.APPROACH_ORDER.every((ap) => TE.filter((t) => t.approach === ap && t.job === "read").length === 1) && R.READ_WAYS.join() === "read,provoke,confide,question"
      && R.APPROACH_ORDER.every((ap) => TE.filter((t) => t.approach === ap && t.job === "ask").length === 1) && ["pressure", "heart"].every((ap) => TE.filter((t) => t.approach === ap && t.job === "gambit").length === 1)
      && R.TECHNIQUES.deceive.anyWay && !R.TECHNIQUES.deceive.approach
      && TE.filter((t) => t.job === "read" && !t.approach).length === 1
      && TE.every((t) => t.skills.length === 2 && t.skills[0] !== t.skills[1]) && R.JOB_ORDER.join() === "read,ask,gambit");
    ok(`every technique has a line, a rule and skills; every approach says what winning costs`,
      TE.every((t) => t.line && t.rule && t.skills.length && t.skills.every((k) => R.SKILL_LABELS[k])) && R.APPROACH_ORDER.every((ap) => R.APPROACHES[ap].cost));
    ok(`seven things to know about a person — their Line among them; no “after a no”, no mask — and two about the moment`, R.READ_ORDER.join() === "desire,fear,line,key,wall,price,audience" && R.READ_MOMENT.join() === "intent,truth"
      && [...R.KNOWN_FACTS].sort().join() === [...R.READ_ORDER].sort().join() && R.PERSONAL_FACTS.join() === "desire,fear,line");
    { const H = R.READ_HINTS, facts = ["desire", "fear", "line", "price", "key", "wall", "audience", "intent"];
      const all = A.flatMap((a) => facts.flatMap((k) => H[a.id]?.[k] ?? []));
      ok(`standard hints for a Read: twenty for each nature and each question (9 × 8 × 20 = ${all.length}), no two alike`,
        A.every((a) => facts.every((k) => H[a.id]?.[k]?.length === 20)) && all.length === 1440 && new Set(all).size === 1440);
      const names = A.map((a) => a.label.toLowerCase());
      const named = all.find((l) => names.some((x) => new RegExp(`\\b${x}\\b`).test(l.toLowerCase())));
      ok(`…every one veiled: none names a nature${named ? ` (leak: "${named}")` : ""}`, !named);
      ok(`…and none repeats a sign or a reaction`, !all.some((l) => tells.flat().includes(l) || reacts.flat().includes(l)));
      // The dossier's dice (the user, 2026-12-28: «багато випадкових для страху, бажання, манер, адженди, лінії… Мінімум по 50 штук для усіх»).
      const D = R.DOSSIER_TABLES, F = R.DOSSIER_ORDER, ids = A.map((a) => a.id), UKD = R.TSL_UK;
      const each = F.flatMap((f) => Object.entries(D[f]).flatMap(([who, list]) => list.map((e) => ({ f, who, text: Array.isArray(e) ? e[0] : e, tell: Array.isArray(e) ? e[1] : null }))));
      ok(`the dossier's dice: Manner, Agenda, Desire, Fear and the Line each have fifty lines or more for anyone and ten of each nature's own (${each.length} in all; ${F.map((f) => `${f} ${Math.min(...ids.map((i) => D[f].any.length + D[f][i].length))}+`).join(", ")} for any one nature)`,
        F.join() === "mask,intent,desire,fear,line" && F.every((f) => D[f].any.length >= 50 && ids.every((i) => D[f][i].length >= 10) && Object.keys(D[f]).length === 10));
      const every = each.flatMap((e) => [e.text, e.tell]).filter(Boolean);
      ok(`…every line but a Manner comes with how it shows from outside; no two alike, none of them a standard hint or a sign`,
        each.every((e) => (e.f === "mask" ? e.tell === null : !!e.tell && /[.!?…"]$/.test(e.tell))) && new Set(every).size === every.length && !every.some((l) => all.includes(l) || tells.flat().includes(l)));
      const ukNames = A.map((a) => (UKD[a.label] ?? "").toLowerCase()), leaks = [...every, ...all].filter((l) => names.some((x) => new RegExp(`\\b${x}\\b`).test(l.toLowerCase())) || ukNames.some((x) => x && (UKD[l] ?? "").toLowerCase().includes(x)));
      ok(`…and none names a nature, in either language${leaks.length ? ` (leak: "${leaks[0]}" / "${UKD[leaks[0]]}")` : ""}`, !leaks.length && every.every((l) => typeof UKD[l] === "string")); }
    ok(`every nature takes an audience its own way (+2 bend, −2 harden, 0) and says why — some bend, some harden`,
      A.every((a) => [2, -2, 0].includes(a.audience) && a.audienceWhy) && A.some((a) => a.audience > 0) && A.some((a) => a.audience < 0));
    ok(`bonds feed approaches: friend → Heart, rival → Pressure, ally → Reason, stranger → none`,
      SAM.bondApproach("friend") === "heart" && SAM.bondApproach("rival") === "pressure" && SAM.bondApproach("ally") === "reason" && SAM.bondApproach("stranger") === null);
  }

  // ═══ Numbers ════════════════════════════════════════════════════════════════
  {
    const n = npc("numN", "tyrant");                  // wis 2, int 1, prof 2
    ok(`DC = 10 + prof + better of WIS/INT (${T.baseDC(n)} = 14)`, T.baseDC(n) === 14);
    ok(`the ask's size moves it: small ${T.dcFor(n, "small").dc}, costly ${T.dcFor(n, "costly").dc}, against ${T.dcFor(n, "against").dc}`,
      T.dcFor(n, "small").dc === 10 && T.dcFor(n, "costly").dc === 14 && T.dcFor(n, "against").dc === 18);
    settingsMap.set("tsl-social-conflict.socialDcBonus", 3);
    ok(`the table's dial adds to every DC (${T.dcFor(n, "costly").dc} = 17)`, T.dcFor(n, "costly").dc === 17);
    settingsMap.set("tsl-social-conflict.socialDcBonus", 0);
    const p = pc("numP");
    { // a5e keeps a skill as its own code does (prepareSkills): `mod` = the proficiency alone, `deterministicBonus` = that and every flat bonus, the ability apart.
      const a = makeActor("numA5e", { wis: 0 }, { prof: 3 });
      Object.assign(a.system.abilities, { cha: { value: 18, check: { mod: 4, deterministicBonus: 4, rollMode: 0 } }, int: { value: 10, check: { mod: 0, deterministicBonus: 0, rollMode: 0 } } });
      Object.assign(a.system.skills, {
        per: { ability: "cha", proficient: 0, mod: 0, deterministicBonus: 0, expertiseDice: 0, rollMode: 0 },
        his: { ability: "int", proficient: 1, mod: 3, deterministicBonus: 3, expertiseDice: 0, rollMode: 0 },
        itm: { ability: "cha", proficient: 2, mod: 6, deterministicBonus: 8, expertiseDice: 1, rollMode: 0 } });
      ok(`a5e skill: the ability + the proficiency, once (untrained Persuasion on CHA 18: +${T.skillMod(a, "per")}; trained History on INT 10: +${T.skillMod(a, "his")}; expertise and a +2 item: +${T.skillMod(a, "itm")})`,
        T.skillMod(a, "per") === 4 && T.skillMod(a, "his") === 3 && T.skillMod(a, "itm") === 12);
      ok(`…so the better skill of the pair rolls: an Argument is Persuasion +4, not History +3 — the old sum said 0 against 6`, T.bestSkill(a, R.TECHNIQUES.argument.skills) === "per");
      const nn = npc("numA5eN", "tyrant");
      const pvi = T.preview(a, nn, { technique: "demand" });
      ok(`…an expertise die counts in the odds: +12 and a d4 against DC 14 (${Math.round(T.hitChance(3, 14, "normal", 4) * 100)}% on a +3, ${Math.round(T.hitChance(3, 14) * 100)}% without)`,
        pvi.die === 4 && T.expertiseDie(a, "per") === 0 && Math.abs(T.hitChance(3, 14, "normal", 4) - 0.625) < 1e-9 && T.hitChance(3, 14) === 0.5);
      a.system.abilities.cha.check.rollMode = 1;                                            // a bond's power: advantage on ability checks
      const c1 = T.chance(a, nn, { technique: "demand" });
      a.system.skills.itm.rollMode = -1;                                                    // and something else against it
      const c2 = T.chance(a, nn, { technique: "demand" });
      a.system.abilities.cha.check.rollMode = 0; a.system.skills.itm.rollMode = 0;
      ok(`…advantage already on the sheet shows in the odds, whoever put it there; with a disadvantage beside it, a normal roll`, c1.mode === "adv" && c1.emo.adv.join() === "the sheet" && c2.mode === "normal" && c2.cancel); }
    { const d = makeActor("num5e", {}, {}); d.system.skills.per = { total: 6, proficient: 1 };
      ok(`dnd5e skill: the system's own total`, T.skillMod(d, "per") === 6); }
    p.system.skills.per = { total: 7, proficient: 1 };
    await SAM.setActorData(p, { triad: { power: 0, attention: 2, order: 1 } });   // the archetype: Heart ●●, Reason ●
    await BS.add("numP", "numN", { type: "friend", attitude: 2 });
    await SAM.setKnown(n, { desire: true });
    const pv = T.preview(p, n, { technique: "appeal", helperId: "numN", lever: "desire" });
    ok(`preview: +7 Persuasion +2 archetype (Heart) +2 bond +2 Desire = ${pv.mod} — and no help from anyone (the user, 2026-12-27)`, pv.mod === 13 && pv.parts.length === 4 && pv.parts.some((x) => x.label === "your archetype: Heart" && x.value === 2));
    ok(`…the archetype counts only on its own approach: a Demand gets no Heart dots — and with none in Pressure, while others have some, it isn't your way: −1`, T.preview(p, n, { technique: "demand" }).parts.some((x) => x.label === "Pressure isn't your way" && x.value === -1) && !T.preview(p, n, { technique: "demand" }).parts.some((x) => /Heart/.test(x.label)));
    ok(`…and an NPC has a nature, not Leanings`, SAM.leaningDots(n, "heart") === 0);
    const lp = pc("numLean");
    const l1 = await SAM.setLeaning(lp, "power", 3), l2 = await SAM.setLeaning(lp, "attention", 2);
    const tri = SAM.getCharacterNotes(lp).triad;
    const l3 = await SAM.setLeaning(lp, "attention", 1);
    ok(`Leanings: 4 dots to spread, at most 3 in one — past the pool it's refused; the same dot again takes one off`,
      l1 && !l2 && tri.power === 3 && tri.attention === 0 && l3 && SAM.getCharacterNotes(lp).triad.attention === 1 && !(await SAM.setLeaning(lp, "order", 1)) && (await SAM.setLeaning(lp, "attention", 1)) && SAM.getCharacterNotes(lp).triad.attention === 0);
    const leanFx = () => lp.effects.filter((e) => e.flags?.[SCOPE]?.triadBonus);
    ok(`Leanings on the sheet: Power ●●● → +3 Intimidation and +3 Deception on every check (one effect); an empty triad gives nothing`,
      SAM.leanSkillBonus(lp, "itm") === 3 && SAM.leanSkillBonus(lp, "dec") === 3 && SAM.leanSkillBonus(lp, "ins") === 0 && SAM.leanSkillBonus(lp, "per") === 0 && leanFx().length === 1);
    { const rec = leanFx()[0].changes.map((c) => ({ ...c, body: JSON.parse(c.value) }));
      ok(`…on a5e through the key it reads: a skill bonus record, CUSTOM (${rec.map((c) => c.body.context.skills + " +" + c.body.formula).join(", ")})`,
        rec.length === 2 && rec.every((c) => c.key === "flags.a5e.effects.bonuses.skills" && c.mode === 0 && c.body.default === true && c.body.formula === "3" && c.body.context.passiveOnly === false && c.body.context.requiresProficiency === false)
        && rec.map((c) => c.body.context.skills.join()).sort().join() === "dec,itm");
      const kept = leanFx()[0].id; await SAM.syncLeaningEffect(lp);
      const same = leanFx()[0].id === kept;
      leanFx()[0].flags[SCOPE].triadBonus = true;                                           // as 3.13–3.23 left it
      await SAM.syncLeaningEffect(lp);
      ok(`…written once, not at every load; the dead effect of before 3.24 is written anew`, same && leanFx().length === 1 && leanFx()[0].id !== kept && SAM.leanSkillBonus(lp, "itm") === 3);
      game.system.id = "dnd5e";
      await SAM.syncLeaningEffect(lp);
      ok(`…on dnd5e as a plain bonus to the skill`, leanFx().length === 1 && leanFx()[0].changes.some((c) => c.key === "system.skills.itm.bonuses.check" && c.value === "+3" && c.mode === 2));
      game.system.id = "a5e";
      await SAM.syncLeaningEffect(lp); }
    { const sh = SAM.leaningSheet({ power: 0, attention: 2, order: 2 }), sh2 = SAM.leaningSheet({ power: 1, attention: 0, order: 3 });
      ok(`…only the four social checks, two a triad — Emotion: Insight and Persuasion, Order: Deception and Persuasion; a skill two share adds both, up to +3 (the user, 2026-11-15: «посилюють все крім звичайного переконання»)`,
        sh.per === 3 && sh.ins === 2 && sh.dec === 2 && !sh.itm && sh2.dec === 3 && sh2.itm === 1 && sh2.per === 3 && !sh2.ins
        && Object.values(SAM.TRIAD_SKILLS).every((m) => m.keys.length === 2 && m.keys.every((k) => ["per", "itm", "dec", "ins"].includes(k)))
        && ["per", "itm", "dec", "ins"].every((k) => Object.values(SAM.TRIAD_SKILLS).some((m) => m.keys.includes(k)))); }
    await SAM.setLeaning(lp, "power", 3);
    ok(`…it follows the dots: one off — +2; Power ●● is the archetype (a lead of 2)`, SAM.leanSkillBonus(lp, "itm") === 2 && leanFx().length === 1 && SAM.rulingTriad(lp) === "power");
    await SAM.setLeaning(lp, "power", 2); await SAM.setLeaning(lp, "power", 1);
    ok(`…and with no dots, no effect`, !leanFx().length && SAM.rulingTriad(lp) === null);
    p.system.skills.prf = { total: 4, proficient: 1 };
    const pb = T.preview(p, n, { technique: "appeal" });
    ok(`a maneuver's second skill backs the roll: trained in Performance — Appeal gets your proficiency (+3 here)`, pb.backed && pb.support === "prf" && pb.parts.some((x) => /Performance backs it/.test(x.label) && x.value === 3));
    p.system.skills.prf = { total: 4 };
    ok(`a lever you don't know yet isn't offered`, T.preview(p, n, { technique: "appeal", lever: "fear" }).lever === null);
    ok(`levers are for asks: a Read never takes one`, T.preview(p, n, { technique: "read", lever: "desire" }).lever === null);
    const keys = (o) => Object.keys(o).sort().join();
    ok(`the preview never consults the nature: key and wall look alike`,
      keys(T.preview(p, n, { technique: "appeal" })) === keys(T.preview(p, n, { technique: "demand" })) && !("rel" in pv));
    ok(`each maneuver is a pair of D&D skills — Read Insight + Investigation, Demand Intimidation + Athletics, Appeal Persuasion + Performance, Argument Persuasion + History…`,
      ["read:ins,inv", "demand:itm,ath", "appeal:per,prf", "argument:per,his", "blackmail:itm,inv", "seduce:per,prf", "deceive:dec,prf"]
        .every((x) => { const [t, k] = x.split(":"); return R.TECHNIQUES[t].skills.join() === k; }));
    const brute = makeActor("numBrute", { cha: -1 }, { skills: { itm: { total: -1 }, ath: { total: 6, proficient: 1 }, ins: { total: 1 } } });
    ok(`the better of the two rolls: the face Demands with Intimidation (+3), the brute with Athletics (+6)`,
      T.preview(p, n, { technique: "demand" }).skill === "itm" && T.preview(brute, n, { technique: "demand" }).skill === "ath" && T.preview(brute, n, { technique: "demand" }).parts[0].value === 6);
    ok(`the odds are exact: +7 against DC 14 — 70%, with advantage 91%, with disadvantage 49%; a 20 always hits, a 1 never`,
      T.hitChance(7, 14) === 0.7 && Math.abs(T.hitChance(7, 14, "adv") - 0.91) < 1e-9 && Math.abs(T.hitChance(7, 14, "dis") - 0.49) < 1e-9
      && T.hitChance(0, 30) === 0.05 && T.hitChance(30, 10) === 0.95);
    const kn = npc("numK", "tyrant");                  // key Heart, wall Pressure
    const relBefore = T.knownRelation(kn, "heart");
    await SAM.setKnown(kn, { key: true });
    const r1 = [T.knownRelation(kn, "heart"), T.knownRelation(kn, "pressure"), T.knownRelation(kn, "reason")].join();
    await SAM.setKnown(kn, { wall: true });
    const r2 = [T.knownRelation(kn, "pressure"), T.knownRelation(kn, "reason")].join();
    const ch = T.chance(p, kn, { technique: "appeal" });
    ok(`the odds use only what the party knows: unknown → a normal roll; their key known → advantage; both known → the third is a normal roll for sure`,
      relBefore === "unknown" && r1 === "key,unknown,unknown" && r2 === "wall,plain" && ch.mode === "adv" && T.knownRelation(kn, null) === null);
    ok(`their guard: a Friend ●● toward you lowers the DC by 2 — on a Read too`, T.preview(p, n, { technique: "read" }).dcMods.some((m) => /guard is down/.test(m.label) && m.value === -2));
    const foe = npc("numFoe", "tyrant");
    await BS.add("numFoe", "numP", { type: "enemy", attitude: 1 });
    ok(`…an Enemy ● is wary of you: DC +1`, T.preview(p, foe, { technique: "read" }).dcMods.some((m) => /wary/.test(m.label) && m.value === 1));
    ok(`a Read has no size and no approach: the base DC (and their guard)`, T.preview(p, n, { technique: "read" }).dc === 12 && T.preview(p, n, { technique: "read" }).size === null
      && T.preview(p, n, { technique: "read" }).approach === null && !T.preview(p, n, { technique: "read" }).parts.some((x) => /leaning|bond/.test(x.label)));
    { const bareAsk = T.preview(pc("numQ"), npc("numM", "broker"), { technique: "argument", size: "against" });
      ok(`nothing is locked: an ask against their interests can always be rolled (+4) — with nothing on record to lean on, the form says so`, !bareAsk.blocked && bareAsk.bareAsk && bareAsk.dc === T.dcFor(game.actors.get("numM"), "against").dc);
      await SS.add("numQ", "numM", 1);
      ok(`…a String on them is something to lean on`, !T.preview(game.actors.get("numQ"), game.actors.get("numM"), { technique: "argument", size: "against" }).bareAsk);
      await SS.spend("numQ", "numM"); }
    ok(`only NPCs are asked`, !!T.preview(n, p, { technique: "appeal" }).blocked);
  }

  // ═══ Asks: what winning each way costs ══════════════════════════════════════
  {
    const p = pc("aP"), d = npc("aD", "duelist");         // Duelist: key Pressure, wall Heart
    const r1 = await roll(p, d, { technique: "demand", size: "costly" }, [12, 3]);
    ok(`Demand: they give in — no price asked`, r1.grade === "success" && r1.paid === null && /gives in — no price/.test(lastCard()));
    ok(`…but they remember it: a String on you — and the roll names no bond (they're Strangers, as the String made them)`, SS.countOn("aD", "aP") === 1 && SS.countOn("aP", "aD") === 0 && bond("aD", "aP") === "stranger1");
    await roll(p, d, { technique: "demand", size: "costly" }, [18, 2]);
    ok(`a strong Demand: a String on them — and still no bond is named by a roll`, SS.countOn("aP", "aD") === 1 && bond("aD", "aP") === "stranger1");
    const c = npc("aC", "caretaker");                     // Caretaker: key Heart; their price hands them a String
    const r3 = await roll(p, c, { technique: "appeal", size: "costly" }, [9, 3], ["pay"]);
    ok(`Appeal: "yes, but" — their price paid is a debt (a String on you); a plain yes gives you none, and names no bond`,
      r3.grade === "success" && r3.paid && SS.countOn("aC", "aP") === 1 && SS.countOn("aP", "aC") === 0 && bond("aC", "aP") === "stranger1");
    const q = pc("aQ");
    await roll(q, d, { technique: "appeal", size: "costly" }, [15, 2]);
    ok(`Appeal into their wall misses: you showed your heart — a String on you, and they hit back their own way; no door is closed by the module (that's the GM's call)`,
      SS.countOn("aD", "aQ") === 1 && !/door is closed/.test(lastCard()) && /They make a challenge in front of everyone/.test(lastCard()));
    const b = npc("aB", "broker");
    const plainMiss = await roll(q, b, { technique: "demand", size: "costly" }, [8, 8]);   // Angry from the bad miss before: Intimidation with advantage
    ok(`a plain miss leaves no emotion and no String — only a bad one does (the user's pick, 2026-11-20: «Провал і ва-банк»)`,
      plainMiss.grade === "failure" && !/door is closed/.test(lastCard()) && SS.countOn("aB", "aQ") === 0 && !R.TSLEmotions.has(q, "hopeless") && !/is <b>Hopeless<\/b>/.test(lastCard()));
    await roll(q, b, { technique: "argument", size: "small" }, [15, 2], ["pay"]);
    ok(`a strong yes to a small ask: their price paid, and the String it's worth kept — the GM calls the roll, so there's nothing to farm`,
      SS.countOn("aQ", "aB") === 1 && /They took your word for it/.test(lastCard()) && /for a price/.test(lastCard()));
    const t = npc("aT", "tyrant");
    await roll(q, t, { technique: "argument", size: "small" }, [1]);
    ok(`a bad miss (a natural 1): a String on you`, SS.countOn("aT", "aQ") === 1 && !/door is closed/.test(lastCard()));
    const h = npc("aH", "hermit");
    await SAM.setKnown(h, { fear: true });
    await roll(q, h, { technique: "demand", size: "against", lever: "fear" }, [3, 2]);
    ok(`a threat that misses cuts both ways: a String on you`, SS.countOn("aH", "aQ") === 1);
    await SS.add("aQ", "aH", 1);
    const r = await roll(q, h, { technique: "argument", size: "costly" }, [6, 3], ["burn", "pay"]);
    ok(`a near miss: burn a String for +5 and it lands (${r.total} vs ${r.dc})`, r.stringSpent && (r.grade === "success" || r.grade === "strong") && SS.countOn("aQ", "aH") === 0);
    ok(`one at a time: at most ${R.STRING_CAP} String on one person`, R.STRING_CAP === 1 && (await SS.add("aQ", "aH", 5)) === 1);
  }

  // ═══ Three ways, three costs — and a state beats a habit ════════════════════
  {
    const TE = R.TSLEmotions;
    const p = pc("cP"), h = npc("cH", "hermit");            // Hermit: key Reason, wall Pressure — Heart is a normal roll
    await roll(p, h, { technique: "appeal", size: "costly" }, [4]);
    ok(`the heart pays when it loses: a plain miss of an Appeal — they know how you feel now, a String on you`,
      SS.countOn("cH", "cP") === 1 && /Now they know how you feel/.test(lastCard()));
    const p2 = pc("cP2"), h2 = npc("cH2", "hermit");
    const miss = await roll(p2, h2, { technique: "argument", size: "costly" }, [3, 2]);
    ok(`…a plain miss of an Argument costs nothing more — no String, no emotion (Pressure pays when it wins, Reason pays the price)`,
      miss.grade === "failure" && SS.countOn("cH2", "cP2") === 0 && TE.of(p2).length === 0);
    // An emotion on them that opens your way takes their wall down for it.
    const t = npc("cT", "tyrant"), p3 = pc("cP3");          // Tyrant: wall Pressure
    await SAM.setKnown(t, { wall: true });
    const calm = T.chance(p3, t, { technique: "demand", size: "costly" });
    await TE.mark(t, "frightened", { title: "test" });
    const shaken = T.chance(p3, t, { technique: "demand", size: "costly" });
    ok(`a state beats a habit: a Frightened Tyrant — their fear's advantage cancels the wall's disadvantage: a normal roll (${Math.round(calm.p * 100)}% → ${Math.round(shaken.p * 100)}%)`,
      calm.mode === "dis" && shaken.mode === "normal" && shaken.down === "frightened" && shaken.p > calm.p + 0.15);
    const r = await roll(p3, t, { technique: "demand", size: "costly" }, [12]);
    ok(`…on the roll too: no second die, and the card says why the wall didn't stand`,
      r.rel === "plain" && r.natureDie === null && r.wallLost === 0 && /cancel out/.test(lastCard()));
    // On a way that is neither key nor wall, their emotion is plain advantage — a second die, and the card names the emotion, never a key.
    { const b = npc("cB", "broker"), pb = pc("cPb");                       // Broker: Pressure is a normal roll
      const plainOdds = T.chance(pb, b, { technique: "demand", size: "costly" });
      await TE.mark(b, "frightened", { title: "test" });
      const scaredOdds = T.chance(pb, b, { technique: "demand", size: "costly" });
      const r2 = await roll(pb, b, { technique: "demand", size: "costly" }, [5, 16]);
      ok(`their emotion opens a normal way: advantage — the better of two dice (${Math.round(plainOdds.p * 100)}% → ${Math.round(scaredOdds.p * 100)}%); the card names the fear, not a key`,
        plainOdds.mode !== "adv" && scaredOdds.mode === "adv" && scaredOdds.open === "frightened" && r2.open === "frightened" && r2.natureDie === 16 && r2.natural === 16
        && /tsl-x-tag--open/.test(lastCard()) && /tsl-x-die--open/.test(lastCard()) && !/tsl-x-tag--key/.test(lastCard()) && !SAM.getKnown(b).key && /advantage, the better of two dice/.test(lastCard())); }
    // Their key and their emotion together: advantage once — they don't add up.
    { const k = npc("cK", "hermit"), pk = pc("cPk");                       // Hermit: key Reason; Hopeless opens Reason
      await TE.mark(k, "hopeless", { title: "test" });
      ok(`key and emotion together: advantage once — they don't add up`, T.relationFor(pk, k, "reason").rel === "key" && T.relationFor(pk, k, "reason").open === null); }
    const t2 = npc("cT2", "tyrant");
    await TE.mark(t2, "frightened", { title: "test" });
    const cardsAt = globalThis.__cards.length;
    await roll(pc("cP5"), t2, { technique: "demand", size: "costly" }, [12]);
    // One die where their fear promised two: the card says why, or it looks broken — and that's how the party learns it.
    ok(`…not known before: the card says why there was no advantage, and now the party knows what works worst — what works best stays hidden`,
      /works worst on them — but they(?:'|&#39;)re Frightened: advantage and disadvantage cancel out/.test(globalThis.__cards.slice(cardsAt).map((c) => c.content).join("")) && SAM.getKnown(t2).wall && !SAM.getKnown(t2).key && !SAM.isRevealed(t2) && T.relationFor(p3, t2, "heart").rel === "key");
    // Any advantage and any disadvantage make a normal roll — however many there are (D&D). Three reasons at once:
    { const mad = pc("cP7"), sad = pc("cP8"), d = npc("cD8", "duelist");      // Tyrant: Pressure works worst; Duelist: Heart does
      await TE.add(mad, "angry"); await TE.add(sad, "hopeless"); await TE.mark(d, "guilty", { title: "test" }); await SAM.setKnown(d, { wall: true });
      const c1 = T.chance(mad, t2, { technique: "demand" }), c2 = T.chance(sad, d, { technique: "appeal" });
      const r1 = await roll(mad, t2, { technique: "demand" }, [12, 3, 19]), k1 = lastCard(), r2 = await roll(sad, d, { technique: "appeal" }, [12, 3, 19]);
      ok(`their fear, what works worst on them and the speaker's own anger: a normal roll, not advantage — in the odds and on the dice`, c1.mode === "normal" && c1.cancel && r1.natureDie === null && r1.natural === 12 && r1.cancel && !/cancel out — a normal roll/.test(k1));
      ok(`…and the speaker's grief beside a Guilty Duelist: a normal roll, not disadvantage`, c2.mode === "normal" && r2.natureDie === null && r2.natural === 12);
      const wasOn = canvas.tokens.placeables, on = (a) => ({ actor: a, visible: true, document: { actorId: a.id } });
      canvas.tokens.placeables = [on(mad), on(t2)];
      const line = new R.SocialFencingApp(mad); line._tab = "talk"; line._tTarget = t2.id; line._tMode = "press"; line._tTech = "demand";
      const html = line._buildHTML(await line.getData()); canvas.tokens.placeables = wasOn;
      ok(`…the form names every reason on both sides`, /a normal roll — advantage \((?=[^)]*Frightened)(?=[^)]*Angry)[^)]*\) and disadvantage \([^)]*works worst on them/.test(html.replace(/&#39;/g, "'")), (html.match(/tsl-math-mode">[^<]*/) ?? [""])[0]); }
    // Someone close, made to act against themselves: it's on you, whatever the way.
    const f = npc("cF", "hermit"), p4 = pc("cP4"), p6 = pc("cP6");
    await BS.add("cP4", "cF", { type: "friend", attitude: 2 });
    await BS.add("cP6", "cF", { type: "friend", attitude: 2 });
    await roll(p6, f, { technique: "appeal", size: "costly" }, [19]);
    const easy = TE.of(p6).some((e) => e.id === "guilty");
    await roll(p4, f, { technique: "appeal", size: "against" }, [19]);
    ok(`a friend talked into acting against themselves — by the heart, not by force: Guilty all the same; a costly favour leaves none`,
      !easy && TE.of(p4).some((e) => e.id === "guilty" && e.by === "cF") && /act against themselves/.test(lastCard()));
  }

  // ═══ The Read ══════════════════════════════════════════════════════════════
  {
    const p = pc("rP"), h = npc("rH", "machiavellian");   // key Heart, wall Reason: Pressure meets nothing in them
    ok(`four ways to read someone, each reaching its own few things: watching — is it true, what they're after; provoking — what works worst on them, their Fear; confiding — what works best, their Desire; questioning — the room, their Price, their Line; and every thing there is to know has its way`,
      T.openQuestions(h, "read").join() === "truth,intent" && T.openQuestions(h, "provoke").join() === "wall,fear"
      && T.openQuestions(h, "confide").join() === "key,desire" && T.openQuestions(h, "question").join() === "audience,price,line"
      && [...R.READ_ORDER, ...R.READ_MOMENT].every((q) => R.READ_WAYS.filter((id) => R.TECHNIQUES[id].asks.includes(q)).length === 1) && new Set(R.READ_WAYS.map((id) => R.TECHNIQUES[id].skills.join())).size === 4
      && new Set(R.READ_WAYS.map((id) => String(R.TECHNIQUES[id].missCost))).size === 4 && typeof T.promptQuestions === "undefined");
    const cardsBefore = globalThis.__cards.length;
    const r1 = await roll(p, h, { technique: "provoke" }, [14]);
    const [pub, whisper] = globalThis.__cards.slice(cardsBefore);
    const hintIn = (id, fact, html) => R.READ_HINTS[id][fact].find((l) => html.includes(foundry.utils.escapeHTML(l))) ?? null;
    ok(`a hit with nothing picked finds the way's first thing, told straight on the card — provoking them: what works worst on them, on record, with a line of how it looks; no whisper; Pressure is neither the best nor the worst on them, so no second die`,
      r1.rel === "plain" && r1.natureDie === null && r1.questions.join() === "wall" && SAM.getKnown(h).wall && !SAM.getKnown(h).fear
      && /What works worst on them\?/.test(pub?.content ?? "") && !!hintIn("machiavellian", "wall", pub?.content ?? "") && !whisper && bond("rH", "rP") === "none");
    const r2 = await roll(p, h, { technique: "provoke" }, [14]);
    ok(`…what the party knows already, a hit passes over: provoking again finds their Fear — told straight; with nothing of the GM's own, their nature says it plainly, and under it stands how it looks (never a line alone: «не з усім ясно що робити», 2026-12-29)`,
      r2.questions.join() === "fear" && SAM.getKnown(h).fear && /What do they fear\?/.test(lastCard()) && !/By the look of it/.test(lastCard()) && !!hintIn("machiavellian", "fear", lastCard())
      && lastCard().includes(foundry.utils.escapeHTML(SAM.ownFact(h, "fear") || SAM.getArchetype(h).dreads)));
    const r3 = await roll(p, h, { technique: "confide" }, [20, 5]);
    ok(`a strong read finds both: confiding in a Schemer meets their key (the better of two) — what opens them, and what they long for, told straight; and no String`,
      r3.grade === "strong" && r3.rel === "key" && r3.questions.join() === "key,desire" && SAM.getKnown(h).key && SAM.getKnown(h).desire && SS.countOn("rP", "rH") === 0
      && !!hintIn("machiavellian", "desire", lastCard()));
    // WHAT to find out, the player picks (the user, 2026-12-28: «хай гравець сам обирає що саме»).
    { const pk = pc("pkP"), t = npc("pkN", "hermit");
      const a1 = await roll(pk, t, { technique: "question", ask: "line" }, [16, 3]);   // Reason works best on a Hermit: two dice
      ok(`the player picks what exactly: a Question for their Line — a hit tells that, and only that; with an empty dossier, their nature says it plainly, with a line of how it looks`,
        a1.grade === "success" && a1.questions.join() === "line" && SAM.getKnown(t).line && !SAM.getKnown(t).audience && !SAM.getKnown(t).price
        && /What will they never do\?/.test(lastCard()) && !/By the look of it/.test(lastCard()) && lastCard().includes(foundry.utils.escapeHTML(T.answerFor(t, "line"))) && !!hintIn("hermit", "line", lastCard()));
      const a2 = await roll(pk, t, { technique: "question", ask: "price" }, [20, 3]);
      ok(`…a strong hit — what they picked first, and one more of the same way`, a2.grade === "strong" && a2.questions.join() === "price,audience" && SAM.getKnown(t).price && SAM.getKnown(t).audience);
      ok(`…a pick the party knows already, or one of another way, falls to what's still unknown there`,
        T.readFinds(npc("pkK", "tyrant"), "provoke", "success", "desire").join() === "wall" && T.readFinds(t, "provoke", "success", "fear").join() === "fear"
        && T.readFinds(t, "question", "strong", "line").length === 0 && T.readFinds(t, "provoke", "failure", "fear").length === 0 && T.readFinds(t, "read", "strong", "intent").join() === "intent,truth"); }
    const b = npc("rB", "broker");
    await roll(p, b, { technique: "read" }, [6]);
    ok(`a missed Read: they notice — no emotion, no String`, /They notice/.test(lastCard()) && R.TSLEmotions.of(p).length === 0 && SS.countOn("rB", "rP") === 0);
    const m = npc("rM", "martyr");
    await roll(p, m, { technique: "read" }, [1]);
    ok(`a bad Read: they notice — and still no String: reading someone is safe`, SS.countOn("rM", "rP") === 0 && /They notice/.test(lastCard()));
    // What a Read also notices (v1–v2's tells, lost in the v3.0 rebuild): a sign of who they really are.
    const signOf = (id, html) => R.ARCHETYPE_TELLS[id].some((l) => html.includes(foundry.utils.escapeHTML(l)));
    ok(`a Read that hits also notices one thing about them: one of the 40 signs of their nature, on the card — evidence, not the name`,
      /You notice:/.test(pub?.content ?? "") && signOf("machiavellian", pub?.content ?? "") && !/Schemer/.test(pub?.content ?? ""));
    const kept = SAM.getSigns(h);
    ok(`…and the party keeps it all: three reads that hit — three signs, and the line each answer showed, on record; each client reads them in its own language`,
      new Set(kept).size === kept.length && kept.filter((l) => R.ARCHETYPE_TELLS.machiavellian.includes(l)).length === 3
      && ["wall", "fear", "key", "desire"].every((f) => kept.some((l) => R.READ_HINTS.machiavellian[f].includes(l))));
    ok(`…a Read that misses notices nothing`, !/You notice:/.test(lastCard()));
    // The GM wrote this one's Fear themselves: told straight — their words, no standard line.
    const own = npc("rOwn", "machiavellian");
    await SAM.setActorData(own, { points: { fear: "That the Duke learns who really signed the letter" }, intent: "Get the party out of the archive before dawn" });
    await SAM.setKnown(own, { wall: true });
    const beforeOwn = globalThis.__cards.length;
    await roll(pc("rOwnP"), own, { technique: "provoke" }, [15]);
    const [ownPub, ownWhisper] = globalThis.__cards.slice(beforeOwn);
    ok(`where the GM wrote their own Fear, it's told straight — the GM's words, no standard line, no whisper`,
      /That the Duke learns/.test(ownPub?.content ?? "") && !hintIn("machiavellian", "fear", ownPub?.content ?? "") && !ownWhisper && SAM.getKnown(own).fear);
    await roll(pc("rOwnQ"), own, { technique: "read" }, [20]);
    ok(`…what they're after (a strong Watch: whether it's true, and that): the GM's Agenda, told straight`, /Get the party out of the archive/.test(lastCard()) && /Are they telling the truth\?/.test(lastCard()));
    // Off the dossier's dice, a fact comes with how it shows: a Read tells both.
    { const dn = npc("rDice", "duelist"), [truth, tell] = R.DOSSIER_TABLES.fear.any[9], esc = foundry.utils.escapeHTML;
      await SAM.setActorData(dn, { points: { fear: truth } });
      await roll(pc("rDiceP"), dn, { technique: "provoke", ask: "fear" }, [16]);
      ok(`…where the Fear came off the dice, the card tells it — and how that very fear shows, not a standard line`,
        lastCard().includes(esc(truth)) && lastCard().includes(esc(tell)) && !/By the look of it/.test(lastCard()) && !hintIn("duelist", "fear", lastCard()) && SAM.getSigns(dn).includes(tell) && SAM.getKnown(dn).fear); }
    await roll(pc("rOwnR"), npc("rNoAg", "broker"), { technique: "read" }, [20]);
    ok(`…with no Agenda written, a standard line for their nature is the answer — the players always have something to go on`,
      /By the look of it/.test(lastCard()) && !!hintIn("broker", "intent", lastCard()));
    // How it looks when your words land the way that works best on them (rewritten in 3.27: they were the wounds of v1–v2).
    { const lands = (id) => R.ARCHETYPE_REACTIONS[id].some((l) => lastCard().includes(foundry.utils.escapeHTML(l)));
      await roll(pc("reA"), npc("reT", "tyrant"), { technique: "appeal", size: "small" }, [18, 4]); const asked = lands("tyrant");
      await roll(pc("reB"), npc("reT2", "tyrant"), { technique: "confide" }, [18, 4]); const read = lands("tyrant");
      const rd = npc("reD", "duelist"); await roll(pc("reC"), rd, { technique: "blackmail", size: "small" }, [18, 4]); const scared = lands("duelist");
      ok(`words that land the way that works best on them: the card says how it looks — on an ask; a Read has its own signs, and Blackmail leaves fear, not delight`, asked && !read && !scared && R.TSLEmotions.has(rd, "frightened"));
      ok(`…and Seduce says “you let them close” once, not twice`, await (async () => { await roll(pc("reS"), npc("reI", "exalted"), { technique: "seduce", size: "small" }, [18, 4]); return lands("exalted") && lastCard().split("let them close").length === 2; })());
      await SAM.setActorData(npc("reOld", "tyrant"), { signs: ["A wording no version has any more.", R.ARCHETYPE_TELLS.tyrant[0]] });
      ok(`a sign whose wording is gone (an older version's) is dropped, not shown in English`, SAM.getSigns(game.actors.get("reOld")).join() === R.ARCHETYPE_TELLS.tyrant[0]); }
    await roll(p, npc("rT", "tyrant"), { technique: "argument" }, [19]);
    ok(`…and only a Read notices: an ask shows no sign`, !/You notice:/.test(lastCard()));

    // What a miss costs is the way you read them.
    const q1 = pc("rQ1"), cold = npc("rC1", "machiavellian");      // hurts: Insecure
    await roll(q1, cold, { technique: "provoke" }, [2]);
    ok(`provoke and miss: they don't take the bait, and you're left with an emotion — no String`, R.TSLEmotions.has(q1, "insecure") && SS.countOn("rC1", "rQ1") === 0 && /don(?:'|&#39;)t take the bait/.test(lastCard()));
    const q2 = pc("rQ2"), stern = npc("rC2", "dogmatic");          // key Pressure, wall Reason: the heart meets nothing
    await roll(q2, stern, { technique: "confide" }, [2]);
    ok(`confide and miss: they know how you feel, and told you nothing — a String on you, and no emotion`, SS.countOn("rC2", "rQ2") === 1 && R.TSLEmotions.of(q2).length === 0 && /Now they know how you feel/.test(lastCard()) && /they told you nothing/.test(lastCard()));
    const q3 = pc("rQ3"), proud = npc("rC3", "tyrant");            // key Heart, wall Pressure: Reason meets nothing
    await roll(q3, proud, { technique: "question" }, [2]);
    const guarded = T.preview(q3, proud, { technique: "argument" }), unguarded = T.preview(q1, proud, { technique: "argument" });
    ok(`question and miss: they're on their guard against you — no emotion, no String; your next roll against them is ${R.WARY_DC} harder (DC ${unguarded.dc} → ${guarded.dc}), nobody else's`,
      R.TSLEmotions.of(q3).length === 0 && SS.countOn("rC3", "rQ3") === 0 && /on their guard/.test(lastCard()) && SAM.isWary(proud, "rQ3") && !SAM.isWary(proud, "rQ1")
      && guarded.dc === unguarded.dc + R.WARY_DC && guarded.dcMods.some((m) => /on their guard/.test(m.label)));
    await roll(q3, proud, { technique: "read" }, [15]);
    ok(`…and it drops once that roll is made`, !SAM.isWary(proud, "rQ3") && T.preview(q3, proud, { technique: "argument" }).dc === unguarded.dc);
    const into = await roll(q3, npc("rC4", "tyrant"), { technique: "provoke" }, [15, 3]);
    ok(`a read by an approach meets their nature: provoking a Tyrant runs into their wall — the worse of two dice, and the dice show it`,
      into.rel === "wall" && into.natureDie === 3 && SAM.getKnown(game.actors.get("rC4")).wall);
    const open = await roll(q3, npc("rC5", "tyrant"), { technique: "confide" }, [4, 20]);
    ok(`…confiding in one turns their key: the better of two — a strong read wins no String, even on a 20`,
      open.rel === "key" && open.grade === "strong" && SAM.getKnown(game.actors.get("rC5")).key && SS.countOn("rQ3", "rC5") === 0);

    // The party's guess: a theory the form follows; the dice say when it doesn't fit.
    const gp = pc("rG"), who = npc("rW", "duelist");               // key Pressure, wall Heart
    ok(`with no guess the odds know nothing of their nature`, T.guessRelation(who, "pressure") === null && !T.chance(gp, who, { technique: "demand" }).guessed);
    await T.guess(gp, who, "tyrant");                               // wrong: a Tyrant's wall is Pressure
    const theory = T.chance(gp, who, { technique: "demand" });
    ok(`the party guesses "Tyrant": the odds follow the guess — Pressure pencilled as their wall — and say it's a guess`,
      SAM.getGuess(who)?.id === "tyrant" && T.guessRelation(who, "pressure") === "wall" && theory.rel === "wall" && theory.guessed && theory.mode === "dis");
    await roll(gp, who, { technique: "demand", size: "small" }, [12, 17]);
    ok(`…the roll follows the truth (their key: the better die) — and the card says it doesn't fit the guess`, SAM.getKnown(who).key && /doesn(?:'|&#39;)t fit your guess/.test(lastCard()));
    await T.guess(gp, who, "duelist");
    await roll(gp, who, { technique: "appeal", size: "small" }, [12, 3]);
    ok(`…a right guess: the next roll fits it; once key and wall are known the nature is named, and the guess has done its work`,
      /fits your guess/.test(lastCard()) && SAM.isRevealed(who) && SAM.getGuess(who) === null && T.guessRelation(who, "pressure") === null);
    const cardsThen = globalThis.__cards.length;
    const quiet = npc("rS", "hermit");
    const shownOk = await T.showSign(quiet, R.ARCHETYPE_TELLS.hermit[0]);
    ok(`the GM lets a sign show in the talk — no roll: one slim line for the table, and the party keeps it; the same one twice is nothing`,
      shownOk && SAM.getSigns(quiet).join() === R.ARCHETYPE_TELLS.hermit[0] && globalThis.__cards.length === cardsThen + 1 && /You notice/.test(lastCard())
      && !(await T.showSign(quiet, R.ARCHETYPE_TELLS.hermit[0])) && globalThis.__cards.length === cardsThen + 1);
  }

  // ═══ Gambits ════════════════════════════════════════════════════════════════
  {
    const p = pc("gP"), h = npc("gH", "hermit");          // wall Pressure
    const open = T.preview(p, h, { technique: "blackmail" });
    ok(`Blackmail is never locked: what you hold over them may have come from anyone — the GM decides if it bites; with nothing on record, no lever`,
      !open.blocked && open.bare && open.lever === null);
    await SAM.setKnown(h, { fear: true });
    const pv = T.preview(p, h, { technique: "blackmail" });
    ok(`…their Fear, once on record, plays on it (+${R.LEVER_BONUS})`, !pv.blocked && !pv.bare && pv.lever === "fear" && pv.mod === open.mod + R.LEVER_BONUS);
    await roll(p, h, { technique: "blackmail", size: "costly" }, [17, 15]);
    ok(`Blackmail lands strong: a String on them, and one on you (they'll pay you back) — whether they're your Enemy now is the GM's to say`, SS.countOn("gP", "gH") === 1 && SS.countOn("gH", "gP") === 1 && bond("gH", "gP") === "stranger1" && /never forgive/.test(lastCard()));
    const p2 = pc("gQ"), h2 = npc("gH2", "hermit");
    await SS.add("gQ", "gH2", 1);
    await roll(p2, h2, { technique: "blackmail", size: "costly" }, [3, 2], ["keep"]);
    ok(`Blackmail called badly: a String on you; the bond is left to the GM`,
      SS.countOn("gH2", "gQ") === 1 && BS.find("gH2", "gQ")?.type !== "enemy" && /they think you(?:'|&#39;)re bluffing/.test(lastCard()) && !/door is closed/.test(lastCard()));
    const c = npc("gC", "caretaker");                     // key Heart
    ok(`Seduce is never locked either — on charm alone, with no lever`, !T.preview(p, c, { technique: "seduce" }).blocked && T.preview(p, c, { technique: "seduce" }).bare && T.preview(p, c, { technique: "seduce" }).lever === null);
    const charm = pc("gP7"), cold = npc("gC7", "hermit");   // nothing known, nothing between them
    await roll(charm, cold, { technique: "seduce", size: "costly" }, [3]);
    ok(`…refused on charm alone: no heartbreak — the nature's own emotion (Hopeless is the Hermit's), and a String on you`,
      /isn(?:'|&#39;)t charmed/.test(lastCard()) && !/heartbreak/.test(lastCard()) && SS.countOn("gC7", "gP7") === 1);
    await SAM.setKnown(c, { desire: true });
    await roll(p, c, { technique: "seduce", size: "small" }, [8, 12]);
    ok(`Seduce lands: they do it for you, no price — and all in always binds you: they take a String on you; the roll doesn't make you anything to each other`,
      BS.find("gC", "gP")?.type !== "friend" && /for you/.test(lastCard()) && SS.countOn("gC", "gP") === 1 && /You let them close/.test(lastCard()));
    const i = npc("gI", "exalted");                       // Idol: key Heart
    await SAM.setKnown(i, { desire: true });
    await roll(p, i, { technique: "seduce", size: "costly" }, [2, 3]);
    ok(`Seduce fails: they turn down what you held out — they know how you feel now, a String on you`,
      SS.countOn("gI", "gP") === 1 && /turns it down/.test(lastCard()) && /Now they know how you feel/.test(lastCard()));
    const s = npc("gS", "machiavellian");                 // Schemer: wall Reason
    await roll(p, s, { technique: "deceive", approach: "reason", size: "costly" }, [18, 16]);
    ok(`Deceive lands (even into their wall): they believe it — the lie is on record, and wins no String: a lie is no hold on anyone`,
      T.lies(s).length === 1 && /The lie holds/.test(lastCard()) && SS.countOn("gP", "gS") === 0);
    await SS.add("gP", "gS", 1);                           // a String won honestly, before the lie comes out
    await T.exposeLie(s, T.lies(s)[0].id);
    ok(`the GM brings the lie out: an Enemy — the liar loses their String on them, and they take one on the liar`, T.lies(s).length === 0 && SS.countOn("gS", "gP") === 1 && SS.countOn("gP", "gS") === 0 && bond("gS", "gP") === "enemy2" && /The lie comes out/.test(lastCard()) && /loses their String on them/.test(lastCard()));
    const m = npc("gM", "martyr");
    await roll(p, m, { technique: "deceive", size: "costly" }, [3]);
    ok(`Deceive caught: their emotion on you (and, badly caught, a String) — whether they'll listen again is the GM's call`, SS.countOn("gM", "gP") === 1 && /catches the lie/.test(lastCard()) && R.TSLEmotions.has(p, "guilty") && !/door is closed/.test(lastCard()));
    // A lie is told some way — and their key and wall count for that way.
    const lk = npc("gLk", "machiavellian"), lw = npc("gLw", "machiavellian");  // Schemer: key Heart, wall Reason
    const sob = await roll(pc("gQ1"), lk, { technique: "deceive", approach: "heart", size: "small" }, [4, 17]);
    ok(`a lie told through their key (a sob story to a Schemer): advantage — and the party learns the key; the card says how it was told`,
      sob.rel === "key" && sob.natural === 17 && SAM.getKnown(lk).key && /Deceive<small>Heart/.test(lastCard()));
    const forged = await roll(pc("gQ2"), lw, { technique: "deceive", approach: "reason", size: "small" }, [17, 4]);
    ok(`the same lie through their wall (forged proof): disadvantage`, forged.rel === "wall" && forged.natural === 4 && SAM.getKnown(lw).wall);
    const lb = npc("gLb", "hermit"), lq = pc("gQ3");
    await BS.add("gQ3", "gLb", { type: "friend", attitude: 2 });
    await R.TSLEmotions.add(lb, "frightened");
    const lieParts = (way) => T.preview(lq, lb, { technique: "deceive", approach: way }).parts.map((x) => x.label).join();
    ok(`the bond and what they feel count for the way it was told: a friend's lie through Heart +●; a bluff at the Frightened plays on their fear`,
      /bond/.test(lieParts("heart")) && !/bond/.test(lieParts("pressure")) && R.TSLEmotions.opening(lq, lb, "pressure") === "frightened" && !R.TSLEmotions.opening(lq, lb, "heart"));
    ok(`a lie told no particular way is a normal roll, against the same DC`, T.preview(lq, lb, { technique: "deceive" }).approach === null && T.relation(lb, null) === "plain");
    ok(`a maneuver with its own approach ignores what the form says`, T.preview(lq, lb, { technique: "demand", approach: "heart" }).approach === "pressure");
    const lt = npc("gLt", "hermit");                      // Hermit: Heart is a normal roll, and they harden before witnesses
    await roll(pc("gQ4"), lt, { technique: "deceive", approach: "heart", size: "costly" }, [20]);
    ok(`the card speaks of a lie, not a deal: they believe it, a big lie — and even a 20 wins no String on them`,
      /They believe it/.test(lastCard()) && /Deceive<small>Heart · Big lie/.test(lastCard()) && !/They believe you/.test(lastCard()) && SS.countOn("gQ4", "gLt") === 0);
    // A lie on record comes out by itself when its teller slips badly against them.
    const slip = pc("gQ6"), mark = npc("gLv", "broker");
    await roll(slip, mark, { technique: "deceive", approach: "reason", size: "small" }, [15, 15]);
    const told = T.lies(mark).length;
    await roll(slip, mark, { technique: "demand", size: "costly" }, [10]);
    const stillHeld = T.lies(mark).length;
    await roll(slip, mark, { technique: "demand", size: "costly" }, [1]);
    ok(`a lie they believe holds through a plain miss — and comes out by itself on a bad one: no need for the GM to remember it`,
      told === 1 && stillHeld === 1 && T.lies(mark).length === 0 && /The lie comes out/.test(lastCard()) && SS.countOn("gLv", "gQ6") === 1);
    await roll(pc("gQ5"), npc("gLu", "hermit"), { technique: "deceive", approach: "heart", size: "costly", witnesses: true }, [6]);
    ok(`caught before witnesses: you're shamed for being caught, not for being refused`, /Caught/.test(lastCard()) && /Caught lying in front of everyone/.test(lastCard()) && !/Refused in front of everyone/.test(lastCard()));
    await roll(pc("gQ6"), npc("gLv", "duelist"), { technique: "deceive", approach: "reason", size: "costly", witnesses: true }, [8]);
    ok(`believed before witnesses on a plain win: no String — the crowd adds none of its own`, !/Everyone saw/.test(lastCard()) && SS.countOn("gQ6", "gLv") === 0);
  }

  // ═══ No Deal (gone 2026-11-15: «Прибрати угоду») ═══════════════════════════
  {
    const u = npc("dY", "tyrant"), up = pc("dZ");
    const against = T.preview(up, u, { technique: "argument", size: "against" });
    ok(`no Deal: Reason has its Argument and no all-in; an Argument against their interests is never locked — it only says there's nothing on record to lean on`,
      !R.TECHNIQUES.bargain && !against.blocked && against.bareAsk && T.preview(up, u, { technique: "bargain" }).technique === "appeal");
    ok(`…and nothing tracks a word given any more`, typeof T.deals === "undefined" && typeof T.settleDeal === "undefined");
  }

  // ═══ An Argument: they see it your way ═══════════════════════════════════════
  {
    const p = pc("eaP"), t = npc("eaT", "tyrant");            // the Tyrant takes Reason as a normal roll
    const hit = await roll(p, t, { technique: "argument", size: "costly" }, [8], ["pay"]);
    ok(`an Argument lands: no word given, no String either way — their price paid; and the roll names no bond`, hit.grade === "success" && SS.countOn("eaT", "eaP") === 0 && !BS.find("eaT", "eaP")
      && /for a price/.test(lastCard()));
    const b = npc("eaB", "broker");
    const dlgBefore = globalThis.__dialogs.length;
    await roll(pc("eaQ"), b, { technique: "argument", size: "small" }, [15, 2]);
    const asked = globalThis.__dialogs.slice(dlgBefore).some((d) => /the price of a yes/.test(d.title ?? "") && d.buttons?.terms && d.buttons?.pay);
    ok(`a strong one: their price still stands — give up the String the win is worth and pay nothing`,
      asked && /asks no price: eaQ gave up the String/.test(lastCard()) && SS.countOn("eaQ", "eaB") === 0 && !BS.find("eaB", "eaQ") && SAM.getKnown(b).price);
    { const strongDlg = globalThis.__dialogs.slice(dlgBefore).find((d) => d.buttons?.terms);   // the Broker's price is a debt: paying it gives them a String, too
      ok(`…and the dialog says all of it in one breath: the String is yours, a debt gives them one, or give yours up`,
        (strongDlg?.content.match(/Pay, and/g) ?? []).length === 1 && T.priceOf(b).string === /they take one on you, too/.test(strongDlg.content)); }
    const q2 = pc("eaQ2");
    await roll(q2, b, { technique: "argument", size: "small" }, [15, 2], ["pay"]);
    ok(`…or pay it and keep the String`, /for a price/.test(lastCard()) && /keeps the String/.test(lastCard()) && SS.countOn("eaQ2", "eaB") === 1 && BS.find("eaB", "eaQ2")?.type === "stranger");
    const dlgCap = globalThis.__dialogs.length;
    await roll(q2, b, { technique: "argument", size: "small" }, [15, 2]);
    ok(`…with a String on them already, there's none to win: the strong yes has no price, nothing to choose — and the card doesn't speak of a String given up`,
      !globalThis.__dialogs.slice(dlgCap).some((d) => /the price of a yes/.test(d.title ?? "")) && /the win was that strong/.test(lastCard()) && !/gave up/.test(lastCard()) && SS.countOn("eaQ2", "eaB") === 1);
    const m = npc("eaM", "tyrant");
    await roll(pc("eaR"), m, { technique: "argument", size: "small" }, [2]);
    ok(`a plain miss: they out-argue you — no emotion, no String (an emotion takes a bad miss)`, SS.countOn("eaM", "eaR") === 0 && R.TSLEmotions.of(game.actors.get("eaR")).length === 0);
  }

  // ═══ How they feel about you counts ══════════════════════════════════════════
  {
    const p = pc("hoP"), foe = npc("hoF", "hermit"), pal = npc("hoG", "hermit");
    await BS.add("hoP", "hoF", { type: "enemy", attitude: 2 });
    await BS.add("hoP", "hoG", { type: "friend", attitude: 2 });
    const bondOf = (npcA, tech) => T.preview(p, npcA, { technique: tech, approach: tech === "deceive" ? "heart" : null }).parts.filter((x) => /bond/.test(x.label)).reduce((a, x) => a + x.value, 0);
    ok(`an Enemy won't hear you out: −● on anything but Pressure (Appeal ${bondOf(foe, "appeal")}, Argument ${bondOf(foe, "argument")}, a lie through Heart ${bondOf(foe, "deceive")}) — and +● on Pressure (${bondOf(foe, "demand")})`,
      bondOf(foe, "appeal") === -2 && bondOf(foe, "argument") === -2 && bondOf(foe, "deceive") === -2 && bondOf(foe, "demand") === 2);
    ok(`an Enemy gives you nothing to read: −● Insight on a Read (${bondOf(foe, "read")})`, bondOf(foe, "read") === -2);
    ok(`a Friend: +● on Heart, +● when Persuasion rolls (an Argument ${bondOf(pal, "argument")}) — not twice on an Appeal (${bondOf(pal, "appeal")}) — and −● when Intimidation rolls (a Demand ${bondOf(pal, "demand")})`,
      bondOf(pal, "appeal") === 2 && bondOf(pal, "argument") === 2 && bondOf(pal, "demand") === -2);
    const c = npc("hoC", "hermit");
    await roll(p, c, { technique: "demand", size: "small" }, [12, 9]);
    ok(`a Demand names no bond: the one it pressed is no Rival — only what the String made them (${bond("hoC", "hoP")})`, BS.find("hoC", "hoP")?.type !== "rival");
    const close = npc("hoK", "broker");
    await BS.add("hoP", "hoK", { type: "family", attitude: 1 });
    await roll(p, close, { technique: "demand", size: "small" }, [18]);
    ok(`pressing your own family wins — and leaves you Guilty`, R.TSLEmotions.of(p).some((e) => e.id === "guilty" && e.by === "hoK") && /someone close to you/.test(lastCard()));
    await R.TSLEmotions.clear(p, "guilty");
  }

  // ═══ Their wall: no backing ══════════════════════════════════════════════════
  {
    const p = pc("wbP");
    p.system.skills.prf = { total: 4, proficient: 1 };
    const r = await roll(p, npc("wbD", "duelist"), { technique: "appeal", size: "small" }, [15, 15]);   // Duelist: wall Heart
    ok(`into their wall the second skill doesn't back you: 15 + 7 + 3 − 3 = ${r.total}, and the card says so`, r.rel === "wall" && r.wallLost === 3 && r.total === 22 && /Performance doesn(?:'|&#0?39;)t help/.test(lastCard()));
    const k = await roll(p, npc("wbT", "tyrant"), { technique: "appeal", size: "small" }, [15, 15], ["pay"]);   // Tyrant: key Heart
    ok(`…on their key it does`, k.rel === "key" && !k.wallLost && k.total === 25);
  }

  // ═══ Balance across the levels: the targets ═════════════════════════════════
  {
    settingsMap.set("tsl-social-conflict.socialDcBonus", 0);
    const tiers = [[1, 2, 3, 2], [5, 3, 4, 2], [9, 4, 5, 3], [13, 5, 5, 4], [17, 6, 5, 5]];
    const seen = [];
    let wallOk = true, gapOk = true, keyOk = true, oneOk = true, knowOk = true;
    for (const [lvl, pb, cha, stat] of tiers) {
      const who = (id, per, prf) => makeActor(id, { cha }, { prof: pb, skills: { per: { total: per, proficient: 1 }, prf: { total: cha, proficient: prf ? 1 : 0 } } });
      const both = who(`baB${lvl}`, cha + pb, true), one = who(`baO${lvl}`, cha + pb, false), weak = who(`baW${lvl}`, 1 + pb, false);
      const them = (arch) => { const a = makeActor(`ba${arch}${lvl}`, { wis: stat }, { npc: true, prof: pb }); a.flags["tsl-social-conflict"] = { socialFencing: { archetypeId: arch, known: { key: true, wall: true, desire: true } } }; return a; };
      const keyN = them("tyrant"), wallN = them("duelist"), plainN = them("hermit");
      const pct = (a, n, lever) => T.chance(a, n, { technique: "appeal", lever }).p * 100;
      const w = pct(both, wallN), pl = pct(both, plainN), o = pct(one, plainN), oKey = pct(one, keyN), wk = pct(weak, keyN, "desire");
      seen.push(`L${lvl} ${Math.round(w)}/${Math.round(pl)}/${Math.round(o)}/${Math.round(wk)}`);
      if (w > 50) wallOk = false;
      if (pl - w < 30) gapOk = false;
      if (oKey - o < 20) keyOk = false;
      if (o < 50 || o > 70) oneOk = false;
      if (Math.round(wk) < Math.round(pl) - 15) knowOk = false;   // whole points, as the odds are shown
    }
    ok(`balance, levels 1–17 (wall / plain with both skills / plain with one / a weak one with key and lever): ${seen.join(", ")}`, true);
    ok(`…no one rolls above 50% into a wall, however trained`, wallOk);
    ok(`…the nature always decides: wall to plain is at least 30 points, plain to key at least 20 for a one-skill face`, gapOk && keyOk);
    ok(`…a one-skill face stays at 50–70% at every level: the DC keeps up`, oneOk);
    ok(`…knowing the person stays within 15 points of the best-trained face going in blind`, knowOk);
  }

  // ═══ “Are they telling the truth?” ═══════════════════════════════════════════
  {
    const p = pc("trP"), n = npc("trN", "hermit");
    ok(`a Read can always ask if they're telling the truth — it's about this moment, not the person`, T.openQuestions(n).at(-1) === "truth" && !R.READ_ORDER.includes("truth"));
    await roll(p, n, { technique: "read" }, [14]);
    const truthCard = globalThis.__cards.at(-1);
    ok(`…the card waits for the GM's word; nothing goes on record, and it can be asked again`, /Are they telling the truth\?/.test(lastCard()) && /data-tsl-truth/.test(lastCard()) && /The GM is about to say/.test(lastCard())
      && truthCard.flags?.[SCOPE]?.truth?.npcId === "trN" && truthCard.flags[SCOPE].truth.done === null && !SAM.getKnown(n).truth && T.openQuestions(n).includes("truth"));
    { const msg = { content: truthCard.content, flags: truthCard.flags, update: async (d) => { Object.assign(msg, { said: d }); msg.content = d.content; } };
      game.user.isGM = false; const byPlayer = await T.tellTruth(msg, "no"); game.user.isGM = true;
      const done = await T.tellTruth(msg, "no");
      ok(`…one click of the GM's says it on the card, to everyone, with what they saw; a player can't`, byPlayer === false && done === true && /It's a lie\./.test(msg.content) && !/data-tsl-truth/.test(msg.content)
        && R.TRUTH_HINTS.no.some((l) => msg.content.includes(foundry.utils.escapeHTML(l))) && msg.said[`flags.${SCOPE}.truth.done`] === "no");
      ok(`…twenty lines for each answer, none twice`, ["yes", "no", "part"].every((k) => new Set(R.TRUTH_HINTS[k]).size === 20)); }
    await SAM.setActorData(n, { intent: "Sell the map twice" });
    await roll(p, n, { technique: "read" }, [20]);
    ok(`…and so can "what are they after right now?" — their Agenda, if the GM wrote one`, /What do they want from us right now\?/.test(lastCard()) && /Sell the map twice/.test(lastCard()) && !SAM.getKnown(n).intent && T.openQuestions(n).includes("intent"));
    await SAM.setActorData(n, { intent: "" });
    await roll(p, n, { technique: "read" }, [20]);
    ok(`…with none written, a standard line of their nature's is the answer — the players always have something to go on`, /By the look of it/.test(lastCard()) && R.READ_HINTS.hermit.intent.some((l) => lastCard().includes(foundry.utils.escapeHTML(l))));
  }

  // ═══ What the talk did — the GM marks it, no roll ═════════════════════════════
  {
    const TE = R.TSLEmotions;
    const p = pc("prP"), q = pc("prQ"), d = npc("prD", "broker");
    const pct = (x) => `${Math.round(x * 100)}%`;
    const before = T.chance(q, d, { technique: "demand" }).p;
    const marked = await TE.mark(d, "frightened");
    const after = T.chance(q, d, { technique: "demand" }).p;
    ok(`the words landed: the GM marks them Frightened — no roll — and every Pressure ask rolls with advantage, for anyone (Demand ${pct(before)} → ${pct(after)})`,
      marked === "added" && TE.has(d, "frightened") && /The words landed/.test(lastCard()) && /is <b>Frightened<\/b>/.test(lastCard())
      && T.chance(q, d, { technique: "demand" }).mode === "adv" && !T.preview(q, d, { technique: "demand" }).parts.some((x) => /Frightened/.test(x.label)) && after > before);
    const cards = globalThis.__cards.length;
    ok(`marking it again takes it back — quietly: a correction, no card`, (await TE.mark(d, "frightened")) === "removed" && !TE.has(d, "frightened") && globalThis.__cards.length === cards);
    const h = npc("prH", "hermit");
    await TE.mark(h, "guilty");
    ok(`Guilty is a state, toward everyone: whoever talks to them from the heart rolls with advantage — and nobody is asked “toward whom”`, TE.has(h, "guilty") && !/→/.test(lastCard())
      && T.chance(q, h, { technique: "appeal" }).open === "guilty" && T.chance(p, h, { technique: "appeal" }).open === "guilty");
    ok(`…the card says what it gives, what it takes — and, on an NPC, how to play on it: Insight with advantage, Deception with disadvantage`, /Gives:/.test(lastCard()) && /Takes:/.test(lastCard()) && lastCard().includes(foundry.utils.escapeHTML(R.EMOTIONS.guilty.opensText)) && /Insight with advantage/.test(lastCard()) && /Deception with disadvantage/.test(lastCard()));
    ok(`…marked again, it comes off`, (await TE.mark(h, "guilty")) === "removed" && !TE.has(h, "guilty"));
    game.user.isGM = false; d.isOwner = false;
    const byPlayer = await TE.mark(d, "angry");
    const own = await TE.mark(p, "hopeless");
    game.user.isGM = true; d.isOwner = true;
    ok(`a player can't put an emotion on someone else's character — only the GM can`, byPlayer === null && !TE.has(d, "angry"));
    ok(`…but on their own character they can, both ways`, own === "added" && TE.has(p, "hopeless"));
    await TE.unset(p, "hopeless");
  }

  // ═══ Before witnesses ═══════════════════════════════════════════════════════
  {
    const TE = R.TSLEmotions;
    const p = pc("wP"), d = npc("wD", "duelist"), t = npc("wT", "tyrant");   // Duelist bends +2, Tyrant hardens −2; Reason is plain to both
    const keys = (o) => Object.keys(o).sort().join();
    const pd = T.preview(p, d, { technique: "argument", witnesses: true }), pt = T.preview(p, t, { technique: "argument", witnesses: true });
    ok(`before witnesses the preview never consults the nature: a bending and a hardening one look alike`,
      pd.witnesses && pt.witnesses && keys(pd) === keys(pt) && pd.mod === pt.mod && !("audience" in pd));
    ok(`a Read has no witnesses`, T.preview(p, d, { technique: "read", witnesses: true }).witnesses === false);
    const r1 = await roll(p, d, { technique: "argument", size: "costly", witnesses: true }, [5], ["pay"]);
    ok(`the room tips the roll: 5 + 7 = 12, +2 before witnesses — it's easier with the Duelist, 14 is a hit`, r1.audience === 2 && r1.total === 14 && r1.grade === "success");
    ok(`…a plain yes wins no String (only a strong one does), and the party now knows how they take an audience`,
      SS.countOn("wP", "wD") === 0 && !/Everyone saw/.test(lastCard()) && /it went easier/.test(lastCard()) && SAM.getKnown(d).audience);
    pc("wX"); npc("wY", "duelist");
    await SS.add("wX", "wY", 1);
    ok(`…a String with no bond before makes them Strangers — so it shows in Bonds`, BS.find("wX", "wY")?.type === "stranger" && BS.find("wY", "wX")?.type === "stranger");
    const q = pc("wQ");
    const r2 = await roll(q, t, { technique: "argument", size: "costly", witnesses: true }, [8]);
    ok(`harder with the Tyrant (−2): 15 becomes 13 — a no before witnesses: you're Ashamed; a plain miss leaves nothing of their own`,
      r2.audience === -2 && r2.total === 13 && r2.grade === "failure" && !TE.has(q, "frightened") && TE.has(q, "insecure") && /Refused in front of everyone/.test(lastCard()));
    const r3 = await roll(pc("wR"), t, { technique: "argument", size: "costly" }, [8], ["pay"]);
    ok(`the same words in private: no audience, a plain hit — no String`, r3.audience === 0 && r3.grade === "success" && SS.countOn("wR", "wT") === 0);
    const sent = [], emit = game.socket.emit;
    game.socket.emit = (_n, msg) => sent.push(msg);
    const r4 = await roll(pc("wS"), d, { technique: "argument", size: "small", witnesses: true }, [9], ["pay"]);
    game.socket.emit = emit;
    ok(`witnesses add no String of their own; the Scene is told it was public`,
      (r4.grade === "success" || r4.grade === "strong") && SS.countOn("wS", "wD") === 1 && !/Everyone saw/.test(lastCard())
      && sent.some((m) => m.type === "SOCIAL_PULSE" && m.data.witnesses === true));
  }

  // ═══ No mask, no "after a no" (3.18) ═════════════════════════════════════════
  {
    const p = pc("mP");
    const sch = npc("mS", "machiavellian");
    await SAM.setActorData(sch, { maskId: "caretaker", stance: "firm" });     // what an older world kept
    ok(`the mask and the “after a no” stance are gone: nothing reads them, no Read asks about them`,
      SAM.getShown === undefined && SAM.getMask === undefined && SAM.getStance === undefined && !R.READ_QUESTIONS.mask && !R.READ_QUESTIONS.pressed
      && !T.openQuestions(sch).includes("mask") && !("maskId" in SAM.getCharacterNotes(sch)) && !("stance" in SAM.getCharacterNotes(sch)));
    await SAM.setKnown(sch, { key: true });
    await roll(pc("mQ"), sch, { technique: "argument", size: "costly" }, [5, 3]);
    ok(`once their key and wall are known, they're named — nothing else names them`, SAM.isRevealed(sch) && /Figured out/.test(lastCard()) && !/mask/i.test(lastCard()));
    await roll(p, npc("mF", "tyrant"), { technique: "argument", size: "against" }, [2]);
    ok(`a proud one refused something big: the module closes no door — whether they'll hear it again is the GM's call`, !/door is closed/.test(lastCard()) && !/done talking/.test(lastCard()));
  }

  // ═══ A strong Read: two answers, and still no String ═════════════════════════
  {
    const p = pc("sP"), b = npc("sB", "dogmatic");        // key Pressure, wall Reason: the heart meets nothing
    const r = await roll(p, b, { technique: "confide" }, [20]);
    ok(`a strong read by confiding: what opens them, then what they want — both told straight — and no String either way (a read wins none)`,
      r.grade === "strong" && r.questions.join() === "key,desire" && SAM.getKnown(b).desire && SAM.getKnown(b).key
      && !/data-tsl-tell/.test(lastCard()) && SS.countOn("sP", "sB") === 0 && SS.countOn("sB", "sP") === 0);
    makeActor("sX"); makeActor("sY");
    await BS.add("sX", "sY", { type: "stranger", attitude: 1 });
    const w = await BS.shift("sX", "sY", "warm");
    ok(`warmth names nothing: a Stranger stays a Stranger until someone says who they are`, w === null && bond("sX", "sY") === "stranger1");
  }

  // ═══ Emotions ═══════════════════════════════════════════════════════
  {
    const E = R.EMOTIONS, TE = R.TSLEmotions;
    ok(`five emotions, none of them “positive” (the user, 2026-12-27: «позитивні прибери, вони якось не пасують»): each a strength and a weakness, an opening, and what lets it go, as with a compulsion; no scars, and no riddle for a motto`,
      R.EMOTION_ORDER.length === 5 && Object.keys(E).length === 5 && !E.proud && !E.joyful && !E.hopeful && R.EMOTION_ORDER.every((id) => E[id].edge.length && E[id].flaw.length && E[id].edgeText && E[id].flawText && !E[id].theme
        && R.APPROACHES[E[id].opens] && E[id].clear && !E[id].drive && !("scar" in E[id]))
      && new Set(R.EMOTION_ORDER.map((id) => E[id].clear)).size === 5
      && R.EMOTION_ORDER.map((id) => E[id].label).join() === "Angry,Frightened,Guilty,Ashamed,Grieving"
      && typeof R.TSLEmotions.scars === "undefined" && typeof R.TSLEmotions.addScar === "undefined");
    ok(`…three give a power once per short rest: Anger one attack with advantage, Guilt a blow taken for an ally, Shame a Hide as a bonus action`,
      E.angry.power?.fx === "attack" && /reaction/.test(E.guilty.power?.text) && /Hide as a bonus action/.test(E.insecure.power?.text) && !E.frightened.power && !E.hopeless.power
      && /Disengage as a bonus action/.test(E.frightened.edgeText));
    ok(`every nature hurts with an emotion of its own`, R.SOCIAL_ARCHETYPES.every((a) => E[a.hurts]) && new Set(R.SOCIAL_ARCHETYPES.map((a) => a.hurts)).size === 5);
    globalThis.CONFIG = globalThis.CONFIG ?? {};
    CONFIG.statusEffects = [{ id: "dead", name: "Dead", img: "icons/svg/skull.svg" }];
    TE.registerStatuses(); TE.registerStatuses();
    ok(`all five join the Token HUD's statuses, once`, CONFIG.statusEffects.filter((x) => x.id.startsWith("tsl-emo-")).length === 5);

    const p = pc("eP"), q = pc("eQ"), n = npc("eN", "tyrant"), m = npc("eM", "martyr");
    const emo = (src, tgt, tech) => T.preview(src, tgt, { technique: tech }).emo;
    const nums = (src, tgt, tech) => T.preview(src, tgt, { technique: tech }).parts.filter((x) => /Angry|Grieving|Guilty/.test(x.label));
    await TE.add(p, "angry", { by: "eN" });
    ok(`Angry: Intimidation with advantage (a Demand rolls it), Insight with disadvantage (a Read rolls it); Persuasion untouched — and no number in the sum (the user: «плюси на емоції мені теж не подобаються»)`,
      emo(p, n, "demand").adv.join() === "Angry" && emo(p, n, "read").dis.join() === "Angry" && !emo(p, n, "appeal").adv.length && !emo(p, n, "appeal").dis.length
      && !nums(p, n, "demand").length && !nums(p, n, "read").length);
    { const odds = T.chance(p, n, { technique: "demand" }), calm = T.chance(q, n, { technique: "demand" });
      ok(`…the odds count it: a Demand rolls with advantage (${Math.round(calm.p * 100)}% → ${Math.round(odds.p * 100)}%)`, odds.mode === "adv" && calm.mode === "normal" && odds.p > calm.p); }
    await TE.add(q, "hopeless");
    ok(`Grieving — fearlessness without strength: Persuasion with disadvantage (an Argument rolls it)`, emo(q, n, "argument").dis.join() === "Grieving");
    await TE.add(q, "guilty", { by: "eM" });
    ok(`one at a time: Guilty pushes Grieving out — Guilt's strength is Insight (a Watch rolls it), its weakness Deception (a lie)`,
      TE.of(q).map((e) => e.id).join() === "guilty" && emo(q, n, "read").adv.join() === "Guilty" && emo(q, n, "deceive").dis.join() === "Guilty" && !emo(q, n, "argument").dis.length);
    await TE.add(n, "frightened", { by: "eP" });
    ok(`a Frightened NPC: Pressure against them rolls with advantage — for whoever talks to them`, R.TSLEmotions.opening(q, n, "pressure") === "frightened" && !R.TSLEmotions.opening(q, n, "heart"));
    await TE.add(m, "guilty", { by: "eP" });
    ok(`a Guilty NPC: Heart against them rolls with advantage, for whoever talks to them`, R.TSLEmotions.opening(p, m, "heart") === "guilty" && R.TSLEmotions.opening(q, m, "heart") === "guilty");
    // On the sheet, by itself: the system's own roll modes, ADD ±1 — so the system counts them as D&D does.
    const fxOf = (a, id) => a.effects.find((e) => e.flags?.[SCOPE]?.emotion?.id === id);
    const modes = (fx) => (fx?.changes ?? []).map((c) => `${c.key}=${c.value}`).sort().join(" ");
    ok(`on the sheet, by itself (a5e): Angry — Intimidation with advantage, Insight and Perception with disadvantage; every change ADD ±1, no number`,
      modes(fxOf(p, "angry")) === ["system.skills.ins.rollMode=-1", "system.skills.itm.rollMode=1", "system.skills.prc.rollMode=-1"].sort().join(" ")
      && fxOf(p, "angry").changes.every((c) => c.mode === 2) && /Gives:/.test(fxOf(p, "angry").description) && /To let it go:/.test(fxOf(p, "angry").description) && fxOf(p, "angry").description.includes(R.EMOTIONS.angry.clear)
      && /Fury/.test(fxOf(p, "angry").description) && /long rest/.test(fxOf(p, "angry").description));
    ok(`…a Frightened NPC's too: Perception with advantage — and Wisdom saves with disadvantage only while the one who frightened them is in sight (a second, silent effect; not on the emotion itself)`,
      modes(fxOf(n, "frightened")) === "system.skills.prc.rollMode=1" && /Disengage/.test(fxOf(n, "frightened").description));
    { // Fear's flaw follows sight: the one who frightened them on this map with them — the silent part comes; gone — it goes.
      const partOf = (a) => a.effects.find((e) => e.flags?.[SCOPE]?.emotionPart);
      const tokP = { actor: p, document: {} }, tokN = { actor: n, document: {} };
      await TE.refreshSight([tokP, tokN]);
      const inSight = partOf(n);
      await TE.refreshSight([tokN]);
      const outOfSight = partOf(n);
      const fq = pc("eFq"); await TE.add(fq, "frightened");
      ok(`…in sight, Wisdom saves with disadvantage (${modes(inSight)}); out of sight, nothing — and fear with no one to watch for takes it always`,
        modes(inSight) === "system.abilities.wis.save.rollMode=-1" && !inSight.statuses?.size && !outOfSight
        && modes(fxOf(fq, "frightened")) === ["system.abilities.wis.save.rollMode=-1", "system.skills.prc.rollMode=1"].sort().join(" ")); }
    game.system.id = "dnd5e";
    const d5 = modes({ changes: R.TSLEmotions.sheetChanges("hopeless") }), d5a = modes({ changes: R.TSLEmotions.sheetChanges("angry") });
    const d5s = modes({ changes: R.TSLEmotions.sheetChanges("insecure") });
    game.system.id = "a5e";
    ok(`…on dnd5e through its own keys: Grieving — can't be frightened, initiative and Persuasion with disadvantage; Angry — Insight and Perception with disadvantage`,
      d5 === ["system.attributes.init.roll.mode=-1", "system.skills.per.roll.mode=-1", "system.traits.ci.value=frightened"].sort().join(" ")
      && d5a.includes("system.skills.itm.roll.mode=1") && d5a.includes("system.skills.prc.roll.mode=-1"));
    ok(`…Ashamed — the user's own −1: to attack rolls and saving throws, as plain numbers; Stealth with advantage`,
      d5s.includes("system.skills.ste.roll.mode=1") && d5s.includes("system.bonuses.abilities.save=-1") && d5s.includes("system.bonuses.mwak.attack=-1") && d5s.includes("system.bonuses.rsak.attack=-1"));
    { // The same again, while they carry it: it simply stays (the second stage was dropped — the user, 2026-11-30).
      const again = await TE.add(p, "angry");
      ok(`already Angry, Angry again: it simply stays — one effect, nothing more (no second stage, no scars)`,
        again.added === false && !again.deepened && TE.has(p, "angry") && p.effects.filter((e) => e.flags?.[SCOPE]?.emotion?.id === "angry").length === 1
        && fxOf(p, "angry").name === "Angry" && !("stage" in fxOf(p, "angry").flags[SCOPE].emotion) && emo(p, n, "read").dis.join() === "Angry"
        && typeof TE.overwhelm === "undefined" && typeof TE.deepen === "undefined" && !("overwhelm" in T.preview(p, n, { technique: "argument" })));
      await TE.unset(p, "angry"); }
    { // Its power: once per short rest.
      const f = pc("ePow"); await TE.add(f, "angry");
      const used = await TE.usePower(f, "angry");
      const moment = f.effects.find((e) => e.flags?.[SCOPE]?.bondMoment);
      ok(`Fury — once per short rest: advantage on the next attack roll, on the sheet; a card says so`,
        used && TE.of(f)[0].used && moment?.flags[SCOPE].bondMoment.gifts.attack === true && modes(moment).includes("outgoing.rollMode=1") && /Fury/.test(lastCard()) && /short rest/.test(lastCard()));
      ok(`…not twice`, (await TE.usePower(f, "angry")) === false);
      ok(`…an attack ends the moment, any other roll doesn't`, R.TSLBondMoments.isAttack({ type: "attack" }) && R.TSLBondMoments.isAttack({ system: { rollData: [{ type: "attack" }] } })
        && !R.TSLBondMoments.isAttack({ system: { rollData: [{ type: "skillCheck" }] } }));
      await TE.restReady(f);
      ok(`…a short rest readies it again`, TE.of(f)[0].used === false); }
    await p.createEmbeddedDocuments("ActiveEffect", [{ name: "Ashamed", statuses: ["tsl-emo-insecure"] }]);
    ok(`a status toggled by hand on the HUD counts`, TE.has(p, "insecure"));
    await TE.unset(p, "insecure");
    await TE.add(p, "angry");
    { const before = globalThis.__dialogs.length, app = new R.SocialFencingApp(p);
      app._promptLetGo(p, "angry");
      const d = globalThis.__dialogs.slice(before).at(-1);
      ok(`letting one go is three buttons for the GM — done, just off, not yet — and the dialog says what has to be done`,
        Object.keys(d?.buttons ?? {}).join() === "act,off,cancel" && d.content.includes(foundry.utils.escapeHTML(R.EMOTIONS.angry.clear))); }
    { const n = globalThis.__cards.length; await TE.unset(p, "angry");
      ok(`…just off: quietly, no card and no reward`, !TE.has(p, "angry") && globalThis.__cards.length === n); }
    { const sh = pc("eSh"); sh.system.attributes.inspiration = false;
      await TE.add(sh, "insecure");
      await TE.clear(sh, "insecure");
      ok(`…done — support given, for Shame: one line in the chat, and Inspiration`, !TE.has(sh, "insecure") && sh.system.attributes.inspiration === true && /lets go of Ashamed/.test(lastCard()) && /It's done|It&#39;s done/.test(lastCard())); }
    { const q = pc("eInsp"); q.system.attributes.inspiration = false;
      await TE.add(q, "frightened");
      const r = await TE.clear(q, "frightened", "act");
      ok(`done in the scene — the GM's word — an emotion goes, and the character takes D&D Inspiration`,
        !TE.has(q, "frightened") && q.system.attributes.inspiration === true && r.inspired && /takes Inspiration/.test(lastCard()));
      await TE.add(q, "angry"); await TE.mark(q, "angry");
      ok(`…the GM's switch turned off only corrects a mistake: no line, no Inspiration`, !TE.has(q, "angry") && !/lets go of Angry/.test(lastCard())); }
    // A player can't shed one: they ask, the GM confirms (the user, 2026-11-19: «Інакше вони будуть кидати аби що щоб позбавитися емоції»).
    { const w = pc("eAsk"); w.system.attributes.inspiration = false; w.isOwner = true;
      await TE.add(w, "insecure", { by: "eN" });
      game.user.isGM = false;
      const dropTable = TE.canDrop(w, "insecure");
      const offByHand = await TE.mark(w, "insecure");
      await TE.requestLetGo(w, "insecure");
      game.user.isGM = true;
      const card = globalThis.__cards.at(-1);
      ok(`a player can't switch off what the table gave them — they say it's done, and a card waits for the GM`,
        !dropTable && offByHand === null && TE.has(w, "insecure") && card?.flags?.[SCOPE]?.letGo?.emotion === "insecure" && /data-tsl-letgo="yes"/.test(card.content));
      const html = { querySelectorAll: () => [] };
      ok(`…its buttons are the GM's (bound on render)`, typeof TE.bindLetGoCard === "function" && (TE.bindLetGoCard({ getFlag: () => card.flags[SCOPE].letGo }, html), true));
      await TE.clear(w, "insecure", "act");
      ok(`…the GM says yes: it goes, with Inspiration`, !TE.has(w, "insecure") && w.system.attributes.inspiration === true);
      game.user.isGM = false;
      await TE.mark(w, "hopeless", { by: "eAsk" });
      const mine = TE.canDrop(w, "hopeless");
      await TE.mark(w, "hopeless");
      game.user.isGM = true;
      ok(`…one a player put on their own character, they may take back (a mistake)`, mine && !TE.has(w, "hopeless")); }
    // A long rest calms what wasn't done — no reward.
    { const z = pc("eRest"); z.system.attributes.inspiration = false;
      await TE.add(z, "frightened");
      const n0 = await TE.restCalm(z);
      ok(`a long rest: the emotion not done passes by itself — no Inspiration`,
        n0 === 1 && !TE.has(z, "frightened") && z.system.attributes.inspiration === false && /passes after the rest/.test(lastCard()));
      ok(`…nothing to calm, nothing said`, (await TE.restCalm(z)) === 0); }
    // Old worlds: several emotions at once are cut to the newest, and every older one is written anew.
    { const o = pc("eOld");
      o.effects.push({ id: "old1", name: "Angry", flags: { [SCOPE]: { emotion: { id: "angry", fx: 3 } } }, statuses: new Set(["tsl-emo-angry"]), changes: [] });
      o.effects.push({ id: "old2", name: "Guilty", flags: { [SCOPE]: { emotion: { id: "guilty", fx: 3 } } }, statuses: new Set(["tsl-emo-guilty"]), changes: [] });
      o.effects.push({ id: "old3", name: "Scar — Flinch", flags: { [SCOPE]: { scar: "flinch", fx: 4 } }, changes: [] });
      const nOld = await TE.sync(o);
      ok(`an old world's character carrying two, and a scar: the newest emotion stays, written anew with its strength, weakness and drive — the scar goes`,
        nOld === 3 && TE.of(o).map((e) => e.id).join() === "guilty" && o.effects.find((e) => e.flags?.[SCOPE]?.emotion?.id === "guilty")?.flags[SCOPE].emotion.fx === R.EMOTION_FX_VERSION
        && !o.effects.some((e) => e.flags?.[SCOPE]?.scar)); }

    // Where they come from, on the real pipeline.
    const s1 = pc("eS"), t1 = npc("eT", "tyrant");                          // wall Pressure; hurts: Frightened
    await roll(s1, t1, { technique: "demand", size: "costly" }, [14, 3]);
    ok(`a missed Demand into the Tyrant's wall: their pushback leaves you Frightened`, TE.has(s1, "frightened") && /is <b>Frightened<\/b>/.test(lastCard()) && /They give an order in front of everyone/.test(lastCard()));
    const plain = await roll(s1, t1, { technique: "argument", size: "small" }, [2]);
    ok(`a plain miss while Frightened leaves nothing more`, plain.grade === "failure" && TE.of(s1).map((e) => e.id).join() === "frightened");
    await roll(s1, t1, { technique: "argument", size: "small" }, [1]);
    ok(`a bad miss (a 1) while still Frightened: Frightened again — it simply stays (no second stage, no scar)`,
      TE.of(s1).map((e) => e.id).join() === "frightened" && !/takes hold/.test(lastCard()) && !/scar/i.test(lastCard()));
    const s2 = pc("eU"), h = npc("eH", "hermit");
    await roll(s2, h, { technique: "read" }, [3]);
    ok(`a Read that misses costs no emotion`, TE.of(s2).length === 0);
    const c = npc("eC", "exalted");                                         // Idol hurts Insecure — but heartbreak is Hopeless
    await BS.add("eU", "eC", { type: "crush", attitude: 2 });               // nothing known of what they want: the Seduce leans on what's between them
    await roll(s2, c, { technique: "seduce", size: "costly" }, [1, 1]);
    ok(`a Seduce that leaned on what's between you, refused: a broken heart — Grieving (not the nature's Ashamed)`, TE.has(s2, "hopeless") && !TE.has(s2, "insecure") && /heartbreak/.test(lastCard()));
    const s2b = pc("eU2"), c2 = npc("eC2", "exalted");
    await SAM.setKnown(c2, { desire: true });
    await roll(s2b, c2, { technique: "seduce", size: "costly" }, [2, 3]);
    ok(`…one that played on their Desire is just a no: the nature's own emotion (Ashamed), no heartbreak`, TE.has(s2b, "insecure") && !TE.has(s2b, "hopeless") && /turns it down/.test(lastCard()));
    const s3 = pc("eV"), d = npc("eD", "duelist");                          // key Pressure
    for (let i = 0; i < 3; i++) await roll(s3, d, { technique: "demand", size: "small" }, [12, 12]);
    ok(`winning by Pressure costs: they hold a String on you — while you hold one on them (one each way)`, SS.countOn("eD", "eV") === 1 && SS.countOn("eV", "eD") === 1);
    const s4 = pc("eW"), b = npc("eB", "broker");
    await SAM.setKnown(b, { fear: true });
    await roll(s4, b, { technique: "blackmail", size: "costly" }, [16]);
    ok(`Blackmail lands: they're Frightened of you — and they'll pay you back (a String on you)`, TE.has(b, "frightened") && SS.countOn("eB", "eW") === 1);

    const g = npc("eG", "machiavellian"), liar = pc("eL");
    await g.setFlag(SCOPE, "lies", [{ id: "l1", byId: "eL", at: 1 }]);
    await T.exposeLie(g, "l1");
    ok(`a lie brought out leaves them Angry`, TE.has(g, "angry"));
  }

  // ═══ Bonds ══════════════════════════════════════════════════════════════════
  {
    for (const id of ["bA", "bB", "bC", "bD", "bE", "bF", "bG", "bH"]) makeActor(id);
    await BS.add("bA", "bB", { type: "friend", attitude: 2 });
    let s = await BS.shift("bA", "bB", "cool");
    ok(`the story cools a bond's degree (●● → ${s.strength}), on both sides — the type stays`, s.strength === 1 && BS.find("bB", "bA")?.attitude === 1 && bond("bA", "bB") === "friend1");
    s = await BS.shift("bA", "bB", "warm");
    ok(`…and warms it again (${s.strength})`, s.strength === 2 && bond("bA", "bB") === "friend2");
    ok(`moving the degree makes no bond where there was none`, (await BS.shift("bC", "bA", "cool")) === null && !BS.find("bC", "bA"));
    s = await BS.begin("bC", "bE", "friend");
    ok(`where they're nothing to each other, the story may begin it: Friends ●, on both sides`, s.created && bond("bC", "bE") === "friend1" && bond("bE", "bC") === "friend1");
    await BS.add("bE", "bF", { type: "friend", attitude: 1 });
    ok(`…but never renames one: a friendship stays a friendship`, (await BS.begin("bE", "bF", "rival")) === null && bond("bE", "bF") === "friend1");
    await BS.add("bG", "bH", { type: "rival", attitude: 1 });
    s = await BS.begin("bG", "bH", "enemy", 2);
    ok(`…a hostile turn on a hostile bond hardens it (Rival ● → ●●), still a Rival`, s?.strength === 2 && bond("bG", "bH") === "rival2");
    await BS.add("bC", "bD", { type: "mentor", attitude: 1 });
    ok(`a bond is mirrored with its counterpart type`, BS.find("bD", "bC")?.type === "protege");
  }

  // ═══ A bond's powers: ●● ability, ●●● signature (once per long rest), aura ════
  {
    ok(`every type but Stranger has its approach, an ●● ability, a ●●● signature and an aura`,
      R.BOND_TYPES.filter((t) => t.id !== "stranger").every((t) => SAM.bondApproach(t.id) && SAM.getBondAbility(t.id)?.text && SAM.getBondSignature(t.id)?.text && t.aura?.label)
      && !SAM.getBondAbility("stranger") && !SAM.getBondSignature("stranger"));
    ok(`every aura gives something for a fight: its own lever, +1 a ●, and a second from ●● — never past ±3`, R.BOND_TYPES.every((t) => !t.aura || (["attack", "damage", "ac", "save", "check"].includes(t.aura.per) && Object.keys(t.aura.plus ?? {}).length >= 1))
      && R.BOND_TYPES.every((t) => !t.aura || [1, 2, 3].every((n) => R.TSLBondAuras.leversOf(t.id, n)[t.aura.per] === n && Object.values(R.TSLBondAuras.leversOf(t.id, n)).every((v) => Math.abs(v) <= 3))));
    ok(`no aura gives attack rolls AND damage — one number on a status is the whole of it (the user, 2026-11-15)`,
      R.BOND_TYPES.every((t) => !t.aura || !(["attack", "damage"].every((k) => k in (R.TSLBondAuras.leversOf(t.id, 3) ?? {}))))
      && R.TSLBondAuras.leversOf("ally", 2).ac === 1 && R.TSLBondAuras.leversOf("ally", 2).damage === undefined
      && R.TSLBondAuras.leversOf("enemy", 2).init === 1 && R.TSLBondAuras.leversOf("enemy", 2).attack === undefined);
    const A = R.TSLBondAuras;
    ok(`a Lover close by: +1 AC at ●; +2 AC and +1 to attack rolls at ●●; +3 AC at ●●● — an Enemy pays for the tunnel vision (saves −1)`, A.leversOf("lover", 1).ac === 1 && A.leversOf("lover", 1).attack === undefined
      && A.leversOf("lover", 2).ac === 2 && A.leversOf("lover", 2).attack === 1 && A.leversOf("lover", 3).ac === 3 && A.leversOf("enemy", 1).save === -1 && A.leversOf("stranger", 3) === null);
    const p = pc("spP"), fr = pc("spF");
    await BS.add("spP", "spF", { type: "friend", attitude: 2 });
    const sigOf = () => BS.find("spP", "spF");
    ok(`at ●● the signature waits`, !(await R.TSLGMActions.handle({ action: "invokeSignature", args: { actorId: "spP", bondId: sigOf().id } })) && !sigOf().sigUsed);
    // ●● — the ability: once per long rest, and it does what it says by itself.
    await R.TSLEmotions.add(p, "insecure");
    await R.TSLGMActions.handle({ action: "invokeBond", args: { actorId: "spP", bondId: sigOf().id, tier: 2, emo: "insecure" } });
    ok(`●● is used: a Friend's “Steady me” lets the emotion go — and is spent until a long rest`,
      sigOf().abUsed && !R.TSLEmotions.has(p, "insecure") && /Steady me/.test(lastCard()) && /lets go of Ashamed/.test(lastCard()) && /long rest/.test(lastCard()));
    await R.TSLEmotions.add(p, "angry");
    const abCards = globalThis.__cards.length;
    await R.TSLGMActions.handle({ action: "invokeBond", args: { actorId: "spP", bondId: sigOf().id, tier: 2 } });
    ok(`…not twice`, globalThis.__cards.length === abCards && R.TSLEmotions.has(p, "angry"));
    await R.TSLEmotions.unset(p, "angry");
    await BS.clearUsed("spP");
    await R.TSLGMActions.handle({ action: "invokeBond", args: { actorId: "spP", bondId: sigOf().id, tier: 2 } });
    ok(`…with no emotion to let go, it gives heart instead: temporary hit points, three times your proficiency (${p.system.attributes?.hp?.temp})`, p.system.attributes?.hp?.temp === 3 * T.profBonus(p) && /temporary hit points/.test(lastCard()));
    await BS.update("spP", sigOf().id, { type: "ally", abUsed: false });
    const fxA = p.effects.length, fxB = fr.effects.length;
    await R.TSLGMActions.handle({ action: "invokeBond", args: { actorId: "spP", bondId: sigOf().id, tier: 2 } });
    ok(`…an Ally's “In sync” puts +2 on the next roll of both, on their sheets`, p.effects.length === fxA + 1 && fr.effects.length === fxB + 1 && p.effects.at(-1).flags?.[SCOPE]?.bondMoment?.gifts?.bonus === 2);
    p.effects.splice(fxA); fr.effects.splice(fxB);
    ok(`every ●● ability does something by itself, and says “once per long rest” by its button — none is left to “once per scene”`,
      Object.values(R.BOND_ABILITIES).every((a) => a.fx && (a.fx.self || a.fx.partner) && !/per scene|per turn/.test(a.text)));
    await BS.update("spP", sigOf().id, { type: "sworn", attitude: 3 });
    const fxBefore = p.effects.length;
    await R.TSLGMActions.handle({ action: "invokeSignature", args: { actorId: "spP", bondId: sigOf().id } });
    ok(`at ●●● it's called on: For the oath — advantage and +5 on the next roll, on the sheet; spent until a long rest`,
      sigOf().sigUsed && p.effects.length === fxBefore + 1 && p.effects.at(-1).flags?.[SCOPE]?.bondMoment && /For the oath/.test(lastCard()) && /long rest/.test(lastCard()));
    const cards = globalThis.__cards.length;
    await R.TSLGMActions.handle({ action: "invokeSignature", args: { actorId: "spP", bondId: sigOf().id } });
    ok(`…not twice`, globalThis.__cards.length === cards);
    await BS.update("spP", sigOf().id, { abUsed: true });
    // The rest itself readies them — the hooks the systems really fire.
    const restHooks = {};
    const hooksOn = Hooks.on;
    Hooks.on = (name, fn) => { (restHooks[name] ??= []).push(fn); return 1; };
    R.TSLBondPowers.registerRestHooks();
    Hooks.on = hooksOn;
    for (const fn of restHooks["a5e.restCompleted"] ?? []) fn({}, { data: { restType: "short" }, message: { speaker: { actor: "spP" } } });
    await new Promise((r) => setTimeout(r, 0));
    const afterShort = sigOf().sigUsed && sigOf().abUsed;
    for (const fn of restHooks["a5e.restCompleted"] ?? []) fn({}, { data: { restType: "long" }, message: { speaker: { actor: "spP" } } });
    await new Promise((r) => setTimeout(r, 0));
    ok(`a long rest readies both by itself — a5e's own hook (a5e.restCompleted: the rest type in its data, the actor on its chat message); a short rest doesn't`,
      afterShort && !sigOf().sigUsed && !sigOf().abUsed && !("a5e.actorRest" in restHooks));
    await BS.update("spP", sigOf().id, { sigUsed: true, abUsed: true });
    for (const fn of restHooks["dnd5e.restCompleted"] ?? []) fn(p, { longRest: true });
    await new Promise((r) => setTimeout(r, 0));
    ok(`…and dnd5e's (dnd5e.restCompleted, longRest)`, !sigOf().sigUsed && !sigOf().abUsed);
    // The bond on the token: two tokens 10 ft apart on a ready canvas.
    const was = { ready: canvas.ready, placeables: canvas.tokens.placeables, grid: canvas.grid };
    canvas.ready = true;
    canvas.grid = { measurePath: (pts) => ({ distance: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / 20 }) };   // 20 px a foot
    canvas.dimensions = { size: 100, distance: 5 };
    const at = (a, x, hidden = false, squares = 1) => ({ actor: a, center: { x, y: 0 }, document: { hidden, x: x - 50 * squares, y: -50 * squares, width: squares, height: squares } });
    canvas.tokens.placeables = [at(p, 0), at(fr, 200)];
    const wasCombat = game.combat;
    const statusOf = (a) => a.effects.filter((e) => e.flags?.[SCOPE]?.bondStatus);
    const hasAura = (a) => statusOf(a).length > 0;
    game.combat = null;
    p.effects.push({ id: "oldAura", name: "Bonds in reach", statuses: new Set(["tsl-bond-aura"]), flags: { [SCOPE]: { bondAura: true } } });
    await A._refresh();
    const outOfFight = hasAura(p) && hasAura(fr);
    ok(`close by, with no fight on, the bond is there all the same — it works everywhere; the single aura of 3.14 is gone`, outOfFight && !p.effects.some((e) => e.id === "oldAura"));
    game.combat = { started: true, scene: null };
    await A._refresh();
    const [aura] = statusOf(p), [liege] = statusOf(fr);
    ok(`the bond is a status on the token like any other: "${aura?.name}" — its own icon, tinted the way it runs, the aura on the sheet (●●●: +3 on its lever): ${aura?.description?.replace(/<[^>]+>/g, "") ?? "none"}`,
      !!aura && aura.name === "Sworn ●●● — spF" && [...aura.statuses].includes("tsl-bond-sworn") && aura.img === "modules/tsl-social-conflict/icons/glyphs/bond-sworn.svg"
      && !aura.tint && aura.changes.length > 0 && /Oathbound/.test(aura.description) && /\+3 to saving throws/.test(aura.description) && /\+1 AC/.test(aura.description)
      && aura.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS && aura.system?.effectType === "condition" && [...aura.statuses].includes("tsl-social"));
    { const dir = require("path").join(__dirname, "..", "icons", "glyphs");
      const used = [...R.BOND_TYPES.map((t) => t.statusImg), ...Object.values(R.EMOTIONS).map((e) => e.img)].map((p) => p.split("/").pop());
      const lic = fs.readFileSync(require("path").join(dir, "LICENSE.md"), "utf8");
      const svgs = used.filter((n) => fs.existsSync(require("path").join(dir, n))).map((n) => fs.readFileSync(require("path").join(dir, n), "utf8"));
      ok(`every status has its own badge, on disk and credited (game-icons.net, CC BY 3.0): ${used.length} badges, one picture each — no tint`,
        used.every((n) => fs.existsSync(require("path").join(dir, n)) && lic.includes(n)) && new Set(used).size === used.length && /CC BY 3\.0/.test(lic) && /game-icons\.net/.test(lic));
      ok(`…a plain white glyph, drawn as a5e draws its own statuses — no coloured shape behind it (the user: «бери другі значки, в стилі а5е!»)`,
        svgs.length === used.length && svgs.every((s) => !/<(circle|rect)\b/.test(s) && (s.match(/fill="#[0-9a-f]{6}"/gi) ?? []).every((f) => /#ffffff/i.test(f)))); }
    ok(`…and the other one carries it from their side: "${liege?.name}"`, !!liege && liege.name === "Liege ●●● — spP" && [...liege.statuses].includes("tsl-bond-liege") && aura.img !== liege.img);
    const fxCount = p.effects.length;
    let writes = 0;
    const upd = p.updateEmbeddedDocuments, crt = p.createEmbeddedDocuments;
    p.updateEmbeddedDocuments = async (...x) => { writes++; return upd(...x); };
    p.createEmbeddedDocuments = async (...x) => { writes++; return crt(...x); };
    await A._refresh();
    p.updateEmbeddedDocuments = upd; p.createEmbeddedDocuments = crt;
    ok(`…and nothing is written again while nobody moves`, writes === 0 && p.effects.length === fxCount && statusOf(p)[0] === aura);
    canvas.tokens.placeables = [at(p, 0), at(fr, 2000)];
    await A._refresh();
    ok(`…and comes off when they're 100 ft apart`, !hasAura(p) && !hasAura(fr));
    canvas.tokens.placeables = [at(p, 0), at(fr, 200)];
    await A._refresh();
    const backOn = hasAura(p);
    canvas.tokens.placeables = [at(fr, 200)];
    await A._refresh();
    ok(`…and off anyone taken off the map — nothing left behind on the sheet`, backOn && !hasAura(p) && !hasAura(fr));
    canvas.tokens.placeables = [at(p, 0), at(fr, 200, true)];
    await A._refresh();
    ok(`…a token the GM hid neither gives nor carries one — its place isn't given away`, !hasAura(p) && !hasAura(fr));
    canvas.tokens.placeables = [at(p, 0), at(fr, 200)];
    game.combat = null;
    await A._refresh();
    ok(`…and when the fight ends, standing together, they keep it`, hasAura(p) && hasAura(fr));
    // Several bonds close by: each its own status; together each lever stops at ±3.
    const fam = pc("spM");
    await BS.add("spP", "spM", { type: "family", attitude: 3 });
    canvas.tokens.placeables = [at(p, 0), at(fr, 200), at(fam, 240)];
    await A._refresh();
    const saves = statusOf(p).map((e) => e.changes.filter((c) => /abilities/.test(c.key) && /"save"/.test(c.value)).map((c) => Number(JSON.parse(c.value).formula)).reduce((s, v) => s + v, 0));
    ok(`two bonds close by: two statuses on the token; the saves they give stop at +3 together (${saves.join(" + ")})`, statusOf(p).length === 2 && saves.reduce((s, v) => s + v, 0) === 3);
    // Reach is counted between the tokens' edges: a dragon four squares wide, one empty square away.
    const big = npc("spBig"), small = pc("spSm");
    await BS.add("spSm", "spBig", { type: "rival", attitude: 1 });
    canvas.tokens.placeables = [at(big, 5000, false, 4), at(small, 5350)];          // centres 17.5 ft apart; edges 5 ft
    await A._refresh();
    ok(`reach is counted between the tokens' edges, not their centres: a dragon four squares wide, one square away, is in reach (${A.distance(canvas.tokens.placeables[0], canvas.tokens.placeables[1])} ft; centre to centre 17.5)`,
      A.distance(canvas.tokens.placeables[0], canvas.tokens.placeables[1]) === 5 && hasAura(small) && hasAura(big));
    // Between two NPCs it shows as well (hidden there until 3.18 — whoever tested with NPCs saw nothing).
    const n1 = npc("spN1"), n2 = npc("spN2");
    await BS.add("spN1", "spN2", { type: "ally", attitude: 1 });
    canvas.tokens.placeables = [at(n1, 1000), at(n2, 1100)];
    await A._refresh();
    const [secret] = statusOf(n1);
    ok(`between two NPCs the bond is a status on the token too — like any other`, !!secret && secret.changes.length > 0 && [...secret.statuses].includes("tsl-bond-ally")
      && secret.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS && secret.system?.effectType === "condition");
    // v14 draws an effect on the token only with showIcon ALWAYS: an emotion says so; one made before 3.15 gets it on the GM's load.
    const em = pc("spE");
    await R.TSLEmotions.mark(em, "angry", { title: "test" });
    const fresh = em.effects.find((e) => e.flags?.[SCOPE]?.emotion);
    em.effects.push({ id: "oldEmo", name: "Frightened", statuses: new Set(["tsl-emo-frightened"]), showIcon: 1, flags: { [SCOPE]: { emotion: { id: "frightened" } } } });
    await R.tidyStringsAndLeanings();
    ok(`an emotion shows on the token like any status (v14's showIcon)`, fresh?.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS);
    ok(`…and it is a status of the system's: a5e's own panel lists it (a "condition")`, fresh?.system?.effectType === "condition");
    { const redone = em.effects.find((e) => e.flags?.[SCOPE]?.emotion?.id === "frightened");
      ok(`…one made before is written anew on the GM's load — the newest one, as only one is carried: shown on the token, a status of the system's, with its strength and weakness`,
        !!redone && redone.id !== "oldEmo" && redone.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS && redone.system?.effectType === "condition"
        && redone.changes.length >= 1 && redone.changes.every((c) => c.mode === 2) && redone.flags[SCOPE].emotion.fx === R.EMOTION_FX_VERSION && R.TSLEmotions.of(em).length === 1); }
    game.combat = wasCombat;
    Object.assign(canvas, { ready: was.ready, grid: was.grid }); canvas.tokens.placeables = was.placeables;
  }

  // ═══ Bonds in reach, on screen: a status of the system's — no window of the module's ═══
  {
    const N = R.TSLBondNear, A = R.TSLBondAuras;
    const me = pc("nrP"), rival = npc("nrR"), pal = npc("nrF"), mentor = npc("nrM");
    await BS.add("nrP", "nrR", { type: "rival", attitude: 2 });
    await BS.add("nrP", "nrF", { type: "friend", attitude: 3 });
    await BS.add("nrP", "nrM", { type: "mentor", attitude: 1 });
    await SS.add("nrP", "nrR", 1);        // a String on the rival
    await SS.add("nrF", "nrP", 1);        // the friend holds one on Lyra
    const was = { ready: canvas.ready, placeables: canvas.tokens.placeables, controlled: canvas.tokens.controlled, grid: canvas.grid, user: game.user };
    canvas.ready = true;
    canvas.grid = { measurePath: (pts) => ({ distance: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / 20 }) };   // 20 px a foot
    canvas.dimensions = { size: 100, distance: 5 };
    const tk = (a, x) => ({ id: "t" + a.id, actor: a, center: { x, y: 0 }, x: x - 50, y: -50, w: 100, visible: true, document: { hidden: false, texture: { src: "" } } });
    const tMe = tk(me, 0), tR = tk(rival, 200), tF = tk(pal, 240), tM = tk(mentor, 2000);
    canvas.tokens.placeables = [tMe, tR, tF, tM];
    const ids = (list) => list.map((w) => w.partner.id).join(",");
    const mineNow = N.statusesOf(me);
    ok(`the rival and the friend are in reach, nearest first — the mentor 100 ft off is not: ${ids(mineNow)}`, ids(mineNow) === "nrR,nrF");
    const st = (id, list = mineNow) => A.statusData(me, list.find((w) => w.partner.id === id));
    const txt = (d) => d.description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const friendSt = st("nrF"), rivalSt = st("nrR");
    ok(`the status itself says everything the bond is right now — the aura, their guard, the Strings both ways, ●● and whether ●●● is ready: ${txt(friendSt)}`,
      /They have your back/.test(txt(friendSt)) && /\+3 to saving throws/.test(txt(friendSt)) && /\+1 AC/.test(txt(friendSt)) && /their guard is down for you: they(?:'|&#39;)re easier to move/.test(txt(friendSt)) && !/\bDC\b/.test(txt(friendSt)) && !/\bDC\b/.test(txt(rivalSt))
      && /Steady me/.test(txt(friendSt)) && /— ready/.test(txt(friendSt)) && /String on you/.test(txt(friendSt)) && !/String on them/.test(txt(friendSt))
      && /String on them/.test(txt(rivalSt)) && !/String on you/.test(txt(rivalSt)));
    ok(`it is one of the system's statuses: a5e lists it in its own Effects Panel (a "condition"), drawn on the token, and that panel can take it off without a throw (two statuses)`,
      friendSt.system?.effectType === "condition" && friendSt.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS
      && friendSt.statuses.join() === "tsl-bond-friend,tsl-social" && friendSt.img === "modules/tsl-social-conflict/icons/glyphs/bond-friend.svg" && !rivalSt.tint && rivalSt.img === "modules/tsl-social-conflict/icons/glyphs/bond-rival.svg");
    game.system.id = "dnd5e";
    ok(`…on dnd5e nothing of a5e's is written: the token and the sheet show it as they show any effect`, st("nrF").system === undefined && st("nrF").showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS);
    game.system.id = "a5e";
    ok(`a String changes what the status says, so it is written anew`, (await SS.add("nrP", "nrF", 1), st("nrF", N.statusesOf(me)).flags[SCOPE].bondStatus.sig !== friendSt.flags[SCOPE].bondStatus.sig));
    ok(`the module draws nothing of its own on the map: no corner panel, no setting for one`,
      ["panelHTML", "rowHTML", "pairs", "update", "register", "enabled"].every((k) => N[k] === undefined) && !fs.readFileSync(path.join(ROOT, "scripts", "main.js"), "utf8").includes("bondNearShow")
      && !fs.readFileSync(path.join(ROOT, "styles", "tsl.css"), "utf8").includes("tsl-bond-near"));
    ok(`the Chronicle shows what the token carries, with the same icon: ${mineNow.map((w) => w.type.label + " — " + w.partner.name).join(", ")}`,
      /tsl-bs-chip/.test(N.chipHTML(mineNow[0])) && /Rival/.test(N.chipHTML(mineNow[0])) && /<img class="tsl-bs-ico" src="modules\/tsl-social-conflict\/icons\/glyphs\/bond-rival\.svg"/.test(N.chipHTML(mineNow[0])));
    game.user = { id: "pl1", isGM: false, name: "Player" };
    tR.document.hidden = true;
    ok(`…a token the GM hid is never listed for a player`, ids(N.statusesOf(me)) === "nrF");
    tR.document.hidden = false; tF.visible = false;
    ok(`…nor one out of their sight`, ids(N.statusesOf(me)) === "nrR");
    tF.visible = true;
    settingsMap.set(`${SCOPE}.bondAuraRange`, 0);
    const off = N.statusesOf(me);
    ok(`auras off (reach 0): the bonds still show within 15 ft, with no aura claimed`, off.length === 2 && !/They have your back/.test(txt(st("nrF", off))));
    settingsMap.delete(`${SCOPE}.bondAuraRange`);
    game.user = was.user;
    Object.assign(canvas, { ready: was.ready, grid: was.grid }); canvas.tokens.placeables = was.placeables; canvas.tokens.controlled = was.controlled;
  }

  // ═══ 3.26: no long walls, no freezes, no silent Read, emotions that lift ═════
  {
    const TE = R.TSLEmotions, A = R.TSLBondAuras;
    // A crowd: ten friends close by.
    const hub = pc("crP"); const crowd = [];
    for (let i = 0; i < 10; i++) { const x = npc("crN" + i); x.name = "Friend " + i; crowd.push(x); await BS.add("crP", x.id, { type: i % 2 ? "friend" : "rival", attitude: i % 4 }); if (i < 6) await SS.add("crP", x.id, 1); }
    const want = BS.getList("crP").map((b) => ({ bond: b, partner: R.game?.actors?.get?.(b.targetActorId) ?? game.actors.get(b.targetActorId), type: SAM.getBondType(b.type), str: b.attitude, share: { attack: 1 }, dist: 5 }));
    const few = A.statuses(hub, want.slice(0, 4)), many = A.statuses(hub, want);
    ok(`up to four people close by — a status each; more — the three deepest keep theirs, the rest fold into one that still gives all they give: ${many.at(-1)?.data.name}`,
      few.length === 4 && few.every((x) => x.key !== "more") && many.length === 4 && many.at(-1).key === "more" && /7 more bonds/.test(many.at(-1).data.name)
      && many.at(-1).data.changes.length === want.map((w) => A.statusData(hub, w)).reduce((n, d) => n + d.changes.length, 0) - many.slice(0, 3).reduce((n, x) => n + x.data.changes.length, 0)
      && many.at(-1).data.flags[SCOPE].bondStatus.partnerId === "more" && many.at(-1).data.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS && /tsl-social/.test(many.at(-1).data.statuses.join())
      && many.slice(0, 3).every((x) => x.data.flags[SCOPE].bondStatus.strength === 3 || x.data.flags[SCOPE].bondStatus.strength === 2));

    // An emotion in another's place: one write on the actor, not two.
    const sw = pc("swP"); const calls = [];
    for (const k of ["createEmbeddedDocuments", "deleteEmbeddedDocuments", "updateEmbeddedDocuments"]) { const was = sw[k]; sw[k] = async (...a) => { calls.push(k.slice(0, 6)); return was(...a); }; }
    await TE.add(sw, "angry", { by: "crP" });
    const e0 = sw.effects.find((e) => e.flags?.[SCOPE]?.emotion); e0.flags[SCOPE].emotion.used = true;
    calls.length = 0;
    await TE.add(sw, "hopeless", { by: "crN1" });
    const e1 = sw.effects.filter((e) => e.flags?.[SCOPE]?.emotion);
    ok(`one emotion in another's place is one change on the actor (${calls.join()}) — the picture, the text, who caused it; a power spent stays with the old one`, calls.join() === "update" && e1.length === 1 && TE.of(sw)[0].id === "hopeless"
      && TE.of(sw)[0].by === "crN1" && !TE.of(sw)[0].used && /emo-hopeless/.test(e1[0].img) && [...e1[0].statuses].join() === "tsl-emo-hopeless");

    // A nature for everyone the GM plays.
    const blank = npc("blN"), hero = pc("blP");
    const born = SAM.getArchetype(blank);
    ok(`an NPC the GM never set up has a nature all the same, always the same one (${born?.label}) — nothing written; a player character has none`, !!born && SAM.getArchetype(blank).id === born.id && !SAM.natureChosen(blank)
      && !SAM.getActorData(blank).archetypeId && SAM.getArchetype(hero) === null
      && new Set(Array.from({ length: 200 }, (_, i) => SAM.bornNature({ id: "x" + i * 7919, type: "npc", hasPlayerOwner: false }).id)).size === 9);
    const silent = [];
    for (const way of ["read", "provoke", "confide", "question"]) for (let i = 0; i < 3; i++) {
      const x = npc(`bl${way}${i}`), y = pc(`bp${way}${i}`);
      await roll(y, x, { technique: way }, [18, 18]);
      if (!/tsl-x-hint|data-tsl-truth|You notice/.test(lastCard())) silent.push(way);
    }
    ok(`a Read that hits always shows something, with every field of the dossier empty${silent.length ? ` — silent: ${silent}` : ""}`, silent.length === 0);

    // Nothing good leaves an emotion: no Proud, no Hopeful, no Joyful (3.26's draft had them; the user turned them down).
    const pr = pc("lfP"), court = npc("lfN", "tyrant");
    await roll(pr, court, { technique: "argument", size: "small", witnesses: true }, [20], ["keep"]);
    const strongYes = TE.of(pr).length === 0 && TE.of(court).length === 0 && !/stands taller/.test(lastCard());
    const pr3 = pc("lfP3"), glad = npc("lfG", "tyrant"); await roll(pr3, glad, { technique: "appeal", size: "small" }, [20, 4], ["keep"]);
    const natural = TE.of(glad).length === 0 && TE.of(pr3).length === 0;
    const jo = pc("lfJ"), old = npc("lfO"); await BS.add("lfJ", "lfO", { type: "friend", attitude: 2 }); await SS.add("lfJ", "lfO", 1); await SS.invest(jo, old);
    ok(`a strong yes before witnesses, a natural 20 on what works best, a bond brought to ●●●: none leaves an emotion`, strongYes && natural && BS.getStrength("lfJ", "lfO") === 3 && TE.of(jo).length === 0);
    const left = pc("lfOld");
    left.effects.push({ id: "fxProud", name: "Proud", statuses: new Set(["tsl-emo-proud"]), flags: { [SCOPE]: { emotion: { id: "proud", by: null, fx: 6 } } } });
    await TE.add(left, "angry"); await TE.sync(left);
    ok(`…and one left over from the draft goes on the GM's load; Angry stays`, !left.effects.some((e) => e.id === "fxProud") && TE.has(left, "angry"));

    // Foundry's own ripple: a copy of the actor nobody has built, on a scene nobody looks at, is left alone.
    const src = fs.readFileSync(path.join(ROOT, "scripts", "main.js"), "utf8").match(/function tslLeaveUnbuiltTokensAlone\(\) \{[\s\S]*?\n\}/)[0];
    const seen = []; class Tok { constructor(n, lazy, view) { this.n = n; this.lazy = lazy; this.parent = { isView: view }; } get isLazyDelta() { return this.lazy; } _onUpdateBaseActor() { seen.push(this.n); } }
    const wasTok = CONFIG.Token; CONFIG.Token = { documentClass: Tok };
    new Function("game", src + "; tslLeaveUnbuiltTokensAlone();")({ modules: { get: () => null } });
    for (const t of [new Tok("far", true, false), new Tok("here", true, true), new Tok("built", false, false)]) t._onUpdateBaseActor();
    CONFIG.Token = wasTok;
    ok(`a change on an NPC reaches their tokens in view and those already built; the rest are left alone (${seen.join()})`, seen.join() === "here,built");
  }

  // ═══ Strings in a fight (Pull) ══════════════════════════════════════════════
  {
    const h = makeActor("pH"), t = makeActor("pT");
    await SS.add("pH", "pT", 2);
    await SS.pull(h, t, "strike");
    const fx = h.effects.find((e) => e.flags?.[SCOPE]?.stringPull);
    ok(`a5e strike: the system's own CUSTOM bonus keys (attack, checks, saves)`,
      fx && fx.changes.length === 3 && fx.changes.every((c) => c.mode === 0 && /flags\.a5e\.effects\.bonuses/.test(c.key)));
    game.system.id = "dnd5e";
    await SS.add("pH", "pT", 1);
    await SS.pull(h, t, "guard");
    const g = h.effects.filter((e) => e.flags?.[SCOPE]?.stringPull)[1];
    const d5s = SS._changes({ attack: 5, check: 5, save: 5 }, "x").map((c) => c.key);
    ok(`dnd5e strike: +5 to any attack — weapons and spells`, ["mwak", "rwak", "msak", "rsak"].every((k) => d5s.includes(`system.bonuses.${k}.attack`)) && d5s.length === 6);
    ok(`dnd5e guard: +5 AC as a plain number`, g?.changes.length === 1 && g.changes[0].key === "system.attributes.ac.bonus" && g.changes[0].value === "+5");
    game.system.id = "a5e";
    const reg = {}, on0 = Hooks.on;
    Hooks.on = (n, fn) => { (reg[n] ??= []).push(fn); return 0; };
    SS.registerPullHooks();
    Hooks.on = on0;
    const guards = () => h.effects.filter((e) => e.flags?.[SCOPE]?.stringPull?.mode === "guard").length;
    await Promise.all(reg.createChatMessage.map((fn) => fn({ rolls: [1], speaker: { actor: "pT" } })));
    const afterTheirRoll = guards();
    await Promise.all(reg.updateCombat.map((fn) => fn({ combatant: { actor: t } }, { turn: 1 })));
    const afterTheirTurn = guards();
    await Promise.all(reg.updateCombat.map((fn) => fn({ combatant: { actor: h } }, { turn: 2 })));
    ok(`Guard holds for a round: not their roll, not their turn — it ends when the holder's next turn starts`, afterTheirRoll === 1 && afterTheirTurn === 1 && guards() === 0);
    await SS.pull(h, t, "guard").catch(() => {});
    // One String each way: an old world's three on one person count as one, are cut to one on load, and spending it leaves none.
    const tr = makeActor("trH");
    await tr.setFlag(SCOPE, "stringList", [{ id: "a", targetActorId: "pT" }, { id: "b", targetActorId: "pT" }, { id: "c", targetActorId: "pT" }, { id: "d", targetActorId: "pH" }]);
    const shown = SS.countOn("trH", "pT");
    const cut = await SS.trimToCap(tr);
    const left = (tr.getFlag(SCOPE, "stringList") ?? []).length;
    await tr.setFlag(SCOPE, "stringList", [{ id: "a", targetActorId: "pT" }, { id: "b", targetActorId: "pT" }]);
    await SS.spend("trH", "pT");
    ok(`one String each way: three old ones show as one, are cut to one, and spending it leaves none`, shown === 1 && cut === 2 && left === 2 && SS.countOn("trH", "pT") === 0);
  }

  // ═══ The system rolls its own check — without its dialog ═══════════════════
  {
    const p = pc("sysP"), n = npc("sysN", "broker");
    const calls = [];
    p.rollSkillCheck = async (skill, opts) => { calls.push({ skill, opts }); return { rolls: [{ total: 17, dice: [{ results: [{ result: 10, active: true }] }] }] }; };
    const r = await roll(p, n, { technique: "demand", size: "costly" }, []);
    settingsMap.set("tsl-social-conflict.systemRollDialog", true);
    await roll(p, n, { technique: "appeal", size: "small" }, []);
    settingsMap.set("tsl-social-conflict.systemRollDialog", false);
    ok(`a5e rolls its own skill check (Demand → Intimidation) with the module's bonus — no dialog unless the table turns it on`,
      calls.length === 2 && calls[0].skill === "itm" && calls[0].opts.skipRollDialog === true && calls[1].opts.skipRollDialog === false && r.total === 17 && r.systemRoll);

    // The system rolls advantage off the sheet and marks the die "adv" / "dis" (dnd5e 6, a5e 1.5), as their code does.
    const die = (mark, ...faces) => { const keep = mark === "adv" ? Math.max(...faces) : mark === "dis" ? Math.min(...faces) : faces[0]; let kept = false;
      return { modifiers: mark ? [mark] : [], results: faces.map((f) => { const on = !kept && f === keep; if (on) kept = true; return { result: f, active: on, discarded: !on }; }) }; };
    const sys = (mark, bonus, ...faces) => { const d = die(mark, ...faces); return { total: d.results.find((x) => x.active).result + bonus, dice: [d] }; };
    const w = npc("sysW", "tyrant");                                                        // key Heart, wall Pressure
    p.rollSkillCheck = async () => ({ rolls: [sys("adv", 0, 9, 14)] });
    const vsWall = await roll(p, w, { technique: "demand", size: "costly" }, [2]);
    ok(`a5e's own advantage against their wall cancels out: the first die stands (${vsWall.natural}), no third die is rolled`, vsWall.natural === 9 && vsWall.total === 9 && vsWall.natureDie === null && vsWall.cancel);
    p.rollSkillCheck = async () => ({ rolls: [sys("adv", 0, 9, 14)] });
    const onKey = await roll(p, w, { technique: "appeal", size: "costly" }, [19]);
    ok(`…and with their key it doesn't add up: still the better of two (${onKey.natural})`, onKey.natural === 14 && onKey.natureDie === null);
    p.rollSkillCheck = async () => ({ rolls: [sys("dis", 0, 15, 6)] });
    const disKey = await roll(p, w, { technique: "appeal", size: "costly" }, [19]);
    ok(`…its disadvantage on their key: the first die (${disKey.natural})`, disKey.natural === 15 && disKey.total === 15 && disKey.natureDie === null);

    // dnd5e: the system's own rollSkill — its window, its effects — with the module's bonus as a part of the roll.
    game.system.id = "dnd5e";
    const q = pc("sysQ"), c5 = [];
    q.rollSkill = async (cfg, dlg) => { c5.push({ cfg, dlg }); return [{ total: 21, dice: [{ ...die("adv", 4, 12), modifiers: ["adv", "min10"] }] }]; };
    const r5 = await roll(q, w, { technique: "demand", size: "costly" }, [1]);
    const bonus5 = T.preview(q, w, { technique: "demand", size: "costly" }), extra5 = bonus5.mod - bonus5.parts[0].value;
    ok(`dnd5e rolls its own skill check too — a bond's advantage counts there; nothing rolled by the module`, c5.length === 1 && c5[0].cfg.skill === bonus5.skill && c5[0].dlg.configure === false && r5.systemRoll && r5.rollData === null
      && (extra5 ? c5[0].cfg.rolls[0].data.tslBonus === extra5 : !c5[0].cfg.rolls[0].parts));
    ok(`…Reliable Talent's floor is kept when a die is swapped: 12 for the first die, a 4 that counts 10 (${r5.total} = 19)`, r5.natural === 4 && r5.total === 19);
    q.rollSkill = async () => null;
    ok(`…its window closed: nothing happened`, (await T.roll(q, w, { technique: "demand" })) === null);
    game.system.id = "a5e";
  }

  // ═══ The relay ══════════════════════════════════════════════════════════════
  {
    const sent = [];
    const emit = game.socket.emit;
    game.socket.emit = (_n, msg) => sent.push(msg);
    game.user.isGM = false;
    const p = pc("lP"), n = npc("lN", "hermit");
    globalThis.__forceDice = [2];
    await T.roll(p, n, { technique: "demand", size: "small" });
    globalThis.__forceDice = null;
    game.user.isGM = true;
    game.socket.emit = emit;
    ok(`a player's roll relays to the GM and changes nothing locally`, sent.length === 1 && sent[0].type === "GM_ACTION"
      && sent[0].data.action === "talkResolve" && sent[0].data.args?.technique === "demand" && !SAM.getKnown(n).wall);
    await R.TSLGMActions.handle(sent[0].data);
    ok(`the GM applies it (the wall is now known)`, SAM.getKnown(n).wall);
    // No GM connected: refuse before anything is rolled or a String burned.
    const gm = game.users.activeGM;
    game.users.activeGM = null;
    game.user.isGM = false;
    await SS.add("lP", "lN", 1);
    const lost = await roll(p, n, { technique: "argument", size: "costly" }, [3], ["burn"]);
    game.user.isGM = true;
    game.users.activeGM = gm;
    ok(`with no GM connected a player's roll is refused — nothing rolled, no String spent`, lost === null && SS.countOn("lP", "lN") === 1);
  }

  // ═══ The relay refuses what isn't yours ═════════════════════════════════════
  {
    const p = pc("xP"), q = pc("xQ"), n = npc("xN", "broker");
    const mallory = { id: "uMal", name: "Mallory", isGM: false };
    const users = game.users.get;
    game.users.get = (id) => (id === "uMal" ? mallory : users(id));
    q.testUserPermission = (user) => user?.id !== "uMal";      // Mallory doesn't own xQ
    const before = globalThis.__cards.length;
    await R.TSLGMActions.handle({ action: "talkResolve", args: { srcId: "xQ", npcId: "xN", technique: "demand", job: "ask", size: "costly", grade: "strong", total: 30, dc: 14, dice: [20], natural: 20, rel: "plain", parts: [] } }, "uMal");
    await BS.add("xQ", "xN", { type: "friend", attitude: 1 });
    const qSide = BS.getList("xQ"); qSide[0].attitude = 3;
    await q.setFlag(SCOPE, "bonds", qSide);
    await R.TSLGMActions.handle({ action: "bondMirror", args: { actorId: "xQ", targetActorId: "xN", attitude: 3 } }, "uMal");
    ok(`a player can't act through someone else's character: no card, no bond written on the other side`,
      globalThis.__cards.length === before && BS.getStrength("xN", "xQ") === 1);
    game.users.get = users;
    const gm = game.users.activeGM, sentNoGm = [], emit = game.socket.emit;
    game.users.activeGM = null; game.user.isGM = false;
    game.socket.emit = (_n, m) => sentNoGm.push(m);
    const res = R.TSLGMActions.request("abilityOutcome", { messageId: "m?", choice: "quits", pcId: "xP" });
    game.socket.emit = emit; game.user.isGM = true; game.users.activeGM = gm;
    ok(`with no GM connected an action is refused out loud — nothing sent, nothing spent`, res === false && sentNoGm.length === 0);
  }

  // ═══ The Chronicle refreshes only for what it shows ═════════════════════════
  {
    const p = pc("cP"), n = npc("cN", "hermit"), other = npc("cO", "broker");
    const app = new R.SocialFencingApp(p);
    let renders = 0;
    app.rendered = true; app.render = () => { renders++; };
    app._face("cN"); app._tab = "profile";
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    Hooks.callAll("updateActor", p, { system: { attributes: { hp: { value: 3 } } } });
    Hooks.callAll("updateActor", other, { flags: { "tsl-social-conflict": { x: 1 } } });
    await wait(90);
    ok(`a hit point lost, or someone else's chronicle — no re-render`, renders === 0);
    Hooks.callAll("updateActor", n, { flags: { "tsl-social-conflict": { socialFencing: {} } } });
    Hooks.callAll("updateActor", p, { flags: { "tsl-social-conflict": { stringList: [] } } });
    Hooks.callAll("createActiveEffect", { parent: n });
    await wait(90);
    ok(`a roll's three updates (knowledge, Strings, an emotion on them) become one render`, renders === 1);
    const field = { matches: () => true };
    globalThis.document = { activeElement: field };
    app.element = [{ contains: (x) => x === field }];
    Hooks.callAll("updateActor", n, { flags: { "tsl-social-conflict": { notes: "x" } } });
    await wait(90);
    const held = renders === 1 && app._stale === true;
    delete globalThis.document; app.element = null; app._stale = false;
    ok(`while someone types in this window, the refresh waits (a half-written note survives)`, held);
    await app.close();
    app.rendered = true;    // were the hooks really let go?
    Hooks.callAll("updateActor", p, { flags: { "tsl-social-conflict": { a: 1 } } });
    await wait(90);
    ok(`a closed Chronicle stops listening`, renders === 1);
  }

  // ═══ A deleted actor leaves nothing behind ═════════════════════════════════
  {
    const p = pc("dP"), q = pc("dQ"), gone = npc("dGone", "tyrant");
    await BS.add("dP", "dGone", { type: "rival", attitude: 2 });
    await SS.add("dP", "dGone", 2); await SS.add("dQ", "dGone", 1); await SS.add("dQ", "dP", 1);   // one each, at most
    const app = new R.SocialFencingApp(p), other = new R.SocialFencingApp(q);
    app.rendered = true; other.rendered = true; other.render = () => {};
    other._face("dGone");
    delete actorStore.dGone;
    Hooks.callAll("deleteActor", gone);
    const n = await BS.forget("dGone");
    ok(`a deleted NPC takes its bonds and Strings with it (${n} entries: a bond, a Stranger, two Strings) — the rest stay`,
      n === 4 && !BS.find("dP", "dGone") && !BS.find("dQ", "dGone") && SS.countOn("dP", "dGone") === 0 && SS.countOn("dQ", "dGone") === 0 && SS.countOn("dQ", "dP") === 1);
    ok(`…and the Talk that faced them forgets them`, other._tTarget === null);
    await other.close(); await app.close();
  }

  // ═══ v3 migration ═══════════════════════════════════════════════════════════
  {
    const a = makeActor("migA");
    await a.createEmbeddedDocuments("ActiveEffect", [
      { name: "⚔ Rattled", flags: { [SCOPE]: { condition: "rattled" } } },
      { name: "❤ Wrath", statuses: ["tsl-wound-angry"] },
      { name: "Bonds in reach", flags: { [SCOPE]: { bondAura: true } } },
      { name: "String", flags: { [SCOPE]: { stringPull: { mode: "strike" } } }, statuses: ["tsl-string-pull"] },
      { name: "Bless", flags: { dnd5e: {} } },
    ]);
    await a.setFlag(SCOPE, "encounter", { composure: 3 });
    await a.setFlag(SCOPE, "exchange", { v: 3 });
    await R.migrateToV3();
    ok(`v3 migration: old states/wounds/auras and draft exchanges gone; the pulled String kept`,
      a.effects.map((e) => e.name).join("|") === "String|Bless" && a.getFlag(SCOPE, "encounter") === undefined
      && a.getFlag(SCOPE, "exchange") === undefined && settingsMap.get("tsl-social-conflict.dataVersion") === 3);
  }

  // ═══ The design targets, on the real pipeline ═══════════════════════════════
  {
    const plain = () => makeActor("dtP", { cha: 0, wis: 1 }, { prof: 2, skills: { per: { total: 2 }, ins: { total: 3 }, itm: { total: 3 }, dec: { total: 1 }, prf: { total: 1 }, inv: { total: 2 }, his: { total: 0 } } });
    // How often a costly ask lands against an average NPC (DC 14) — the Caretaker:
    // key Heart (Appeal), plain Pressure (Demand), wall Reason (Argument).
    const rate = async ({ who = "face", technique, nature = "caretaker", lever = null, N = 400 }) => {
      let yes = 0;
      for (let i = 0; i < N; i++) {
        const p = who === "face" ? pc("dtP") : plain();
        const n = npc("dtN", nature);
        if (lever) await SAM.setKnown(n, { desire: true });
        globalThis.__dialogQueue = ["pay"];
        const r = await T.roll(p, n, { technique, size: "costly", lever });
        globalThis.__dialogQueue = [];
        if (r.grade === "strong" || r.grade === "success") yes++;
      }
      return Math.round((100 * yes) / N);
    };
    const quiet = console.log;
    console.log = () => {};
    // Persuasion all through: the Caretaker's key is Heart (Appeal), their wall Reason (Argument); to the Duelist, Reason is a normal roll.
    const key = await rate({ technique: "appeal", N: 1000 }), flat = await rate({ technique: "argument", nature: "duelist", N: 1000 }), wall = await rate({ technique: "argument", N: 1000 });
    const plainKeyLever = await rate({ who: "plain", technique: "appeal", lever: "desire" });
    console.log = quiet;
    ok(`the person decides: face +7 — key ${key}%, plain ${flat}%, wall ${wall}%`, key - flat >= 15 && flat - wall >= 15);
    ok(`understanding beats charisma: +2 with the key and a lever ${plainKeyLever}% vs the face on plain ground ${flat}%`, plainKeyLever >= flat - 3);
  }

  // ═══ The UI renders ═════════════════════════════════════════════════════════
  {
    const bad = (h) => /undefined|NaN|\[object Object\]|ERR:/.test(h);
    const chip = (h, dir) => (h.match(new RegExp(`<(?:span|button)[^>]*tsl-hold-chip--${dir}[^>]*>[\\s\\S]*?</(?:span|button)>`)) ?? [""])[0];
    const chipOn = (c) => /aria-pressed="true"/.test(c) || /class="[^"]*\bon"/.test(c);
    const P = pc("uiP"), N = npc("uiN", "machiavellian"), Q = pc("uiQ");
    P.name = "Lyra"; N.name = "Captain"; Q.name = "Mira";
    await SAM.setActorData(N, { intent: "Keep the gate shut", points: { desire: "Leverage", fear: "Being outplayed", mask: "Bored", line: "Never kneel" } });
    await SAM.setKnown(N, { desire: true });
    await BS.add("uiP", "uiN", { type: "rival", attitude: 2 });
    await SS.add("uiP", "uiN", 1);
    await N.setFlag(SCOPE, "lies", [{ id: "lie1", byId: "uiP", at: 1 }]);
    const tok = (a) => ({ actor: a, visible: true, document: { hidden: false } });
    canvas.tokens.placeables = [tok(P), tok(N), tok(Q)];
    const render = async (actor, tab, extra = {}) => {
      const app = new R.SocialFencingApp(actor);
      app._tab = tab; Object.assign(app, extra);
      try { return app._buildHTML(await app.getData()); } catch (err) { return "ERR:" + err.stack; }
    };
    const gmNpcProfile = await render(N, "profile");
    ok(`NPC profile (GM): the nature's card — what works best, what works worst, the price; the facts; dossier; agenda`, !bad(gmNpcProfile)
      && /Works best<\/?[^>]*> · Heart|Works best · Heart/.test(gmNpcProfile) && /Works worst · Reason/.test(gmNpcProfile) && /ll owe them a favour/.test(gmNpcProfile) && /data-known="price"/.test(gmNpcProfile)
      && /How to recognise them/.test(gmNpcProfile) && /Answers your questions with questions of their own/.test(gmNpcProfile));
    ok(`…every field of the dossier says, in sight, what goes there and what it does; the players' chips say what a click does`,
      (gmNpcProfile.match(/class="tsl-dossier-head"[^>]*><b>[^<]+<\/b> <span>[^<]{12,}<\/span>/g) ?? []).length === 5 && /\+2 for whoever plays on it/.test(gmNpcProfile) && /such an ask gets a “no”, with no roll/.test(gmNpcProfile)
      && /Click what the players have found out/.test(gmNpcProfile) && /Their String/.test(gmNpcProfile) === (R.TSLStringStore.countOn("uiN", "uiP") > 0) && !/Your String/.test(gmNpcProfile));
    game.user.isGM = false;
    const pcProfile = await render(P, "profile");
    ok(`the first tab (player): what they feel with every switch, the archetype's dots, then their maneuvers best first — no nature`, !bad(pcProfile) && /Your maneuvers/.test(pcProfile)
      && (pcProfile.match(/class="tsl-mine-row/g) ?? []).length === 10 && (pcProfile.match(/data-lean="/g) ?? []).length === 9 && />Archetype</.test(pcProfile) && !/Leaning/.test(pcProfile)
      && />Emotion</.test(pcProfile) && /data-state-emo=/.test(pcProfile) && !/class="tsl-state /.test(pcProfile) && !/archetypeId/.test(pcProfile)
      && pcProfile.indexOf(">Emotion<") < pcProfile.indexOf(">Archetype<") && pcProfile.indexOf(">Archetype<") < pcProfile.indexOf("Your maneuvers"));
    ok(`the Chronicle opens on the first tab`, new R.SocialFencingApp(P)._tab === "profile");
    const npcSeen = await render(N, "profile");
    ok(`an NPC's profile, seen by a player: only what the party learned — no dossier, no nature`, !bad(npcSeen)
      && /Leverage/.test(npcSeen) && !/Being outplayed/.test(npcSeen) && !/Never kneel/.test(npcSeen) && !/Schemer/.test(npcSeen) && !/Keep the gate shut/.test(npcSeen));
    const solo = makeActor("uiSolo", { cha: 2 }, { skills: { per: { total: 5 } } });
    solo.hasPlayerOwner = false;
    canvas.tokens.placeables.push(tok(solo));
    const soloTalk = await render(solo, "talk", { _tTarget: "uiN", _tTech: "appeal" });
    ok(`a character nobody owns (the GM testing alone) still gets the roll, not the cheat sheet`, !bad(soloTalk)
      && /data-t-roll/.test(soloTalk) && !/Playing them/.test(soloTalk) && T.isNpc(N) && !T.isNpc(solo));
    // The guess is a list of every nature by name: taken out before asking whether THEIR nature shows anywhere.
    const noGuess = (h) => h.replace(/<select name="natureGuess"[\s\S]*?<\/select>/g, "");
    const talk = noGuess(await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal", _tSize: "costly" }));
    const techs = (talk.match(/data-tech="/g) ?? []).length;
    ok(`Talk (player): the person; plainly or all in (${techs} maneuvers of that approach), with what each looks like; what makes it easier or harder in words, the lever, the String, the roll line`, !bad(talk)
      && techs === 2 && /data-tech="appeal"/.test(talk) && /data-tech="seduce"/.test(talk) && /ask from the heart/.test(talk) && /What are you asking for\?/.test(talk) && /data-size="against"/.test(talk) && />easier</.test(talk) && />harder</.test(talk)
      && /Their Desire/.test(talk) && /You have something on them/.test(talk) && /data-remind/.test(talk) && /Roll — Appeal/.test(talk) && /Nature unread/.test(talk) && !/Schemer/.test(talk));
    ok(`Talk shows the Strings between you right under their name — ticked when you have one on them, a dash for theirs on you — and each is a switch`,
      /tsl-x-id">[\s\S]*tsl-hold-chip--mine/.test(talk) && chipOn(chip(talk, "mine")) && /fa-check/.test(chip(talk, "mine")) && /String on them/.test(chip(talk, "mine"))
      && !chipOn(chip(talk, "theirs")) && /fa-minus/.test(chip(talk, "theirs")) && /String on you/.test(chip(talk, "theirs"))
      && /data-hold-toggle data-holder="uiP" data-target="uiN" data-on="0"/.test(talk) && /data-holder="uiN" data-target="uiP" data-on="1"/.test(talk));
    const bare = await render(Q, "talk", { _tTarget: "uiN" });
    ok(`…and with none, it says so: a dash, "String on them", not a blank`, !bad(bare) && !chipOn(chip(bare, "mine")) && /fa-minus/.test(chip(bare, "mine")) && /String on them/.test(chip(bare, "mine")));
    { // On an NPC's page both sides would be "them" — so the Strings are named by who they're on (2026-12-29: «на них» meant opposite things on two tabs).
      const app = new R.SocialFencingApp(game.actors.get("uiN")), chipOf = (d) => app._holdChip(d, 1, null, { short: true, who: { me: "Captain Roell", them: "Lyra" } });
      ok(`on an NPC's page a String says on whom it is, never "them"`, /on Lyra/.test(chipOf("mine")) && /on Captain Roell/.test(chipOf("theirs")) && !/on them|on you/.test(chipOf("mine") + chipOf("theirs"))
        && /can spend it on one of their moves/.test(chipOf("mine")) && /Lyra can spend it: a reminder/.test(chipOf("theirs"))); }
    ok(`no target list — the map, or your target`, !/<select class="tsl-t-target"/.test(talk) && /data-t-pick/.test(talk) && /Someone else/.test(talk));
    ok(`an ask offers who's watching — in private or before witnesses`, /data-wit="0"/.test(talk) && /data-wit="1"/.test(talk));
    const pub = await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal", _tWitnesses: true });
    ok(`…before witnesses is marked, and the math is unchanged (the room shows in the result)`, !bad(pub) && /tsl-wit-btn on" data-wit="1"/.test(pub)
      && (pub.match(/tsl-math-part/g) ?? []).length === (talk.match(/tsl-math-part/g) ?? []).length);
    const read = await render(P, "talk", { _tTarget: "uiN", _tTech: "read" });
    ok(`Talk → I read them: what do you want to find out? — four ways, each with what it can tell, its skills and how they'd take it; watching opens at once, for the truth: no sizes, no witnesses, Insight`, !bad(read) && !/data-size=/.test(read) && !/data-wit=/.test(read) && !/data-t-ap=/.test(read)
      && /tsl-mode-btn on" data-t-mode="read"/.test(read) && /What do you want to find out\?/.test(read) && (read.match(/class="tsl-ap tsl-read-way/g) ?? []).length === 4 && (read.match(/ data-ask="/g) ?? []).length === 9
      && ["read", "provoke", "confide", "question"].every((id) => read.includes(`data-tech="${id}"`)) && /safe — a miss costs nothing/.test(read)
      && /Roll — Watch: Are they lying/.test(read) && /\+4 Insight/.test(read) && /tsl-find on" data-tech="read" data-ask="truth"/.test(read) && /you learn “Are they telling the truth\?” — on a strong hit, “What do they want from us right now\?” too/.test(read));
    await SAM.setKnown(N, { fear: true });
    const picks = await render(P, "talk", { _tTarget: "uiN", _tTech: "question", _tAsk: "line" }), past = await render(P, "talk", { _tTarget: "uiN", _tTech: "provoke", _tAsk: "fear" });
    ok(`…one click picks what exactly, under the way that reaches it; what the party knows is ticked off, and can't be asked again`, !bad(picks) && !bad(past)
      && /tsl-read-way[^>]* on" data-tech="question"/.test(picks) && /tsl-find on" data-tech="question" data-ask="line"/.test(picks) && (picks.match(/tsl-find on"/g) ?? []).length === 1 && /Roll — Question: What they won(?:'|&#39;)t do/.test(picks)
      && /data-ask="fear" aria-pressed="false" disabled/.test(past) && /tsl-find on" data-tech="provoke" data-ask="wall"/.test(past) && /you learn “What works worst on them\?” — and notice/.test(past));
    await SAM.setKnown(N, { fear: false });
    const deduced = await render(P, "talk", { _tTarget: "uiN" });
    ok(`Talk shows what you've noticed about them and asks who they are, you think — nothing noticed yet, no guess yet`, !bad(deduced)
      && /What you(?:'|&#39;)ve noticed about them/.test(deduced) && /name="natureGuess"/.test(deduced) && /Nothing yet/.test(deduced) && !/tsl-guess-hint/.test(deduced));
    await SAM.addSign(N, R.ARCHETYPE_TELLS.machiavellian[0]);
    await SAM.setGuess(N, "caretaker");                        // wrong, but close: a Caretaker's key is Heart too
    const guessing = await render(P, "talk", { _tTarget: "uiN", _tMode: "ask" });
    ok(`…a sign noticed and a guess put forward: the sign is listed, the guessed nature's hint shows, and the approach buttons pencil it in`, !bad(guessing)
      && guessing.includes(foundry.utils.escapeHTML(R.ARCHETYPE_TELLS.machiavellian[0])) && /value="caretaker" selected/.test(guessing) && /If you(?:'|&#39;)re right:/.test(guessing)
      && /Tell them how bad things are, and ask for help/.test(guessing) && /tsl-ap--key tsl-ap--guess/.test(guessing) && /your guess: works best — advantage\?/.test(guessing));
    const guessRoll = await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal", _tSize: "costly" });
    ok(`…and the roll line follows the guess, marked as one`, /your guess: works (best|worst) on them/.test(guessRoll) && !/\d+%/.test(guessRoll));
    game.user.isGM = true;
    const gmSigns = await render(N, "talk");
    ok(`the GM's screen for them: hints by what the players are trying to find out — a topic each, one line for the one picked, "Show"; what the party has noticed; and its guess — wrong`, !bad(gmSigns)
      && /Hints for the players/.test(gmSigns) && /data-fold="signs" open/.test(gmSigns) && /What are the players trying to find out\?/.test(gmSigns) && (gmSigns.match(/data-hint-topic=/g) ?? []).length === SAM.hintTopics(N).length
      && /on" data-hint-topic="sign"/.test(gmSigns) && (gmSigns.match(/data-hint-show/g) ?? []).length === 1 && /data-hint-more/.test(gmSigns) && !/Random/.test(gmSigns)
      && /data-sign-drop="0"/.test(gmSigns) && /Caretaker/.test(gmSigns) && /wrong/.test(gmSigns) && !/data-guess-name/.test(gmSigns));
    { // Not at random (the user, 2026-12-28: «чому це випадкові підказки? хай гравець сам обирає що саме?») — and of their true nature only: «не треба нам хибний слід».
      const written = npc("hiO", "tyrant"), [truth, tell] = R.DOSSIER_TABLES.line.tyrant[0];
      const fresh = SAM.hintTopics(written);
      ok(`…a topic for who they are and for everything a Read could tell`, fresh.join() === "sign,intent,desire,fear,line,key,wall,price,audience");
      ok(`…each line is about what was asked, of their nature, never one the party has noticed, and in Ukrainian too`, fresh.every((t) => [...Array(12)].every(() => {
        const h = SAM.hintFor(written, t), pool = t === "sign" ? R.ARCHETYPE_TELLS.tyrant : R.READ_HINTS.tyrant[t]; return h.more && pool.includes(h.line) && !!R.TSL_UK[h.line]; }))
        && [...Array(60)].every(() => !SAM.getSigns(N).includes(SAM.hintFor(N, "sign").line)));
      const one = SAM.hintFor(written, "price").line;
      ok(`…it stays until another is asked for`, SAM.hintFor(written, "price", { keep: one }).line === one && [...Array(40)].every(() => SAM.hintFor(written, "price", { not: one }).line !== one));
      await SAM.setActorData(written, { points: { fear: "Being laughed at", line: truth }, known: { key: true } });
      ok(`…a rolled fact offers how that very fact shows, and nothing else; the GM's own words — no ready line, it says so; what the party knows isn't a topic`,
        SAM.hintFor(written, "line").line === tell && !SAM.hintFor(written, "line").more && SAM.hintFor(written, "fear").own && SAM.hintFor(written, "fear").line === null && !SAM.hintTopics(written).includes("key"));
      const ownView = await render(written, "talk", { _hintTopic: "fear" }), diceView = await render(written, "talk", { _hintTopic: "line" });
      ok(`…and so it stands on the screen`, !bad(ownView) && /These are your own words/.test(ownView) && !/data-hint-show/.test(ownView) && !bad(diceView) && /data-hint-show/.test(diceView) && !/data-hint-more/.test(diceView));
      await T.showSign(written, tell);
      ok(`…shown once, it says so`, SAM.getSigns(written).includes(tell) && lastCard().includes(foundry.utils.escapeHTML(tell)) && !/data-hint-show/.test(await render(written, "talk", { _hintTopic: "line" })) && /shown/.test(await render(written, "talk", { _hintTopic: "line" })));
    }
    await SAM.setGuess(N, "machiavellian");
    ok(`…a right guess: the GM sees it, and can confirm it`, /data-guess-name/.test(await render(N, "talk")));
    game.user.isGM = false;
    await SAM.setActorData(N, { signs: [], guess: null });
    ok(`Talk is the roll, not the conversation: talk in character; when the GM calls for it — the four social checks, by name: I persuade, I intimidate, I lie, I read them; no odds`,
      /Talk in character/.test(talk) && /tsl-mode-btn on" data-t-mode="ask"/.test(talk) && /data-t-mode="press"/.test(talk) && /data-t-mode="lie"/.test(talk) && /data-t-mode="read"/.test(talk)
      && /I persuade/.test(talk) && /I intimidate/.test(talk) && /I lie/.test(talk) && /I read them/.test(talk)
      && /<em>Persuasion<\/em>/.test(talk) && /<em>Intimidation<\/em>/.test(talk) && /<em>Deception<\/em>/.test(talk) && /<em>Insight<\/em>/.test(talk)
      && (talk.match(/data-t-mode="/g) ?? []).length === 4 && (talk.match(/data-t-ap="/g) ?? []).length === 2 && !/data-t-ap="pressure"/.test(talk) && / on" data-t-ap="heart"/.test(talk) && /how they(?:'|&#39;)d take it — not known yet/.test(talk)
      && /What do you persuade them with\?/.test(talk) && /Plainly — or all in\?/.test(talk) && /<b>Persuasion<\/b> \+ Performance/.test(talk)
      && /If it works:/.test(talk) && /If not:/.test(talk) && !/\d+%/.test(talk)
      && !/tsl-t-skill/.test(talk) && !/data-tech="frighten"|tsl-step/.test(talk) && /What the party knows/.test(talk) && /Not known yet:/.test(talk));
    const arguing = await render(P, "talk", { _tTarget: "uiN", _tTech: "argument" });
    ok(`Reason has no all-in since the Deal went: under "I persuade", Reason opens its Argument at once — no "plainly or all in", no Deal`, !bad(arguing) && /tsl-mode-btn on" data-t-mode="ask"/.test(arguing) && / on" data-t-ap="reason"/.test(arguing)
      && !/Plainly — or all in\?/.test(arguing) && !/data-tech="bargain"/.test(arguing) && !/>Deal</.test(arguing) && /Roll — Argument/.test(arguing));
    const willLie = await render(P, "talk", { _tTarget: "uiN", _tMode: "lie" });
    ok(`"I lie" is its own button: first how you tell it — the three ways, in the lie's own words, with how they're known to take each`, !bad(willLie) && /tsl-mode-btn on" data-t-mode="lie"/.test(willLie)
      && /How do you tell the lie\?/.test(willLie) && (willLie.match(/data-t-ap="/g) ?? []).length === 3 && /a threat you can(?:'|&#0?39;)t back up/.test(willLie) && /feelings you don(?:'|&#0?39;)t have/.test(willLie) && /proof that isn(?:'|&#0?39;)t/.test(willLie)
      && /how they(?:'|&#39;)d take it — not known yet/.test(willLie) && !/threats, a challenge, shame/.test(willLie) && !/data-t-roll/.test(willLie));
    const pressing = await render(P, "talk", { _tTarget: "uiN", _tTech: "demand" });
    ok(`"I intimidate" is its own button: one way to come at them, so nothing to pick — plainly or all in, in its own words, Intimidation on the roll`, !bad(pressing) && /tsl-mode-btn on" data-t-mode="press"/.test(pressing)
      && !/data-t-ap="/.test(pressing) && /threats, a challenge, shame/.test(pressing) && /how they(?:'|&#39;)d take it — not known yet/.test(pressing) && !/What do you persuade them with/.test(pressing)
      && /data-tech="demand"/.test(pressing) && /data-tech="blackmail"/.test(pressing) && /What do you demand\?/.test(pressing) && /Something small/.test(pressing) && !/What are you asking for/.test(pressing)
      && /<b>Intimidation<\/b> \+ Athletics/.test(pressing) && /Roll — Demand/.test(pressing));
    const bm = await render(P, "talk", { _tTarget: "uiN", _tTech: "blackmail" });
    ok(`…Blackmail is its all-in, under the same button`, !bad(bm) && /tsl-mode-btn on" data-t-mode="press"/.test(bm) && /Roll — Blackmail/.test(bm));
    const modeOf = (extra) => Object.assign(new R.SocialFencingApp(P), extra)._modeNow();
    ok(`the maneuver says which button it's under: Appeal, Argument, Seduce — I persuade; Demand, Blackmail — I intimidate; Deceive — I lie; Read — I read them`,
      ["appeal", "argument", "seduce"].every((t) => modeOf({ _tTech: t }) === "ask") && ["demand", "blackmail"].every((t) => modeOf({ _tTech: t }) === "press")
      && modeOf({ _tTech: "deceive" }) === "lie" && modeOf({ _tTech: "read" }) === "read" && modeOf({ _tTech: null, _tMode: "lie" }) === "lie" && modeOf({ _tTech: null, _tMode: null }) === null);
    const lying = await render(P, "talk", { _tTarget: "uiN", _tTech: "deceive", _tApproach: "pressure" });
    ok(`…then its own form: how big the lie is, not "what are you asking for" — and what it risks`, !bad(lying) && / on" data-t-ap="pressure"/.test(lying) && !/data-tech="/.test(lying)
      && /How big is the lie\?/.test(lying) && /A small lie/.test(lying) && /A bold lie/.test(lying) && !/What are you asking for/.test(lying) && /Roll — Deceive/.test(lying) && /<b>Deception<\/b>|\+\d+ Deception/.test(lying) && /If not:/.test(lying));
    ok(`…an Argument says plainly what it is before the roll — their price on a yes — and the stake of Strings`, /at their price/.test(arguing) && arguing.includes("a strong hit — you take one on them; a bad miss — they take one on you."));
    const asking = await render(P, "talk", { _tTarget: "uiN", _tMode: "ask" });
    ok(`…"I ask" first asks how your words came at them — through the heart, or reason; nothing to roll until that's said`, !bad(asking) && /data-t-ap="heart"/.test(asking) && /data-t-ap="reason"/.test(asking) && (asking.match(/data-t-ap="/g) ?? []).length === 2 && !/data-tech=/.test(asking) && !/data-t-roll/.test(asking));
    const masked = noGuess(await render(P, "talk", { _tTarget: "uiN" }));
    ok(`facing them with no roll called: only what you know, and the four things you might do — nothing to click through`, !bad(masked)
      && (masked.match(/data-t-mode="/g) ?? []).length === 4 && !/data-t-ap=/.test(masked) && !/data-tech=/.test(masked) && !/data-t-roll/.test(masked));
    ok(`a player sees “Nature unread” until it's named — no face to see through, no nature's name`, !bad(masked)
      && /Nature unread/.test(masked) && !/seems:/.test(masked) && !/How they seem/.test(masked) && !/Schemer/.test(masked) && !/true face/.test(masked));
    const none = await render(P, "talk", {});
    ok(`Talk with nobody targeted asks whom you're talking to — and offers the map`, !bad(none) && /Who are you talking to/.test(none) && /Pick on the map/.test(none));
    game.user.targets = new Set([tok(N)]);
    const aimed = await render(P, "talk", {});
    game.user.targets = new Set();
    ok(`target their token (T) and Talk faces them`, !bad(aimed) && /Captain/.test(aimed) && /data-t-mode="ask"/.test(aimed));
    const result = await render(P, "talk", { _tTarget: "uiN", _tResult: { technique: "appeal", grade: "success", total: 17, dc: 14, rel: "key", paid: true } });
    await R.TSLEmotions.add(P, "frightened", { by: "uiN" });
    await R.TSLEmotions.add(N, "insecure", { by: "uiP" });
    const felt = await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal" });
    ok(`Talk shows what weighs on you (with ×) and what they feel — and it counts in the roll`, !bad(felt)
      && /class="tsl-state /.test(felt) && /data-emo-clear="uiP"/.test(felt) && />Emotion</.test(felt) && /Ashamed/.test(felt) && /they(?:'|&#39;)re Ashamed/.test(felt));
    ok(`the result shows where you rolled`, !bad(result) && /Appeal: They do it — for a price/.test(result) && /you paid their price/.test(result));
    const bonds = await render(P, "bonds", { _expandedBonds: new Set([BS.find("uiP", "uiN").id]) });
    ok(`bonds: type, strength, the String — invest it, or use it in a fight (no Hurt any more); a line over the list says what the dots and the chips are`, !bad(bonds) && /tsl-str-track/.test(bonds) && /In a fight \+5/.test(bonds) && /The dots are how deep the bond runs/.test(bonds) && /data-invest="uiN"/.test(bonds) && !/data-hurt=/.test(bonds) && /Rival/.test(bonds));
    const shut = await render(P, "bonds");
    ok(`…all at once, nothing opened: the type (a player sees it, can't change it), the dots, and the Strings both ways — each a switch for the player`, !bad(shut)
      && /tsl-bond-type-tag/.test(shut) && !/<select class="tsl-bond-type"/.test(shut) && /tsl-str-track/.test(shut)
      && chipOn(chip(shut, "mine")) && !!chip(shut, "theirs") && /data-hold-toggle data-holder="uiP" data-target="uiN"/.test(shut) && /data-holder="uiN" data-target="uiP"/.test(shut));
    const adding = await render(P, "bonds", { _bondAdd: true });
    ok(`…a bond with anyone, behind one button: a name (all but yourself and who you're bonded with), the map, or an actor dragged in`, !/class="tsl-bond-find"/.test(shut) && /tsl-bond-new/.test(shut)
      && /class="tsl-bond-find"/.test(adding) && /<datalist/.test(adding)
      && /<option value="Mira">/.test(adding) && !/<option value="Captain">/.test(adding) && !/<option value="Lyra">/.test(adding) && /drag an actor in/.test(adding));
    const everyTab = await Promise.all(["bonds", "talk", "codex"].map((t) => render(P, t, { _tTarget: "uiN" })));
    const firstTab = await render(P, "profile");
    ok(`what they feel: on the first tab, the one they carry in full (what it gives and takes, no number) and every emotion as a chip; a compact strip at the top of every other — the emotion by name (the rest in its tooltip), × to let it go, and Change for its player`,
      everyTab.every((h) => !bad(h) && /class="tsl-state "/.test(h) && /Frightened/.test(h) && !/tsl-emo-eff/.test(h.split('class="tsl-body"')[0]) && /Wisdom saves with disadvantage/.test(h) && /data-emo-clear="uiP"/.test(h) && /data-state-open/.test(h))
      && /Frightened/.test(firstTab) && /tsl-tile-up/.test(firstTab) && /tsl-tile-down/.test(firstTab) && /Perception with advantage/.test(firstTab) && !/−2/.test(firstTab.split("tsl-state-sec")[1]?.split("</section>")[0] ?? "") && /data-state-emo="frightened"[^>]*aria-pressed="true"/.test(firstTab));
    const mineOpen = await render(P, "profile", { _stateOpen: true });
    ok(`…Change opens every emotion as a switch, for the player on their own character — no scars`, !bad(mineOpen) && (mineOpen.match(/class="tsl-tile[ "]/g) ?? []).length === 5 && !/data-state-scar=/.test(mineOpen));
    P.isOwner = false;
    const notMine = await render(P, "profile", { _stateOpen: true });
    P.isOwner = true;
    ok(`…and nobody else's: no Change, no ×, and the same chips to look at, none to click`, !bad(notMine) && !/data-state-open/.test(notMine) && !/data-emo-clear/.test(notMine)
      && (notMine.match(/class="tsl-tile[ "]/g) ?? []).length === 5 && (notMine.match(/data-state-emo="\w+"[^>]*aria-pressed="(?:true|false)" disabled/g) ?? []).length === 5);
    const calm = await render(Q, "profile");
    ok(`…and when nothing does, every tile is dim`, !bad(calm) && !/class="tsl-tile[^"]*\bon"/.test(calm) && /tsl-tile/.test(calm));
    const open = await render(Q, "talk", { _tTarget: "uiN", _tTech: "demand" });
    const picked = await render(Q, "talk", { _tTarget: "uiN", _tTech: "blackmail" });
    ok(`Blackmail with nothing on record isn't locked — it can be rolled, and the form says what the record would add`, !bad(open) && !bad(picked)
      && /data-tech="blackmail"/.test(open) && !/locked" data-tech="blackmail"/.test(open) && !/fa-lock"/.test(open)
      && /tsl-pick-out--bare/.test(picked) && /the GM decides if it bites/.test(picked) && !/data-t-roll disabled/.test(picked));
    let codexOk = true, words = 0;
    for (const c of ["start", "roll", "people", "emo", "strings", "bonds", "gm"]) {
      const h = await render(P, "codex", { _codexCat: c });
      if (bad(h) || !/tsl-cx-lead/.test(h)) codexOk = false;
      if (c === "gm" && /Where to do what/.test(h)) codexOk = false;
      if (c === "roll" && !(/I persuade/.test(h) && /What they say/.test(h) && /tsl-cx-res/.test(h))) codexOk = false;
      if (c === "start" && !(/only when the GM says so/.test(h) && /works best/.test(h) && /At the table/.test(h) && /Words you(?:'|&#39;)ll see/.test(h))) codexOk = false;
      if (c === "strings" && !/a strong hit, when you ask/.test(h)) codexOk = false;
      words += h.replace(/<[^>]+>/g, " ").split(/\s+/).filter((w) => /[a-z]/i.test(w)).length;
    }
    // ── The DC and the odds are the GM's alone (the user, 2026-12-27: «прибери складність, щоб видно лише ДМу») ──
    {
      // Everything a player can see or hover: the text, the tooltips — not the class names or data.
      const seen = (h) => h.replace(/<select name="natureGuess"[\s\S]*?<\/select>/g, "").replace(/ (?:class|style|src|data-(?!tooltip)[\w-]+|name|value|id)="[^"]*"/g, "").replace(/&[a-z#0-9]+;/g, " ");
      const leak = (h) => (seen(h).match(/\bDC\b[^<]{0,30}|\d+\s?%/) ?? [null])[0];
      const forms = [...Object.keys(R.TECHNIQUES).map((t) => ({ _tTarget: "uiN", _tTech: t, _tSize: "against", _tApproach: "heart" })), { _tTarget: "uiN" }, { _tTarget: "uiN", _tMode: "ask" }, { _tTarget: "uiN", _tMode: "lie" }, { _tTarget: "uiN", _tMode: "read" },
        { _tTarget: "uiN", _tResult: { technique: "appeal", grade: "failure", total: 9, dc: 14, rel: "plain", witnesses: true, audience: -2 } }, { _tTarget: "uiN", _tResult: { technique: "argument", grade: "botch", total: 3, dc: 14, rel: "wall" } }];
      const enemyOf = pc("dcE"), wary = npc("dcN", "tyrant"); await BS.add("dcE", "dcN", { type: "enemy", attitude: 2 }); await SAM.setActorData(wary, { wary: ["dcE"], silence: ["dcE"] });
      canvas.tokens.placeables.push(tok(enemyOf), tok(wary));
      const player = [];
      for (const f of forms) player.push(await render(P, "talk", f));
      player.push(await render(enemyOf, "talk", { _tTarget: "dcN", _tTech: "demand" }), await render(P, "profile"), await render(P, "bonds", { _expandedBonds: new Set([BS.find("uiP", "uiN").id]) }), await render(N, "profile"));
      for (const c of ["start", "roll", "people", "emo", "strings", "bonds"]) player.push(await render(P, "codex", { _codexCat: c }));
      // a bond's own numbers — "+1 to your spell save DC" — are the player's sheet, not anybody's difficulty
      const own = (h) => h.replace(/(?:spell save|maneuver|spell) DC/g, "");
      const leaked = player.map((h) => leak(own(h))).filter(Boolean);
      ok(`a player never sees the DC or the odds: ${forms.length + 1} roll forms, the results, their Profile and Bonds, the Codex${leaked.length ? ` — leaked: ${[...new Set(leaked)].join(" | ")}` : ""}`, player.every((h) => !bad(h)) && leaked.length === 0);
      const hard = player[forms.length];
      ok(`…only what makes it easier or harder, in words: a wary Enemy, on their guard, silent`, /harder — [^<]*wary of you — Enemy ●●/.test(hard) && /harder — [^<]*on their guard/.test(hard) && /harder — [^<]*their silence/.test(hard));
      game.user.isGM = true;
      const gm = await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal", _tSize: "costly" });
      ok(`…the GM sees both on the same form, marked as theirs`, /tsl-math-gm[^>]*>[\s\S]{0,120}vs DC 14[\s\S]{0,40}\d+%/.test(gm) && /tsl-gm-tag/.test(gm) && /tsl-x-phase[^>]*>[\s\S]{0,80}DC 14/.test(gm));
      const gmRes = await render(P, "talk", { _tTarget: "uiN", _tResult: { technique: "appeal", grade: "failure", total: 9, dc: 14, rel: "plain" } });
      ok(`…and in the result`, /DC 14/.test(gmRes));
      // The card: written without the DC — it's one text for everyone — and added on the GM's own screen.
      const cp = pc("dcP"), cn = npc("dcM", "tyrant"); await SS.add("dcP", "dcM", 1);
      const dlg0 = globalThis.__dialogs.length;
      await roll(cp, cn, { technique: "argument", size: "costly" }, [1]);
      ok(`a miss that +5 can't mend (a natural 1): nobody is asked about the String`, globalThis.__dialogs.length === dlg0 && SS.countOn("dcP", "dcM") === 1);
      const msg = globalThis.__cards[globalThis.__cards.length - 1], dcOf = msg.flags?.[SCOPE]?.dc;
      const line = (old) => { const kids = old ? [{ remove() { kids.length = 0; } }] : []; const el = { html: "", querySelector: () => kids[0] ?? null, insertAdjacentHTML: (_p, h) => { el.html += h; kids.push({}); } };
        return { el, kids, root: { querySelector: (s) => (s === ".tsl-x-roll" ? el : null), querySelectorAll: (s) => (s === ".tsl-x-vs" ? [...kids] : []) } }; };
      const forGM = line(false); T.bindDc(msg, [forGM.root]); T.bindDc(msg, [forGM.root]);
      game.user.isGM = false;
      const forPlayer = line(false), oldCard = line(true); T.bindDc(msg, [forPlayer.root]); T.bindDc({ flags: {} }, [oldCard.root]);
      ok(`the chat card has no DC in it; the GM's screen adds it, once; a player's takes it off a card from before`, !/\bDC\b/.test(msg.content) && dcOf === 14 && /vs DC 14/.test(forGM.el.html) && forGM.el.html.split("vs DC").length === 2
        && forPlayer.el.html === "" && oldCard.kids.length === 0);
      // "Burn your String?" — in words; asked only when +5 changes what they say.
      const asks = (gmNow) => { game.user.isGM = gmNow; T.promptStringBurn(cp, cn, { technique: "argument", total: 11, dc: 14, grade: "failure", would: "success" }); const c = globalThis.__dialogs.at(-1).content; game.user.isGM = false; return c; };
      const pAsk = asks(false), gAsk = asks(true);
      ok(`the String after a miss is offered in words — what they say now, and what they'd say; the numbers are the GM's`, /So far: <b>No<\/b>/.test(pAsk) && /it becomes: <b>They do it — for a price<\/b>/.test(pAsk) && !/14|\bDC\b/.test(pAsk) && /11 against DC 14/.test(gAsk));
      game.user.isGM = false;
    }
    // ── What goes with what: the Codex's table is the rules themselves ──
    {
      const h = await render(P, "codex", { _codexCat: "roll" });
      const rows = [...(h.match(/tsl-cx-mx"[\s\S]*?<\/table>/) ?? [""])[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => c[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim()));
      const after = (re) => rows[rows.findIndex((r) => r.length === 1 && re.test(r[0])) + 1] ?? [];
      const cols = (re, fn) => { const r = after(re); return r.length === 3 && R.APPROACH_ORDER.every((ap, i) => { const want = fn(ap); return want.length > 0 && want.every((w) => r[i].includes(w)) && others(ap, fn).every((w) => !r[i].includes(w)); }); };
      const others = (ap, fn) => R.APPROACH_ORDER.filter((x) => x !== ap).flatMap(fn);
      ok(`the Codex says what goes with what — a column an approach: natures it works best and worst on, the emotions and bonds that help it`, cols(/Works best on/, (ap) => R.SOCIAL_ARCHETYPES.filter((a) => a.key === ap).map((a) => a.label))
        && cols(/Works worst on/, (ap) => R.SOCIAL_ARCHETYPES.filter((a) => a.wall === ap).map((a) => a.label))
        && cols(/Their emotion helps/, (ap) => R.EMOTION_ORDER.filter((e) => R.EMOTIONS[e].opens === ap).map((e) => R.EMOTIONS[e].label))
        && cols(/Your bond helps/, (ap) => R.BOND_TYPES.filter((b) => b.school === R.APPROACHES[ap].school).map((b) => b.label))
        && after(/You ask plainly/).every((c, i) => c.includes(["Demand", "Appeal", "Argument"][i])));
      const ppl = await render(P, "codex", { _codexCat: "people" });
      ok(`…and why, for each of the nine`, R.SOCIAL_ARCHETYPES.every((a) => a.why && ppl.includes(foundry.utils.escapeHTML(a.why))));
      // One word for one thing: no "key" or "wall", no Leanings, no second set of names for the approaches.
      const words = [h, ppl]; for (const c of ["start", "emo", "strings", "bonds", "gm"]) words.push(await render(P, "codex", { _codexCat: c }));
      for (const t of ["appeal", "argument", "demand", "deceive", "read", "provoke"]) words.push(await render(P, "talk", { _tTarget: "uiN", _tTech: t }));
      words.push(await render(P, "profile"));
      game.user.isGM = true; words.push(await render(N, "profile")); game.user.isGM = false;
      const jargon = words.map((x) => (x.replace(/\bLeverage\b/g, "").replace(/ (?:class|style|src|data-(?!tooltip)[\w-]+|name|value|id)="[^"]*"/g, "").match(/\b(?:key|wall|keys|walls|Leanings?|foreign ground|leverage)\b/i) ?? [null])[0]).filter(Boolean);
      ok(`no jargon on the players' screens${jargon.length ? ` — found: ${[...new Set(jargon)].join(", ")}` : ""}`, jargon.length === 0);
    }
    // ── A long list stays short ──
    { const L0 = pc("lgP"); const toks = [tok(L0)];
      for (let i = 0; i < 12; i++) { const x = npc("lgN" + i, "tyrant"); x.name = "Guest " + i; toks.push(tok(x)); await BS.add("lgP", x.id, { type: "ally", attitude: 1 }); await SS.add("lgP", x.id, 1); }
      const wasT = canvas.tokens.placeables; canvas.tokens.placeables = toks;
      const prof = await render(L0, "profile"), all = await render(L0, "profile", { _peopleAll: true }), bondsL = await render(L0, "bonds");
      canvas.tokens.placeables = wasT;
      ok(`twelve bonds and twelve Strings: the first tab shows four people and “Show all (12)”, nothing opened by itself`, !bad(prof) && (prof.match(/class="tsl-sr /g) ?? []).length === 4 && /Show all \(12\)/.test(prof) && !/tsl-sr-acts/.test(prof)
        && (all.match(/class="tsl-sr /g) ?? []).length === 12 && /Show fewer/.test(all));
      ok(`…and Bonds a line each, all shut, with a search and “Here” / “With a String”`, !bad(bondsL) && (bondsL.match(/data-bond-row/g) ?? []).length === 12 && !/tsl-bond-body/.test(bondsL) && /data-bond-search/.test(bondsL) && (bondsL.match(/data-bond-filter=/g) ?? []).length === 3); }
    ok(`Codex: every page renders for a player (no GM page) — ${words} words`, codexOk);
    game.user.isGM = true;
    // ── The GM's own hand: everything on a character, at once, no roll ──
    {
      const gmStrip = await render(N, "bonds");
      const open = await render(N, "bonds", { _stateOpen: true });
      const npcFirst = await render(N, "profile");
      ok(`the GM sees Change on the strip; it opens every emotion as a switch — and on the NPC's first tab they're all there already`, !bad(gmStrip) && /data-state-open/.test(gmStrip) && !/data-state-emo/.test(gmStrip)
        && !bad(open) && (open.match(/class="tsl-tile[ "]/g) ?? []).length === 5 && !/data-state-scar/.test(open)
        && !bad(npcFirst) && (npcFirst.match(/class="tsl-tile[ "]/g) ?? []).length === 5 && npcFirst.indexOf(">Emotion<") < npcFirst.indexOf("Nature"));
      const pcOpen = await render(Q, "profile", { _stateOpen: true });
      ok(`…on a character, the same five — and nobody is asked “toward whom”: an emotion is toward everyone; each switch says what it gives, what it takes and what lets it go`, !bad(pcOpen) && !/data-state-scar=/.test(pcOpen) && !/tsl-state-toward/.test(pcOpen)
        && /Gives:/.test(pcOpen) && /Takes:/.test(pcOpen) && /no strength left/.test(pcOpen) && /To let it go:/.test(pcOpen) && pcOpen.includes(foundry.utils.escapeHTML(R.EMOTIONS.hopeless.clear)));
      const app = new R.SocialFencingApp(N);
      await app._toggleState("emo", "angry");
      const on = R.TSLEmotions.has(N, "angry");
      await app._toggleState("emo", "angry");
      ok(`one click puts Angry on them, a second takes it off — no roll`, on && !R.TSLEmotions.has(N, "angry"));
      await app._toggleState("emo", "guilty");
      ok(`…Guilty goes on like any other, with one click`, R.TSLEmotions.has(N, "guilty"));
      await R.TSLEmotions.unset(N, "guilty");
      const qApp = new R.SocialFencingApp(Q);
      await qApp._toggleState("scar", "flinch");
      ok(`no scars to put on any more — the switch knows only emotions`, !Q.effects.some((e) => e.flags?.[SCOPE]?.scar));
      const rowGM = await render(P, "bonds");
      ok(`the GM changes the type right in the row, and puts a String on or off either way`, !bad(rowGM) && /<select class="tsl-bond-type"/.test(rowGM)
        && /data-hold-toggle data-holder="uiP" data-target="uiN"/.test(rowGM) && /data-hold-toggle data-holder="uiN" data-target="uiP"/.test(rowGM));
      const before = SS.countOn("uiN", "uiP");
      if (before) await SS.spend("uiN", "uiP");
      await SS.add("uiN", "uiP", 1);
      const theirs = await render(P, "bonds");
      ok(`…theirs on you shows as soon as it's there — the warning, not a dash`, chipOn(chip(theirs, "theirs")) && /fa-triangle-exclamation/.test(chip(theirs, "theirs")) && /String on you/.test(chip(theirs, "theirs")));
      await SS.spend("uiN", "uiP");
      const W = pc("uiW"); W.name = "Wren";
      const pApp = new R.SocialFencingApp(P);
      pApp.render = () => {};
      await pApp._bondWith(W);
      ok(`a bond with anyone, not only who's on the map — and it opens`, !!BS.find("uiP", "uiW") && pApp._expandedBonds.has(BS.find("uiP", "uiW").id) && !pApp._bondCandidates().some((a) => a.id === "uiW"));
      await BS.remove("uiP", BS.find("uiP", "uiW").id);
      if (!SS.countOn("uiP", "uiN")) await SS.add("uiP", "uiN", 1);
      const first = await render(P, "profile");
      ok(`the first tab: the people here — whom you have something on, and what to do with it now`, !bad(first) && /People here/.test(first)
        && /data-remind-on="uiN"/.test(first) && /data-pull-on="uiN" data-mode="strike"/.test(first) && /data-pull-on="uiN" data-mode="guard"/.test(first) && /data-invest="uiN"/.test(first)
        && first.indexOf("People here") < first.indexOf(">Archetype<"));
      const bondsShut = await render(P, "bonds");
      ok(`every bond shows what it gives without opening it: per ●, the aura, ●●, ●●●`, !bad(bondsShut) && /tsl-bp-gives/.test(bondsShut) && /tsl-bp-box/.test(bondsShut) && /Caption &amp; notes|Caption & notes/.test(bondsShut));
      const readNo = await render(P, "talk", { _tTarget: "uiN", _tTech: "provoke" });
      ok(`the Read: nothing to pick — the way is what you look for (the user, 2026-11-20: «Спосіб і є питання»); the Roll button is ready`, !bad(readNo) && !/data-read-q=/.test(readNo) && !/data-t-roll disabled/.test(readNo)
        && /What works worst on them\?/.test(readNo) && /What do they fear\?/.test(readNo) && !/What do you look for\?/.test(readNo));
    }
    {
      const rp = pc("rqP"), rn = npc("rqN", "tyrant");
      canvas.tokens.placeables.push({ actor: rp, visible: true, document: { hidden: false } }, { actor: rn, visible: true, document: { hidden: false } });
      const before = globalThis.__dialogCount;
      await roll(rp, rn, { technique: "confide" }, [20, 5]);
      ok(`…and on a strong hit both are found — what works best on them and what they long for, told straight; no question asked after the roll`,
        globalThis.__dialogCount === before && SAM.getKnown(rn).desire && SAM.getKnown(rn).key && !/data-tsl-tell/.test(lastCard()));
      // Naming the nature opens its card — but what they want and fear still has to come out in play.
      await SAM.setRevealed(rn, true);
      ok(`a named nature opens its card (what works best and worst, the price…) — not what they themselves want and fear`,
        SAM.getKnown(rn).wall && SAM.getKnown(rn).price && !SAM.getKnown(rn).fear && T.openQuestions(rn).includes("fear"));
      // The String is a switch, either way; a player's on an NPC's side goes through the GM.
      const had = SS.countOn("uiP", "uiN");
      if (had) await SS.spend("uiP", "uiN");
      const on1 = await SS.set("uiP", "uiN", true), now1 = SS.countOn("uiP", "uiN");
      const again = await SS.set("uiP", "uiN", true);
      const off1 = await SS.set("uiP", "uiN", false);
      ok(`a String by hand: on — once (one at a time) — and off; a line in the chat each time`, on1 && now1 === 1 && !again && off1 && SS.countOn("uiP", "uiN") === 0 && /no longer has anything on/.test(lastCard()));
      if (had) await SS.add("uiP", "uiN", 1);
      game.user.isGM = false; N.isOwner = false;
      const asked = [], emit = game.socket.emit;
      game.socket.emit = (_n, m) => asked.push(m?.data);
      await SS.set("uiN", "uiP", true);
      game.socket.emit = emit; game.user.isGM = true; N.isOwner = true;
      ok(`…a player marking the NPC's String on them: the GM writes it`, asked.some((d) => d?.action === "stringSet" && d.args?.holderId === "uiN" && d.args?.pcId === "uiP"));
      const mal = { id: "uMal2", name: "Mallory", isGM: false }, getU = game.users.get;
      game.users.get = (id) => (id === "uMal2" ? mal : getU(id));
      const Z = pc("uiZ"); Z.testUserPermission = (u) => u?.id === "uMal2";
      const beforeQ = SS.countOn("uiN", "uiQ");
      await R.TSLGMActions.handle({ action: "stringSet", args: { holderId: "uiN", targetId: "uiQ", on: !beforeQ, pcId: "uiZ" } }, "uMal2");
      await R.TSLGMActions.handle({ action: "stringSet", args: { holderId: "uiN", targetId: "uiZ", on: true, pcId: "uiZ" } }, "uMal2");
      game.users.get = getU;
      ok(`…the relay writes only about the player's own character`, SS.countOn("uiN", "uiQ") === beforeQ && SS.countOn("uiN", "uiZ") === 1);
      // Our menu holds the social statuses only — D&D's conditions stay with the system (the token HUD).
      const savedFx = CONFIG.statusEffects;
      CONFIG.statusEffects = [...savedFx, { id: "prone", name: "Prone", img: "icons/svg/falling.svg" }, { id: "blinded", name: "Blinded", img: "icons/svg/blind.svg" }];
      Q.effects.push({ id: "fxProne", name: "Prone", statuses: new Set(["prone"]), flags: {} });
      const proneView = await render(Q, "talk", { _tTarget: "uiN", _stateOpen: true });
      const firstTab = await render(Q, "profile");
      ok(`our menu holds only the social statuses — the emotions; D&D's conditions (Prone, Blinded…) are the system's, not listed even while one is on`,
        !bad(proneView) && !/Prone|Blinded/.test(proneView) && !/Prone|Blinded/.test(firstTab) && /data-state-emo="angry"/.test(firstTab) && !/data-state-scar=/.test(firstTab));
      Q.effects.splice(Q.effects.findIndex((e) => e.id === "fxProne"), 1);
      CONFIG.statusEffects = savedFx;
    }
    const gmTalk = await render(P, "talk", { _tTarget: "uiN", _tTech: "demand" });
    ok(`the GM sees the truth (the nature tagged hidden)`, !bad(gmTalk) && /Schemer/.test(gmTalk) && /hidden/.test(gmTalk) && !/tsl-x-mask/.test(gmTalk));
    const gmProfile2 = await render(N, "profile");
    ok(`Profile → Nature is the nature alone: no mask to set, no “after a no”; an empty Desire or Fear shows their nature's own, so the GM knows what a Read will show`, !bad(gmProfile2) && !/name="maskId"/.test(gmProfile2) && !/name="stance"/.test(gmProfile2)
      && /By their nature: /.test(gmProfile2) && /their nature answers for/.test(gmProfile2));
    { // The dossier's dice: every field, one by one or all that's empty at once.
      const D = R.DOSSIER_TABLES, F = R.DOSSIER_ORDER, textOf = (e) => (Array.isArray(e) ? e[0] : e), of = (a) => F.map((f) => SAM.ownFact(a, f));
      const blank = npc("diN", "hermit"), other = npc("diO", "hermit");
      const pageBlank = await render(blank, "profile"), talkBlank = await render(blank, "talk");
      ok(`the dossier has a dice at every field, and one button for all that's empty — on the NPC's Talk tab, too`, !bad(pageBlank) && F.every((f) => pageBlank.includes(`data-dossier-roll="${f}"`) && pageBlank.includes(`data-dossier="${f}"`))
        && /data-dossier-fill/.test(pageBlank) && /Fill in at random/.test(pageBlank) && !bad(talkBlank) && /data-dossier-fill/.test(talkBlank) && /Lines that fit them: 6\d/.test(pageBlank));
      let writes = 0; const setFlag = blank.setFlag; blank.setFlag = async (...a) => { writes++; return setFlag(...a); };
      await SAM.setActorData(blank, { points: { desire: "The last page of the fourth ledger" }, known: { fear: true } }); writes = 0;
      ok(`…one click fills every gap, in one write: each field a line of its own table; the GM's own words stay, and what the party knows isn't touched`,
        await SAM.rollDossier(blank) && writes === 1 && SAM.ownFact(blank, "desire") === "The last page of the fourth ledger" && !SAM.ownFact(blank, "fear")
        && ["mask", "intent", "line"].every((f) => [...D[f].any, ...D[f].hermit].map(textOf).includes(SAM.ownFact(blank, f))));
      const full = await render(blank, "profile"), was = of(blank);
      ok(`…how each shows stands under it; with nothing left to fill, the button rolls them all anew — and only here`, !bad(full) && (full.match(/class="tsl-tell"/g) ?? []).length === 2 && full.includes(foundry.utils.escapeHTML(SAM.tellOf(blank, "line")))
        && /Roll everything again/.test(full) && !/data-dossier-fill/.test(await render(blank, "talk")));
      await SAM.rollDossier(blank);
      const now = of(blank);
      ok(`…anew: every rolled line another one, the GM's own still theirs`, F.every((f, i) => (f === "desire" || f === "fear" ? now[i] === was[i] : now[i] !== was[i] && !!now[i])));
      const seen = { any: 0, own: 0 };
      for (let i = 0; i < 200; i++) { const e = SAM.rollFact(other, "fear"); if (D.fear.any.some((x) => x[0] === e.text)) seen.any++; else if (D.fear.hermit.some((x) => x[0] === e.text)) seen.own++; }
      ok(`…about half the time their nature's own, half the time one that fits anyone (${seen.own} / ${seen.any} of 200), never another nature's`, seen.any + seen.own === 200 && seen.own > 60 && seen.any > 60);
      const first = SAM.rollFact(other, "mask").text; await SAM.setActorData(npc("diX", "broker"), { points: { mask: first } });
      ok(`…never one somebody in this world already has`, [...Array(300)].every(() => SAM.rollFact(other, "mask").text !== first));
      await SAM.setActorData(other, { points: { fear: textOf(D.fear.any[0]) }, known: { fear: true } });
      await SAM.rollDossier(other, ["fear"]);
      ok(`…a field the party knew, rolled anew, is hidden again: they knew the old one`, SAM.ownFact(other, "fear") !== textOf(D.fear.any[0]) && !SAM.getKnown(other).fear);
      game.user.isGM = false; const byPlayer = await SAM.rollDossier(other); const theirs = await render(other, "profile"); game.user.isGM = true;
      ok(`…a player rolls nothing, and sees none of it`, byPlayer === false && !/data-dossier/.test(theirs) && !/tsl-tell/.test(theirs) && !F.some((f) => SAM.ownFact(other, f) && theirs.includes(foundry.utils.escapeHTML(SAM.ownFact(other, f)))));
      R.TSL_I18N.lang = "uk"; await SAM.rollDossier(other, ["line"]); const ukLine = SAM.ownFact(other, "line"); R.TSL_I18N.lang = "en";
      ok(`…written in the GM's language, and known by it: “${ukLine}”`, /[а-яіїєґ]/i.test(ukLine) && !!SAM.tellOf(other, "line") && !!R.TSL_UK[SAM.tellOf(other, "line")] && !SAM.tableEntry(ukLine + "!"));
      await SAM.setActorData(other, { known: { key: true, wall: true, price: true, fear: true, line: true }, signs: ["x"], guess: "tyrant", revealed: true });
      await SAM.changeNature(other, "tyrant");
      const k = SAM.getKnown(other);
      ok(`another nature is another secret: what worked on the old one is forgotten, with the signs, the guess and the name; what they themselves fear and won't do stays known`,
        SAM.getArchetype(other).id === "tyrant" && !k.key && !k.wall && !k.price && k.fear && k.line && !SAM.getSigns(other).length && !SAM.getGuess(other) && !SAM.isRevealed(other));
    }
    await R.TSLEmotions.add(N, "insecure", { by: "uiP" });
    const sheet = await render(N, "talk");
    ok(`an NPC's own Talk tab is the GM's live screen — how they take each approach, how they hit back, the lies they believe`, !bad(sheet) && /Playing them/.test(sheet) && /Price of a “yes”/.test(sheet)
      && /leaves the character <b>Ashamed<\/b>/.test(sheet) && (sheet.match(/class="tsl-take tsl-take--/g) ?? []).length === 3 && /tsl-take--key/.test(sheet) && /tsl-take--wall/.test(sheet)
      && /Show weakness: admit a mistake/.test(sheet) && !/act out its face/.test(sheet) && !/After a no/.test(sheet) && /They offer help that has to be paid for later/.test(sheet) && /data-lie-out="lie1"/.test(sheet) && /Lyra lied to them/.test(sheet));
    ok(`…each fact stands there once, with one eye to mark it known — no list of what the party knows beside it, no row of chips`,
      ["desire", "fear", "line", "key", "wall", "price", "audience"].every(q => sheet.split(`data-known="${q}"`).length === 2)
      && !/tsl-know-wrap/.test(sheet) && !/class="tsl-known /.test(sheet) && !/It came out — the party knows/.test(sheet) && sheet.split("Show weakness: admit a mistake").length === 2);
    await R.TSLEmotions.add(N, "frightened", { by: "uiP" });
    const afraid = await render(N, "talk");
    await R.TSLEmotions.add(N, "hopeless", { by: "uiP" });
    const mourning = await render(N, "talk");
    await R.TSLEmotions.add(N, "insecure", { by: "uiP" });
    ok(`…what they feel stands with the approach it helps, not in a row of its own: Frightened — Pressure with advantage; Grieving — Reason, which works worst on them, a normal roll; on what works best nothing more`,
      !/class="tsl-emos"/.test(sheet) && !/tsl-take--open/.test(sheet)
      && /tsl-take--plain tsl-take--open/.test(afraid) && /advantage — they(?:'|&#39;)re Frightened/.test(afraid)
      && /tsl-take--wall tsl-take--open/.test(mourning) && /a normal roll — works worst on them, but they(?:'|&#39;)re Grieving/.test(mourning));
    ok(`…“no String on anyone yet” is said once, not under every move`, sheet.split("They have no String on anyone yet.").length + sheet.split("They have a String on").length === 3);
    ok(`…and what the talk did, marked there with no roll: the emotions the words left — all five, toward no one in particular`, /Mark what they feel:/.test(sheet)
      && /data-gm-feel="frightened"/.test(sheet) && /tsl-feel on" data-gm-feel="insecure"/.test(sheet) && /data-gm-feel="guilty"/.test(sheet) && !/data-toward/.test(sheet));
    ok(`…and it offers to ask them as each character on the scene`, /data-t-as="uiP"/.test(sheet) && /data-t-as="uiQ"/.test(sheet) && !/data-t-as="uiN"/.test(sheet));
    ok(`…their Agenda and their Line are there too: what they're after, and where it stops`, /Agenda/.test(sheet) && /Keep the gate shut/.test(sheet) && /The Line/.test(sheet) && /Never kneel/.test(sheet));
    ok(`…and the GM can mark what their words left on each character here`, /Their words hit one of the characters\?/.test(sheet) && /data-gm-feel="angry" data-on="uiP"/.test(sheet) && /data-gm-feel="guilty" data-on="uiQ"/.test(sheet));
    const marked = await R.TSLEmotions.mark(Q, "insecure");
    ok(`…a mark lands on the character: a card says what it gives and takes, and Talk shows it`, marked === "added" && R.TSLEmotions.has(Q, "insecure") && /The words landed/.test(lastCard()) && /Ashamed/.test(lastCard()) && /Stealth with advantage/.test(lastCard()) && /To let it go:/.test(lastCard()));
    await R.TSLEmotions.mark(Q, "insecure");
    ok(`…and a click takes it back — a correction`, !R.TSLEmotions.has(Q, "insecure"));
    await R.TSLEmotions.mark(Q, "guilty", { by: "uiN" });
    ok(`…Guilty remembers whose words left it — and weighs against everyone`, R.TSLEmotions.of(Q).find((e) => e.id === "guilty")?.by === "uiN");
    await R.TSLEmotions.mark(Q, "guilty");
    await N.setFlag("tsl-social-conflict", "deals", [{ id: "d1", byId: "uiP", price: true, at: 0 }]);
    const sheetWord = await render(N, "talk");
    game.user.isGM = false;
    const owes = await render(P, "talk", { _tTarget: "uiN" });
    game.user.isGM = true;
    ok(`an old world's word given (the Deal, gone in 3.18) shows nowhere — not on the GM's screen, not to the one who gave it`, !bad(sheetWord) && !bad(owes)
      && !/Word given|data-deal-/.test(sheetWord) && !/gave them your word/.test(owes));
    await N.unsetFlag("tsl-social-conflict", "deals");
    game.user.isGM = false;
    const friend = await render(Q, "talk", { _tTarget: "uiN" });
    game.user.isGM = true;
    ok(`a lie shows only to the one who told it — with no way to bring it out`, /They believe your lie/.test(owes) && !/data-lie-out/.test(owes) && !bad(friend) && !/They believe your lie/.test(friend));
    const opened = R.SocialFencingDialog.open(P, { tab: "talk", target: "uiN" });
    ok(`one click opens that character's Talk, already facing the NPC`, opened?._tab === "talk" && opened?._tTarget === "uiN");
    R.SocialFencingDialog._instances.clear();
    const viz = new R.TSLSceneVisualizer({ mode: "scene" });
    let vh = "";
    try { vh = viz._renderHTML(); } catch (err) { vh = "ERR:" + err.stack; }
    ok(`the Scene renders the cast, their bonds, what they feel — and no face to see through`, !bad(vh) && /tsl-viz-node/.test(vh) && /Rival/.test(vh) && /tsl-viz-emos/.test(vh) && !/seems:/.test(vh));
    ok(`…and who has Strings on whom, as gold arrows (the GM sees every one)`, /tsl-viz-hold-chip/.test(vh) && /class="tsl-viz-hold"/.test(vh) && vh.includes(`${P.name} has a String on ${N.name}`));
    N.isOwner = false; Q.isOwner = false; game.user.isGM = false;
    await SS.add("uiN", "uiP", 1);
    await SS.add("uiN", "uiQ", 1);
    const vp = new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML();
    game.user.isGM = true; N.isOwner = true; Q.isOwner = true;
    ok(`…a player sees the Strings that touch their own characters — theirs and those others have on them — not other people's`,
      vp.includes(`${P.name} has a String on ${N.name}`) && vp.includes(`${N.name} has a String on ${P.name}`) && !vp.includes(`${N.name} has a String on ${Q.name}`));
    await SS.spend("uiN", "uiQ");

    // ═══ The relationship map: a board ═══
    {
      const sceneFlags = {};
      canvas.scene.getFlag = (_s, k) => sceneFlags[k];
      canvas.scene.setFlag = async (_s, k, v) => { sceneFlags[k] = JSON.parse(JSON.stringify(v)); };
      const named = (h, a) => h.includes(`class="tsl-viz-name">${a.name}<`);
      const spot = (h, id) => (h.match(new RegExp(`data-node="${id}"[^>]*style="left:([-\\d.]+)px;top:([-\\d.]+)px`)) ?? []).slice(1).join(",");
      const a1 = new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML(), a2 = new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML();
      ok(`the board shows everyone's name, and lays out the unplaced the same way on every client`, named(a1, P) && named(a1, N) && named(a1, Q) && spot(a1, "uiN") && spot(a1, "uiN") === spot(a2, "uiN"));
      await R.TSLSceneVisualizer.applyBoardPatch({ mode: "scene", pos: [{ id: "uiN", x: 321, y: -40 }] });
      const placed = new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML();
      ok(`…where the GM puts someone, they stay — for everyone`, spot(placed, "uiN") === "321.0,-40.0" && sceneFlags.board?.pos?.length === 1);
      await R.TSLSceneVisualizer.applyBoardPatch({ mode: "scene", note: { id: "n1", x: 10, y: 20, text: "The abbey" } });
      const v = new R.TSLSceneVisualizer({ mode: "scene" });
      const withNote = v._renderHTML();
      ok(`…a caption pinned to the board shows there`, /class="tsl-viz-note[^"]*" data-note="n1"/.test(withNote) && /The abbey/.test(withNote));
      await R.TSLSceneVisualizer.applyBoardPatch({ mode: "scene", note: { id: "n1", text: "" } });
      ok(`…and an emptied caption comes off`, !sceneFlags.board.notes.length);
      await SAM.setActorData(N, { title: "head of the guild" });
      v._sel = { kind: "node", id: "uiN" };
      const nodePanel = v._renderHTML();
      ok(`a click on someone shows who they are and what ties them — the Chronicle opens only from its button`, /tsl-viz-panel/.test(nodePanel) && /data-open-chron="uiN"/.test(nodePanel)
        && /head of the guild/.test(nodePanel) && /tsl-viz-caption/.test(nodePanel) && /class="tsl-viz-node[^"]* sel"/.test(nodePanel));
      v._sel = { kind: "edge", id: ["uiN", "uiP"].sort().join("|") };
      const edgePanel = v._renderHTML();
      ok(`…a click on a line shows the pair, their bond, the Strings between them — and lets you caption it`, /tsl-viz-panel/.test(edgePanel) && /data-edit-label=/.test(edgePanel)
        && /Rival/.test(edgePanel) && edgePanel.includes(`${P.name} has a String on ${N.name}`));
      const b = BS.find("uiP", "uiN");
      await BS.update("uiP", b.id, { label: "the river debt" });
      ok(`a bond's caption is shared — both sides carry it, and it shows on the line`, BS.find("uiN", "uiP")?.label === "the river debt" && /tsl-viz-edge-label">the river debt</.test(new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML()));
      await SAM.setActorData(N, { title: "" });
      delete canvas.scene.getFlag; delete canvas.scene.setFlag;
    }

    // ═══ A bond is one: a player's side reaches the NPC's through the GM ═══
    {
      const p2 = pc("syP"), n2 = npc("syN", "broker");
      await BS.add("syP", "syN", { type: "ally", attitude: 1 });
      // A player changed their side, the NPC's couldn't be written: they drift apart…
      const mine = BS.getList("syP");
      mine[0].attitude = 2; mine[0].label = "sworn at the ford";
      await p2.setFlag(SCOPE, "bonds", mine);
      await BS.applyMirror({ actorId: "syP", targetActorId: "syN", attitude: 2, label: "sworn at the ford" });
      ok(`the GM writes a player's change on the NPC's side (strength and caption)`, BS.find("syN", "syP")?.attitude === 2 && BS.find("syN", "syP")?.label === "sworn at the ford");
      const theirs = BS.getList("syN");
      theirs[0].attitude = 0;
      await n2.setFlag(SCOPE, "bonds", theirs);
      await BS.reconcileAll();
      ok(`…and on load, a pair that drifted apart is mended: the player's side wins`, BS.find("syN", "syP")?.attitude === 2);
      await p2.setFlag(SCOPE, "bonds", []);
      await BS.applyMirror({ actorId: "syP", targetActorId: "syN", remove: true });
      ok(`…ending it on the player's side ends it on the NPC's`, !BS.find("syN", "syP"));
      game.user.isGM = false;
      const asked = globalThis.__gmAsked = [];
      const emit = game.socket.emit;
      game.socket.emit = (_n, msg) => asked.push(msg?.data?.action);
      n2.isOwner = false;
      await BS.add("syP", "syN", { type: "friend", attitude: 1 });
      game.socket.emit = emit; n2.isOwner = true; game.user.isGM = true;
      ok(`…a player's new bond with an NPC is sent to the GM to mirror`, asked.includes("bondMirror"));
    }

    // ═══ One status with the system's: Fear is its Frightened; its Charmed counts in a talk ═══
    {
      const TE = R.TSLEmotions, savedFx = CONFIG.statusEffects, savedImg = R.EMOTIONS.frightened.img, savedSys = game.system.id, savedI18n = game.i18n;
      const SID = "frightened000000";   // a5e's getStaticId; dnd5e's is another fixed id
      game.system.id = "a5e";
      game.i18n = { ...(savedI18n ?? {}), localize: (k) => ({ "A5E.conditions.frightened.name": "Frightened", "A5E.conditions.frightened.description": "<p>Disadvantage while it sees the source of its fear.</p>" }[k] ?? k) };
      // As a5e's ConditionManager builds them.
      const a5eList = () => [
        { _id: "charmed000000000", id: "charmed", name: "Charmed", img: "systems/a5e/assets/icons/charmed.svg", statuses: [], changes: [] },
        { _id: SID, id: "frightened", name: "A5E.conditions.frightened.name", img: "icons/svg/terror.svg", description: "A5E.conditions.frightened.description", statuses: [], changes: [] }];
      CONFIG.statusEffects = a5eList();
      TE.registerStatuses(); TE.registerStatuses();
      const ids = CONFIG.statusEffects.map((x) => x.id);
      ok(`the Token HUD shows Frightened once — the system's; our other four beside it`,
        ids.filter((x) => /frightened/.test(x)).join() === "frightened" && ids.filter((x) => x.startsWith("tsl-emo-")).length === 4 && R.EMOTIONS.frightened.img === "icons/svg/terror.svg");

      const fear = (a) => a.effects.filter((e) => [...e.statuses].includes("frightened"));
      const p = pc("cnP"), t = npc("cnT", "tyrant");
      await TE.mark(p, "frightened", { title: "test" });
      const [mine] = fear(p);
      ok(`Fear from a talk IS the system's condition: its id (so its HUD and panel can take it off), name and icon, its text — and ours after it`,
        fear(p).length === 1 && mine.id === SID && [...mine.statuses].join() === "frightened" && mine.name === "Frightened" && mine.img === "icons/svg/terror.svg"
        && /source of its fear/.test(mine.description) && /Perception with advantage/.test(mine.description) && !/A5E\./.test(mine.description)
        && mine.changes.some((c) => c.key === "system.skills.prc.rollMode") && TE.has(p, "frightened"));
      await TE.mark(p, "frightened");
      ok(`…and off again from the Chronicle: nothing left`, !fear(p).length && !TE.has(p, "frightened"));

      // The system makes one itself: a pending document on its way to the actor.
      const pending = (actor, data) => {
        const doc = { flags: {}, disabled: false, ...data, statuses: new Set(data.statuses), parent: actor, _source: { system: { changes: data.changes ?? [] } } };
        doc.updateSource = (u) => { for (const [k, v] of Object.entries(u)) doc[k] = isObj(v) && isObj(doc[k]) ? mergeObject(doc[k], v) : v; };
        return doc;
      };
      const land = async (actor, data) => {
        const doc = pending(actor, data); actor.documentName = "Actor";
        const took = TE.adopt(doc);
        const { parent: _p, _source: _s, updateSource: _u, ...plain } = doc;
        await actor.createEmbeddedDocuments("ActiveEffect", [{ ...plain, statuses: [...doc.statuses] }]);
        return { took, doc };
      };
      const h = pc("cnH");
      const hud = await land(h, { id: SID, name: "Frightened", statuses: ["frightened"], description: "A5E.conditions.frightened.description" });
      ok(`put on from the Token HUD, the system's Frightened gets what ours has — in v14's own shape — and is the same thing in the Chronicle`,
        hud.took && TE.of(h).map((e) => `${e.id}:${e.foreign}`).join() === "frightened:false" && hud.doc.system.changes.some((c) => c.key === "system.skills.prc.rollMode" && c.type === "add" && !("mode" in c))
        && /source of its fear/.test(hud.doc.description) && /Perception with advantage/.test(hud.doc.description));
      await TE.add(h, "angry");
      ok(`…one at a time holds for it too`, TE.of(h).map((e) => e.id).join() === "angry" && !fear(h).length);
      ok(`the system's other conditions are left alone`, TE.adopt(pending(h, { id: "x", statuses: ["prone"] })) === false && TE.adopt(pending({ documentName: "Item" }, { id: "x", statuses: ["frightened"] })) === false);

      // A spell's own effect: read, added to, never taken off by the module itself.
      const v = pc("cnV"); npc("cnC", "tyrant");
      const cast = await land(v, { id: "spellfx", name: "Cause Fear", statuses: ["frightened"], origin: "Actor.cnC.Item.fear", changes: [{ key: "system.x", type: "add", value: 1 }] });
      const [felt] = TE.of(v);
      ok(`a spell's Frightened counts, keeps its own changes, and knows who cast it (their fear waits for them to be in sight)`,
        cast.took && felt.id === "frightened" && felt.foreign && felt.by === "cnC" && cast.doc.system.changes[0].key === "system.x" && !cast.doc.system.changes.some((c) => /wis\.save/.test(c.key)) && TE.opening(null, v, "pressure") === "frightened");
      await TE.add(v, "angry");
      const kept = fear(v).length === 1 && TE.has(v, "angry");
      const calmed = await TE.restCalm(v);
      ok(`…a new emotion doesn't end the spell, nor does the module's long rest; the GM can`, kept && calmed === 1 && fear(v).length === 1 && !TE.has(v, "angry") && (await TE.unset(v, "frightened")) && !fear(v).length);

      // Immune to the condition: they don't feel it.
      const im = npc("cnI", "tyrant"); im.system.traits = { conditionImmunities: ["frightened"] };
      const r1 = await TE.add(im, "frightened"), m1 = await TE.mark(im, "frightened");
      const im5 = npc("cnI5", "tyrant"); im5.system.traits = { ci: { value: new Set(["frightened"]) } };
      ok(`immune to the condition — in either system's words — they don't feel it`, r1.immune && !r1.added && m1 === null && !TE.has(im, "frightened") && (await TE.add(im5, "frightened")).immune);
      const g = pc("cnG"); g.system.traits = { conditionImmunities: ["frightened"] };   // as Grief leaves them on the sheet
      await TE.add(g, "hopeless");
      const gr = await roll(g, t, { technique: "demand", size: "costly" }, [1, 1]);
      ok(`…so Grief holds: a Tyrant who hits back can't frighten them, and the card says so (${gr.grade})`, gr.grade === "botch" && TE.of(g).map((e) => e.id).join() === "hopeless" && /can't be frightened/.test(lastCard()));

      // A world from before, with two of them side by side.
      const old = pc("cnO");
      old.effects.push({ id: "oldFear", name: "Frightened", statuses: new Set(["tsl-emo-frightened"]), changes: [], flags: { [SCOPE]: { emotion: { id: "frightened", by: "cnT", fx: 6 } } } },
        { id: SID, name: "Frightened", statuses: new Set(["frightened"]), changes: [], flags: {} });
      await TE.sync(old);
      ok(`an old world's two become one on the GM's load, keeping who caused it`, old.effects.length === 1 && old.effects[0].id === SID && TE.of(old)[0].by === "cnT" && !TE.of(old)[0].foreign);

      // An unlinked token carries its own copy: what its HUD puts on is seen, and comes off.
      const w = npc("cnW", "tyrant"), copy = npc("cnW", "tyrant"); copy.isToken = true;
      actorStore.cnW = w;
      const wasTok = canvas.tokens.placeables;
      canvas.tokens.placeables = [{ actor: copy, document: { actorLink: false } }];
      await land(copy, { id: SID, name: "Frightened", statuses: ["frightened"] });
      const seen = TE.has(w, "frightened") && T.relationFor(p, w, "pressure").down === "frightened";   // Pressure is a Tyrant's wall
      const off = await TE.unset(w, "frightened");
      canvas.tokens.placeables = [{ actor: copy, document: { actorLink: false } }, { actor: npc("cnW2", "tyrant"), document: { actorLink: false } }];
      ok(`what the Token HUD puts on an unlinked token is on them in the Chronicle too — and comes off from there`, seen && off && !copy.effects.length && !TE.has(w, "frightened"));
      canvas.tokens.placeables = wasTok;

      // Charmed.
      const ch = npc("cnZ", "tyrant");
      const arch = SAM.getArchetype(ch), third = ["pressure", "heart", "reason"].find((a) => a !== arch.key && a !== arch.wall);
      const before = T.relationFor(p, ch, third);
      ch.effects.push({ id: "charmed000000000", name: "Charmed", statuses: new Set(["charmed"]), flags: {} });
      ok(`Charmed (the system's): advantage on a way that was a normal roll, their wall cancels out, their key gains nothing more`,
        !before.open && T.relationFor(p, ch, third).open === "charmed" && T.relationFor(p, ch, arch.wall).down === "charmed" && T.relationFor(p, ch, arch.wall).rel === "plain" && T.relationFor(p, ch, arch.key).open === null
        && !TE.of(ch).length);
      const tech = { pressure: "demand", heart: "appeal", reason: "argument" }[third];
      const cr = await roll(p, ch, { technique: tech, size: "small" }, [4, 16]);
      ok(`…the roll takes the better die, and the card says why`, cr.natural === 16 && cr.open === "charmed" && /Charmed/.test(lastCard()) && !/undefined/.test(lastCard()));
      ch.effects[0].origin = "Actor.cnH.Item.charm";
      ok(`…charmed by someone the system names: theirs alone`, T.relationFor(h, ch, third).open === "charmed" && T.relationFor(p, ch, third).open === null);
      ch.effects[0].disabled = true;
      ok(`…switched off on the sheet, it doesn't count`, T.relationFor(h, ch, third).open === null);

      // A wall that is only the party's guess is said as a guess, a state on them or not.
      {
        const gn = npc("cnG9", "dogmatic"), gp = pc("cnG8");   // a Zealot's wall is Reason; the Caretaker they guess has it too
        await SAM.setActorData(gn, { guess: "caretaker" });
        gn.effects.push({ id: "charmed000000000", name: "Charmed", statuses: new Set(["charmed"]), flags: {} });
        const app = Object.assign(new R.SocialFencingApp(gp), { _tMode: "ask" });
        const html = app._askPanel(gp, gn, { isPC: true });
        ok(`a guess that this way works worst, under a Charmed, is marked as the party's guess, not told as a fact`, T.guessRelation(gn, "reason") === "wall" && T.knownRelation(gn, "reason") === "unknown" && /your guess: works worst — but they(?:'|&#39;)re Charmed/.test(html) && !/>\s*works worst on them — but/.test(html));
      }

      // A Seduce that works leaves it: the system's condition, with whose charm it is.
      const CID = "charmed000000000", charms = (a) => a.effects.filter((e) => [...e.statuses].includes("charmed"));
      const sP = pc("cnS1"), sQ = pc("cnS2"), sN = npc("cnS3", "tyrant");
      const sMiss = await roll(sP, sN, { technique: "seduce", size: "small" }, [2, 2]);
      ok(`a Seduce that misses leaves no Charmed (${sMiss.grade})`, !charms(sN).length);
      await roll(sP, sN, { technique: "seduce", size: "small" }, [19, 19]);
      const [cf] = charms(sN);
      ok(`a Seduce that works leaves them Charmed — the system's own (its id, name, icon), once, and it says whose`,
        charms(sN).length === 1 && cf.id === CID && cf.name === "Charmed" && /charmed\.svg/.test(cf.img) && cf.flags[SCOPE].charm.by === "cnS1" && cf.description.includes(sP.name)
        && /is <b>Charmed<\/b>/.test(lastCard()) && SS.countOn("cnS3", "cnS1") === 1 && !TE.of(sN).length);
      const sArch = SAM.getArchetype(sN), sThird = ["pressure", "heart", "reason"].find((a) => a !== sArch.key && a !== sArch.wall);
      ok(`…advantage for that one alone, and their wall cancels out`, T.relationFor(sP, sN, sThird).open === "charmed" && T.relationFor(sQ, sN, sThird).open === null && T.relationFor(sP, sN, sArch.wall).down === "charmed" && T.relationFor(sQ, sN, sArch.wall).rel === "wall");
      ok(`…the GM's screen says whose charm it is`, TE.openerLabel("charmed", sN) === `Charmed (${sP.name})` && TE.openerLabel("charmed") === "Charmed");
      { const app = new R.SocialFencingApp(sN), wasGM = game.user.isGM;
        const gmTag = app._charmTag(sN); game.user.isGM = false; const plTag = app._charmTag(sN); game.user.isGM = wasGM;
        ok(`…in the Chronicle: a tag with whose it is — the × is the GM's alone; a character's Charmed stays with the system`, wasGM && /data-charm-clear="cnS3"/.test(gmTag) && gmTag.includes(sP.name) && plTag.includes(sP.name) && !/data-charm-clear/.test(plTag) && app._charmTag(sP) === ""); }
      const again = await TE.charm(sN, sP), other = await TE.charm(sN, sQ);
      ok(`…again by the same one: it stays; by another: theirs now — one status either way`, !again.added && other.added && charms(sN).length === 1 && TE.charms(sN)[0].by === "cnS2");
      ok(`…it's no emotion: one of those comes and goes beside it`, (await TE.add(sN, "angry")).added && charms(sN).length === 1 && (await TE.unset(sN, "angry"), charms(sN).length === 1));
      ok(`…and the GM takes it off`, (await TE.uncharm(sN)) === 1 && !charms(sN).length && T.relationFor(sQ, sN, sThird).open === null);

      sN.effects.push({ id: "spellCharm", name: "Charm Person", statuses: new Set(["charmed"]), origin: "Actor.cnS2.Item.charm", flags: {} });
      await TE.charm(sN, sP);
      const both = charms(sN).map((e) => e.id).sort().join();
      await TE.uncharm(sN, { all: false });
      ok(`a spell's Charmed is left alone: ours stands beside it, and goes without it`, both === [CID, "spellCharm"].sort().join() && charms(sN).map((e) => e.id).join() === "spellCharm");
      const sH = npc("cnS4", "tyrant");
      sH.effects.push({ id: CID, name: "Charmed", statuses: new Set(["charmed"]), flags: {} });
      ok(`one the GM put on by hand counts for whoever talks: a Seduce leaves it as it is`, !(await TE.charm(sH, sP)).added && charms(sH).length === 1 && !charms(sH)[0].flags[SCOPE]);
      const sI = npc("cnS5", "tyrant"); sI.system.traits = { conditionImmunities: ["charmed"] };
      await roll(sP, sI, { technique: "seduce", size: "small" }, [19, 19]);
      ok(`immune to being charmed: they say yes, and nothing stays`, !charms(sI).length && /can(?:'|&#39;)t be charmed/.test(lastCard()) && /for you/.test(lastCard()));

      // An unlinked token whose copy hid it (the GM took it off there): it lands on the token too, and comes off both.
      const uW = npc("cnS6", "tyrant"), uC = npc("cnS6", "tyrant"); uC.isToken = true; actorStore.cnS6 = uW;
      const wasTok2 = canvas.tokens.placeables;
      canvas.tokens.placeables = [{ actor: uC, document: { actorLink: false } }];
      await TE.charm(uW, sP);
      const onBoth = charms(uC).length === 1 && TE.charmed(uW, sP);
      await TE.uncharm(uW);
      ok(`on an unlinked token: seen there, and off from both`, onBoth && !charms(uC).length && !charms(uW).length);
      canvas.tokens.placeables = wasTok2;

      // dnd5e says its rule by a page of its rules, and has a fixed id of its own.
      game.system.id = "dnd5e";
      CONFIG.statusEffects = [{ _id: "dnd5efrightened0", id: "frightened", name: "Frightened", img: "systems/dnd5e/icons/svg/statuses/frightened.svg", reference: "Compendium.x.y" }];
      TE.registerStatuses();
      const d5 = pc("cn5"); await TE.add(d5, "frightened");
      ok(`dnd5e: the same — its id, its icon, its rules page, our strength on its own key`, d5.effects[0].id === "dnd5efrightened0" && /@Embed\[Compendium\.x\.y inline\]/.test(d5.effects[0].description)
        && d5.effects[0].img.startsWith("systems/dnd5e/") && d5.effects[0].changes.some((c) => c.key === "system.skills.prc.roll.mode"));

      CONFIG.statusEffects = savedFx; R.EMOTIONS.frightened.img = savedImg; game.system.id = savedSys; game.i18n = savedI18n;
    }

    // ═══ What an NPC does with a String: their moves ═══
    {
      const AB = R.TSLAbilities;
      ok(`every nature has two moves of its own and every triad one at the roll — each with its answers`,
        R.SOCIAL_ARCHETYPES.every((a) => (R.NPC_ABILITIES[a.id] ?? []).length === 2 && R.NPC_ABILITIES[a.id].every((m) => m.outcomes?.length && m.text && ["talk", "roll", "beyond"].includes(m.when)))
        && Object.keys(R.SOCIAL_TRIADS).every((t) => R.TRIAD_MOVES[t]?.text));
      ok(`…an answer's button says what it brings: Refuse — Frightened; Don't come — Guilty and a Rival; nothing brought, nothing said`,
        Object.values(R.NPC_ABILITIES).flat().every((m) => m.outcomes.every((o) => { const b = R.TSLAbilities.brings(o); return b.every((x) => x && typeof x === "string") && b.length === o.fx.reduce((n, fx) => n + (typeof fx === "string" ? 1 : (fx.emotion ? 1 : 0) + (fx.shift === "cool" ? 1 : 0) + (fx.begin ? 1 : 0)), 0); }))
        && R.TSLAbilities.brings(R.NPC_ABILITIES.tyrant[0].outcomes[1])[0] === "Frightened" && R.TSLAbilities.brings(R.NPC_ABILITIES.martyr[1].outcomes[1]).join() === "Guilty,Rival");
      // What the GM is told a move does is what its answers really do — in both languages.
      { const said = (m) => [m.gm, R.TSL_UK[m.gm] ?? ""], wrong = [];
        const need = (id, m, en, uk) => { const [e, u] = said(m); if (!e?.includes(en) || !u.includes(uk)) wrong.push(`${id}/${m.id}: ${en}`); };
        for (const [id, moves] of Object.entries(R.NPC_ABILITIES)) for (const m of moves) for (const o of m.outcomes) for (const fx of o.fx) {
          if (fx === "inspire") need(id, m, "Inspiration", "Натхнення");
          else if (fx === "keep") need(id, m, "the String stays", "Струна лишається");
          else if (fx === "flip") need(id, m, "a String on you", "Струну на тебе");
          else if (fx === "silence") need(id, m, "harder (+4)", "важче (+4)");
          else { if (fx.emotion) { const l = R.EMOTIONS[fx.emotion].label; need(id, m, l, R.TSL_UK[l]); }
            if (fx.shift === "cool") need(id, m, "bond cools", "зв'язок слабшає");
            if (fx.begin === "rival") need(id, m, "Rival", "Суперник"); if (fx.begin === "enemy") need(id, m, "Enemies", "Вороги"); }
        }
        ok(`…and the GM is told what to do with each, and exactly what every answer brings (${wrong.join("; ") || "all of them"})`, !wrong.length
          && Object.values(R.TRIAD_MOVES).every((m) => m.gm && R.TSL_UK[m.gm])); }
      // Chat cards that wait for an answer.
      const msgs = [], create = globalThis.ChatMessage.create;
      globalThis.ChatMessage.create = async (data) => {
        const m = await create(data);
        m.id = `m${msgs.length}`; m.flags = JSON.parse(JSON.stringify(data.flags ?? {}));
        m.getFlag = (sc, k) => m.flags?.[sc]?.[k];
        m.update = async (patch) => { for (const [k, v] of Object.entries(patch)) { if (k === "content") m.content = v; else setProperty(m, k, v); } return m; };
        msgs.push(m);
        return m;
      };
      game.messages = { get: (id) => msgs.find((m) => m.id === id), get contents() { return msgs; } };
      const card = () => msgs[msgs.length - 1];
      const answer = (choice) => AB.outcome({ messageId: card().id, choice });

      const p = pc("abP"), ty = npc("abT", "tyrant");
      ok(`no String on them, no move`, (await AB.use(ty, p, "order")) === null);
      await SS.add("abT", "abP", 1);
      await AB.use(ty, p, "order");
      ok(`the GM pulls a String: a card asks the character for an answer — the String isn't spent yet`, /An order before witnesses/.test(card().content) && /data-tsl-ab-choice="no"/.test(card().content) && SS.countOn("abT", "abP") === 1);
      ok(`…one card at a time for the pair`, (await AB.use(ty, p, "order")) === null);
      await answer("no");
      ok(`refused: Frightened, the String spent, the card closed with what happened`, R.TSLEmotions.has(p, "frightened") && SS.countOn("abT", "abP") === 0 && !/data-tsl-ab-choice/.test(card().content) && /refuses/.test(card().content) && card().flags[SCOPE].ability.open === false);
      const sc = npc("abS", "machiavellian");
      await SS.add("abS", "abP", 1);
      await AB.use(sc, p, "hook");
      await answer("yes");
      ok(`the Schemer's hook, taken: Inspiration — and the String stays with them`, /Inspiration/.test(card().content) && SS.countOn("abS", "abP") === 1);
      await SS.add("abP", "abS", 1);
      await AB.use(sc, p, "hook");
      ok(`…holding one on them, you may answer with it`, /data-tsl-ab-choice="quits"/.test(card().content));
      await answer("quits");
      ok(`Quits: both Strings burn, and nothing happens`, SS.countOn("abS", "abP") === 0 && SS.countOn("abP", "abS") === 0 && /Quits/.test(card().content));
      const du = npc("abD", "duelist");
      await SS.add("abD", "abP", 1);
      await AB.use(du, p, "challenge");
      await answer("won");
      ok(`the Duelist's challenge, won: their String burns, and yours is on them`, SS.countOn("abD", "abP") === 0 && SS.countOn("abP", "abD") === 1);
      const he = npc("abH", "hermit");
      await SS.add("abH", "abP", 1);
      await AB.use(he, p, "silence");
      await answer("ok");
      const shut = T.preview(p, he, { technique: "argument", size: "costly" });
      ok(`the Hermit's silence: every ask 4 harder until they're brought a truth`, AB.silenced(he, "abP") && shut.dcMods.some((m) => m.value === 4) && shut.dc === T.dcFor(he, "costly").dc + 4);
      await AB.setSilence(he, "abP", false);
      ok(`…and the GM lifts it`, !AB.silenced(he, "abP") && T.preview(p, he, { technique: "argument", size: "costly" }).dc === T.dcFor(he, "costly").dc);
      const br = npc("abB", "broker"), buyer = npc("abX", "tyrant");
      const was = canvas.tokens.placeables;
      canvas.tokens.placeables = [{ actor: br }, { actor: buyer }, { actor: p }];
      await SS.add("abB", "abP", 1);
      await AB.use(br, p, "sold");
      await answer("ok");
      canvas.tokens.placeables = was;
      ok(`the Broker sells your debt: their String on you is someone else's now`, SS.countOn("abB", "abP") === 0 && SS.countOn("abX", "abP") === 1 && /sells their String/.test(card().content));

      // A second String they'd take: the GM is asked about their nature's move at once.
      const settle = () => new Promise((r) => setTimeout(r, 0));
      const g = pc("abG"), d3 = npc("abD3", "duelist");          // Power; key Pressure
      const asked = () => globalThis.__dialogs.filter((d) => d.buttons?.challenge).length;
      const demand = async (queue) => { const r = await roll(g, d3, { technique: "demand", size: "costly" }, [15, 3], queue); await settle(); return r; };
      const open = () => msgs.filter((m) => m.flags?.[SCOPE]?.ability?.open && m.flags[SCOPE].ability.pcId === "abG");
      const asked0 = asked();
      const w1 = await demand([]);
      ok(`the first String they take asks nothing (${w1.grade})`, w1.grade !== "failure" && SS.countOn("abD3", "abG") === 1 && asked() === asked0);
      await demand(["keep", "later"]);
      ok(`a second one: the GM is asked whether they use the one they hold — "Not now" keeps it, and no card comes`,
        asked() === asked0 + 1 && SS.countOn("abD3", "abG") === 1 && open().length === 0);
      await demand(["keep", "challenge"]);
      ok(`…a move picked: its card waits for the answer, after the roll's own`,
        asked() === asked0 + 2 && open().length === 1 && card().flags[SCOPE].ability.abilityId === "challenge" && SS.countOn("abD3", "abG") === 1);
      await demand(["keep", "challenge"]);
      ok(`…and while it waits, nothing more is asked`, asked() === asked0 + 2 && open().length === 1);
      await AB.outcome({ messageId: open()[0].id, choice: "decline" });
      ok(`…answered: the String is spent, they're quits`, SS.countOn("abD3", "abG") === 0 && open().length === 0 && R.TSLEmotions.has(g, "insecure"));
      await SS.add("abD3", "abG", 1);
      await demand(["use"]);
      ok(`…spent on the roll itself (Strike back), it isn't asked for again`, asked() === asked0 + 2 && SS.countOn("abD3", "abG") === 0);
      game.messages = undefined;
      globalThis.ChatMessage.create = create;

      // At the roll: the triad's move, the GM's call after the dice.
      const q = pc("abQ"), d2 = npc("abD2", "duelist");          // Power; key Pressure
      await SS.add("abD2", "abQ", 1);
      const sb = await roll(q, d2, { technique: "demand", size: "costly" }, [15, 3], ["use"]);
      ok(`Power strikes back: −5 after the dice turns a hit into a miss — and no String moves after (${sb.total} vs ${sb.dc})`,
        sb.grade === "failure" && /Strike back/.test(lastCard()) && SS.countOn("abD2", "abQ") === 0 && SS.countOn("abQ", "abD2") === 0 && /nobody gets a new one/.test(lastCard()));
      await SS.add("abD2", "abQ", 1);
      const n20 = await roll(q, d2, { technique: "demand", size: "costly" }, [20, 3], ["use"]);
      ok(`…but not on a natural 20: −5 changes nothing there, so it isn't offered and their String stays`, n20.grade === "strong" && !/Strike back/.test(lastCard()) && SS.countOn("abD2", "abQ") === 1);
      while (SS.countOn("abD2", "abQ")) await SS.spend("abD2", "abQ");
      while (SS.countOn("abQ", "abD2")) await SS.spend("abQ", "abD2");
      const mt = npc("abM", "martyr");                             // Emotion; key Pressure
      await SS.add("abM", "abQ", 1);
      await roll(q, mt, { technique: "demand", size: "small" }, [16, 2], ["use"]);
      ok(`Emotion makes the win hurt: you get it — and carry their Guilt`, R.TSLEmotions.of(q).some((e) => e.id === "guilty" && e.by === "abM") && /You(?:'|&#39;)ll feel it/.test(lastCard()) && SS.countOn("abM", "abQ") === 0);
      const hr = npc("abH2", "hermit");                            // Order; key Reason
      await SS.add("abH2", "abQ", 1);
      await roll(q, hr, { technique: "argument", size: "small" }, [18, 2], ["terms", "use"]);
      ok(`Order sets the terms: a strong yes you took on your own terms — at their price all the same`,
        /On my terms/.test(lastCard()) && /On their terms/.test(lastCard()) && !/went on their price/.test(lastCard()) && SAM.getKnown(hr).price && SS.countOn("abH2", "abQ") === 0);
      await SS.add("abD2", "abQ", 1);
      const kept = await roll(q, d2, { technique: "demand", size: "costly" }, [20, 3]);
      ok(`…and the GM may keep it: the roll stands, and the stake moves as usual (a 20: a String on them; theirs stays one)`, kept.grade === "strong" && SS.countOn("abD2", "abQ") === 1 && SS.countOn("abQ", "abD2") === 1);

      // A player's String: they agree with no roll; or invest it in the bond.
      const r = pc("abR"), fr = npc("abF", "caretaker");
      await SS.add("abR", "abF", 1);
      const before = globalThis.__cards.length;
      ok(`remind them: they agree — no roll, and the String is spent`, (await SS.remind(r, fr, { size: "costly" })) && SS.countOn("abR", "abF") === 0 && globalThis.__cards.length === before + 1 && /agrees — no roll/.test(lastCard()));
      await SS.add("abR", "abF", 1);
      await SS.remind(r, fr, { size: "against" });
      ok(`…against their interests, the GM says what it would take`, /the GM says what it would take/.test(lastCard()));
      await SS.add("abR", "abF", 1);
      ok(`invest with no bond yet: you choose what you become`, (await SS.invest(r, fr)) === null && (await SS.invest(r, fr, "ally"))?.type === "ally" && BS.find("abF", "abR")?.type === "ally" && SS.countOn("abR", "abF") === 0);
      await SS.add("abR", "abF", 1);
      await SS.invest(r, fr);
      ok(`…then each String invested is +1 ●, on both sides`, BS.getStrength("abR", "abF") === 2 && BS.getStrength("abF", "abR") === 2);
      ok(`…and the chat says from what to what, and what that depth opened`, /Ally: ● → ●●/.test(lastCard()) && /Opened: <b>/.test(lastCard()) && !globalThis.__cards.at(-1).whisper);
      { // Dots changed by hand: the GM alone hears of it (the user, 2026-12-28).
        const wasFilter = game.users.filter; game.users.filter = (f) => [{ id: "gm1", isGM: true }, { id: "pl1", isGM: false }].filter(f);
        const id = BS.find("abR", "abF").id, n0 = globalThis.__cards.length;
        await BS.setByHand("abR", id, 1);
        const told = globalThis.__cards.at(-1);
        await BS.setByHand("abR", id, 1);
        ok(`dots set by hand: one whisper to the GM — whose bond, from what to what, by whom; no change, no line`, globalThis.__cards.length === n0 + 1 && told.whisper?.join() === "gm1" && /Ally: ●● → ●/.test(told.content) && /Changed by hand/.test(told.content) && BS.getStrength("abF", "abR") === 1);
        const tmp = npc("abEnd", "broker"); await BS.add("abR", "abEnd", { type: "friend", attitude: 2 });
        await BS.endByHand("abR", BS.find("abR", "abEnd").id);
        ok(`…a bond ended by hand: the GM hears of that, too`, /Friend ●●: the bond is over/.test(lastCard()) && !BS.find("abEnd", "abR"));
        await BS.setByHand("abR", id, 2); game.users.filter = wasFilter;
      }
      const ri = npc("abRi", "duelist");
      await BS.add("abR", "abRi", { type: "rival", attitude: 2 });
      await SS.add("abR", "abRi", 1);
      await SS.invest(r, ri);
      ok(`…invested in a hostile bond, it makes peace: −1 ●`, bond("abR", "abRi") === "rival1");
      if (!SS.countOn("abR", "abF")) await SS.add("abR", "abF", 1);
      game.user.isGM = false;
      const pBonds = await render(r, "bonds", { _expandedBonds: new Set([BS.find("abR", "abF").id]) });
      game.user.isGM = true;
      ok(`a player can't raise the dots by hand — only by investing (lowering is theirs)`, /data-strength="3" disabled/.test(pBonds) && /data-strength="1" (?!disabled)/.test(pBonds) && /data-invest="abF"/.test(pBonds));
      await SS.add("abT", "abP", 1);
      const screen = await render(ty, "talk");
      ok(`the GM's screen: their three moves, and whom they can pull a String on`, /Their moves/.test(screen) && /Strike back/.test(screen) && /An example made/.test(screen) && /data-ab-use="order" data-on="abP"/.test(screen));
    }

    // ═══ Only those on the map with you ═══
    const away = makeActor("uiAway", { cha: 1 }, { skills: { per: { total: 2 } } });
    const offMap = await render(away, "talk", { _tTarget: "uiN" });
    const farNpc = npc("uiFar", "broker");
    const gone = await render(P, "talk", { _tTarget: "uiFar" });
    ok(`you talk only to whoever is on the map with you: not on the map — no techniques; a target not here — dropped`,
      !bad(offMap) && /isn(?:'|&#39;)t on this map/.test(offMap) && !/data-tech=/.test(offMap)
      && !bad(gone) && /Who are you talking to/.test(gone) && !/data-tech=/.test(gone));
    const farSheet = await render(farNpc, "talk");
    ok(`…and an NPC who isn't on the map can't be asked "as" anyone`, /isn(?:'|&#39;)t on this map/.test(farSheet) && !/data-t-as=/.test(farSheet));

    // ═══ A public scene ═══
    const sceneFlags = {};
    canvas.scene.getFlag = (sc, k) => sceneFlags[k];
    canvas.scene.setFlag = async (sc, k, v) => { sceneFlags[k] = v; };
    await T.setPublicScene(true);
    const court = await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal" });
    const own = await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal", _tWitnesses: false });
    const gmViz = new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML();
    game.user.isGM = false;
    const plViz = new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML();
    game.user.isGM = true;
    ok(`the GM declares the scene public: every ask starts before witnesses (marked "the scene"); a speaker can still go private`,
      T.publicScene() && /tsl-wit-btn on" data-wit="1"/.test(court) && /(the scene)/.test(court) && /tsl-wit-btn on" data-wit="0"/.test(own));
    ok(`…the GM switches it on the Social Scene; players see that it's public`, /data-public/.test(gmViz) && /tsl-viz-public on/.test(gmViz)
      && !/data-public/.test(plViz) && /tsl-viz-public on/.test(plViz));
    await T.setPublicScene(false);
    delete canvas.scene.getFlag; delete canvas.scene.setFlag;

    // ═══ Ukrainian ═══
    const I = R.TSLi18n, L = R.TSL_I18N, UK = R.TSL_UK;
    game.i18n.lang = "uk";
    ok(`“Auto” follows Foundry's language; English and Ukrainian can be forced`, I.resolve("auto") === "uk" && I.resolve("en") === "en" && I.resolve("uk") === "uk");
    game.i18n.lang = "en";
    ok(`…an English Foundry gets English`, I.resolve("auto") === "en");
    // Every literal _t("…") in the scripts, and every reaction line, has its Ukrainian.
    const lit = new Set();
    for (const rel of manifest.scripts.filter((r) => !r.endsWith("i18n.js"))) {
      const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
      for (const m of code.matchAll(/_t\(\s*"((?:[^"\\]|\\.)*)"/g)) lit.add(JSON.parse(`"${m[1]}"`));
    }
    const shortTells = R.SOCIAL_ARCHETYPES.flatMap((a) => a.__en?.tells ?? a.tells ?? []);
    const hints = Object.values(R.READ_HINTS).flatMap((n) => Object.values(n).flat());
    const noUk = [...lit, ...Object.values(R.ARCHETYPE_REACTIONS).flat(), ...Object.values(R.ARCHETYPE_TELLS).flat(), ...shortTells, ...hints, ...R.SOCIAL_ARCHETYPES.map((a) => a.__en?.never ?? a.never)].filter((k) => typeof UK[k] !== "string");
    ok(`the Ukrainian dictionary covers every line on screen (${lit.size} interface lines, 180 reactions, 360 signs a Read notices, ${shortTells.length} on the natures' cards, ${hints.length} standard hints)${noUk.length ? ` — missing: "${noUk[0]}"` : ""}`, noUk.length === 0 && hints.length === 1440);
    const ph = (x) => [...String(x).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    const badPh = Object.entries(UK).find(([en, uk]) => ph(en) !== ph(uk));
    ok(`…and keeps every {placeholder}${badPh ? ` (not in: "${badPh[0]}")` : ""}`, !badPh);
    L.missing = new Set();      // before the switch: the data texts are translated in it, and a miss there counts
    I.setLanguage("uk");
    const ukNames = R.SOCIAL_ARCHETYPES.map((a) => a.label.toLowerCase());
    const ukLeak = [...Object.values(R.ARCHETYPE_REACTIONS), ...Object.values(R.ARCHETYPE_TELLS)].flatMap((pool) => pool.map((l) => UK[l] ?? "")).find((l) => ukNames.some((x) => l.toLowerCase().includes(x)));
    ok(`Ukrainian: the natures, techniques and emotions speak it (${R.TECHNIQUES.appeal.label}, ${R.SOCIAL_ARCHETYPES[0].label}, ${R.EMOTIONS.frightened.label}) — and no reaction or sign names a nature${ukLeak ? ` (leak: "${ukLeak}")` : ""}`,
      R.TECHNIQUES.appeal.label === "Прохання" && R.SOCIAL_ARCHETYPES[0].label === "Тиран" && R.EMOTIONS.frightened.label === "Переляк" && !ukLeak);
    const ukSign = R.SocialArchetypeManager.pickTell("tyrant");
    ok(`…a sign is picked in the reader's language, and the nature's card lists how it shows`, R.ARCHETYPE_TELLS.tyrant.some((l) => UK[l] === ukSign) && R.SOCIAL_ARCHETYPES[0].tells[0] === UK[R.SOCIAL_ARCHETYPES[0].__en.tells[0]]);
    const ukViews = [
      await render(P, "talk", { _tTarget: "uiN", _tTech: "appeal", _tWitnesses: true }),
      await render(P, "talk", { _tTarget: "uiN", _tTech: "read" }),
      await render(P, "talk", { _tTarget: "uiN", _tMode: "ask" }),
      await render(P, "talk", { _tTarget: "uiN", _tMode: "lie" }),
      await render(P, "talk", { _tTarget: "uiN", _tTech: "demand" }),
      await render(P, "talk", { _tTarget: "uiN", _tTech: "deceive", _tApproach: "reason" }),
      await render(P, "talk", { _tTarget: "uiN", _tResult: { technique: "argument", grade: "success", total: 16, dc: 14, rel: "plain", paid: false, witnesses: true, audience: -2 } }),
      await render(P, "profile"), await render(P, "bonds", { _expandedBonds: new Set([BS.find("uiP", "uiN").id]) }),
      await render(N, "profile"), await render(N, "talk"),
    ];
    for (const c of ["start", "roll", "people", "emo", "strings", "bonds", "gm"]) ukViews.push(await render(P, "codex", { _codexCat: c }));
    try { ukViews.push(new R.TSLSceneVisualizer({ mode: "scene" })._renderHTML()); } catch (err) { ukViews.push("ERR:" + err.stack); }
    const cardsBefore = globalThis.__cards.length;
    const ukP = pc("ukP"), ukN = npc("ukN", "duelist");
    await roll(ukP, ukN, { technique: "argument", size: "costly", witnesses: true }, [5], ["pay"]);
    await roll(ukP, ukN, { technique: "appeal", size: "costly" }, [3, 2]);
    await roll(ukP, ukN, { technique: "read" }, [17], ["o0", "o0"]);
    await SAM.setKnown(ukN, { fear: true });
    await roll(ukP, ukN, { technique: "blackmail", size: "costly" }, [2, 19]);
    await roll(ukP, ukN, { technique: "deceive", size: "small" }, [18]);
    await T.exposeLie(ukN, T.lies(ukN)[0]?.id);
    await R.TSLEmotions.clear(ukP, R.TSLEmotions.of(ukP)[0]?.id ?? "angry", "act");
    await R.TSLEmotions.mark(ukN, "guilty");
    const ukCards = globalThis.__cards.slice(cardsBefore).map((m) => m.content).join("\n");
    const ukAll = ukViews.join("\n");
    const untranslated = [...L.missing];
    ok(`Ukrainian: every window and Codex page, every card renders — nothing left in English${untranslated.length ? ` (e.g. "${untranslated[0]}")` : ""}`,
      !bad(ukAll) && !bad(ukCards) && untranslated.length === 0 && /Кинути — Прохання/.test(ukAll) && /При свідках/.test(ukAll) && /Кожне слово — хід/.test(ukAll)
      && /Струн/.test(ukCards) && /При свідках/.test(ukCards));
    L.missing = null;
    I.setLanguage("en");
    ok(`…and back to English, the data texts too`, R.TECHNIQUES.appeal.label === "Appeal" && R.SOCIAL_ARCHETYPES[0].label === "Tyrant" && R.EMOTIONS.frightened.label === "Frightened"
      && R.SOCIAL_ARCHETYPES[0].price.text.startsWith("Ask it as a favour"));
    canvas.tokens.placeables = [];
  }

  ok(`no card ever showed undefined / NaN (${CARD_SUSPECT})`, CARD_SUSPECT === 0);
  console.log(pass ? "DONE — pipeline clean" : "DONE — FAILURES above");
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.log("HARNESS CRASH", e.stack); process.exit(1); });
