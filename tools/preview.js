/**
 * tools/preview.js — render the module's windows to static HTML pages wrapped in
 * Foundry's own window chrome + core CSS, so they can be screenshotted outside a
 * live world (headless Chrome). Dev tooling only — never loaded by Foundry.
 *
 * Run:   node tools/preview.js <outDir> [foundryPublicDir] [--shoot] [--only=a,b] [--lang=uk]
 *   --shoot   also screenshots every page with headless Chrome ($CHROME or the
 *             default install path) into <outDir>/<page>.png
 *   --only    limit to page names containing one of the given fragments
 *   --lang    the module's language for every page (en | uk; default en)
 * Env:   FOUNDRY_PUBLIC          Foundry's resources/app/public dir
 *        TSL_PREVIEW_PORTRAITS   a folder with a.webp / b.webp (optional portraits)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { api: R, makeActor } = require("./harness.js");

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")).map((a) => a.split("=")[0]));
const only = (args.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean);
const positional = args.filter((a) => !a.startsWith("--"));
const LANG = (args.find((a) => a.startsWith("--lang=")) ?? "").slice(7) || "en";
R.TSLi18n.setLanguage(LANG);

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(positional[0] ?? path.join(ROOT, "preview-out"));
const PUB = positional[1] ?? process.env.FOUNDRY_PUBLIC ?? "D:/Games/FVTT/Foundry Virtual Tabletop/resources/app/public";
const PORTRAITS = process.env.TSL_PREVIEW_PORTRAITS;
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, { recursive: true });

const url = (p) => "file:///" + p.replace(/\\/g, "/").replace(/ /g, "%20");
const portrait = (file) => url(PORTRAITS ? `${PORTRAITS}/${file}` : `${PUB}/icons/svg/mystery-man.svg`);
const T = R.TSLTalk, SAM = R.SocialArchetypeManager, BS = R.TSLBondStore, SS = R.TSLStringStore;

// ── capture chat cards & dialogs ─────────────────────────────────────────────
const cards = [];
globalThis.ChatMessage.create = async (d) => { const m = { ...d, update: async (p) => Object.assign(m, p) }; cards.push(m); return m; };
const dialogs = [];
const BaseDialog = globalThis.Dialog;
globalThis.Dialog = class extends BaseDialog {
  constructor(cfg, opts) { super(cfg, opts); this.opts = opts; }
  render() { dialogs.push({ ...this.cfg, opts: this.opts }); return super.render(); }
};

// ── a small cast ─────────────────────────────────────────────────────────────
const face = { per: { total: 7, proficient: 1 }, dec: { total: 6, proficient: 1 }, itm: { total: 3 }, prf: { total: 6, proficient: 1 },
  ins: { total: 3, proficient: 1 }, inv: { total: 1 }, his: { total: 1 }, ath: { total: 0 } };
const npcSk = { per: { total: 5 }, dec: { total: 4 }, itm: { total: 6 }, prf: { total: 2 }, ins: { total: 4 } };
const cast = (id, name, img, stats, npc = false) => {
  const a = makeActor(id, stats, { npc, prof: npc ? 2 : 3, skills: npc ? npcSk : face });
  a.name = name; a.img = img;
  return a;
};
const lyra  = cast("lyra", "Lyra Vane", portrait("a.webp"), { cha: 4, wis: 1, int: 1 });
const mira  = cast("mira", "Mira Ashgrove", url(`${PUB}/icons/svg/mystery-man.svg`), { cha: 2, wis: 2, int: 2 });
const roell = cast("roell", "Captain Roell", portrait("b.webp"), { cha: 3, wis: 2, int: 1 }, true);
const duke  = cast("duke", "Duke Halvard", portrait("b.webp"), { cha: 4, wis: 3, int: 2 }, true);
const ilse  = cast("ilse", "Sister Ilse", url(`${PUB}/icons/svg/mystery-man.svg`), { cha: 1, wis: 3, int: 1 }, true);
const tok = (a) => ({ id: "t-" + a.id, actor: a, name: a.name, visible: true, document: { hidden: false, actorId: a.id }, texture: { src: a.img } });
globalThis.canvas.tokens.placeables = [tok(lyra), tok(mira), tok(roell), tok(duke), tok(ilse)];
game.users.filter = () => [{ id: "gm1", isGM: true }];
// The river gate is a public place: the GM made the scene public (asks start before witnesses).
const sceneFlags = { public: true };
globalThis.canvas.scene.getFlag = (_s, k) => sceneFlags[k];
globalThis.canvas.scene.setFlag = async (_s, k, v) => { sceneFlags[k] = v; };

async function setup() {
  // The system's own conditions exist in the world (Foundry's core icons), and Lyra is Prone — our menu lists none of them.
  CONFIG.statusEffects.push(...[["blinded", "Blinded", "blind"], ["charmed", "Charmed", "heart"], ["deafened", "Deafened", "deaf"], ["frightened", "Frightened", "terror"],
    ["grappled", "Grappled", "net"], ["poisoned", "Poisoned", "poison"], ["prone", "Prone", "falling"], ["restrained", "Restrained", "padlock"], ["stunned", "Stunned", "daze"], ["unconscious", "Unconscious", "unconscious"]]
    .map(([id, name, ic]) => ({ id, name, img: id === "charmed" ? url(path.join(ROOT, "../../systems/a5e/assets/icons/charmed.svg")) : `icons/svg/${ic}.svg` })));   // core has no picture for Charmed: the system's own
  R.TSLEmotions.registerStatuses();   // as on "setup": Fear takes the system's Frightened, icon and all
  lyra.effects.push({ id: "fxProne", name: "Prone", statuses: new Set(["prone"]), flags: {} });
  await SAM.setActorData(lyra, { notes: "Third daughter of a ruined house. Talks her way in, then out.", triad: { power: 1, attention: 2, order: 1 } });
  await SAM.setArchetype(roell, "tyrant");
  await SAM.setArchetype(duke, "machiavellian");
  await SAM.setArchetype(ilse, "dogmatic");
  // Roell came off the dossier's dice (every field a line of the tables, how it shows with it) — but for the Agenda, the GM's own. The duke's is empty.
  const rolled = (f, i) => { const e = R.DOSSIER_TABLES[f].tyrant[i]; return R._t(Array.isArray(e) ? e[0] : e); };
  await SAM.setActorData(roell, { intent: "Keep the river gate shut until the duke arrives.",
    points: { desire: rolled("desire", 4), fear: rolled("fear", 1), mask: rolled("mask", 5), line: rolled("line", 6) } });
  await SAM.setActorData(ilse, { intent: "Find out who let the heretic out.",
    points: { desire: "A clean confession", fear: "That the abbess is the heretic", mask: "Patient, cold courtesy", line: "She will not lie under the roof of the chapel" } });
  await BS.add("lyra", "roell", { type: "rival", attitude: 2 });
  await BS.add("lyra", "mira", { type: "lover", attitude: 3 });
  await BS.add("mira", "ilse", { type: "ally", attitude: 1 });
  await SS.add("lyra", "roell", 1);
  // The faces they show: Roell his own, the duke a mask (a Schemer playing the Caretaker), Ilse a mask too.
  // (No masks since 3.18: the party sees "Nature unread" until a nature is named.)
}

// ── page shell ───────────────────────────────────────────────────────────────
const head = `<meta charset="utf-8"><base href="${url(PUB)}/">
<link rel="stylesheet" href="${url(PUB + "/fonts/fontawesome/css/all.min.css")}">
<link rel="stylesheet" href="${url(PUB + "/css/foundry2.css")}">
<link rel="stylesheet" href="${url(ROOT + "/styles/tsl.css")}">
<style>
  body { background: #2a2a30 url(${url(PUB + "/ui/denim075.png")}); margin:0; overflow:auto; position:static; height:auto; min-height:100vh; }
  .app.window-app { position: relative !important; margin: 16px; max-height: none; }
  #shot-root { display: flex; flex-direction: column; align-items: flex-start; }
  #shot-chat { width: 300px; margin: 16px; }
</style>`;
const windowHTML = ({ id, classes = [], title, width, height, inner }) => `
<div id="${id}" class="app window-app ${classes.join(" ")}" style="width:${width}px;${height ? `height:${height}px;` : ""}">
  <header class="window-header flexrow draggable resizable">
    <h4 class="window-title">${title}</h4>
    <a class="header-button control close"><i class="fas fa-times"></i>Close</a>
  </header>
  <section class="window-content">${inner}</section>
</div>`;
const pages = [];
const page = (name, body, w = 560, h = 1200) => {
  if (only.length && !only.some((o) => name.includes(o))) return;
  const file = path.join(OUT, name + ".html");
  // The module's own files (bond icons) live outside Foundry's public folder.
  body = body.replaceAll("modules/tsl-social-conflict/", `${url(ROOT)}/`);
  fs.writeFileSync(file, `<!doctype html><html><head>${head}</head><body class="vtt game system-a5e theme-dark"><div id="shot-root">${body}</div></body></html>`);
  pages.push({ name, file, w, h });
};
const safe = async (fn) => { try { return await fn(); } catch (e) { return `<pre style="color:#f88;white-space:pre-wrap">${e.stack}</pre>`; } };

(async () => {
  await setup();

  const chron = async (actor, tab, extra = {}, who = "gm") => {
    game.user.isGM = who === "gm";
    const app = new R.SocialFencingApp(actor);
    app._tab = tab; Object.assign(app, extra);
    const html = await safe(async () => app._buildHTML(await app.getData()));
    game.user.isGM = true;
    return windowHTML({ id: `tsl-social-fencing-${actor.id}`, classes: ["tsl-fencing", "tsl-m3"], title: app.title, width: 560, height: 760, inner: html });
  };

  // ── Chat cards from the real pipeline: an evening at the river gate ──
  {
    const r = async (src, tgt, opts, dice, queue = []) => {
      globalThis.__dialogQueue = [...queue];
      globalThis.__forceDice = [...dice];
      const p = await T.roll(src, tgt, opts);
      globalThis.__forceDice = null;
      globalThis.__dialogQueue = [];
      return p;
    };
    await r(lyra, roell, { technique: "confide" }, [14, 6]);              // she opens up: what would open him? (his key — the better die)
    await r(lyra, roell, { technique: "appeal", size: "costly" }, [6, 3], ["pay"]);           // his key: yes, but — on her knee
    await r(mira, roell, { technique: "demand", size: "small" }, [16, 4]);                   // his wall, but it lands: he gives in, and remembers
    await r(mira, roell, { technique: "argument", size: "costly" }, [3]);                     // a no: he leaves her Frightened, the door closes
    await r(lyra, roell, { technique: "argument", size: "costly", witnesses: true }, [9], ["pay"]); // before his men: he hardens (−2), yet gives — everyone saw it
    await r(mira, duke, { technique: "provoke" }, [17]);          // she needles him, strongly: what closes him, and his Fear — told
    await r(lyra, duke, { technique: "blackmail", size: "against" }, [11]);                  // his Fear: an enemy, Frightened
    await r(lyra, duke, { technique: "deceive", approach: "reason", size: "costly" }, [17, 9]);                  // a lie into his wall — it holds
    await r(mira, duke, { technique: "seduce", size: "small" }, [5, 2]);                     // his Desire
    await T.exposeLie(duke, T.lies(duke)[0]?.id);                                            // the lie comes out
    await SS.add("lyra", "duke", 1);
    await R.TSLEmotions.clear(mira, "frightened");
    // The captain pulls his String on Lyra: a card that waits for her answer — and one already answered.
    await SS.add("roell", "lyra", 1); await SS.add("lyra", "roell", 1);
    const AB = R.TSLAbilities, ord = AB.find(roell, "order"), ex = AB.find(roell, "example");
    cards.push({ speaker: { alias: "Captain Roell" }, content: AB._card(roell, lyra, ord) });
    cards.push({ speaker: { alias: "Captain Roell" }, content: AB._card(roell, lyra, ex, [{ html: AB.fill(ex.outcomes[1].result, { pc: "Lyra Vane", npc: "Captain Roell", who: "Mira Ashgrove" }), tone: "bad" }, { html: R._t("The String is spent."), tone: "" }]) });
    await SS.remind(lyra, roell, { size: "costly" });
    { // A String invested (for the table), dots changed by hand (for the GM) — on a bond put back afterwards.
      const TB = R.TSLBondStore, b = TB.find("lyra", "mira") ?? await TB.add("lyra", "mira", { type: "friend", attitude: 1 }), was = { type: b.type, attitude: b.attitude }, users = game.users.filter;
      await TB.update("lyra", b.id, { type: "friend", attitude: 1 }); await SS.add("lyra", "mira", 1); await SS.invest(lyra, mira);
      game.users.filter = (f) => [{ id: "gm1", isGM: true }].filter(f); await TB.setByHand("lyra", b.id, 1); game.users.filter = users;
      await TB.update("lyra", b.id, was);
    }
  }
  const li = (c) => `<li class="chat-message message flexcol theme-light"><header class="message-header flexrow"><h4 class="message-sender">${c.speaker?.alias ?? "Lyra Vane"}</h4><span class="message-metadata"><time class="message-timestamp">just now</time></span></header><div class="message-content">${c.content ?? ""}</div></li>`;
  // What a GM's screen adds to a card (TSLTalk.bindDc): this page has no live DOM.
  const forGM = (c) => { const dc = c.flags?.["tsl-social-conflict"]?.dc; return Number.isFinite(dc) ? { ...c, content: c.content.replace(/(<div class="tsl-x-roll">[\s\S]*?)(<\/div>)/, `$1${T.dcTag(dc)}$2`) } : c; };
  page("chat-player", `<section id="shot-chat" class="sidebar-tab chat-sidebar"><ol id="chat-log" class="chat-log plain">${cards.slice(0, 4).map(li).join("")}</ol></section>`, 340, 1700);
  for (let i = 0; i < cards.length; i += 4) {
    page(`chat-${i / 4 + 1}`, `<section id="shot-chat" class="sidebar-tab chat-sidebar"><ol id="chat-log" class="chat-log plain">${cards.slice(i, i + 4).map(forGM).map(li).join("")}</ol></section>`, 340, 1700);
  }

  // Sister Ilse: unread, her Desire known, Guilty (Mira's words), and a lie of Lyra's on record.
  // Lyra carries an emotion; Mira is Angry — for the windows.
  await SAM.setKnown(ilse, { desire: true });
  await R.TSLEmotions.add(ilse, "guilty", { by: "mira" });
  await R.TSLEmotions.add(lyra, "hopeless", { by: "duke" });
  await R.TSLEmotions.add(mira, "angry", { by: "roell" });
  await ilse.setFlag("tsl-social-conflict", "lies", [{ id: "lie1", byId: "lyra", at: Date.now() }]);

  page("chronicle-profile-npc", await chron(roell, "profile"), 560, 1250);
  page("chronicle-profile-npc-empty", await chron(duke, "profile"), 560, 1250);
  page("chronicle-profile-npc-player", await chron(duke, "profile", {}, "player"), 560, 1000);
  page("chronicle-profile-pc", await chron(lyra, "profile", {}, "player"), 560, 1500);
  page("chronicle-bonds", await chron(lyra, "bonds", { _expandedBonds: new Set(BS.getList("lyra").map((b) => b.id)) }, "player"), 560, 1300);
  page("chronicle-bonds-shut", await chron(lyra, "bonds", {}, "player"), 560, 560);
  page("chronicle-bonds-gm", await chron(lyra, "bonds", {}), 560, 560);
  page("chronicle-state-gm", await chron(roell, "profile", { _stateOpen: true }), 560, 700);
  page("chronicle-state-pc", await chron(lyra, "talk", { _stateOpen: true, _tTarget: "roell" }), 560, 900);
  page("chronicle-state-player", await chron(lyra, "talk", { _stateOpen: true, _tTarget: "roell" }, "player"), 560, 1000);
  page("chronicle-talk-readq", await chron(lyra, "talk", { _tTarget: "ilse", _tTech: "provoke" }, "player"), 560, 1250);
  page("chronicle-talk-allin", await chron(lyra, "talk", { _tTarget: "ilse", _tTech: "blackmail" }, "player"), 560, 1250);   // all in with nothing on record: not locked — the form says what the record would add
  page("chronicle-talk-player", await chron(mira, "talk", { _tTarget: "ilse", _tTech: "appeal", _tSize: "costly", _tLever: "desire", _tWitnesses: true }, "player"), 560, 1250);
  page("chronicle-talk-blackmail", await chron(mira, "talk", { _tTarget: "ilse", _tTech: "blackmail", _tSize: "against" }, "player"), 560, 1150);
  // Mira's Anger: its power once per short rest (3.23).
  page("chronicle-profile-power", await chron(mira, "profile", {}, "player"), 560, 900);
  page("chronicle-talk-read", await chron(lyra, "talk", { _tTarget: "ilse", _tTech: "read" }, "player"), 560, 1250);
  // The deduction loop: two signs noticed, a guess put forward — the buttons and the odds follow it, pencilled.
  {
    const pool = R.ARCHETYPE_TELLS[SAM.getArchetype(ilse).id];
    await SAM.addSign(ilse, pool[4]); await SAM.addSign(ilse, pool[16]);
    await SAM.setGuess(ilse, "caretaker");
    page("chronicle-talk-guess", await chron(lyra, "talk", { _tTarget: "ilse", _tMode: "ask" }, "player"), 560, 1150);
    page("chronicle-talk-guess-roll", await chron(lyra, "talk", { _tTarget: "ilse", _tTech: "confide" }, "player"), 560, 1400);
  }
  page("chronicle-talk-named", await chron(lyra, "talk", { _tTarget: "duke", _tTech: "appeal", _tSize: "small" }, "player"), 560, 1150);
  page("chronicle-talk-result", await chron(lyra, "talk", { _tTarget: "duke",
    _tResult: { technique: "appeal", grade: "success", total: 18, dc: 15, rel: "key", paid: true, witnesses: true, audience: -2 } }, "player"), 560, 1000);
  page("chronicle-talk-result-read", await chron(mira, "talk", { _tTarget: "duke",
    _tResult: { technique: "read", grade: "strong", total: 21, dc: 15, rel: "plain", questions: ["wall", "fear"] } }, "player"), 560, 1000);
  page("chronicle-talk-holds", await chron(lyra, "talk", { _tTarget: "roell" }, "player"), 560, 760);
  await SS.add("lyra", "roell", 1); await SS.add("roell", "lyra", 1);
  page("chronicle-talk-remind", await chron(lyra, "talk", { _tTarget: "roell", _tTech: "appeal", _tSize: "costly" }, "player"), 560, 1300);
  page("chronicle-talk-argue", await chron(mira, "talk", { _tTarget: "duke", _tTech: "argument" }, "player"), 560, 1250);
  page("chronicle-talk-press", await chron(lyra, "talk", { _tTarget: "roell", _tTech: "demand" }, "player"), 560, 1250);
  page("chronicle-talk-lying", await chron(lyra, "talk", { _tTarget: "roell", _tMode: "lie" }, "player"), 560, 900);
  page("chronicle-talk-lie", await chron(lyra, "talk", { _tTarget: "roell", _tTech: "deceive", _tApproach: "heart" }, "player"), 560, 1250);
  page("chronicle-talk-asking", await chron(lyra, "talk", { _tTarget: "roell", _tMode: "ask" }, "player"), 560, 900);
  page("chronicle-talk-notarget", await chron(lyra, "talk", {}, "player"), 560, 400);
  page("chronicle-talk-gm", await chron(lyra, "talk", { _tTarget: "ilse", _tTech: "argument" }), 560, 1250);
  page("chronicle-talk-npc-gm", await chron(ilse, "talk"), 560, 2400);
  page("chronicle-talk-npc-word", await chron(roell, "talk"), 560, 2400);
  page("chronicle-talk-npc-empty", await chron(duke, "talk"), 560, 2400);   // an empty dossier: their nature answers, one button fills it
  for (const cat of ["start", "roll", "people", "emo", "strings", "bonds", "gm"]) {
    page(`chronicle-codex-${cat}`, await chron(lyra, "codex", { _codexCat: cat }), 560, 2600);
  }

  // ── The Social Scene: a board — captions, a pinned note, a selection ──
  await SAM.setActorData(roell, { title: "Captain of the river gate" });
  await BS.update("lyra", BS.find("lyra", "mira").id, { label: "since the flood" });
  sceneFlags.board = { pos: [], notes: [{ id: "n1", x: 40, y: -250, text: "The river gate" }] };
  const board = async (mode, sel = null) => {
    const app = new R.TSLSceneVisualizer({ mode });
    await safe(() => app._renderHTML());
    app._fit({ clientWidth: 878, clientHeight: 530, querySelector: () => null });   // what the window does once it's open
    app._sel = sel;
    const inner = await safe(() => app._renderHTML());
    return windowHTML({ id: mode === "world" ? "tsl-relationship-visualizer" : "tsl-scene-visualizer", classes: ["tsl-viz", "tsl-m3"], title: mode === "world" ? "Web of Bonds" : "Social Scene", width: 900, height: 700, inner });
  };
  page("scene-scene", await board("scene"), 940, 760);
  page("scene-world", await board("world"), 940, 760);
  page("scene-selected", await board("scene", { kind: "node", id: "roell" }), 940, 760);
  page("scene-pair", await board("scene", { kind: "edge", id: ["lyra", "mira"].sort().join("|") }), 940, 760);

  // ── Bonds in reach: a status of the system's on both tokens — and listed where the system lists statuses ──
  {
    const A = R.TSLBondAuras;
    const was = { ready: canvas.ready, grid: canvas.grid, controlled: canvas.tokens.controlled, placeables: canvas.tokens.placeables };
    canvas.ready = true;
    canvas.grid = { measurePath: (pts) => ({ distance: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / 20 }) };   // a 100 px square is 5 ft
    canvas.dimensions = { size: 100, distance: 5 };
    const at = (a, x, y) => ({ id: "t-" + a.id, actor: a, x, y, w: 100, h: 100, center: { x: x + 50, y: y + 50 }, visible: true, document: { hidden: false, texture: { src: a.img } } });
    const toks = [at(lyra, 300, 330), at(roell, 470, 250), at(mira, 170, 230), at(duke, 880, 380)];
    canvas.tokens.placeables = toks;
    canvas.tokens.controlled = [toks[0]];
    // What each token carries, as Foundry draws statuses: its own (emotions…) and the bonds in reach, as the GM writes them.
    const statusesOf = (t) => [
      ...(t.actor.effects ?? []).filter((e) => (e.statuses?.size ?? 0) > 0 && e.img).map((e) => ({ img: e.img, tint: e.tint, name: e.name, description: e.description ?? "" })),
      ...A.share(A.closeTo(t, toks)).map((w) => A.statusData(t.actor, w)).filter((d) => d.statuses.length),
    ];
    const statusIcons = (t) => statusesOf(t).map((ic, i) => {
      const fill = ic.tint ? `background:${ic.tint};-webkit-mask:url('${ic.img}') center/contain no-repeat` : `background:url('${ic.img}') center/contain no-repeat`;
      return `<div style="position:absolute;left:${t.x + Math.floor(i / 5) * 21}px;top:${t.y + (i % 5) * 21}px;width:21px;height:21px;padding:1px;box-sizing:border-box;background:rgba(0,0,0,.5);border:1px solid #000;border-radius:3px"><div style="width:100%;height:100%;${fill}"></div></div>`;
    }).join("");
    const tokenImgs = toks.map((t) => `<img src="${t.document.texture.src}" style="position:absolute;left:${t.x}px;top:${t.y}px;width:100px;height:100px;border-radius:6px;object-fit:cover;object-position:top;outline:3px solid ${t === toks[0] ? "#ff9829" : "transparent"};background:#555">
      ${statusIcons(t)}
      <div style="position:absolute;left:${t.x - 20}px;top:${t.y + 104}px;width:140px;text-align:center;color:#fff;font:13px Signika,sans-serif;text-shadow:0 0 4px #000">${t.actor.name}</div>`).join("");
    const reachRing = `<div style="position:absolute;left:${350 - 300}px;top:${380 - 300}px;width:600px;height:600px;border-radius:50%;border:2px dashed rgba(232,85,122,0.35)"></div>`;
    // A stand-in for the SYSTEM's own list (Level Up's effects panel, top-right, for the controlled token): its icons, and
    // the tooltip it builds from the status — the name, then the status's own text. Nothing here is drawn by the module.
    const mine = statusesOf(toks[0]);
    const bondSt = mine.find((d) => d.flags) ?? mine[0];
    const sysIcons = mine.map((d) => `<div style="width:40px;height:40px;background:rgba(0,0,0,.6);border:1px solid #7a7971;border-radius:4px;padding:3px;box-sizing:border-box${d === bondSt ? ";outline:2px solid #c9593f" : ""}"><img src="${d.img}" style="width:100%;height:100%;border:0"></div>`).join("");
    const sysTip = bondSt ? `<div style="width:300px;background:rgba(0,0,0,.92);border:1px solid #7a7971;border-radius:4px;padding:8px 10px;color:#f0f0e0;font:13px Signika,sans-serif;line-height:1.45">
        <div style="font-weight:700;font-size:15px;margin-bottom:4px">${bondSt.name}</div><div>${bondSt.description}</div>
        <div style="margin-top:6px"><span style="background:#2b6747;border-radius:3px;padding:1px 6px;font-size:11px">Condition</span></div></div>` : "";
    page("near", `<div style="position:relative;width:1180px;height:720px;overflow:hidden;background:#24302a;background-image:linear-gradient(rgba(0,0,0,.25) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.25) 1px,transparent 1px);background-size:100px 100px">
      ${reachRing}${tokenImgs}
      <div style="position:absolute;right:16px;top:16px;display:flex;gap:8px;align-items:flex-start">${sysTip}<div style="display:flex;flex-direction:column;gap:6px">${sysIcons}</div></div>
      <div style="position:absolute;right:16px;top:330px;width:356px;text-align:right;color:#cfc9b8;font:12px Signika,sans-serif;font-style:italic">the system's own effects panel (Level Up) — not a window of this module</div>
    </div>`, 1180, 720);
    // The first tab while they stand there: what weighs on them, then Close by — the same statuses.
    page("near-profile", await chron(lyra, "profile", {}, "player"), 560, 900);
    Object.assign(canvas, { ready: was.ready, grid: was.grid }); canvas.tokens.controlled = was.controlled; canvas.tokens.placeables = was.placeables;
  }

  // ── Dialogs (each prompt once, captured as built) ──
  {
    dialogs.length = 0;
    await T.promptPrice(duke, T.priceOf(duke));
    await T.promptPrice(roell, T.priceOf(roell));
    await T.promptPrice(roell, T.priceOf(roell), { strong: true });   // a strong yes: pay and keep the String — or on my terms
    await R.TSLAbilities.promptMove(roell, lyra, R.TRIAD_MOVES.power, { total: 16, dc: 15, technique: "demand", grade: "success" });
    { const held = R.TSLStringStore.countOn(roell.id, lyra.id);
      if (!held) await R.TSLStringStore.add(roell.id, lyra.id, 1);
      await R.TSLAbilities.promptPull(roell, lyra);   // a second String they'd take: use the one they hold?
      if (!held) await R.TSLStringStore.spend(roell.id, lyra.id); }
    await T.promptStringBurn(lyra, roell, { technique: "argument", total: 12, dc: 14, grade: "failure", would: "success" });
    await new R.SocialFencingApp(lyra)._promptPull(roell);
    await new R.SocialFencingApp(lyra)._promptLetGo(lyra, "angry");
    const dl = dialogs.map((d) => windowHTML({ id: "dlg", classes: d.opts?.classes ?? ["dialog"], title: d.title ?? "Dialog", width: d.opts?.width ?? 400,
      inner: `<div class="dialog-content">${d.content ?? ""}</div><div class="dialog-buttons">${Object.entries(d.buttons ?? {}).map(([k, b]) => `<button class="dialog-button ${k} ${k === d.default ? "default bright" : ""}">${b.icon ?? ""} ${b.label ?? k}</button>`).join("")}</div>` })).join("");
    page("dialogs", dl || "<p>no dialogs</p>", 520, 2000);
  }

  // ── A state beats a habit: Roell's wall is Pressure — but Frightened, it doesn't stand ──
  {
    await SAM.setKnown(roell, { wall: true });
    if (!R.TSLEmotions.has(roell, "frightened")) await R.TSLEmotions.mark(roell, "frightened", { title: "preview" });
    page("chronicle-talk-walldown", await chron(mira, "talk", { _tTarget: "roell", _tTech: "demand" }, "player"), 560, 1250);
  }

  // ── A Seduce that worked: Charmed, with whose charm it is — the card, the GM's screen, the tiles ──
  {
    await R.TSLEmotions.charm(ilse, lyra);
    page("charm-gm", await chron(ilse, "talk"), 560, 1100);
    page("charm-profile", await chron(ilse, "profile"), 560, 620);
    page("charm-player", await chron(lyra, "talk", { _tTarget: "ilse", _tMode: "ask" }, "player"), 560, 900);
    await R.TSLEmotions.uncharm(ilse);
  }

  console.log(pages.map((p) => p.name).join("\n"));

  if (flags.has("--shoot")) {
    if (!fs.existsSync(CHROME)) { console.log(`No Chrome at ${CHROME} — set $CHROME.`); return; }
    for (const p of pages) {
      execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
        "--virtual-time-budget=4000", `--screenshot=${path.join(OUT, p.name + ".png")}`, `--window-size=${p.w},${p.h}`, url(p.file)],
        { stdio: "ignore" });
    }
    console.log(`shot ${pages.length} pages → ${OUT}`);
  }
})().catch((e) => { console.log("PREVIEW FAIL", e.stack); process.exit(1); });
