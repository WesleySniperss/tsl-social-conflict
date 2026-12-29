/**
 * tsl-social-conflict | social-notes-app.js
 *
 * The Chronicle — one window per character, opened from the token HUD.
 *
 *   Profile — an NPC: (GM) its hidden nature, what the party knows, the
 *             dossier, its Agenda. A player character: their maneuvers
 *             from the sheet (best first), emotions, notes.
 *   Bonds   — relationships: type + strength (one shared bond, mirrored on
 *             both sides), the String held (Invest; Pull: +5 strike or guard).
 *   Talk    — the roll, when the GM calls for it (the talk itself is played
 *             at the table): face an NPC (target their token, or pick it on
 *             the map), then the four social checks of D&D — persuade,
 *             intimidate, lie, read them: ten maneuvers, each a pair of D&D
 *             skills. An NPC's own Talk tab is the GM's live screen: how to
 *             play them, and what the talk revealed and left on them (no roll).
 *   Codex   — the rules.
 *
 * Every word on screen goes through _t() (i18n.js).
 * Access: the GM sees and edits everything; players open only actors they own.
 */

console.log("TSL | Loading social-notes-app.js...");

class SocialFencingDialog {
  static _instances = new Map();

  static open(actor, opts = {}) {
    if (!actor) return;
    // Chronicle data lives on the WORLD actor. An unlinked token hands us its
    // synthetic actor (same id, token-local flags) — normalise to the base
    // actor so every copy of a character shares one chronicle.
    actor = game.actors.get(actor.id) ?? actor;
    if (!game.user.isGM && !actor.isOwner) {
      ui.notifications.warn(_t("You can only open the Chronicle of characters you own."));
      return;
    }
    // opts.target — open already talking to this NPC (from the NPC's own Talk tab).
    const aim = (app) => {
      if (opts.tab) app._tab = opts.tab;
      if (opts.target) app._face(opts.target);
    };
    const existing = SocialFencingDialog._instances.get(actor.id);
    if (existing) {
      aim(existing);
      if (opts.tab || opts.target) existing.render(true);
      existing.bringToTop?.();
      return existing;
    }
    const app = new SocialFencingApp(actor);
    aim(app);
    SocialFencingDialog._instances.set(actor.id, app);
    app.render(true);
    return app;
  }
}

const SocialNotesDialog = SocialFencingDialog;

// ApplicationV1 base — still shipped (deprecated) in v13/v14. Referenced
// defensively so a build that moves V1 under foundry.appv1 still loads.
const _SocialAppBase = globalThis.Application ?? foundry?.appv1?.api?.Application;

/** The read-question chips' short answers, and a nature's take on an audience. */
function tslAudienceText(n, { short = false } = {}) {
  if (short) return n > 0 ? _t("easier +{n}", { n }) : n < 0 ? _t("harder −{n}", { n: -n }) : _t("no change");
  return n > 0 ? _t("easier (+{n})", { n }) : n < 0 ? _t("harder (−{n})", { n: -n }) : _t("no change");
}

class SocialFencingApp extends _SocialAppBase {
  constructor(actor, options = {}) {
    super(options);
    this._actor   = actor;
    this._tab     = "profile";   // the first tab: who they are, and what weighs on them now
    this._codexCat = "start";
    this._picking = false;
    this._folds = new Map();          // what's been folded or unfolded by hand (the rest starts as each part says)
    this._expandedBonds = new Set();  // bonds opened by hand…
    this._shutBonds = new Set();      // …and shut by hand, where a few stand open by themselves
    this._bondQuery = ""; this._bondFilter = "all"; this._bondAdd = false;
    this._openPeople = new Set(); this._shutPeople = new Set(); this._peopleAll = false;
    // Talk
    this._tTarget    = null;     // the NPC this character is talking to
    this._tTech      = null;     // the maneuver picked (a TECHNIQUES id)
    this._tMode      = null;     // "ask" | "read" — what you're doing, once the GM calls for a roll
    this._tApproach  = null;     // how your words came at them (a lie takes it from here)
    this._tSize      = "costly"; // "small" | "costly" | "against"
    this._tSkill     = null;
    this._tAsk       = null;   // a Read: which of its things the player wants to find out (null — the first one unknown)
    this._tLever     = null;     // "desire" | "fear"
    this._tWitnesses = null;     // in private (false), before witnesses (true) — null: as the scene is
    this._tResult    = null;     // the last roll, shown where Roll was clicked

    // Refresh when what this window shows changes: this character's chronicle,
    // the NPC they face (what the party knows lives on the NPC), the emotions
    // either one carries — not on every hit point lost in a fight. The numbers
    // in Talk (skills, DC) follow the system data only while Talk is open.
    const watched = (id) => !!id && (id === this._actor.id || id === this._tTarget);
    const onEffect = (fx) => { if (watched(fx?.parent?.id)) this._refresh(); };
    this._hooks = [
      ["updateActor", (a, change = {}) => {
        if (!watched(a?.id)) return;
        if (foundry.utils.hasProperty(change, "flags.tsl-social-conflict") || "name" in change || "img" in change
          || (this._tab === "talk" && "system" in change)) this._refresh();
      }],
      ["createActiveEffect", onEffect], ["updateActiveEffect", onEffect], ["deleteActiveEffect", onEffect],
      // The GM declares the scene public or private; another scene comes up.
      ["updateScene", (scene, change = {}) => {
        if (scene?.id === globalThis.canvas?.scene?.id && foundry.utils.hasProperty(change, "flags.tsl-social-conflict.public")) this._refresh();
      }],
      ["canvasReady", () => this._refresh()],
      // Their actor is deleted: this window closes; the one they faced — Talk forgets them.
      ["deleteActor", (a) => {
        if (a?.id === this._actor.id) this.close();
        else if (a?.id && a.id === this._tTarget) { this._tTarget = null; this._refresh(); }
      }],
      // Target an NPC's token on the map (T) and this character is talking to them.
      ["targetToken", (user, token, targeted) => {
        if (user?.id !== game.user.id || !targeted || !SocialArchetypeManager.isPC(this._actor)) return;
        const a = token?.actor ? (game.actors.get(token.actor.id) ?? token.actor) : null;
        if (!a || !TSLTalk.isNpc(a) || a.id === this._tTarget) return;
        this._face(a.id);
        this._refresh();
      }],
    ].map(([name, fn]) => [name, Hooks.on(name, fn)]);
  }

  /**
   * Re-render soon. A roll lands as several updates at once (knowledge,
   * Strings, bonds, emotions) — they become one render. While someone types
   * in a field of this window, it waits for them to leave it: a re-render
   * would wipe the half-written text.
   */
  _refresh() {
    if (!this.rendered) return;
    const root = this.element?.[0] ?? this.element;
    const typing = globalThis.document?.activeElement;
    if (root?.contains?.(typing) && typing.matches?.("textarea, input[type='text']")) { this._stale = true; return; }
    clearTimeout(this._refreshTimer);
    this._refreshTimer = setTimeout(() => { this._refreshTimer = null; if (this.rendered) this.render(false); }, 60);
  }

  /** Draw it anew; `to` — a selector to bring to the top of the scrolled part ("" — its very top). */
  _show(to = null) {
    if (to === "") { const body = (this.element?.[0] ?? this.element)?.querySelector?.(".tsl-body"); if (body) body.scrollTop = 0; }
    else this._scrollTo = to;
    this.render(false);
  }

  async _render(force = false, options = {}) {
    await super._render(force, options);
    const to = this._scrollTo; this._scrollTo = null;
    const root = this.element?.[0] ?? this.element;
    const body = to ? root?.querySelector?.(".tsl-body") : null, spot = body?.querySelector(to);
    if (spot) body.scrollTop += spot.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
  }

  /** Face someone new: a fresh talk (no technique, no lever, private). */
  _face(id) {
    this._tTarget = id; this._tTech = null; this._tAsk = null; this._tMode = null; this._tApproach = null; this._tLever = null; this._tResult = null; this._tWitnesses = null;
  }

  /** What this Read is after: the player's pick, or the first thing its way can still tell. */
  _askNow(npc) { return TSLTalk.readFinds(npc, this._tTech, "success", this._tAsk)[0] ?? null; }

  /** Who's watching now: the speaker's pick, or else what the GM set for the scene. */
  _witnessesNow() { return this._tWitnesses ?? TSLTalk.publicScene(); }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id:          "tsl-social-fencing",
      title:       _t("Chronicle"),
      template:    null,
      // A height of its own, not the content's: a long tab scrolls inside, and Roll stays in sight.
      width:       560,
      height:      Math.max(420, Math.min(760, (globalThis.innerHeight ?? 820) - 60)),
      resizable:   true,
      minimizable: true,
      scrollY:     [".tsl-body"],
      classes:     ["tsl-fencing", "tsl-m3"],
    });
  }

  get id()    { return `tsl-social-fencing-${this._actor.id}`; }
  get title() { return _t("{name} — Chronicle", { name: this._actor.name }); }

  async _renderInner(data) { return $(this._buildHTML(data)); }

  // ── Data ────────────────────────────────────────────────────────────────────

  async getData() {
    const isGM = game.user.isGM;
    return {
      isGM,
      canEdit: isGM || this._actor.isOwner,
      isPC: SocialArchetypeManager.isPC(this._actor),
      notes: SocialArchetypeManager.getCharacterNotes(this._actor),
      archetype: SocialArchetypeManager.getArchetype(this._actor),
      bonds: this._buildBondData(),
    };
  }

  _buildBondData() {
    const actorId = this._actor.id;
    return TSLBondStore.getList(actorId).map(b => {
      const target = game.actors.get(b.targetActorId);
      return {
        ...b,
        targetName: target?.name ?? _t("(missing actor)"),
        targetImg:  target?.img ?? "icons/svg/mystery-man.svg",
        stringCount: TSLStringStore.countOn(actorId, b.targetActorId),
        theirCount: TSLStringStore.countOn(b.targetActorId, actorId),
      };
    });
  }

  /** Whoever this user has targeted on the map (Foundry's T) — the world actor; NPCs only if `npcOnly`. */
  _targeted({ npcOnly = false } = {}) {
    for (const t of game.user?.targets ?? []) {
      const a = t.actor ? (game.actors.get(t.actor.id) ?? t.actor) : null;
      if (!a || a.id === this._actor.id) continue;
      if (npcOnly && !TSLTalk.isNpc(a)) continue;
      return a;
    }
    return null;
  }

  /** This actor's token on the map in view — or null (a player sees only the tokens they can see). */
  _tokenOf(actorId) {
    if (!actorId) return null;
    return (canvas.tokens?.placeables ?? []).find(t => (t.actor?.id ?? t.document?.actorId) === actorId
      && (game.user.isGM || (!t.document?.hidden && t.visible !== false))) ?? null;
  }

  /** Player characters on the scene (helpers). */
  _scenePcs(exceptId = null) {
    const map = new Map();
    for (const t of (canvas.tokens?.placeables ?? [])) {
      const a = t.actor;
      if (!a || !SocialArchetypeManager.isPC(a) || a.id === exceptId || map.has(a.id)) continue;
      if (!game.user.isGM && (t.document.hidden || !t.visible)) continue;
      map.set(a.id, a);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  // ── Shell ───────────────────────────────────────────────────────────────────

  _buildHTML(ctx) {
    const tabs = [
      { id: "profile", label: _t("Profile"), icon: "fa-fingerprint" },
      { id: "bonds",   label: _t("Bonds"),   icon: "fa-link" },
      { id: "talk",    label: _t("Talk"),    icon: "fa-comments" },
      { id: "codex",   label: _t("Codex"),   icon: "fa-book-open" },
    ];
    if (!tabs.some(t => t.id === this._tab)) this._tab = "profile";
    const tabBtns = tabs.map(t => `
      <button type="button" class="tsl-tab ${this._tab === t.id ? "active" : ""}" data-tab="${t.id}">
        <i class="fas ${t.icon}"></i><span>${t.label}</span>
      </button>`).join("")
      + `<button type="button" class="tsl-tab tsl-tab--help ${this._helpOn() ? "active" : ""}" data-help-toggle aria-pressed="${this._helpOn()}"
        data-tooltip="${foundry.utils.escapeHTML(this._helpOn() ? _t("Hide the hints") : _t("Show the hints — what each part of this window is for"))}"><i class="fas fa-circle-question"></i></button>`;
    const body =
      this._tab === "bonds" ? this._buildBondsTab(ctx) :
      this._tab === "talk"  ? this._buildTalkTab(ctx)  :
      this._tab === "codex" ? this._buildCodexTab(ctx) :
                              this._buildProfileTab(ctx);
    // The strip says what they feel on every tab that doesn't already: the first has it whole, and
    // the GM's screen for an NPC marks it right there.
    const strip = this._tab === "profile" || (this._tab === "talk" && !ctx.isPC && ctx.isGM) ? "" : this._stateStrip(ctx);
    return `<div class="tsl-chr ${this._helpOn() ? "" : "tsl-nohelp"}">
      <nav class="tsl-tabs">${tabBtns}</nav>
      ${strip}
      <div class="tsl-body">${body}</div>
    </div>`;
  }

  /** A part of a screen that folds, and remembers it while the window lives. `open` — how it starts. */
  _fold(id, title, body, { open = false, extra = "", cls = "" } = {}) {
    const now = this._folds.has(id) ? this._folds.get(id) : open;
    return `<details class="tsl-sec tsl-fold ${cls}" data-fold="${id}" ${now ? "open" : ""}>
      <summary class="tsl-sec-head"><span class="tsl-sec-title">${title}</span>${extra}<i class="fas fa-chevron-down tsl-fold-i"></i></summary>
      <div class="tsl-fold-body">${body}</div>
    </details>`;
  }

  /**
   * What this person feels right now — on every tab, so nobody has to go
   * looking. Everyone who opens the Chronicle sees it. Its owner and the GM
   * change it: × lets it go; "Change" opens the palette. The system's own
   * conditions (D&D's) stay with the system — the token HUD — not here (the
   * user, 2026-11-09: «мають бути тільки статуси відносин»).
   */
  _stateStrip(ctx) {
    const esc = foundry.utils.escapeHTML;
    const a = this._actor;
    const can = TSLEmotions.canEdit(a);
    // On every tab but the first: names only, one short row — the rest is in each chip's tooltip, and on the Profile.
    const tags = this._stateTags(a, ctx.isPC, { compact: true });
    const open = can && this._stateOpen;
    return `<div class="tsl-state ${open ? "open" : ""}">
      <div class="tsl-state-row">
        <span class="tsl-state-label" data-tooltip="${esc(_t("Emotions, one at a time. Each gives advantage on one thing and disadvantage on another, on the sheet by itself; whoever plays on it rolls with advantage. It goes when what it wants is done (the GM says so) — with Inspiration — or after a long rest."))}">${_t("Emotion")}</span>
        <div class="tsl-state-tags">${tags || `<span class="tsl-state-none">${_t("nothing right now")}</span>`}</div>
        ${can ? `<button type="button" class="tsl-btn tsl-btn--text tsl-state-edit" data-state-open
          data-tooltip="${esc(open ? _t("Close") : _t("Put on or take off an emotion — no roll"))}"><i class="fas fa-${open ? "xmark" : "pen"}"></i> ${open ? _t("Close") : _t("Change")}</button>` : ""}
      </div>
      ${open ? this._emotionGrid(a) : ""}
    </div>`;
  }

  /** What's on them now, as tags: the emotion (what it gives and takes, or opens) — × for whoever may change it. */
  _stateTags(a, isPC = SocialArchetypeManager.isPC(a), { compact = false } = {}) {
    const can = TSLEmotions.canEdit(a);
    return this._emotionTags(a, { canClear: can, effects: compact ? null : isPC ? "mine" : "theirs", compact });
  }

  /** The first tab's own: what they feel — the one they carry, in full; every one, as a chip that is its switch. */
  _stateSection() {
    const a = this._actor;
    const charm = this._charmTag(a);
    return `<section class="tsl-sec tsl-state-sec">
      <div class="tsl-sec-head"><span class="tsl-sec-title">${_t("Emotion")}</span></div>
      ${this._emotionGrid(a)}
      ${charm ? `<div class="tsl-state-tags">${charm}</div>` : ""}
    </section>`;
  }

  /**
   * The emotion they carry, in full: what it gives (an arrow up), takes (an
   * arrow down), drives to — on an NPC, what it opens too — and its power.
   * Under it every emotion as a chip, the lit one theirs. For whoever may
   * change it (the GM; a player on their own character) a chip is a switch: a
   * dim one puts it on, no roll — pushing out the one before; the lit one asks
   * how it went (the GM: acted out — Inspiration, calmed, a mistake; a player
   * asks the GM). Everyone else sees the same, unclickable.
   */
  _emotionGrid(a) {
    const esc = foundry.utils.escapeHTML;
    const can = TSLEmotions.canEdit(a);
    const feels = TSLEmotions.of(a);
    const chips = EMOTION_ORDER.map(id => {
      const d = EMOTIONS[id], f = feels.find(x => x.id === id), on = !!f;
      const by = f ? game.actors.get(f.by)?.name : null;
      const click = !can ? "" : !on ? _t("Click: put it on — no roll. It pushes out the one before.")
        : game.user.isGM ? _t("Click: is it done (Inspiration), or do you just take it off?") : _t("Click: done? The GM confirms.");
      const tip = `<b>${esc(d.label)}</b>${by ? ` (${_t("from {name}", { name: by })})` : ""} — ${TSLEmotions.describe(id)}${click ? `<br>${click}` : ""}`;
      return `<button type="button" class="tsl-tile ${on ? "on" : ""}" data-state-emo="${id}" aria-pressed="${on}" ${can ? "" : "disabled"} data-tooltip="${esc(tip)}"><img src="${d.img}" alt=""><b>${esc(d.label)}</b></button>`;
    }).join("");
    return `${feels.map(f => this._emotionNow(a, f)).join("")}<div class="tsl-tiles">${chips}</div>`;
  }

  /** The emotion someone carries, in full — with its power (once per short rest) for whoever may use it. */
  _emotionNow(a, f) {
    const esc = foundry.utils.escapeHTML;
    const d = EMOTIONS[f.id];
    if (!d) return "";
    const pc = SocialArchetypeManager.isPC(a);
    const can = TSLEmotions.canEdit(a);
    const by = game.actors.get(f.by)?.name;
    const line = (cls, icon, text) => `<div class="tsl-emo-line ${cls}"><i class="fas ${icon}"></i><span>${text}</span></div>`;
    const power = !d.power ? "" : `<div class="tsl-emo-line tsl-emo-line--power"><i class="fas fa-bolt"></i><span><b>${esc(d.power.label)}</b> — ${esc(d.power.text)} <small>${f.used ? _t("spent — ready after a short rest") : _t("once per short rest")}</small></span>${
      !f.used && can ? `<button type="button" class="tsl-btn tsl-emo-power" data-emo-power="${f.id}">${_t("Use it")}</button>` : ""}</div>`;
    return `<div class="tsl-emo-now">
      <div class="tsl-emo-now-head"><img src="${d.img}" alt=""><span><b>${esc(d.label)}</b>${by ? ` <small>${esc(_t("from {name}", { name: by }))}</small>` : ""}</span>${
        can ? `<button type="button" class="tsl-btn tsl-btn--text" data-state-emo="${f.id}" aria-pressed="true">${game.user.isGM ? _t("Let it go") : _t("I've done it")}</button>` : ""}</div>
      ${line("tsl-tile-up", "fa-arrow-up", esc(d.edgeText))}
      ${line("tsl-tile-down", "fa-arrow-down", esc(d.flawText))}
      ${pc ? "" : line("tsl-tile-open", "fa-comments", esc(d.opensText))}
      ${line("tsl-tile-drive", "fa-angles-right", `<b>${_t("To let it go:")}</b> ${esc(d.clear)}`)}
      ${power}
    </div>`;
  }

  /** The switch: an emotion on — the GM on anyone, a player on their own (theirs to undo, as long as they put it on). */
  async _toggleState(kind, id) {
    const a = this._actor;
    if (!TSLEmotions.canEdit(a) || kind !== "emo") return;
    await TSLEmotions.mark(a, id, { by: game.user.isGM ? null : a.id, title: game.user.isGM ? _t("The GM marks it") : _t("Marked by its player") });
  }

  // ── Profile ─────────────────────────────────────────────────────────────────

  _buildProfileTab(ctx) {
    return this._stateSection() + this._peopleSection(ctx) + (ctx.isPC ? this._buildPcProfile(ctx) : this._buildNpcProfile(ctx));
  }

  /**
   * The archetype — how this character comes at people: dots over the three
   * approaches (Pressure · Heart · Reason; kept by the approach's school),
   * TRIAD_POINT_POOL to spread, LEANING_MAX in one. The way with 2 dots or
   * more, and more than the others, is who they are. Each dot sharpens two
   * social checks ON THE SHEET (TRIAD_SKILLS — every check with them; a skill
   * two ways share adds both, up to +3) and is +1 on a maneuver of its way; a
   * way with no dots, while others have some, is −1. Until 3.26 the rows were
   * called Power · Emotion · Order and listed natures: two sets of names for
   * one thing (the user, 2026-12-27: «я не розумію… що з чим поєднується»).
   */
  _leaningsSection({ notes, canEdit }) {
    const esc = foundry.utils.escapeHTML;
    const dis = canEdit ? "" : "disabled";
    const a = this._actor;
    const total = Object.values(notes.triad).reduce((sum, v) => sum + (v || 0), 0);
    const left = TRIAD_POINT_POOL - total;
    const TS = SocialArchetypeManager.TRIAD_SKILLS;
    const ruling = SocialArchetypeManager.rulingTriad(a);
    const ways = APPROACH_ORDER.map(id => APPROACHES[id]);
    const skillsOf = (ap) => TS[ap.school].keys.map(k => SKILL_LABELS[k] ?? k);
    const rows = ways.map(ap => {
      const skill = skillsOf(ap).join(", ");
      const val = Math.min(LEANING_MAX, notes.triad[ap.school] ?? 0);
      const pips = Array.from({ length: LEANING_MAX }, (_, i) => `<button type="button" class="tsl-pip ${i < val ? "on" : ""}" data-lean="${ap.school}" data-value="${i + 1}"
          ${dis} aria-label="${esc(ap.label)} ${i + 1}" data-tooltip="${esc(i + 1 === val ? _t("Click again to take this dot off.")
            : _t("{n} — +{n} {skill} on your sheet, +{n} on {approach}", { n: i + 1, skill, approach: ap.label }))}"></button>`).join("");
      const gives = val
        ? `${skillsOf(ap).map(s => `+${val} ${esc(s)}`).join(" · ")} · ${_t("+{n} on {approach}", { n: val, approach: esc(ap.label) })}`
        : total ? _t("not your way: −1 on {approach}", { approach: esc(ap.label) }) : _t("+1 {skill} a dot", { skill: esc(skill) });
      return `<div class="tsl-lean-row ${ruling === ap.school ? "ruling" : ""}">
        <span class="tsl-lean-label" data-tooltip="${esc(`<b>${ap.label}</b> — ${ap.examples}.`)}"><b><i class="fas ${ap.icon}"></i> ${esc(ap.label)}</b><small>${gives}</small></span>
        <span class="tsl-pips">${pips}</span>
      </div>`;
    }).join("");
    const lead = ways.find(ap => ap.school === ruling);
    const who = lead ? _t("<b>{approach}</b> — {who}.", { approach: esc(lead.label), who: esc(lead.who) })
      : total ? _t("No archetype yet: give one way 2 dots or more — and more than the others.") : _t("How does {name} come at people? Spread the dots.", { name: esc(a.name) });
    return `<section class="tsl-sec tsl-lean-sec">
      <div class="tsl-sec-head">
        <span class="tsl-sec-title">${_t("Archetype")}</span>
        ${left ? `<span class="tsl-budget ${left < 0 ? "over" : ""}">${left < 0 ? _t("{n} over — lower one", { n: -left }) : _t("{n} / {pool} left", { n: left, pool: TRIAD_POINT_POOL })}</span>` : ""}
      </div>
      <p class="tsl-note">${who}</p>
      ${rows}
      <p class="tsl-note tsl-help">${_t("Each dot is +1 to two social skills on your sheet — {list}; a skill two of them share adds both, up to +{max} — and +1 on maneuvers of its way. {pool} dots, at most {max} in one.", {
            list: ways.map(ap => `${esc(ap.label)}: ${skillsOf(ap).map(esc).join(" + ")}`).join(", "), pool: TRIAD_POINT_POOL, max: LEANING_MAX })}</p>
    </section>`;
  }

  /** Everyone on this map this user can see (the world actors), but this window's own. */
  _actorsHere() {
    const here = new Map();
    for (const t of (canvas?.tokens?.placeables ?? [])) {
      const x = t.actor ? (game.actors.get(t.actor.id) ?? t.actor) : null;
      if (!x || x.id === this._actor.id || here.has(x.id)) continue;
      if (!game.user.isGM && (t.document?.hidden || t.visible === false)) continue;
      here.set(x.id, x);
    }
    return here;
  }

  /**
   * People here: whoever on this map this character has a bond or a String
   * with, one line each — the ones with a String first. What to do with a
   * String of yours opens under the line (at once while there are only a few):
   * remind them, Pull it, invest it. Long lists stay short: four lines, the
   * rest behind a button (the user, 2026-12-27: «що якщо буде забагато струн на
   * персонажів і забагато зв'язків?»). Those not here are in Bonds.
   */
  _peopleSection(ctx) {
    const esc = foundry.utils.escapeHTML;
    const me = this._actor;
    const pc = SocialArchetypeManager.isPC(me);
    const yours = pc && ctx.canEdit;   // your own character: "you" and "them"; any other page names both
    const here = this._actorsHere();
    const near = new Map((TSLBondNear.onMap(me) ? TSLBondNear.statusesOf(me) : []).map(w => [w.partner.id, w]));
    const list = [...here.values()].map(x => {
      const bond = TSLBondStore.find(me.id, x.id);
      return { x, bond, near: near.get(x.id) ?? null, mine: TSLStringStore.countOn(me.id, x.id) > 0, theirs: TSLStringStore.countOn(x.id, me.id) > 0,
        str: bond ? Math.min(3, Math.abs(bond.attitude ?? 0)) : 0 };
    }).filter(r => r.bond || r.mine || r.theirs)
      .sort((p, q) => (q.mine - p.mine) || (q.theirs - p.theirs) || (!!q.near - !!p.near) || (q.str - p.str) || p.x.name.localeCompare(q.x.name));
    const held = [...new Set(TSLStringStore.getList(me.id).map(e => e.targetActorId))].filter(id => game.actors.get(id));
    const away = held.filter(id => !here.has(id)).length;
    const few = list.filter(r => r.mine).length <= 2;
    const row = (r) => {
      const type = SocialArchetypeManager.getBondType(r.bond?.type ?? "stranger");
      const gives = r.near ? TSLBondAuras.gives(r.near) : "";
      const open = r.mine && ctx.canEdit && (this._openPeople.has(r.x.id) || (few && !this._shutPeople.has(r.x.id)));
      const sub = [type.id === "stranger" && !r.bond ? "" : `${TSLBondNear.icon(type)} ${esc(type.label)}${r.str ? ` <span class="tsl-dots">${"●".repeat(r.str)}</span>` : ""}`,
        r.near ? `<span data-tooltip="${esc(_t("Close by: the bond is on the token as a status, with what it gives."))}">${gives ? esc(gives) : _t("close by")}</span>` : ""].filter(Boolean).join(" · ");
      return `<div class="tsl-sr ${open ? "open" : ""}">
        <div class="tsl-sr-line"><img src="${r.x.img ?? "icons/svg/mystery-man.svg"}" alt="">
          <span class="tsl-sr-txt"><b class="tsl-sr-name">${esc(r.x.name)}</b><small>${sub}</small></span>
          ${r.theirs ? `<span class="tsl-hold-tag tsl-hold-tag--theirs" data-tooltip="${esc(yours ? _t("They have something on you, and can use it: against your roll, in the talk, between scenes or in a fight. With a String of your own on them you can answer “Quits”: both are gone.")
            : _t("{them} can spend it: a reminder, +5 to a roll, a deeper bond.", { them: r.x.name }))}"><i class="fas fa-triangle-exclamation"></i> ${yours ? _t("String on you") : esc(_t("String on {name}", { name: me.name }))}</span>` : ""}
          ${r.mine ? (ctx.canEdit ? `<button type="button" class="tsl-btn tsl-btn--small" data-person="${r.x.id}" aria-expanded="${open}"${pc ? "" : ` data-tooltip="${esc(_t("Spend it on one of their moves (the Talk tab) — or in a fight, here."))}"`}><i class="fas fa-masks-theater"></i> <span class="tsl-ell">${pc ? _t("Your String") : esc(_t("String on {name}", { name: r.x.name }))}</span> <i class="fas fa-chevron-${open ? "up" : "down"}"></i></button>`
            : `<span class="tsl-hold-tag"><i class="fas fa-check"></i> ${esc(_t("String on {name}", { name: r.x.name }))}</span>`) : ""}
        </div>
        ${open ? `<div class="tsl-sr-acts">
          ${pc ? `<button type="button" class="tsl-btn tsl-btn--small" data-remind-on="${r.x.id}" data-tooltip="${esc(_t("Spend it: they agree to a small or costly ask — no roll. Against their interests, the GM says what it would take."))}"><i class="fas fa-hand-holding-heart"></i> ${_t("Remind them")}</button>` : ""}
          <button type="button" class="tsl-btn tsl-btn--small" data-pull-on="${r.x.id}" data-mode="strike" data-tooltip="${esc(_t("Spend it: +5 to your next attack, check or save against them."))}"><i class="fas fa-crosshairs"></i> ${_t("Strike +5")}</button>
          <button type="button" class="tsl-btn tsl-btn--small" data-pull-on="${r.x.id}" data-mode="guard" data-tooltip="${esc(_t("Spend it: +5 AC until the start of your next turn."))}"><i class="fas fa-shield-halved"></i> ${_t("Guard +5 AC")}</button>
          ${pc ? `<button type="button" class="tsl-btn tsl-btn--small" data-invest="${r.x.id}" data-tooltip="${esc(_t("Invest it in your bond: +1 ● (a hostile one eases −1 ●)."))}"><i class="fas fa-link"></i> ${_t("Invest +1 ●")}</button>` : ""}
        </div>` : ""}
      </div>`;
    };
    const SHORT = 4;
    const shown = this._peopleAll ? list : list.slice(0, SHORT);
    return `<section class="tsl-sec tsl-people-sec">
      <div class="tsl-sec-head"><span class="tsl-sec-title">${_t("People here")}</span>${away ? `<button type="button" class="tsl-btn tsl-btn--text" data-go-held
        data-tooltip="${esc(_t("Open Bonds — everyone you hold a String on"))}">${_t("Strings on others: {n}", { n: away })}</button>` : ""}</div>
      ${list.length ? shown.map(row).join("") : `<p class="tsl-note">${_t("No one here you have a bond or a String with.")}</p>`}
      ${list.length > SHORT ? `<button type="button" class="tsl-btn tsl-btn--text tsl-more" data-people-all>${this._peopleAll ? _t("Show fewer") : _t("Show all ({n})", { n: list.length })}</button>` : ""}
    </section>`;
  }

  /**
   * A player character: their archetype; their maneuvers — what each one rolls
   * for them, from their own sheet (the better of its two skills, the other
   * backing it) — best first, folded; notes. The character sheet is the
   * character.
   */
  _buildPcProfile(ctx) {
    const { notes, canEdit } = ctx;
    const esc = foundry.utils.escapeHTML;
    const dis = canEdit ? "" : "disabled";
    const name = esc(this._actor.name);
    const sign = (n) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
    // An expertise die (a5e) counts for its average when they're ranked, and shows as a die.
    const worth = (m) => m.total + (m.die ? (m.die + 1) / 2 : 0);
    const bonus = (m) => `${sign(m.total)}${m.die ? ` +d${m.die}` : ""}`;
    const mine = TECHNIQUE_ORDER.map(id => {
      const t = TECHNIQUES[id];
      const skill = TSLTalk.bestSkill(this._actor, t.skills);
      const support = t.skills.find(k => k !== skill) ?? null;
      const backed = !!support && TSLTalk.proficient(this._actor, support);
      const lean = t.approach ? SocialArchetypeManager.leaningMod(this._actor, t.approach) : 0;
      return { t, skill, support, backed, lean, die: TSLTalk.expertiseDie(this._actor, skill), total: TSLTalk.skillMod(this._actor, skill) + (backed ? TSLTalk.profBonus(this._actor) : 0) + lean };
    }).sort((x, y) => worth(y) - worth(x));
    // Compact (the user, 2026-11-29: «який сенс показувати в профілі великий список твоїх плюсів до усього?
    // хоча б прикрити… або зробити меншим»): folded by default — the best three in its heading.
    const chip = (m) => {
      const ap = APPROACHES[m.t.approach];
      const skills = `${SKILL_LABELS[m.skill] ?? m.skill}${m.support ? ` + ${SKILL_LABELS[m.support] ?? m.support}${m.backed ? ` (${_t("Trained — it backs the roll: +{n}", { n: TSLTalk.profBonus(this._actor) })})` : ""}` : ""}`;
      const lean = m.lean ? `<br>${m.lean > 0 ? _t("your archetype: {approach}", { approach: ap.label }) : _t("{approach} isn't your way", { approach: ap.label })} ${m.lean > 0 ? "+" : "−"}${Math.abs(m.lean)}` : "";
      return `<span class="tsl-mine-row" data-tooltip="${esc(`<b>${m.t.label}</b> — ${m.t.line}.<br>${skills}${lean}`)}">
        <span class="tsl-mine-name"><i class="fas ${ap?.icon ?? m.t.icon ?? "fa-eye"}"></i> ${esc(m.t.label)}</span>
        <span class="tsl-mine-bonus">${bonus(m)}</span></span>`;
    };
    const best = mine.slice(0, 3).map(m => `<span class="tsl-mine-top-item">${esc(m.t.label)} <b>${bonus(m)}</b></span>`).join("");
    return `
      ${this._leaningsSection(ctx)}
      ${this._fold("mine", _t("Your maneuvers"), `
        <p class="tsl-note tsl-help">${_t("From {name}'s sheet: each maneuver rolls the better of its two skills; the other backs it (+{n}, your proficiency) if {name} is trained in it; the archetype adds its dots. Best first — play to your strengths, and let the party do the rest.", { name, n: TSLTalk.profBonus(this._actor) })}</p>
        <div class="tsl-mine">${mine.map(chip).join("")}</div>`, { extra: `<span class="tsl-mine-top">${best}</span>`, cls: "tsl-mine-sec" })}
      ${this._fold("notes", _t("Notes"), `<textarea name="notes" rows="4" placeholder="${esc(_t("Who they are with people — history, wants, what they hide…"))}" ${dis}>${esc(notes.notes)}</textarea>`, { open: !!notes.notes })}`;
  }

  /** An NPC: nature (GM), what the party knows, dossier, agenda, notes. */
  _buildNpcProfile({ notes, archetype, isGM, canEdit }) {
    const esc = foundry.utils.escapeHTML;
    const dis = canEdit ? "" : "disabled";
    const npc = this._actor;

    // Players see the nature only once it is named.
    const natureSec = !isGM ? (archetype && SocialArchetypeManager.isRevealed(npc)
      ? this._fold("nature", `${_t("Nature")}: ${esc(archetype.label)}`, this._archetypeCard(archetype), { open: true }) : "") : (() => {
      const chosen = SocialArchetypeManager.natureChosen(npc);
      const born = SocialArchetypeManager.bornNature(npc);
      const natureOpts = Object.values(SOCIAL_TRIADS).map(t => `<optgroup label="${esc(`${t.label} — ${t.gist}`)}">${
        SOCIAL_ARCHETYPES.filter(a => a.triad === t.id).map(a =>
          `<option value="${a.id}" ${notes.archetypeId === a.id ? "selected" : ""}>${esc(a.label)}</option>`).join("")}</optgroup>`).join("");
      const named = SocialArchetypeManager.isRevealed(npc);
      return `
      <section class="tsl-sec">
        <div class="tsl-sec-head"><span class="tsl-sec-title">${_t("Nature")}</span><span class="tsl-gm-tag">${_t("GM")}</span></div>
        <select name="archetypeId" ${dis}><option value="" ${chosen ? "" : "selected"}>${born ? esc(_t("{nature} — fell to them by itself", { nature: born.label })) : _t("— none —")}</option>${natureOpts}</select>
        ${chosen ? "" : `<p class="tsl-note">${_t("You haven't chosen one, so one fell to them: a Read always has something to find. Pick another if it doesn't fit.")}</p>`}
        ${archetype ? `${this._subFold("nature", _t("About this nature"), this._archetypeCard(archetype))}
        <label class="tsl-check" data-tooltip="${esc(_t("The players see the whole card of this nature. It opens to them by itself once they know both what works best and what works worst."))}">
          <input type="checkbox" name="revealed" ${named ? "checked" : ""} ${dis}> <span>${named ? _t("The players see this nature") : _t("Show this nature to the players")}</span></label>` : ""}
      </section>`;
    })();

    const known = SocialArchetypeManager.getKnown(npc);
    const knownChips = READ_ORDER.map(q => `<button type="button" class="tsl-known ${known[q] ? "on" : ""}" data-known="${q}" ${isGM ? "" : "disabled"}
        data-tooltip="${esc(`${READ_QUESTIONS[q].label}<br>${known[q] ? _t("The party knows.") : _t("Hidden from the party.")}${isGM ? ` ${_t("Click to toggle.")}` : ""}`)}">${known[q] ? `<i class="fas fa-check"></i> ` : ""}${esc(READ_QUESTIONS[q].short)}</button>`).join("");

    // The dossier is the GM's truth; players see only the answers the party has learned. An empty Desire,
    // Fear or Line falls back on their nature's own — the field says which, so the GM knows what a Read will
    // show. The dice fill a field at random, and a rolled line comes with how it shows from outside.
    const standard = { desire: archetype?.craves, fear: archetype?.dreads, line: archetype?.never };
    const points = DOSSIER_ORDER.map(id => {
      const p = id === "intent" ? { label: _t("Agenda"), what: _t("what they want from the party right now"), hint: _t("Steer the talk towards it: it's why they're talking to the party at all."), placeholder: _t("What do they want from the party?") }
        : PROFILE_POINTS.find(x => x.id === id);
      const text = SocialArchetypeManager.ownFact(npc, id), tell = SocialArchetypeManager.tellOf(npc, id);
      return `
      <div class="tsl-dossier-row">
        <div class="tsl-dossier-head" data-tooltip="${esc(p.hint)}"><b>${esc(p.label)}</b> <span>${esc(p.what)}</span></div>
        <textarea aria-label="${esc(p.label)}" rows="${Math.max(1, Math.min(4, Math.ceil(text.length / 44)))}" data-dossier="${id}" placeholder="${esc(standard[id] ? _t("By their nature: {text}", { text: standard[id] }) : p.placeholder)}">${esc(text)}</textarea>
        <button type="button" class="tsl-icon-btn" data-dossier-roll="${id}" aria-label="${esc(_t("{field} — at random", { field: p.label }))}"
          data-tooltip="${esc(`${_t("{field} — at random", { field: p.label })}<br>${_t("Lines that fit them: {n}", { n: SocialArchetypeManager.tableSize(npc, id) })}`)}"><i class="fas fa-dice"></i></button>
        ${tell ? `<small class="tsl-tell"><b>${_t("How to show it:")}</b> ${esc(_t(tell))}</small>` : ""}
      </div>`;
    }).join("");
    const carded = archetype && SocialArchetypeManager.isRevealed(npc);   // the card already says what works, the price, the witnesses
    const learned = isGM ? "" : READ_ORDER.filter(q => known[q] && (!carded || PERSONAL_FACTS.includes(q))).map(q =>
      `<span>${esc(READ_QUESTIONS[q].short)}</span><span>${this._factText(npc, q)}</span>`).join("");

    return `
      ${natureSec}
      ${!isGM ? "" : `
      <section class="tsl-sec">
        <div class="tsl-sec-head"><span class="tsl-sec-title">${_t("Dossier")}</span><span class="tsl-gm-tag">${_t("GM")}</span>${this._dossierFill(npc, { anew: true })}</div>
        <p class="tsl-note">${_t("Only you see this. The dice beside a field think up a line for you, and “How to show it” is what to play, so that the table can guess.")}</p>
        ${points}
        <p class="tsl-note tsl-help">${_t("The dice fill a field at random, with a line that fits them, and say how to show it. A Read tells the players both. A field left empty, their nature answers for. Your own words, a Read tells as they are.")}</p>
      </section>`}
      <section class="tsl-sec">
        <div class="tsl-sec-head"><span class="tsl-sec-title">${_t("What the party knows")}</span></div>
        ${isGM ? `<p class="tsl-note">${_t("Click what the players have found out: they'll see it on their own screens.")}</p>` : ""}
        <div class="tsl-known-row">${knownChips}</div>
        ${learned ? `<div class="tsl-facts">${learned}</div>` : ""}
        <p class="tsl-note tsl-help">${_t("Mark what comes out in the talk — here, or in their Talk tab; rolls and reads mark it by themselves. What the party learns about a person, it keeps.")}</p>
      </section>
      ${!isGM && !canEdit ? "" : this._fold("notes", _t("Notes"), `<textarea name="notes" rows="3" placeholder="${esc(_t("How they behave, history…"))}" ${dis}>${esc(notes.notes)}</textarea>`, { open: !!notes.notes })}`;
  }

  /**
   * One click fills what the dossier leaves empty (the GM's own words stay, and
   * what the party knows). `anew`: with nothing empty, it rolls every rolled line
   * again — a whole new person; without it, the button is there only for gaps.
   */
  _dossierFill(npc, { anew = false } = {}) {
    const gaps = SocialArchetypeManager.dossierGaps(npc);
    if (!gaps.facts.length || (gaps.anew && !anew)) return "";
    const tip = gaps.anew ? _t("Rolls every line that came off the dice again: a whole new person. Your own words stay, and so does what the players already know.")
      : _t("Fills every empty field. Your own words stay, and so does what the players already know.");
    return `<button type="button" class="tsl-btn tsl-btn--small" data-dossier-fill data-tooltip="${foundry.utils.escapeHTML(tip)}"><i class="fas fa-dice"></i> ${gaps.anew ? _t("Roll everything again") : _t("Fill in at random")}</button>`;
  }

  /** A fold inside a card: a line that opens. */
  _subFold(id, title, body, { open = false } = {}) {
    const now = this._folds.has(id) ? this._folds.get(id) : open;
    return `<details class="tsl-subfold" data-fold="${id}" ${now ? "open" : ""}><summary>${title} <i class="fas fa-chevron-down tsl-fold-i"></i></summary>${body}</details>`;
  }

  /** The full card of a nature (the GM's view; the players', once it is named). */
  _archetypeCard(a) {
    const esc = foundry.utils.escapeHTML;
    const key = APPROACHES[a.key], wall = APPROACHES[a.wall];
    return `<div class="tsl-arch">
      <p class="tsl-arch-desc"><b>${esc(a.label)}</b>. ${esc(a.description)}</p>
      <div class="tsl-facts">
        <span class="tsl-good"><i class="fas fa-arrow-up"></i> ${_t("Works best")} · ${esc(key.label)}</span><span>${esc(a.keyText)}</span>
        <span class="tsl-bad"><i class="fas fa-arrow-down"></i> ${_t("Works worst")} · ${esc(wall.label)}</span><span>${esc(a.wallText)}</span>
        <span>${_t("Price of a “yes”")}</span><span>${esc(a.price.text)}${a.price.string ? ` <i>${_t("(a String on you)")}</i>` : ""}</span>
        <span>${_t("If you miss")}</span><span>${esc(a.press)} <i>${_t("A bad miss leaves you {emotion}.", { emotion: esc(EMOTIONS[a.hurts]?.label ?? "") })}</i></span>
        <span>${_t("Before witnesses")}</span><span>${tslAudienceText(a.audience ?? 0)} — ${esc(a.audienceWhy ?? "")}</span>
        <span>${_t("Desire")}</span><span>${esc(a.craves)}</span>
        <span>${_t("Fear")}</span><span>${esc(a.dreads)}</span>
        <span>${_t("The Line")}</span><span>${esc(a.never)}</span>
        ${a.tells?.length ? `<span>${_t("How to recognise them")}</span><span>${a.tells.map(x => esc(x)).join(" · ")}</span>` : ""}
      </div>
      <p class="tsl-note">${esc(a.psych)}</p>
    </div>`;
  }

  // ── Bonds ───────────────────────────────────────────────────────────────────

  /**
   * Every bond as one line — who, what you are to each other, how deep, and
   * the Strings both ways; the dots and the Strings change right in the line. A
   * click opens it in place: the type, everything it gives, Invest / Pull, the
   * caption, notes. Up to three stand open by themselves; more stay shut, with
   * a search and filters above — fifteen bonds used to be six screens of cards
   * (the user, 2026-12-27: «буде таке велике все і громіздке? це недостаток
   * дизайну!»). A bond with anyone: by name, an actor dragged in, the map.
   */
  _buildBondsTab({ bonds, canEdit }) {
    const esc = foundry.utils.escapeHTML;
    const dis = canEdit ? "" : "disabled";
    const isGM = game.user.isGM;
    const me = this._actor;
    const here = this._actorsHere();
    const near = new Set((TSLBondNear.onMap(me) ? TSLBondNear.statusesOf(me) : []).map(w => w.partner.id));
    const yours = SocialArchetypeManager.isPC(me) && canEdit;   // your own character: "you" and "them"; any other page names both
    const typeOpts = (sel) => BOND_TYPES.map(t => `<option value="${t.id}" ${SocialArchetypeManager.getBondType(sel).id === t.id ? "selected" : ""}>${esc(t.label)}</option>`).join("");
    const str = (b) => Math.min(3, Math.abs(b.attitude ?? 0));
    const few = bonds.length <= 3;
    const isHeld = (b) => b.stringCount > 0 || b.theirCount > 0;
    // Those here first, then the Strings, then how deep it runs.
    const sorted = [...bonds].sort((p, q) => (here.has(q.targetActorId) - here.has(p.targetActorId)) || (isHeld(q) - isHeld(p)) || (str(q) - str(p)) || p.targetName.localeCompare(q.targetName));

    const rows = sorted.map(b => {
      const type = SocialArchetypeManager.getBondType(b.type);
      const n = str(b);
      const open = this._expandedBonds.has(b.id) || (few && !this._shutBonds.has(b.id));
      // Only the GM sets the dots by hand; a player raises them by investing a String (lowering is theirs).
      const raiseLocked = (v) => !isGM && v > n;
      const strTrack = [1, 2, 3].map(v => `<button type="button" class="tsl-str ${v <= n ? "on" : ""}"
          data-bond-id="${b.id}" data-strength="${v === n ? v - 1 : v}" ${canEdit && !raiseLocked(v) ? "" : "disabled"} aria-label="${"●".repeat(v)}" data-tooltip="${esc(raiseLocked(v) ? _t("Raise it by investing a String on them.")
            : v === n ? _t("Click again to take this dot off.") : `${"●".repeat(v)} — ${_t("How deep it runs, 0–3 ●.")}`)}"></button>`).join("");
      const holdSwitch = (dir) => canEdit ? (dir === "mine" ? { holderId: me.id, targetId: b.targetActorId } : { holderId: b.targetActorId, targetId: me.id }) : null;
      const where = near.has(b.targetActorId) ? _t("close by") : here.has(b.targetActorId) ? _t("here") : "";
      return `<div class="tsl-bond ${open ? "open" : ""}" data-bond-row data-name="${esc(b.targetName.toLowerCase())}" data-here="${here.has(b.targetActorId) ? 1 : 0}" data-held="${isHeld(b) ? 1 : 0}">
        <div class="tsl-bond-line">
          <button type="button" class="tsl-bond-who" data-bond-toggle="${b.id}" aria-expanded="${open}">
            <img src="${b.targetImg}" alt=""><span class="tsl-bond-txt"><b class="tsl-bond-name">${esc(b.targetName)}</b>
            <small class="tsl-bond-type-tag" data-tooltip="${esc(type.hint)}">${TSLBondNear.icon(type)} ${esc(type.label)}${where ? ` · ${where}` : ""}${b.label ? ` · «${esc(b.label)}»` : ""}</small></span></button>
          <span class="tsl-str-track">${strTrack}</span>
          ${this._holdChip("mine", b.stringCount, holdSwitch("mine"), { short: true, who: yours ? null : { me: me.name, them: b.targetName } })}
          ${this._holdChip("theirs", b.theirCount, holdSwitch("theirs"), { short: true, who: yours ? null : { me: me.name, them: b.targetName } })}
          <button type="button" class="tsl-icon-btn" data-bond-toggle="${b.id}" aria-label="${esc(open ? _t("Close") : _t("What it gives"))}"><i class="fas fa-chevron-${open ? "up" : "down"}"></i></button>
        </div>
        ${open ? this._bondBody(b, type, n, { canEdit, isGM, dis, typeOpts }) : ""}
      </div>`;
    }).join("");

    // With many of them: a search, and what to show — done in place, nothing is drawn anew.
    const count = { all: bonds.length, here: bonds.filter(b => here.has(b.targetActorId)).length, held: bonds.filter(isHeld).length };
    const filters = bonds.length <= 5 ? "" : `<div class="tsl-bond-tools">
        <label class="tsl-search"><i class="fas fa-magnifying-glass"></i><input type="text" data-bond-search value="${esc(this._bondQuery)}" placeholder="${esc(_t("Search by name…"))}" autocomplete="off"></label>
        <div class="tsl-chips">${[["all", _t("All")], ["here", _t("Here")], ["held", _t("With a String")]].map(([id, label]) =>
          `<button type="button" class="tsl-chip ${this._bondFilter === id ? "on" : ""}" data-bond-filter="${id}" aria-pressed="${this._bondFilter === id}">${label} ${count[id]}</button>`).join("")}</div>
      </div>`;

    // A bond with anyone: by name, from the map, or an actor dragged in from the sidebar.
    const aimed = this._targeted();
    const picking = this._picking && this._pickMode === "bond";
    const adding = canEdit && (this._bondAdd || !bonds.length || picking);
    const listId = `tsl-bond-who-${me.id}`;
    const add = !adding ? "" : `<div class="tsl-bond-add">
        <div class="tsl-bond-add-row">
          <input type="text" class="tsl-bond-find" list="${listId}" placeholder="${esc(_t("A name…"))}" autocomplete="off">
          <datalist id="${listId}">${this._bondCandidates().map(a => `<option value="${esc(a.name)}"></option>`).join("")}</datalist>
          <button type="button" class="tsl-btn" data-bond-find data-tooltip="${esc(_t("Add a bond with whoever has this name"))}">${_t("Add")}</button>
          ${aimed && !TSLBondStore.find(me.id, aimed.id) ? `<button type="button" class="tsl-btn" data-bond-target="${aimed.id}"
            data-tooltip="${esc(_t("The token you've targeted on the map (T)"))}"><i class="fas fa-bullseye"></i> ${esc(aimed.name)}</button>` : ""}
          <button type="button" class="tsl-btn" data-bond-pick
            data-tooltip="${esc(_t("Click a token on the map to bond with it. Esc cancels."))}"><i class="fas fa-crosshairs"></i> ${picking ? _t("Click a token…") : _t("On the map")}</button>
        </div>
        <span class="tsl-note">${_t("…or drag an actor in from the sidebar.")}</span>
      </div>`;

    return `<section class="tsl-bonds-sec">
      <div class="tsl-bonds-top">${filters}${canEdit && bonds.length ? `<button type="button" class="tsl-btn tsl-bond-new" data-bond-add aria-expanded="${!!adding}"><i class="fas fa-${adding ? "xmark" : "plus"}"></i> ${adding ? _t("Close") : _t("Add a bond")}</button>` : ""}</div>
      ${add}
      ${rows ? `<p class="tsl-note">${yours ? _t("The dots are how deep the bond runs; beside them, the Strings: yours on them, theirs on you. Click a line to see what the bond gives.")
        : _t("The dots are how deep the bond runs; beside them, the Strings: on whom there is one. Click a line to see what the bond gives.")}</p>` : ""}
      <div class="tsl-bonds">${rows || `<p class="tsl-note tsl-empty">${_t("No bonds yet.")}</p>`}</div>
      <p class="tsl-note tsl-empty" data-bond-none hidden>${_t("Nobody fits.")}</p>
    </section>`;
  }

  /** What opens under a bond's line: its type, what it gives, what to do with a String, the caption and notes, the end of it. */
  _bondBody(b, type, str, { canEdit, isGM, dis, typeOpts }) {
    const esc = foundry.utils.escapeHTML;
    const fresh = type.id === "stranger";
    const canInvest = b.stringCount > 0 && (fresh || (type.hostile ? str > 0 : str < 3));
    return `<div class="tsl-bond-body">
        ${isGM ? `<div class="tsl-field-row"><label>${_t("Who they are to each other")}</label><select class="tsl-bond-type" data-bond-id="${b.id}" data-tooltip="${esc(type.hint)}">${typeOpts(b.type)}</select></div>` : ""}
        ${this._bondPowersHTML(b, type, str, canEdit)}
        ${canEdit && b.stringCount ? `<div class="tsl-bond-acts">
          <button type="button" class="tsl-btn tsl-btn--small" data-invest="${b.targetActorId}" ${canInvest ? "" : "disabled"}
            data-tooltip="${esc(type.hostile ? _t("MAKE PEACE — spend your String on them: the hostile bond eases −1 ●. Both of you see it.") : fresh ? _t("INVEST — spend your String on them: you choose what you become to each other, at ●. Both of you see it.") : _t("INVEST — spend your String on them: +1 ● in this bond. Both of you see it."))}"><i class="fas fa-link"></i> ${type.hostile ? _t("Make peace") : _t("Invest +1 ●")}</button>
          <button type="button" class="tsl-btn tsl-btn--small" data-pull="${b.targetActorId}"
            data-tooltip="${esc(_t("IN A FIGHT — spend your String on them: STRIKE (+5 to your next attack, check or save against them) or GUARD (+5 AC until the start of your next turn). It goes on your sheet and ends by itself."))}"><i class="fas fa-crosshairs"></i> ${_t("In a fight +5")}</button>
        </div>` : ""}
        ${this._subFold(`bn-${b.id}`, _t("Caption & notes"), `
          <div class="tsl-field-row">
            <label data-tooltip="${esc(_t("A few words on the line between you on the relationship map — both of you see it."))}">${_t("Caption")}</label>
            <input type="text" class="tsl-bond-label" data-bond-id="${b.id}" maxlength="60" value="${esc(b.label ?? "")}" placeholder="${esc(_t("e.g. sisters · a debt for a rescue"))}" ${dis}>
          </div>
          <div class="tsl-field-row"><label>${_t("Notes")}</label>
            <input type="text" class="tsl-bond-notes" data-bond-id="${b.id}" value="${esc(b.notes ?? "")}" placeholder="${esc(_t("History, debts, secrets between you… (only you see this)"))}" ${dis}></div>
          ${canEdit ? `<button type="button" class="tsl-btn tsl-btn--text tsl-btn--bad tsl-bond-remove" data-bond-id="${b.id}" data-name="${esc(b.targetName)}"><i class="fas fa-trash"></i> ${_t("End this bond (on both sides)")}</button>` : ""}`)}
      </div>`;
  }

  /** Search and filter, in the list that's there: only what is shown changes. */
  _filterBonds(el) {
    const q = this._bondQuery.trim().toLowerCase(), f = this._bondFilter;
    let n = 0;
    const rows = el.querySelectorAll("[data-bond-row]");
    rows.forEach(r => {
      const fits = (!q || r.dataset.name.includes(q)) && (f === "all" || r.dataset[f] === "1");
      r.hidden = !fits;
      if (fits) n++;
    });
    const none = el.querySelector("[data-bond-none]");
    if (none) none.hidden = n > 0 || !rows.length;
    el.querySelectorAll("[data-bond-filter]").forEach(b => { const on = b.dataset.bondFilter === f; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  }

  /** Who this character could bond with: every actor this user can see, but themselves and those already bonded. */
  _bondCandidates() {
    const me = this._actor;
    return (game.actors?.contents ?? [...(game.actors ?? [])])
      .filter(a => a && a.id !== me.id && !TSLBondStore.find(me.id, a.id)
        && (game.user.isGM || (a.testUserPermission?.(game.user, "LIMITED") ?? true)))
      .sort((x, y) => (x.name ?? "").localeCompare(y.name ?? ""));
  }

  /** Make a bond with someone, or open the one there is. */
  async _bondWith(actor) {
    if (!actor || actor.id === this._actor.id) return;
    const had = TSLBondStore.find(this._actor.id, actor.id);
    const entry = had ?? await TSLBondStore.add(this._actor.id, actor.id);
    if (!entry) return;
    if (!had) ui.notifications.info(_t("Bond added: {a} → {b}", { a: this._actor.name, b: actor.name }));
    this._expandedBonds.add(entry.id); this._shutBonds.delete(entry.id);
    this._bondAdd = false; this._bondFilter = "all"; this._bondQuery = "";
    this.render(false);
  }

  /** Yes or no, in the module's dark dialog. */
  _confirm(title, text, yes = null) {
    return new Promise(resolve => {
      new Dialog({
        title,
        content: `<div class="tsl-dlg"><p>${text}</p></div>`,
        buttons: {
          yes: { icon: '<i class="fas fa-check"></i>', label: yes ?? _t("Yes"), callback: () => resolve(true) },
          no: { label: yes ? _t("Cancel") : _t("No"), callback: () => resolve(false) },
        },
        default: "no",
        close: () => resolve(false),
      }, tslDialogOptions()).render(true);
    });
  }

  /**
   * What a bond's type gives, per ●: on which approach, with which skill, what
   * it forbids, its aura close by — then its ●● ability and its ●●●
   * signature (once per long rest). Shown locked until the bond is that deep.
   */
  _bondPowersHTML(b, type, str, canEdit) {
    if (type.id === "stranger") return `<p class="tsl-note">${_t("Strangers: so far the bond gives nothing. Invest a String — or let the GM say who you are to each other.")}</p>`;
    const esc = foundry.utils.escapeHTML;
    const ap = APPROACHES[SocialArchetypeManager.bondApproach(type.id)];
    const n = Math.max(1, str);
    const skill = (k) => esc(SKILL_LABELS[k] ?? k);
    const gives = [
      ap ? _t("+{n} on {approach}", { n, approach: `<b>${esc(ap.label)}</b>` }) : null,
      type.hostile ? _t("−{n} on anything else: they won't hear you out", { n }) : null,
      type.edge ? _t("+{n} when {skill} rolls", { n, skill: `<b>${skill(type.edge)}</b>` }) : null,
      type.cost ? _t("−{n} when {skill} rolls", { n, skill: `<b>${skill(type.cost)}</b>` }) : null,
      type.guilt ? _t("Pressure on them leaves you Guilty") : null,
      type.guard ? (type.guard < 0 ? _t("their guard is down for you: they're easier to move") : _t("they're wary of you: they're harder to move")) : null,
    ].filter(Boolean);
    const reach = TSLBondAuras.range();
    const lv = type.aura && reach > 0 ? TSLBondAuras.leversOf(type.id, n) : null;
    // What it gives at the dots it has; the other steps are in the tooltip.
    const steps = lv ? [1, 2, 3].map(i => `${"●".repeat(i)} ${TSLBondAuras.describe(TSLBondAuras.leversOf(type.id, i) ?? {})}`).join("<br>") : "";
    const ab = SocialArchetypeManager.getBondAbility(type.id);
    const sig = SocialArchetypeManager.getBondSignature(type.id);
    // Each is once per long rest; a long rest readies it by itself (the GM can ready it by hand).
    const box = (power, tier, used, attr) => {
      if (!power) return "";
      const open = str >= tier, dots = "●".repeat(tier);
      const act = !open || !canEdit ? "" : used
        ? (game.user.isGM ? `<button type="button" class="tsl-btn tsl-btn--text" data-${attr}-reset="${b.id}">${_t("Ready it")}</button>` : "")
        : `<button type="button" class="tsl-btn tsl-btn--small tsl-bp-use" data-${attr}-invoke="${b.id}">${tier === 3 ? _t("Call on it") : _t("Use it")}</button>`;
      return `<div class="tsl-bp-box ${tier === 3 ? "tsl-bp-box--sig" : ""} ${open ? "" : "locked"} ${used ? "used" : ""}">
        <span class="tsl-bp-dots">${dots}</span>
        <span><b>${esc(power.label)}</b> — ${esc(power.text)} <small>${!open ? _t("at {dots}", { dots }) : used ? _t("Spent — ready again after a long rest.") : _t("once per long rest")}</small></span>${act}
      </div>`;
    };
    return `<div class="tsl-bp">
      <div class="tsl-bp-gives"><span class="tsl-bp-dots" data-tooltip="${esc(_t("Per ●, against them:"))}">${"●".repeat(str) || "○"}</span><span>${gives.join(" · ")}</span></div>
      ${lv ? `<div class="tsl-bp-row tsl-bp-aura" data-tooltip="${esc(`${steps}<br>${_t("Within {reach} ft of each other, in a fight or not, it goes on both sheets by itself — and on both tokens as a status. Several bonds add up to ±{cap} at most on one thing.", { reach, cap: 3 })}`)}">
        <i class="fas fa-street-view"></i><span>${_t("Close by:")} <b>${esc(TSLBondAuras.describe(lv))}</b></span></div>` : ""}
      ${box(ab, 2, !!b.abUsed, "ab")}${box(sig, 3, !!b.sigUsed, "sig")}
    </div>`;
  }

  /** A signature that offers two: which one? */
  async _promptSigChoice(sig) {
    const esc = foundry.utils.escapeHTML;
    return new Promise(resolve => {
      const buttons = {};
      sig.fx.choose.forEach((c, i) => { buttons[`c${i}`] = { label: c.label, callback: () => resolve(i) }; });
      buttons.cancel = { label: _t("Not now"), callback: () => resolve(null) };
      new Dialog({
        title: sig.label,
        content: `<div class="tsl-dlg"><p>${esc(sig.text)}</p></div>`,
        buttons,
        default: "c0",
        close: () => resolve(null),
      }, tslDialogOptions()).render(true);
    });
  }

  // ── Talk ────────────────────────────────────────────────────────────────────

  _buildTalkTab(ctx) {
    // An NPC's own Talk tab: the GM's cheat sheet for playing them.
    if (!ctx.isPC) {
      if (!ctx.isGM) return `<p class="tsl-note tsl-empty">${_t("Talk from your own character's Chronicle.")}</p>`;
      return this._cheatSheet(this._actor);
    }
    const esc = foundry.utils.escapeHTML;
    const me = this._actor;
    // You talk to whoever is here — on this map, with you.
    if (!this._tokenOf(me.id)) {
      this._tTarget = null;
      return `<section class="tsl-sec tsl-t-who">
        <p class="tsl-note">${_t("<b>{name} isn't on this map.</b> You talk to whoever is here with you — put {name}'s token on the scene, then pick who to talk to.", { name: esc(me.name) })}</p>
      </section>`;
    }
    if (this._tTarget && !this._tokenOf(this._tTarget)) this._tTarget = null;
    // Nobody picked yet: the NPC this user targets on the map will do.
    if (!this._tTarget) this._tTarget = this._targeted({ npcOnly: true })?.id ?? null;
    const tgt = this._tTarget ? game.actors.get(this._tTarget) : null;
    const picking = this._picking && this._pickMode === "target";
    const pick = `<button type="button" class="tsl-btn ${tgt ? "tsl-btn--text" : ""} tsl-t-pick" data-t-pick data-tooltip="${esc(_t("Click an NPC's token on the map — or target it (T). Esc cancels."))}">
        <i class="fas fa-crosshairs"></i> ${picking ? _t("Click their token…") : tgt ? _t("Someone else") : _t("Pick on the map")}</button>`;
    return `
      ${tgt ? this._personPanel(tgt, { ...ctx, speaker: me }, pick) : `<section class="tsl-sec tsl-t-who">
        <p class="tsl-note">${_t("<b>Who are you talking to?</b> Target their token on the map — hover it and press <b>T</b> — or pick it:")}</p>
        ${pick}
      </section>`}
      ${tgt ? this._askPanel(me, tgt, ctx) : ""}`;
  }

  /**
   * On an NPC's own Talk tab: the asking happens in the SPEAKER's Chronicle —
   * one click opens it, already talking to this NPC. Only the characters on
   * this map, and only if the NPC is here too.
   */
  _askAsRow() {
    const esc = foundry.utils.escapeHTML;
    const me = esc(this._actor.name);
    if (!this._tokenOf(this._actor.id)) return `<p class="tsl-note tsl-t-where">${_t("{name} isn't on this map — put their token on the scene, and the characters here can talk to them.", { name: me })}</p>`;
    const pcs = this._scenePcs();
    if (!pcs.length) return `<p class="tsl-note tsl-t-where">${_t("Whoever talks is the one who rolls: put a character's token on this scene, and open their Talk tab.")}</p>`;
    return `<div class="tsl-t-askas"><span class="tsl-row-label">${_t("Roll as:")}</span>
      <div class="tsl-chips">${pcs.map(a => `<button type="button" class="tsl-chip tsl-chip--who" data-t-as="${a.id}" data-tooltip="${esc(_t("Open {pc}'s Chronicle — Talk, already facing {npc}", { pc: a.name, npc: this._actor.name }))}">
        <img src="${a.img ?? "icons/svg/mystery-man.svg"}" alt=""> ${esc(a.name)}</button>`).join("")}</div></div>`;
  }

  /** Who they are, and what the party knows of them — in words. The GM's own view of the truth is the NPC's Talk tab. */
  _personPanel(npc, ctx, pick = "") {
    const esc  = foundry.utils.escapeHTML;
    const isGM = ctx.isGM;
    const arch = SocialArchetypeManager.getArchetype(npc);
    const named = SocialArchetypeManager.isRevealed(npc);
    const known = SocialArchetypeManager.getKnown(npc);

    // The nature: the truth for the GM (and once named); unread, for players.
    const nature = arch && (named || isGM)
      ? `<small class="tsl-x-nature">${esc(arch.label)}${!named ? ` <i class="tsl-hidden-tag">${_t("hidden")}</i>` : ""}</small>`
      : `<small class="tsl-x-nature">${_t("Nature unread")}</small>`;

    // What the party knows, in words — and, in one line, what it doesn't know yet.
    const rows = READ_ORDER.filter(q => known[q]).map(q =>
      `<span data-tooltip="${esc(READ_QUESTIONS[q].label)}">${esc(READ_QUESTIONS[q].short)}</span><span>${this._factText(npc, q)}</span>`).join("");
    const unknown = READ_ORDER.filter(q => !known[q]);
    const more = !unknown.length ? "" : `<p class="tsl-note tsl-know-more">${_t("Not known yet:")} ${unknown.map(q =>
      `<span data-tooltip="${esc(READ_QUESTIONS[q].label)}">${esc(READ_QUESTIONS[q].short.toLowerCase())}</span>`).join(", ")}.</p>`;
    // On the NPC's own tab "Playing them" says it all, once — with what the party knows marked there.
    const know = ctx.speaker ? `<div class="tsl-know-wrap"><div class="tsl-row-label">${_t("What the party knows")}</div>${rows ? `<div class="tsl-facts">${rows}</div>` : ""}${more}</div>` : "";
    // In a character's Talk — the GM's too: alone at the table, the GM is the player (on an NPC's own tab the signs have their own section).
    const deduce = ctx.speaker ? this._deduceHTML(npc, { named, canGuess: true }) : "";

    // The Strings between the speaker and them, either way — right under the name, ticked or not (Talk only).
    const sp = ctx.speaker;
    const sw = ctx.canEdit;
    const holds = sp ? `${this._holdChip("mine", TSLStringStore.countOn(sp.id, npc.id), sw ? { holderId: sp.id, targetId: npc.id } : null)}${this._holdChip("theirs", TSLStringStore.countOn(npc.id, sp.id), sw ? { holderId: npc.id, targetId: sp.id } : null)}` : "";
    // The lie they believe, until it comes out.
    const lied = sp && TSLTalk.lies(npc).some(l => l.byId === sp.id) ? `<span class="tsl-word--lie" data-tooltip="${esc(_t("Until the truth comes out: then you lose your String on them, and they take one on you. The GM decides when."))}">
        <i class="fas fa-mask"></i> ${_t("They believe your lie.")}</span>` : "";
    const feels = sp ? this._emotionTags(npc, { canClear: isGM, effects: "theirs" }) : "";

    return `<section class="tsl-sec tsl-x-panel">
      <div class="tsl-x-top">
        <img class="tsl-x-portrait" src="${npc.img ?? "icons/svg/mystery-man.svg"}" alt="">
        <div class="tsl-x-id"><b class="tsl-x-name">${esc(npc.name)}</b>${nature}</div>
        ${isGM ? `<span class="tsl-x-phase" data-tooltip="${esc(_t("Only you see this. Their DC: 10 + proficiency + the better of WIS/INT. A small ask is 4 easier, one against their interests 4 harder."))}"><span class="tsl-gm-tag">${_t("GM")}</span> ${_t("DC {dc}", { dc: TSLTalk.dcFor(npc).dc })}</span>` : ""}
        ${pick}
      </div>
      ${holds || lied ? `<div class="tsl-x-holds">${holds}${lied}</div>` : ""}
      ${feels ? `<div class="tsl-emos"><span class="tsl-row-label">${_t("Emotion")}</span>${feels}</div>` : ""}
      ${know}
      ${deduce}
      ${sp ? "" : this._askAsRow()}
      ${arch && named && !isGM ? this._subFold("card", _t("Their nature"), this._archetypeCard(arch)) : ""}
    </section>`;
  }

  /**
   * The deduction loop, on the player's side: the signs the party has noticed
   * about them (each Read that hits adds one; the GM can let one show in the
   * talk), and its working GUESS at who they are — pick a nature, and the
   * buttons below pencil in how they'd take each approach if you're right. A
   * theory: the dice follow the truth, and say when it doesn't fit.
   */
  _deduceHTML(npc, { named = false, canGuess = false } = {}) {
    if (named || !SocialArchetypeManager.getArchetype(npc)) return "";
    const esc = foundry.utils.escapeHTML;
    const signs = SocialArchetypeManager.getSigns(npc);
    const guess = SocialArchetypeManager.getGuess(npc);
    const list = signs.length
      ? `<ul class="tsl-signs">${signs.map(l => `<li>${esc(_t(l))}</li>`).join("")}</ul>`
      : `<p class="tsl-note">${_t("Nothing yet. Each Read that hits notices one sign of who they are — and the GM may let one show in the talk.")}</p>`;
    const opts = SOCIAL_ARCHETYPES.map(a => `<option value="${a.id}" ${guess?.id === a.id ? "selected" : ""}>${esc(a.label)} — ${esc(a.description)}</option>`).join("");
    const theory = !guess ? "" : `<div class="tsl-guess-hint"><i class="fas fa-pencil"></i> <span><b>${_t("If you're right:")}</b> ${esc(guess.hint ?? guess.description)}
        <small class="tsl-help">${_t("Only a guess. The buttons below show what will work if it's right — with a question mark. The roll follows who they really are, and the card says when it doesn't fit.")}</small></span></div>`;
    const title = `${_t("What you've noticed about them")}${signs.length ? ` <span class="tsl-count">${signs.length}</span>` : ""}${guess ? ` · ${_t("your guess: {nature}", { nature: esc(guess.label) })}` : ""}`;
    return this._subFold("deduce", title, `<div class="tsl-deduce">
      ${list}
      <label class="tsl-guess"><span>${_t("Who are they, you think?")}</span>
        <select name="natureGuess" ${canGuess ? "" : "disabled"}><option value="">${_t("— no guess yet —")}</option>${opts}</select></label>
      ${theory}
    </div>`, { open: signs.length > 0 || !!guess });
  }

  /**
   * The same loop on the GM's side (the NPC's own Talk tab): what are the
   * players trying to find out? Pick it — a line that shows just that, to play
   * and to "Show" (no roll: the party notices it); what the party has noticed
   * so far, and its guess, right or wrong.
   */
  _signsSection(npc) {
    const arch = SocialArchetypeManager.getArchetype(npc);
    if (!arch) return "";
    const esc = foundry.utils.escapeHTML;
    const seen = SocialArchetypeManager.getSigns(npc);
    // One topic at a time — first, one there's a line for; the line stays until another is asked for.
    const topics = SocialArchetypeManager.hintTopics(npc);
    const topic = topics.includes(this._hintTopic) ? this._hintTopic : topics.find(t => SocialArchetypeManager.hintFor(npc, t).line) ?? topics[0] ?? null;
    const offer = SocialArchetypeManager.hintFor(npc, topic, { keep: this._hintLine });
    this._hintTopic = topic;
    this._hintLine = offer.line;
    const chips = topics.map(t => `<button type="button" class="tsl-chip ${t === topic ? "on" : ""}" data-hint-topic="${t}" aria-pressed="${t === topic}">${esc(t === "sign" ? _t("Who they are") : READ_QUESTIONS[t].short)}</button>`).join("");
    const toPlay = offer.own ? `<p class="tsl-note tsl-sign-own">${_t("These are your own words: no ready line for them. Play it — and click the eye above once they get it.")}</p>`
      : !offer.line ? "" : `<div class="tsl-sign-row"><span>${esc(_t(offer.line))}</span><span class="tsl-sign-do">${offer.more ? `<button type="button" class="tsl-btn tsl-btn--small tsl-btn--text" data-hint-more>${_t("Another line")}</button>` : ""}${
        seen.includes(offer.line) ? `<small><i class="fas fa-check"></i> ${_t("shown")}</small>`
        : `<button type="button" class="tsl-btn tsl-btn--small" data-hint-show data-tooltip="${esc(_t("Play it, then press: the players see this line in the chat, and it's kept with what they've noticed. No roll."))}">${_t("Show in the chat")}</button>`}</span></div>`;
    const noticed = seen.length ? `<ul class="tsl-signs tsl-signs--gm">${seen.map((l, i) => `<li>${esc(_t(l))} <button type="button" class="tsl-emo-x" data-sign-drop="${i}" aria-label="${esc(_t("Take it back"))}" data-tooltip="${esc(_t("Take it back"))}">×</button></li>`).join("")}</ul>`
      : `<p class="tsl-note">${_t("Nothing yet.")}</p>`;
    const named = SocialArchetypeManager.isRevealed(npc);
    const guess = SocialArchetypeManager.getGuess(npc);
    const right = guess?.id === arch.id;
    const verdict = !guess ? `<span class="tsl-note">${_t("no guess yet")}</span>`
      : `<b>${esc(guess.label)}</b> <span class="${right ? "tsl-good" : "tsl-bad"}"><i class="fas ${right ? "fa-check" : "fa-xmark"}"></i> ${right ? _t("right") : _t("wrong — the dice will tell them")}</span>
        ${right ? `<button type="button" class="tsl-btn tsl-btn--small" data-guess-name data-tooltip="${esc(_t("Name the nature to the table: its card opens for the players."))}">${_t("Confirm it")}</button>` : ""}`;
    return this._fold("signs", _t("Hints for the players"), `
        <div class="tsl-row-label">${_t("What are the players trying to find out?")}</div>
        <div class="tsl-chips">${chips}</div>
        ${toPlay}
        <div class="tsl-row-label">${_t("The party has noticed:")}</div>
        ${noticed}
        ${named ? "" : `<div class="tsl-row-label">${_t("The party thinks they are:")}</div>
        <div class="tsl-guess-gm">${verdict}</div>`}
        <p class="tsl-note tsl-help">${_t("A hint never names the nature. A Read that hits notices one by itself; show others as you play, with no roll. The players put their guess forward in Talk.")}</p>`,
      { extra: `<span class="tsl-gm-tag">${_t("GM")}</span>`, open: true });
  }

  /** One thing the party may know about them, in words. */
  _factText(npc, q) {
    const esc = foundry.utils.escapeHTML;
    const arch = SocialArchetypeManager.getArchetype(npc);
    switch (q) {
      case "key": case "wall": {
        const ap = arch ? APPROACHES[arch[q]] : null;
        if (!ap) return _t("none");
        // …and why, until their nature is named (then its card says it).
        const why = SocialArchetypeManager.isRevealed(npc) ? "" : `. ${esc(q === "key" ? arch.keyText : arch.wallText)}`;
        return `<b class="${q === "key" ? "tsl-good" : "tsl-bad"}"><i class="fas ${ap.icon}"></i> ${esc(ap.label)}</b> — ${q === "key" ? _t("advantage") : _t("disadvantage")}${why}`;
      }
      case "audience": return arch ? `${tslAudienceText(arch.audience ?? 0)} — ${esc(arch.audienceWhy ?? "")}` : _t("no change");
      default: return esc(TSLTalk.answerFor(npc, q));
    }
  }

  /**
   * A String, one way, at a glance — ticked when it's there, a dash when it
   * isn't. `mine`: this character has something on them; `theirs`: they have
   * something on this character. `toggle` — the chip is the switch. `short` —
   * in a line of the Bonds list. `who` {me, them} — names, on a page that isn't
   * your own: an NPC's, where both sides would be "them".
   */
  _holdChip(dir, n, toggle = null, { short = false, who = null } = {}) {
    const esc = foundry.utils.escapeHTML;
    const mine = dir === "mine";
    const on = who ? (mine ? who.them : who.me) : null;
    const name = who ? _t("String on {name}", { name: on }) : mine ? _t("String on them") : _t("String on you");
    const tip = `<b>${esc(name)}</b><br>${who ? esc(mine
      ? (n ? _t("{me} can spend it on one of their moves (the Talk tab), or in a fight.", who) : _t("{me} has none on {them} yet. A bad miss gives one, and so does a “yes” that costs.", who))
      : (n ? _t("{them} can spend it: a reminder, +5 to a roll, a deeper bond.", who) : _t("{them} has none on {me} yet. A strong hit gives one.", who)))
      : mine
      ? (n ? _t("You have something on them. Spend it: they agree with no roll (Talk → Remind them), +5 after a miss, +1 ● in your bond — or +5 in a fight.")
        : _t("Nothing on them yet. A strong hit against them gives you one; the GM can give you one from the talk."))
      : (n ? _t("They have something on you, and can use it: against your roll, in the talk, between scenes or in a fight. With a String of your own on them you can answer “Quits”: both are gone.")
        : _t("They have nothing on you. A bad miss against them gives them one — and so does a “yes” that costs you."))}`;
    const icon = n ? (mine ? "fa-check" : "fa-triangle-exclamation") : "fa-minus";
    const inner = `<i class="fas ${icon}"></i> ${who ? `<span class="tsl-ell">${esc(short ? _t("on {name}", { name: on }) : name)}</span>` : short ? (mine ? _t("on them") : _t("on you")) : name}`;
    const cls = `tsl-hold-chip tsl-hold-chip--${dir} ${short ? "tsl-hold-chip--short" : ""} ${n ? "on" : ""}`;
    if (!toggle) return `<span class="${cls}" aria-label="${esc(name)}" data-tooltip="${esc(tip)}">${inner}</span>`;
    // One at a time, so a String is on or off: the chip itself is the switch.
    return `<button type="button" class="${cls}" aria-pressed="${!!n}" aria-label="${esc(name)}"
      data-hold-toggle data-holder="${toggle.holderId}" data-target="${toggle.targetId}" data-on="${n ? 0 : 1}"
      data-tooltip="${esc(`${tip}<br><i>${n ? _t("Click: take it off by hand.") : _t("Click: mark it by hand.")}</i>`)}">${inner}</button>`;
  }

  /** What someone feels, as tags (× to let it go). `effects`: "mine" — what it gives and takes; "theirs" — what it opens for others. */
  _emotionTags(actor, { canClear = false, effects = null, compact = false } = {}) {
    const esc = foundry.utils.escapeHTML;
    const tags = TSLEmotions.of(actor).map(e => {
      const d = EMOTIONS[e.id];
      const by = game.actors.get(e.by)?.name;
      const eff = compact ? "" : effects === "mine" ? `↑ ${d.edgeShort} · ↓ ${d.flawShort}`
        : effects === "theirs" ? _t("{approach} — advantage", { approach: APPROACHES[d.opens]?.label ?? "" }) : "";
      const tip = `<b>${esc(d.label)}</b>${by ? ` (${_t("from {name}", { name: by })})` : ""} — ${TSLEmotions.describe(e.id)}`;
      return `<span class="tsl-emo" data-tooltip="${esc(tip)}"><img src="${d.img}" alt=""> ${esc(d.label)}${eff
        ? ` <small class="tsl-emo-eff">${esc(eff)}</small>` : ""}${canClear
        ? `<button type="button" class="tsl-emo-x" data-emo-clear="${actor.id}" data-emo="${e.id}" aria-label="${esc(_t("Let it go"))}" data-tooltip="${esc(game.user.isGM ? _t("Let it go: it's done (Inspiration), or just take it off") : _t("Done? The GM confirms — Inspiration"))}">×</button>` : ""}</span>`;
    }).join("");
    return tags + this._charmTag(actor);
  }

  /** An NPC under the system's Charmed, and whose charm it is: it counts in every talk with them. The GM's × takes it off. */
  _charmTag(actor) {
    if (SocialArchetypeManager.isPC(actor) || !TSLEmotions.charmed(actor)) return "";
    const esc = foundry.utils.escapeHTML;
    const who = TSLEmotions.charms(actor).map(c => game.actors.get(c.by)?.name).filter(Boolean).join(", ");
    const tip = who ? TSLEmotions.charmText(who) : _t("Whoever talks to them rolls with advantage, whatever the way.");
    const img = CONFIG.statusEffects?.find?.(s => s.id === "charmed")?.img;
    return `<span class="tsl-emo" data-tooltip="${esc(tip)}">${img ? `<img src="${img}" alt="">` : `<i class="fas fa-heart"></i>`} ${esc(TSLEmotions.openerLabel("charmed", actor))}${game.user.isGM
      ? `<button type="button" class="tsl-emo-x" data-charm-clear="${actor.id}" aria-label="${esc(_t("Take it off"))}" data-tooltip="${esc(_t("Take it off — they were harmed, or it has passed"))}">×</button>` : ""}</span>`;
  }

  /** What the speaker is doing: asking, intimidating, lying or reading — from the maneuver picked, or else the button pressed. */
  _modeNow() {
    const t = TECHNIQUES[this._tTech];
    return !t ? this._tMode : t.job === "read" ? "read" : t.anyWay ? "lie" : t.approach === "pressure" ? "press" : "ask";
  }

  /**
   * The roll — only when the GM calls for it. The talk itself is played at
   * the table; this asks what happened in it: what you're doing (the four
   * social checks of D&D: asking, intimidating, lying, reading them), how your
   * words came at them, plainly or all in, what you asked for, who saw it, what
   * you played on — and rolls with all of it. The Roll button, with the odds
   * and the math, stands at the bottom of the window, always in sight.
   */
  _askPanel(src, npc, ctx) {
    const esc = foundry.utils.escapeHTML;
    const known = SocialArchetypeManager.getKnown(npc);
    if (this._tTech && !TECHNIQUES[this._tTech]) this._tTech = null;
    const strings = TSLStringStore.countOn(src.id, npc.id);
    const tie = TSLBondStore.find(src.id, npc.id) ? TSLBondStore.getStrength(src.id, npc.id) : 0;
    const witnesses = this._witnessesNow();
    const cur = this._tTech ? TECHNIQUES[this._tTech] : null;
    const mode = this._modeNow();
    const ap = cur?.approach ?? this._tApproach ?? (mode === "press" ? "pressure" : null);
    // A lie isn't a way of coming at them: it's told in one.
    const lieWay = { pressure: _t("a threat you can't back up"), heart: _t("feelings you don't have"), reason: _t("proof that isn't, a promise you won't keep") };
    const lineOf = (t) => t.anyWay ? (lieWay[ap] ?? t.line) : t.line;
    const pct = (c) => `${Math.max(1, Math.min(99, Math.round(c.p * 100)))}%`;   // a 1 always misses, a 20 always hits
    // All in is never locked: what you hold over them, or what they long for, may have come from
    // anyone — the table knows, the module needn't (the user, 2026-11-13). When nothing of it is on
    // record the form says so, and what the record would add.
    const bareOf = (id) => id === "blackmail" && !known.fear && !strings
      ? _t("Nothing of theirs is on record yet. Say what you hold over them — a secret, a debt, something you learned from anyone: the GM decides if it bites. Their Fear, once the party knows it, adds +2.")
      : id === "seduce" && !known.desire && tie < 2
      ? _t("What they want isn't on record yet, and there's little between you: you go on charm alone. Their Desire, once the party knows it, adds +2.")
      : null;
    // A maneuver's two skills: the one that rolls in bold, a tick on the one that backs it.
    const skillsOf = (tech, pv) => tech.skills.map(k => k === pv.skill ? `<b>${esc(SKILL_LABELS[k] ?? k)}</b>`
      : `${esc(SKILL_LABELS[k] ?? k)}${pv.backed && k === pv.support ? ` <i class="fas fa-check" data-tooltip="${esc(_t("Trained — it backs the roll: +{n}", { n: TSLTalk.profBonus(this._actor) }))}"></i>` : ""}`).join(" + ");

    // What you're doing, now that the GM calls for a roll.
    const modeBtn = (id, icon, label, skill, what) => `<button type="button" class="tsl-mode-btn ${mode === id ? "on" : ""}" data-t-mode="${id}" aria-pressed="${mode === id}" data-tooltip="${esc(`<b>${label}</b> — ${what}`)}">
      <i class="fas ${icon}"></i><b>${label}</b><em>${esc(SKILL_LABELS[skill])}</em></button>`;
    const modes = `<div class="tsl-modes">
      ${modeBtn("ask", "fa-comments", _t("I persuade"), "per", _t("I ask for something: will they do it?"))}
      ${modeBtn("press", "fa-hand-fist", _t("I intimidate"), "itm", _t("a threat, a challenge, shame: will they give in?"))}
      ${modeBtn("lie", "fa-mask", _t("I lie"), "dec", _t("what I said isn't true: will they believe it?"))}
      ${modeBtn("read", "fa-eye", _t("I read them"), "ins", _t("what's behind their words: are they lying, what works on them, what do they fear?"))}
    </div>`;

    // How this person is KNOWN to take an approach — or, where that isn't known, how the party GUESSES
    // they would (its guess at their nature: a theory, pencilled). A wall doesn't stand while they carry
    // an emotion that opens this way: said right on the button.
    const rels = {
      key: `<i class="fas fa-arrow-up"></i> ${_t("works best on them — advantage")}`,
      wall: `<i class="fas fa-arrow-down"></i> ${_t("works worst on them — disadvantage")}`,
      plain: _t("a normal roll"),
      unknown: _t("how they'd take it — not known yet"),
    };
    const guessRels = {
      key: `<i class="fas fa-pencil"></i> ${_t("your guess: works best — advantage?")}`,
      wall: `<i class="fas fa-pencil"></i> ${_t("your guess: works worst — disadvantage?")}`,
      plain: `<i class="fas fa-pencil"></i> ${_t("your guess: a normal roll?")}`,
    };
    const relOf = (apId) => {
      const known = TSLTalk.knownRelation(npc, apId);
      const guess = known === "unknown" ? TSLTalk.guessRelation(npc, apId) : null;
      const said = guess ?? known;
      // Their emotion that this way plays on: advantage — against their wall, a normal roll (they cancel out).
      const opened = TSLEmotions.opening(this._actor, npc, apId);
      const down = said === "wall" ? opened : null;
      const open = !down && said !== "key" && said !== "wall" ? opened : null;
      const rel = down ? "plain" : open ? "key" : said;
      const html = down && guess ? `<i class="fas fa-pencil"></i> ${_t("your guess: works worst — but they're {emotion}: a normal roll?", { emotion: esc(TSLEmotions.openerLabel(down)) })}`
        : down ? `<i class="fas fa-equals"></i> ${_t("works worst on them — but they're {emotion}: a normal roll", { emotion: esc(TSLEmotions.openerLabel(down)) })}`
        : open ? `<i class="fas fa-arrow-up"></i> ${_t("they're {emotion} — advantage", { emotion: esc(TSLEmotions.openerLabel(open)) })}`
        : guess ? guessRels[guess] : rels[rel];
      return { rel, html, cls: `tsl-ap--${rel}${guess && !open ? " tsl-ap--guess" : ""}` };
    };

    // How your words came at them: the ways that fit what you're doing — and how this person is known to take each.
    const ways = { ask: ["heart", "reason"], press: ["pressure"], lie: APPROACH_ORDER }[mode] ?? null;
    let how = "";
    if (ways) {
      const lying = mode === "lie", pressing = mode === "press";
      const aps = ways.map(apId => {
        const a = APPROACHES[apId], r = relOf(apId);
        const tip = esc(lying ? `<b>${a.label}</b> — ${lieWay[apId]}.<br>${_t("What works on them counts for the way you tell it, too.")}` : `<b>${a.label}</b> — ${a.gist} ${a.examples}.<br>${a.cost}`);
        const inner = `<span class="tsl-ap-head"><i class="fas ${a.icon}"></i> ${esc(a.label)}</span>
          <span class="tsl-ap-ex">${esc(lying ? lieWay[apId] : a.short)}</span>
          <span class="tsl-ap-rel">${r.html}</span>`;
        // Intimidating has one way: nothing to pick, only how they're known to take it.
        return pressing ? `<div class="tsl-ap tsl-ap--only ${r.cls}" data-tooltip="${tip}">${inner}</div>`
          : `<button type="button" class="tsl-ap tsl-ap-btn ${r.cls} ${ap === apId ? "on" : ""}" data-t-ap="${apId}" aria-pressed="${ap === apId}" data-tooltip="${tip}">${inner}</button>`;
      }).join("");
      // Plainly, or all in: the two maneuvers of that approach.
      const mv = (t, tag) => {
        const bare = bareOf(t.id);
        return `<button type="button" class="tsl-tech-btn ${this._tTech === t.id ? "on" : ""}" data-tech="${t.id}" aria-pressed="${this._tTech === t.id}"
          data-tooltip="${esc(`<b>${t.label}</b> — ${t.line}.<br>${t.rule}${bare ? `<br><b>${bare}</b>` : ""}<br><i>${_t("The better of its two skills rolls; the other backs it (+{n}, your proficiency) if you're trained in it.", { n: TSLTalk.profBonus(this._actor) })}</i>`)}">
          <b>${esc(t.label)}</b><em>${tag}</em></button>`;
      };
      const allIn = lying ? null : TECHNIQUES[techniqueFor(ap, "gambit")];
      how = `${pressing ? "" : `<div class="tsl-q">${lying ? _t("How do you tell the lie?") : _t("What do you persuade them with?")}</div>`}
        <div class="tsl-aps" style="--n:${ways.length}">${aps}</div>
        ${allIn ? `<div class="tsl-q">${_t("Plainly — or all in?")}</div>
        <div class="tsl-seg tsl-mvq">${mv(TECHNIQUES[techniqueFor(ap, "ask")], _t("Plainly"))}${mv(allIn, _t("All in"))}</div>` : ""}`;
    }

    // Reading them: what do you want to find out? Every thing there is to know stands under the way that
    // reaches it — one click picks both (the user, 2026-12-28: «хай гравець сам обирає що саме»). The way
    // says who is good at it, how they'd take it, and what a miss costs. What the party knows is ticked off.
    if (mode === "read") {
      const way = (id) => {
        const t = TECHNIQUES[id], a = t.approach ? APPROACHES[t.approach] : null;
        const pv = TSLTalk.preview(src, npc, { technique: id });
        const r = a ? relOf(t.approach) : null;
        const on = this._tTech === id, open = TSLTalk.openQuestions(npc, id), ask = on ? this._askNow(npc) : null;
        const finds = t.asks.map(q => {
          const had = !open.includes(q);
          return `<button type="button" class="tsl-chip tsl-find ${ask === q ? "on" : ""}" data-tech="${id}" data-ask="${q}" aria-pressed="${ask === q}" ${had ? "disabled" : ""}
            data-tooltip="${esc(`<b>${READ_QUESTIONS[q].label}</b>${had ? `<br>${_t("The party knows.")}` : ""}`)}">${had ? `<i class="fas fa-check"></i> ` : ""}${esc(READ_QUESTIONS[q].short)}</button>`;
        }).join("");
        return `<div class="tsl-ap tsl-read-way ${r ? r.cls : ""} ${on ? "on" : ""}" data-tech="${id}" role="group" aria-label="${esc(t.label)}"
          data-tooltip="${esc(`<b>${t.label}</b> — ${t.line}.<br>${t.rule}`)}">
          <span class="tsl-ap-head"><i class="fas ${a?.icon ?? "fa-eye"}"></i> ${esc(t.label)}</span>
          <span class="tsl-ap-ex">${esc(t.line)}</span>
          <span class="tsl-chips">${finds}</span>
          <span class="tsl-mv-skills">${skillsOf(t, pv)}</span>
          ${r?.rel === "unknown" ? "" : `<span class="tsl-ap-rel">${r ? r.html : _t("safe — a miss costs nothing")}</span>`}</div>`;
      };
      how = `<div class="tsl-q">${_t("What do you want to find out?")}</div>
        <div class="tsl-aps tsl-reads">${READ_WAYS.map(way).join("")}</div>`;
    }

    let picked = "", foot = "";
    if (this._tTech) {
      const c = TSLTalk.chance(src, npc, { technique: this._tTech, approach: ap, size: this._tSize, lever: this._tLever, witnesses });
      const pv = c.pv, tech = TECHNIQUES[pv.technique];
      const gm = game.user.isGM;
      const heft = { small: _t("easier"), costly: _t("as it is"), against: _t("harder") };
      const sizes = !pv.sized ? "" : `<div class="tsl-q">${tech.anyWay ? _t("How big is the lie?") : pv.approach === "pressure" ? _t("What do you demand?") : _t("What are you asking for?")}</div>
        <div class="tsl-seg tsl-sizes">${ASK_ORDER.map(id => {
          const a = TSLTalk.sizeOf(tech.id, id);
          return `<button type="button" class="tsl-size ${pv.size === id ? "on" : ""}" data-size="${id}" aria-pressed="${pv.size === id}"
            data-tooltip="${esc(`${a.label} — ${a.hint}.`)}"><b>${esc(a.label)}</b><em>${heft[id]}</em></button>`;
        }).join("")}</div>`;
      // Who's watching: known only as far as the party has read how they take an audience.
      const aud = (known.audience ? ` <i class="tsl-wit-known">${tslAudienceText(SocialArchetypeManager.audienceOf(npc), { short: true })}</i>` : "")
        + (this._tWitnesses === null && pv.witnesses ? ` <i class="tsl-wit-known" data-tooltip="${esc(_t("The GM set this for the whole scene: a court, a feast, a crowd."))}">${_t("so the GM set the scene")}</i>` : "");
      const witness = !pv.sized ? "" : `<div class="tsl-q">${_t("Who's watching?")}</div>
        <div class="tsl-seg tsl-wit">
          <button type="button" class="tsl-wit-btn ${pv.witnesses ? "" : "on"}" data-wit="0" aria-pressed="${!pv.witnesses}"
            data-tooltip="${esc(_t("Just you and them. Nothing more rides on it."))}"><b>${_t("In private")}</b></button>
          <button type="button" class="tsl-wit-btn ${pv.witnesses ? "on" : ""}" data-wit="1" aria-pressed="${pv.witnesses}"
            data-tooltip="${esc(_t("Before witnesses — a court, a crowd, their own people. A no shames you: you're Ashamed. And with some people it goes easier before others, with some harder: you'll see it in the result — or read it first."))}"><b>${_t("Before witnesses")}</b>${aud}</button>
        </div>`;
      const levers = pv.job !== "ask" ? "" : ["desire", "fear"].filter(l => pv.leverOk[l]).map(l => {
        const what = l === "desire" ? _t("their Desire") : _t("their Fear");
        const tip = `${_t("Your words touched on {what} — “{answer}”: +{n}. Against their interests, it's a reason to listen, too.", { what, answer: TSLTalk.answerFor(npc, l), n: LEVER_BONUS })}`;
        return `<button type="button" class="tsl-chip tsl-lever ${pv.lever === l ? "on" : ""}" data-lever="${l}" aria-pressed="${pv.lever === l}" data-tooltip="${esc(tip)}">
          ${pv.lever === l ? `<i class="fas fa-check"></i> ` : ""}${l === "desire" ? _t("Their Desire") : _t("Their Fear")} +${LEVER_BONUS}</button>`;
      }).join("");
      const theirHold = pv.sized && TSLStringStore.countOn(npc.id, src.id) ? `<p class="tsl-note tsl-t-theirs"><i class="fas fa-triangle-exclamation"></i> ${_t("They have a String on you: they may spend it on this roll, once they see the dice.")}</p>` : "";
      const math = pv.parts.map(p => `<span class="tsl-math-part">${p.value >= 0 ? "+" : "−"}${Math.abs(p.value)} ${esc(p.label)}</span>`).join("");
      // What makes them easier or harder to move, beside the size: in words for everyone, in numbers for the GM.
      const ease = pv.dcMods.filter(m => ["guard", "wary", "silence"].includes(m.kind)).map(m =>
        `<span class="tsl-math-mode">${m.value < 0 ? _t("easier — {why}", { why: esc(m.label) }) : _t("harder — {why}", { why: esc(m.label) })}</span>`).join("");
      const dcMods = pv.dcMods.map(m => ` ${m.value >= 0 ? "+" : "−"}${Math.abs(m.value)} ${m.label}`).join("");
      const gmLine = !gm ? "" : `<span class="tsl-math-gm" data-tooltip="${esc(`${_t("Only you see this: the DC, and their chance.")}<br>${_t("10 + their proficiency + the better of WIS / INT = {base}", { base: pv.dcBase })}${dcMods}`)}"><span class="tsl-gm-tag">${_t("GM")}</span> <b>${_t("vs DC {dc}", { dc: pv.dc })}</b> · ${pct(c)}${c.guessed ? "?" : ""}</span>`;
      // Why the roll has advantage or disadvantage: their key or wall, an emotion on them — and what the speaker carries.
      const nature = (l) => c.guessed ? _t("your guess: {nature}", { nature: l }) : l;
      const mine = (l) => l === _t("the sheet") ? _t("your sheet") : _t("you're {emotion}", { emotion: l });
      const whyAdv = [c.rel === "key" ? nature(_t("works best on them")) : null, c.open || c.down ? _t("they're {emotion}", { emotion: TSLEmotions.openerLabel(c.open ?? c.down) }) : null,
        ...c.emo.adv.map(mine)].filter(Boolean);
      const whyDis = [c.rel === "wall" ? nature(pv.backed ? _t("works worst on them, and {skill} doesn't help here", { skill: SKILL_LABELS[pv.support] ?? pv.support }) : _t("works worst on them")) : c.down ? nature(_t("works worst on them")) : null,
        ...c.emo.dis.map(mine)].filter(Boolean);
      const rollMode = c.down && !c.emo.adv.length && !c.emo.dis.length ? nature(_t("a normal roll — works worst on them, but they're {emotion}", { emotion: TSLEmotions.openerLabel(c.down) }))
        : c.cancel ? _t("a normal roll — advantage ({adv}) and disadvantage ({dis}) cancel out", { adv: whyAdv.join(", "), dis: whyDis.join(", ") })
        : c.mode === "adv" ? _t("with advantage — {why}", { why: whyAdv.join(", ") })
        : c.mode === "dis" ? _t("with disadvantage — {why}", { why: whyDis.join(", ") }) : "";
      const out = (cls, icon, label, text) => `<div class="tsl-pick-out ${cls}"><i class="fas ${icon}"></i><span>${label ? `<b>${label}</b> ` : ""}${text}</span></div>`;
      // A Read: the answer picked, and what a strong hit adds. (Its own card already says what it rolls.)
      const [first, second] = tech.job === "read" ? TSLTalk.readFinds(npc, tech.id, "strong", this._tAsk).map(q => esc(READ_QUESTIONS[q].label)) : [];
      const learns = !first ? _t("nothing new this way: the party already knows what it shows. You still notice a sign of who they are.")
        : second ? _t("you learn “{what}” — on a strong hit, “{more}” too — and notice a sign of who they are.", { what: first, more: second })
        : _t("you learn “{what}” — and notice a sign of who they are.", { what: first });
      picked = `<div class="tsl-pick">
        ${tech.job === "read" ? out("tsl-pick-out--win", "fa-check", _t("If it works:"), learns) : `<div class="tsl-pick-title"><b>${esc(tech.label)}</b> — ${esc(lineOf(tech))}. <span class="tsl-pick-skills">${skillsOf(tech, pv)}</span></div>
        ${out("tsl-pick-out--win", "fa-check", _t("If it works:"), `${esc(tech.win)}.`)}`}
        ${out("tsl-pick-out--miss", "fa-xmark", _t("If not:"), `${esc(tech.miss)}.`)}
        ${pv.sized ? `<div class="tsl-help">${out("tsl-pick-out--stake", "fa-masks-theater", _t("Strings:"),
          tech.id === "deceive" ? _t("a lie wins none, however well it lands; a bad miss — they take one on you.")
          : tech.approach === "heart" ? _t("a strong hit — you take one on them; any miss — they take one on you: now they know how you feel.")
          : _t("a strong hit — you take one on them; a bad miss — they take one on you."))}</div>` : ""}
        ${bareOf(tech.id) ? out("tsl-pick-out--bare", "fa-circle-info", "", bareOf(tech.id)) : ""}
        ${pv.bareAsk ? out("tsl-pick-out--bare", "fa-circle-info", "", _t("Against their interests, and nothing on record to lean on — no Desire or Fear played on, no String on them, no deep bond that runs this way. Say what makes them listen: the GM decides whether it's worth a roll.")) : ""}
        ${sizes}
        ${witness}
        ${levers ? `<div class="tsl-q">${_t("Did your words touch on what you know about them?")}</div><div class="tsl-chips">${levers}</div>` : ""}
        ${theirHold}
        ${pv.blocked ? `<p class="tsl-note tsl-bad">${esc(pv.blocked)}</p>` : ""}
      </div>`;
      const held = !pv.strings ? "" : pv.sized
        ? `<button type="button" class="tsl-btn tsl-remind" data-remind data-tooltip="${esc(`${_t("You have something on them")}. ${_t("Spend your String instead of the roll: a small or costly ask — they agree; one against their interests — the GM says what it would take.")} ${_t("Or keep it: +{n} after a miss — you'll be asked.", { n: STRING_SPEND_BONUS })}`)}"><i class="fas fa-hand-holding-heart"></i> ${_t("Remind them — no roll")}</button>`
        : "";
      foot = `<footer class="tsl-foot">
        <div class="tsl-x-math"><span>d20</span>${math}${pv.die ? `<span class="tsl-math-part">+d${pv.die} ${_t("expertise die")}</span>` : ""}
          ${rollMode ? `<span class="tsl-math-mode">${rollMode}</span>` : ""}${ease}${gmLine}</div>
        <div class="tsl-foot-row">${held}
          <button type="button" class="tsl-btn tsl-btn--fill tsl-roll" data-t-roll ${pv.blocked ? "disabled" : ""}><i class="fas fa-dice-d20"></i> ${_t("Roll — {technique}", { technique: esc(tech.job === "read" && first ? `${tech.label}: ${READ_QUESTIONS[this._askNow(npc)].short}` : tech.label) })}</button></div>
      </footer>`;
    }

    return `<section class="tsl-sec tsl-x-speak">
      <p class="tsl-note tsl-help">${_t("<b>Talk in character</b> — the GM answers as {name}. Watch how they take what you say: that's how you read them. Roll only when the GM calls for it — usually once a conversation.", { name: esc(npc.name) })}</p>
      ${mode ? "" : `<div class="tsl-q">${_t("The GM says “roll”? What did you do?")}</div>`}
      ${modes}
      ${how}
      ${picked}
    </section>
    ${foot || this._resultHTML()}`;
  }

  /** The last roll, right where Roll was clicked — and what to do next. */
  _resultHTML() {
    const r = this._tResult;
    if (!r) return "";
    const esc = foundry.utils.escapeHTML;
    const tech = TECHNIQUES[r.technique];
    const hit = r.grade === "strong" || r.grade === "success";
    const bits = [];
    if (r.rel === "key") bits.push(_t("works best on them — advantage"));
    if (r.rel === "wall") bits.push(_t("works worst on them — disadvantage"));
    if (r.witnesses) bits.push(r.audience ? `${_t("before witnesses")} — ${tslAudienceText(r.audience)}` : _t("before witnesses"));
    const priced = r.grade === "success" && TSLTalk.hasPrice(r.technique);
    if (priced) bits.push(r.paid ? _t("you paid their price") : _t("you walked away from their price"));
    // A strong yes: their price stood — paid, with the String kept; or the String put on it.
    if (r.grade === "strong" && TSLTalk.hasPrice(r.technique)) bits.push(r.paid ? _t("you paid their price — and kept the String") : _t("no price to pay"));
    const told = tech?.job === "read" ? (r.questions ?? []) : [];
    if (told.length) bits.push(_t("learned: {what}", { what: told.map(q => READ_QUESTIONS[q]?.short).join(", ") }));
    if (tech?.job === "read" && hit) bits.push(_t("what you noticed about them — in the chat card"));
    const next = tech?.job === "read"
      ? (hit ? _t("The party knows more now — see “What the party knows” above.")
        : tech.missCost ? _t("It cost you — see the chat card. Keep talking: how they take what you say shows them too.")
        : _t("They noticed. Keep talking — how they take what you say shows them too."))
      : tech?.anyWay ? (hit ? _t("They believe it — for now. If it ever comes out, they hold a String on you.") : r.grade === "botch" ? _t("Caught. What it cost you — in the chat card.") : _t("They don't believe it. Play it out."))
      : hit ? (priced && !r.paid ? _t("You walked away from their price — they keep what you asked for.")
        : _t("They gave it. What it cost — in the chat card."))
      : _t("They refused; if it cost you anything, the chat card says so. Play it out, and ask again only with something new: another approach, their Desire or Fear, what the talk has left on them.");
    return `<footer class="tsl-foot tsl-result">
      <div class="tsl-result-top"><span class="tsl-result-total ${hit ? "tsl-good" : "tsl-bad"}">${r.total}</span>
        <span class="tsl-result-label"><b>${esc(`${tech ? `${tech.label}: ` : ""}${TSLTalk.gradeLabel(r.technique, r.grade)}`)}</b> <small>${[game.user.isGM ? `<span class="tsl-gm-tag">${_t("GM")}</span> ${_t("vs DC {dc}", { dc: r.dc })}` : "", ...bits.map(esc)].filter(Boolean).join(" · ")}</small></span>
        <button type="button" class="tsl-icon-btn" data-t-clear-result aria-label="${esc(_t("Dismiss"))}"><i class="fas fa-xmark"></i></button></div>
      <p class="tsl-note">${esc(next)}</p>
      ${r.theirHold ? `<p class="tsl-note tsl-t-theirs">${esc(_t("They had a String on you. If they spent it on this roll, the real result is on the card in the chat."))}</p>` : ""}
    </footer>`;
  }

  /**
   * An NPC's own Talk tab — the GM's screen for a live conversation: how to
   * play them (how they take each approach, their price, how they hit back),
   * what the talk left on them (marked here, no roll), their moves, the signs
   * to let show, the lies they believe. Folding cards: what's needed now is
   * open, the rest one click away.
   */
  _cheatSheet(npc) {
    const esc = foundry.utils.escapeHTML;
    const arch = SocialArchetypeManager.getArchetype(npc);
    const lies = TSLTalk.lies(npc);
    const notes = SocialArchetypeManager.getCharacterNotes(npc);
    // Each fact stands here once, with an eye beside it: lit — the party knows it; a click marks what came out
    // in the talk (no roll). A named nature's card is known as a whole — nothing to mark there.
    const known = SocialArchetypeManager.getKnown(npc);
    const named = SocialArchetypeManager.isRevealed(npc);
    const eye = (q) => {
      const carded = named && !PERSONAL_FACTS.includes(q);
      return `<button type="button" class="tsl-eye ${known[q] ? "on" : ""}" data-known="${q}" aria-pressed="${!!known[q]}" aria-label="${esc(READ_QUESTIONS[q].short)}" ${carded ? "disabled" : ""}
        data-tooltip="${esc(`${READ_QUESTIONS[q].label}<br>${known[q] ? _t("The party knows.") : _t("Hidden from the party.")}${carded ? "" : ` ${_t("Click to toggle.")}`}`)}"><i class="fas ${known[q] ? "fa-eye" : "fa-eye-slash"}"></i></button>`;
    };
    // What to act out: the dossier's five, each rolled one with how it shows from outside. Empty — what they
    // want, fear and won't do are their nature's (what a Read will show); the button under them fills the rest.
    const row = (q, label, std = "", more = "") => {
      const own = SocialArchetypeManager.ownFact(npc, q), tell = SocialArchetypeManager.tellOf(npc, q);
      if (!own && !std) return "";
      const side = [own ? "" : _t("from their nature"), more].filter(Boolean);
      return `<span>${esc(label)}${PERSONAL_FACTS.includes(q) ? ` ${eye(q)}` : ""}</span><span>${esc(own || std)}${side.length ? ` <i>(${side.join(" · ")})</i>` : ""}${tell ? `<small class="tsl-tell"><b>${_t("How to show it:")}</b> ${esc(_t(tell))}</small>` : ""}</span>`;
    };
    const plan = [
      row("mask", _t("Manner")),
      row("intent", _t("Agenda")),
      row("desire", _t("Desire"), arch?.craves, known.desire ? _t("+2 for whoever plays on it") : ""),
      row("fear", _t("Fear"), arch?.dreads, known.fear ? _t("+2 for whoever plays on it") : ""),
      row("line", _t("The Line"), arch?.never, _t("such an ask gets a “no”, with no roll")),
    ].join("");
    // How they take each approach — what to act out, so the table can read them. What they feel right now
    // counts here too: an emotion that opens a way gives advantage on it, or cancels the disadvantage.
    const takes = !arch ? "" : APPROACH_ORDER.map(id => {
      const a = APPROACHES[id];
      const rel = arch.key === id ? "key" : arch.wall === id ? "wall" : "plain";
      const now = rel === "key" ? null : TSLEmotions.opening(null, npc, id);
      const feeling = now ? { emotion: esc(TSLEmotions.openerLabel(now, npc)) } : null;
      const tag = rel === "key" ? _t("works best on them — advantage")
        : now ? (rel === "wall" ? _t("a normal roll — works worst on them, but they're {emotion}", feeling) : _t("advantage — they're {emotion}", feeling))
        : rel === "wall" ? _t("works worst on them — disadvantage") : _t("a normal roll");
      const text = rel === "key" ? esc(arch.keyText) : rel === "wall" ? esc(arch.wallText)
        : _t("Nothing special: they take it as anyone would.");
      return `<div class="tsl-take tsl-take--${rel}${now ? " tsl-take--open" : ""}">
        <span class="tsl-take-ap"><b><i class="fas ${a.icon}"></i> ${esc(a.label)}</b>${rel === "plain" ? "" : ` ${eye(rel)}`}<small>${tag}</small></span><span>${text}</span></div>`;
    }).join("");
    // What an emotion is, for the GM's tooltip: what it gives, takes and opens — and how it goes. One at a time.
    const about = (d, opens) => `<b>${d.label}</b><br>${_t("Gives:")} ${d.edgeText}.<br>${_t("Takes:")} ${d.flawText}.${opens ? `<br>${d.opensText}.` : ""}<br><b>${_t("To let it go:")}</b> ${d.clear}<br>${_t("Rarely — when the words truly land. It pushes out the one before.")}`;
    // What the talk did — marked as it happens: what the words left on them…
    const feels = TSLEmotions.of(npc);
    const feelRow = EMOTION_ORDER.map(id => {
      const d = EMOTIONS[id], on = feels.some(x => x.id === id);
      return `<button type="button" class="tsl-tile tsl-feel ${on ? "on" : ""}" data-gm-feel="${id}" aria-pressed="${on}"
        data-tooltip="${esc(about(d, true))}"><img src="${d.img}" alt=""><b>${esc(d.label)}</b></button>`;
    }).join("");
    // …and what their words left on the characters here.
    const pcs = this._scenePcs();
    const feelPcs = pcs.map(p => {
      const carried = TSLEmotions.of(p);
      return `<div class="tsl-feel-pc"><span>${esc(p.name)}</span><div>${EMOTION_ORDER.map(id => {
        const d = EMOTIONS[id], on = carried.some(x => x.id === id);
        return `<button type="button" class="tsl-feel tsl-feel--icon ${on ? "on" : ""}" data-gm-feel="${id}" data-on="${p.id}" aria-pressed="${on}" aria-label="${esc(d.label)}"
          data-tooltip="${esc(about(d, false))}"><img src="${d.img}" alt=""></button>`;
      }).join("")}</div></div>`;
    }).join("");
    const charm = this._charmTag(npc);
    const gm = `<span class="tsl-gm-tag">${_t("GM")}</span>`;
    return `
      ${this._personPanel(npc, { isGM: true })}
      ${this._fold("play", _t("Playing them"), `
        <p class="tsl-note tsl-play-do">${_t("Play this in the talk. The players have found something out? Click the {eye} beside it.", { eye: `<i class="fas fa-eye-slash"></i>` })}</p>
        ${plan ? `<div class="tsl-facts tsl-plan">${plan}</div>` : ""}
        ${this._dossierFill(npc)}
        ${arch ? `<div class="tsl-q">${_t("How they take the players' words")}</div>
        <div class="tsl-takes">${takes}</div>
        <div class="tsl-q">${_t("When it comes to a roll")}</div>
        <div class="tsl-facts">
          <span>${_t("Price of a “yes”")} ${eye("price")}</span><span>${esc(arch.price.text)}${arch.price.string ? ` <i>${_t("(a String on the asker)")}</i>` : ""}</span>
          <span>${_t("On a miss")}</span><span>${esc(arch.press)} <i>${_t("A bad miss leaves the character <b>{emotion}</b>; a missed Blackmail, Seduce or Provoke always does.", { emotion: esc(EMOTIONS[arch.hurts]?.label ?? _t("shaken")) })}</i></span>
          <span>${_t("Before witnesses")} ${eye("audience")}</span><span>${tslAudienceText(arch.audience ?? 0)} — ${esc(arch.audienceWhy ?? "")}</span>
        </div>` : ""}
        <p class="tsl-note tsl-help">${_t("Play them live, the way it's written here: that's how the players work them out. Call for a roll only when they're unwilling and it matters — usually one, for the ask. After a miss, whether they'll hear the same thing again is yours to say.")}</p>`,
        { open: true, extra: gm })}
      ${this._signsSection(npc)}
      ${this._fold("landed", _t("Emotions"), `
        <div class="tsl-row-label">${_t("The players' words really hit home? Mark what they feel:")}</div>
        <div class="tsl-tiles">${feelRow}</div>
        ${charm ? `<div class="tsl-state-tags">${charm}</div>` : ""}
        ${feelPcs ? `<div class="tsl-row-label">${_t("Their words hit one of the characters?")}</div><div class="tsl-feel-pcs">${feelPcs}</div>` : ""}
        <p class="tsl-note tsl-help">${_t("No roll: mark it as it happens, but rarely. An emotion gives advantage on one thing, disadvantage on another, and advantage to whoever plays on it — until what it wants is done, or a long rest. One at a time. Click again to take it back.")}</p>`,
        { open: true, extra: gm })}
      ${this._movesSection(npc)}
      ${lies.length ? this._fold("lies", _t("Lies they believe"), lies.map(l => `<div class="tsl-lie"><span><i class="fas fa-mask"></i> ${_t("{name} lied to them", { name: esc(game.actors.get(l.byId)?.name ?? _t("someone")) })}</span>
          <button type="button" class="tsl-btn tsl-btn--small" data-lie-out="${l.id}" data-tooltip="${esc(_t("The truth comes out: the liar loses their String on them, and they take one on the liar; strangers become Enemies. Anything else is your call."))}">${_t("Bring it out")}</button></div>`).join(""), { open: true, extra: gm }) : ""}`;
  }

  /**
   * The GM's screen: their three moves — the triad's at the roll (you're asked
   * after the dice), the nature's two used from here on a character they hold
   * a String on — and who they hold one on, who they've shut out.
   */
  _movesSection(npc) {
    const esc = foundry.utils.escapeHTML;
    const { triad, nature } = TSLAbilities.of(npc);
    if (!triad && !nature.length) return "";
    const holders = TSLStringStore.getList(npc.id).map(e => game.actors.get(e.targetActorId)).filter(Boolean);
    const when = (w) => esc(_t(ABILITY_WHEN[w] ?? ""));
    const card = (ab, use) => `<div class="tsl-abil">
        <div class="tsl-abil-head"><b>«${esc(ab.name)}»</b> <small>${use}</small></div>
        <div class="tsl-abil-text">${esc(TSLAbilities.gmText(npc, ab))}</div>${ab.id && ab.outcomes && holders.length ? `
        <div class="tsl-abil-use"><span class="tsl-row-label">${_t("Use it on:")}</span> ${holders.map(a => `<button type="button" class="tsl-btn tsl-btn--small" data-ab-use="${ab.id}" data-on="${a.id}">${esc(a.name)}</button>`).join("")}</div>` : ""}
      </div>`;
    const silenced = (SocialArchetypeManager.getActorData(npc).silence ?? []).map(id => game.actors.get(id)).filter(Boolean);
    return this._fold("moves", _t("Their moves"), `
      <p class="tsl-note">${holders.length ? _t("They have a String on {list}. You can spend it on one of these:", { list: holders.map(a => `<b>${esc(a.name)}</b>`).join(", ") }) : _t("They have no String on anyone yet. Once they do, you can spend it on one of these:")}</p>
      ${triad ? card(triad, `${when("roll")} — ${esc(_t("the module asks you by itself"))}`) : ""}
      ${nature.map(ab => card(ab, when(ab.when))).join("")}
      ${silenced.map(a => `<div class="tsl-lie"><span><i class="fas fa-volume-xmark"></i> ${_t("Shut out: {name}", { name: esc(a.name) })}</span>
        <button type="button" class="tsl-btn tsl-btn--small" data-silence-lift="${a.id}" data-tooltip="${esc(_t("They brought a truth: the silence lifts."))}">${_t("Lift")}</button></div>`).join("")}
      <p class="tsl-note tsl-help">${_t("Each costs their String on that character. They get one from a bad miss against them, from any miss with Heart, and from a “yes” that costs it: Pressure, Blackmail, a Seduce, a price that is a debt. One at a time.")} ${_t("When a roll would give them a second one, you're asked whether they use the one they have.")}</p>`,
      { open: holders.length > 0 || silenced.length > 0, extra: holders.length ? `<span class="tsl-count">${holders.length}</span>` : `<span class="tsl-gm-tag">${_t("GM")}</span>` });
  }

  // ── Codex ───────────────────────────────────────────────────────────────────

  /**
   * The rules, in the order a table needs them: the main idea and how a
   * conversation goes, the roll, the people, emotions, Strings, bonds — and
   * the GM's page. Each page opens with one plain sentence; the rest is short
   * steps and tables. "What goes with what — and why" is one table on the roll's
   * page and the reasons on the people's (rewritten for 3.26 — the user,
   * 2026-12-27: «я не розумію що таке ключ, що з чим поєднується і чому»).
   * The DC is on the GM's page alone.
   */
  _buildCodexTab({ isGM }) {
    const cats = [
      { id: "start",   label: _t("How to play"), icon: "fa-play" },
      { id: "roll",    label: _t("The roll"),    icon: "fa-dice-d20" },
      { id: "people",  label: _t("People"),      icon: "fa-user-secret" },
      { id: "emo",     label: _t("Emotions"),    icon: "fa-heart-crack" },
      { id: "strings", label: _t("Strings"),     icon: "fa-masks-theater" },
      { id: "bonds",   label: _t("Bonds"),       icon: "fa-link" },
      ...(isGM ? [{ id: "gm", label: _t("GM"), icon: "fa-crown" }] : []),
    ];
    if (!cats.some(c => c.id === this._codexCat)) this._codexCat = "start";
    const nav = cats.map(c => `<button type="button" class="tsl-cx-cat ${this._codexCat === c.id ? "on" : ""}" data-codex-cat="${c.id}">
      <i class="fas ${c.icon}"></i><span>${c.label}</span></button>`).join("");
    return `<div class="tsl-codex">
      <nav class="tsl-cx-nav" style="--n:${cats.length}">${nav}</nav>
      <div class="tsl-cx-page">${this._codexPage(this._codexCat)}</div>
    </div>`;
  }

  _codexPage(cat) {
    const esc = foundry.utils.escapeHTML;
    const sk = (t) => t.skills.map(k => esc(SKILL_LABELS[k] ?? k)).join(" + ");
    const lead = (html) => `<p class="tsl-cx-lead">${html}</p>`;
    const steps = (items) => `<ol class="tsl-cx-flow">${items.map(([title, text]) => `<li><b>${title}</b><span>${text}</span></li>`).join("")}</ol>`;
    const td = (c) => c && typeof c === "object" ? `<td${c.span ? ` colspan="${c.span}"` : ""}>${c.html}</td>` : `<td>${c}</td>`;
    const table = (head, rows, cls = "") => `<table class="tsl-cx-table ${cls}">${head ? `<tr>${head.map(x => `<th>${x}</th>`).join("")}</tr>` : ""}${
      rows.map(r => Array.isArray(r) ? `<tr>${r.map(td).join("")}</tr>` : `<tr class="${r.cls ?? ""}">${r.cells.map(td).join("")}</tr>`).join("")}</table>`;
    const where = (html) => `<p class="tsl-t-where tsl-cx-where"><i class="fas fa-hand-pointer"></i> ${html}</p>`;
    const li = (...items) => `<ul>${items.map(x => `<li>${x}</li>`).join("")}</ul>`;
    const more = (title, body) => `<details class="tsl-cx-more"><summary><b>${title}</b></summary>${body}</details>`;
    const apTag = (id) => { const a = APPROACHES[id]; return `<span class="tsl-cx-ap"><i class="fas ${a.icon}"></i> ${esc(a.label)}</span>`; };
    const names = (list) => list.map(x => esc(x.label)).join(", ");
    const T = TECHNIQUES;
    const nm = (id) => `<b>${esc(T[id].label)}</b>`;
    switch (cat) {
      case "roll": {
        const btn = (icon, label, skill, text) => `<div class="tsl-cx-btn"><b><i class="fas ${icon}"></i> ${label}</b><em>${esc(SKILL_LABELS[skill] ?? skill)}</em><span>${text}</span></div>`;
        // One table for the question "what goes with what, and why": a column an approach, everything that
        // belongs to it below — built from the data, so it can't say anything the rules don't do.
        const each = (fn) => APPROACH_ORDER.map(fn);
        const label = (html) => ({ cls: "tsl-cx-mx-label", cells: [{ span: 3, html }] });
        const man = (id) => id ? `${nm(id)}<small>${sk(T[id])}</small>` : "—";
        const bonds = (id) => names(BOND_TYPES.filter(t => t.school === APPROACHES[id].school));
        const matrix = table(each(apTag), [
          each(id => esc(APPROACHES[id].short)),
          label(_t("<b>You ask plainly</b> — the better of the two skills rolls")),
          each(id => man(techniqueFor(id, "ask"))),
          label(_t("<b>You go all in</b> — there's no price, but a “yes” gives them a String on you, and a miss leaves you with an emotion. +2 if the party knows their Fear (Blackmail) or their Desire (Seduce)")),
          each(id => man(techniqueFor(id, "gambit"))),
          label(_t("<b>You read them this way</b>")),
          each(id => man(techniqueFor(id, "read"))),
          label(_t("<b>Works best on</b> — advantage")),
          each(id => names(SOCIAL_ARCHETYPES.filter(a => a.key === id))),
          label(_t("<b>Works worst on</b> — disadvantage, and your second skill doesn't help")),
          each(id => names(SOCIAL_ARCHETYPES.filter(a => a.wall === id))),
          label(_t("<b>Their emotion helps</b> — advantage")),
          each(id => EMOTION_ORDER.filter(e => EMOTIONS[e].opens === id).map(e => `<b>${esc(EMOTIONS[e].label)}</b> — ${esc(EMOTIONS[e].opensWhy)}`).join("<br>")),
          label(_t("<b>Your bond helps</b> — +1 for each ●")),
          each(bonds),
          label(_t("<b>What it costs you</b>")),
          each(id => esc(APPROACHES[id].cost)),
        ], "tsl-cx-mx");
        const size = { small: _t("easier"), costly: _t("as it is"), against: _t("harder") };
        return `
        ${lead(_t("The GM says “roll”: press what you did and pick how your words came at them. The module counts the rest."))}
        <div class="tsl-cx-btns">
          ${btn("fa-comments", _t("I persuade"), "per", _t("You asked for something — through Heart or through Reason."))}
          ${btn("fa-hand-fist", _t("I intimidate"), "itm", _t("A threat, a challenge, shame — always Pressure."))}
          ${btn("fa-mask", _t("I lie"), "dec", _t("It isn't true. You can lie in any of the three ways."))}
          ${btn("fa-eye", _t("I read them"), "ins", _t("You want to understand them: four ways, on the People page."))}
        </div>
        <h3>${_t("What goes with what — and why")}</h3>
        <p>${_t("A column is one approach, and everything that belongs to it.")}</p>
        ${matrix}
        <p class="tsl-cx-small">${_t("Why these natures: the People page has a reason for each. A lie takes the approach you tell it in — a threat you can't back up (Pressure), feelings you don't have (Heart), proof that isn't (Reason).")}</p>
        <h3>${_t("What a roll is made of")}</h3>
        ${table(null, [
          [`<b>${_t("You choose")}</b>`, _t("what you're doing, the approach, plainly or all in, how much you ask for, who's watching — and whether your words touched on their Desire or Fear, if the party knows it (+2).")],
          [`<b>${_t("The module counts")}</b>`, _t("the better of the maneuver's two skills, and your proficiency if you're trained in the other; your archetype, +1 a dot in that approach (−1 if all your dots are elsewhere); your bond with them, +1 a ●; and whatever else is on your sheet.")],
          [`<b>${_t("Advantage or disadvantage")}</b>`, _t("their nature, their emotion, your own emotion — or your sheet, as in any roll.")],
        ], "tsl-cx-defs")}
        <p>${_t("Why two skills? One is what you're doing, the other is what backs it up: Athletics — your strength, Performance — how well you act it, History — facts, Investigation — what you've dug up, Insight — what you see in them.")}</p>
        <p>${_t("Numbers add up. Advantage doesn't: two reasons for it are still one advantage — and advantage with disadvantage makes a normal roll, as always in D&D.")}</p>
        <p class="tsl-cx-small">${_t("How hard they are to move, only the GM knows. You see what makes it easier or harder.")}</p>
        <h3>${_t("How much do you ask for?")}</h3>
        ${table(null, ASK_ORDER.map(id => [`<b>${esc(ASK_SIZES[id].label)}</b>`, `<b>${size[id]}</b>`, esc(ASK_SIZES[id].hint)]), "tsl-cx-sizes")}
        <p class="tsl-cx-small">${_t("Nothing is locked: the GM decides whether it's worth a roll.")}</p>
        <h3>${_t("Who's watching?")}</h3>
        <p>${_t("In private, nothing more rides on it. Before witnesses a no shames you — you're Ashamed — and with some people it goes easier (+2), with most harder (−2). You'll see it in the result.")}</p>
        <h3>${_t("What they say")}</h3>
        ${table([_t("Result"), _t("When"), _t("What happens")], [
          { cls: "tsl-cx-r--strong", cells: [`<b>${_t("Strong hit")}</b>`, _t("5 more than needed, or a 20"), _t("Yes — and you take a String on them. An Appeal or an Argument still has a price: pay it, or let that String pay.")] },
          { cls: "tsl-cx-r--hit", cells: [`<b>${_t("Hit")}</b>`, _t("enough"), _t("Yes. To an Appeal or an Argument — “yes, but”: they name their price. Pay it, or walk away.")] },
          { cls: "tsl-cx-r--miss", cells: [`<b>${_t("Miss")}</b>`, _t("not enough"), _t("No. With Heart, they also take a String on you; after an all-in you're left with an emotion.")] },
          { cls: "tsl-cx-r--botch", cells: [`<b>${_t("Bad miss")}</b>`, _t("5 less than needed, or a 1"), _t("No — and you're left with an emotion, and they take a String on you.")] },
        ], "tsl-cx-res")}
        <p>${_t("Why a price? They didn't want to give it, and words alone don't change that — so a “yes” makes you decide whether it's worth it. A threat has no price, but they take a String on you.")}</p>
        <p class="tsl-cx-small">${_t("After a miss you can spend your String on them for +{n}: the module asks when that would change the answer. A lie and a read never win a String. What a missed read costs is on the “People” page.", { n: STRING_SPEND_BONUS })}</p>
        ${more(_t("All ten maneuvers"), table([_t("Maneuver"), _t("If it works"), _t("If not")], TECHNIQUE_ORDER.map(id => [`${nm(id)}<small>${sk(T[id])}</small>`, esc(T[id].win), esc(T[id].miss)]), "tsl-cx-moves"))}
        ${where(_t("<b>Where:</b> the Chronicle → Talk. Target the one you talk to — hover their token and press <b>T</b> — and the four buttons are under their name."))}`;
      }

      case "people": {
        const card = (x) => `<details class="tsl-cx-more"><summary><b>${esc(x.label)}</b> <span>${esc(x.description)}</span></summary>
          <p><span class="tsl-cx-k"><i class="fas fa-arrow-up"></i> ${esc(APPROACHES[x.key].label)}</span> ${esc(x.keyText)}</p>
          <p><span class="tsl-cx-w"><i class="fas fa-arrow-down"></i> ${esc(APPROACHES[x.wall].label)}</span> ${esc(x.wallText)}</p>
          <p><b>${_t("Price")}</b> ${esc(x.price.text)}${x.price.string ? ` <i>${_t("(a String on you)")}</i>` : ""}</p>
          <p><b>${_t("If you miss")}</b> ${esc(x.press)} <i>${_t("A bad miss leaves you {emotion}.", { emotion: esc(EMOTIONS[x.hurts]?.label ?? "") })}</i></p>
          <p><b>${_t("Before witnesses")}</b> ${tslAudienceText(x.audience ?? 0)} — ${esc(x.audienceWhy ?? "")}.</p>
          <p class="tsl-cx-small">${esc(x.psych)}</p>
        </details>`;
        const cost = { emotion: _t("you're left with an emotion"), string: _t("a String on you"), wary: _t("they're on their guard: your next roll against them is harder") };
        return `
        ${lead(_t("Everyone the GM plays has a hidden <b>nature</b>. It decides which words work on them, what they want for a “yes”, and what a miss costs you."))}
        <h3>${_t("How to work them out")}</h3>
        ${steps([
          [_t("Watch how the GM plays them"), _t("They warmed to praise? Went cold at a threat? That's your answer.")],
          [_t("Look at the dice"), _t("If your approach works best or worst on them, the roll shows it — and the party remembers.")],
          [_t("Read them with a roll"), _t("One of the four ways below. Each read that hits also notices a <b>sign</b> of who they are.")],
          [_t("Make a guess"), _t("Talk keeps the signs. Pick the nature they point to, and the buttons show what would work if you're right. The dice follow the truth — and the card says when they don't fit your guess.")],
        ])}
        <p>${_t("Once the party knows what works best on them and what works worst, their nature is named and its card opens. What they themselves want and fear still has to come out in play.")}</p>
        <h3>${_t("Four ways to read someone")}</h3>
        <p>${_t("You pick what you want to find out, and roll. A hit tells you that; a strong hit, one more thing from the same line.")}</p>
        ${table([_t("You…"), _t("What you can find out"), _t("If you miss")], READ_WAYS.map(id => {
          const t = TECHNIQUES[id];
          return [`${nm(id)}${t.approach ? ` ${apTag(t.approach)}` : ""}<small>${esc(t.line)}</small>`, t.asks.map(q => esc(READ_QUESTIONS[q].label)).join("<br>"), cost[t.missCost] ?? _t("nothing: watching is safe")];
        }), "tsl-cx-reads")}
        <p class="tsl-cx-small">${_t("Whether they're telling the truth, the GM says on the card. Every answer comes with what you see of it — even about someone the GM wrote nothing about.")}</p>
        <h3>${_t("Nine natures: what works on them, and why")}</h3>
        ${table([_t("Nature"), _t("Works best"), _t("Works worst"), _t("Why")], Object.values(SOCIAL_TRIADS).flatMap(t => [
          { cls: "tsl-cx-triad-row", cells: [{ span: 4, html: `<b>${esc(t.label)}</b> — ${esc(t.gist)}` }] },
          ...SOCIAL_ARCHETYPES.filter(x => x.triad === t.id).map(x => [`<b>${esc(x.label)}</b>`, apTag(x.key), apTag(x.wall), esc(x.why)]),
        ]), "tsl-cx-nat")}
        <p class="tsl-cx-small">${_t("Heart works best on more people than anything else — and costs the most when it misses. A nature the GM didn't choose falls to them by itself.")}</p>
        ${more(_t("The whole card of each"), SOCIAL_ARCHETYPES.map(card).join(""))}
        ${where(_t("<b>Where:</b> Talk, under the name of whoever you face: what the party knows of them, the signs, and your guess."))}`;
      }

      case "emo": return `
        ${lead(_t("An emotion takes over a character for a while: it <b>gives</b> one thing, <b>takes</b> another, and stays until they <b>do what it wants</b>. It comes rarely, and one at a time."))}
        ${table([_t("Emotion"), _t("Gives"), _t("Takes"), _t("To let it go")], EMOTION_ORDER.map(id => {
          const d = EMOTIONS[id];
          const power = d.power ? `<small>${_t("Once per short rest:")} <b>${esc(d.power.label)}</b> — ${esc(d.power.text)}</small>` : "";
          return [`<span class="tsl-cx-emo"><img src="${d.img}" alt=""> ${esc(d.label)}</span>`, esc(d.edgeText) + power, esc(d.flawText), esc(d.clear)];
        }), "tsl-cx-emos")}
        <h3>${_t("When it comes")}</h3>
        ${li(_t("<b>A bad miss</b> — which emotion it is depends on whom you're talking to. After an all-in or a Provoke, any miss."),
             _t("<b>A no before witnesses</b> — you're Ashamed."),
             _t("<b>You pressed a yes out of someone close</b> — you're Guilty."),
             _t("<b>An NPC uses their String on you</b> — and you refuse them."),
             _t("<b>The words truly hit home</b> — the GM marks it, on anyone, with no roll."))}
        <h3>${_t("What it does")}</h3>
        ${li(_t("What it gives and takes is on the sheet by itself, in a talk and in a fight."),
             _t("Others can play on it: the right approach against them rolls with advantage — {list}.", { list: APPROACH_ORDER.map(ap => `${esc(APPROACHES[ap].label)}: ${names(EMOTION_ORDER.filter(e => EMOTIONS[e].opens === ap).map(e => EMOTIONS[e]))}`).join("; ") }),
             _t("A new emotion pushes out the one before."))}
        <h3>${_t("How it goes")}</h3>
        ${li(_t("<b>Do what it wants</b> — the last column of the table. The GM agrees — it goes, and you take <b>Inspiration</b>."),
             _t("<b>Or sleep on it:</b> a long rest calms it, with no reward."))}
        <p class="tsl-cx-small">${_t("Frightened is the system's own condition, the same one. The system's Charmed counts in a talk, too: whoever charmed them rolls with advantage, whatever the approach. Blackmail leaves them Frightened, a Seduce — Charmed, until you or a friend harms them.")}</p>
        ${where(_t("<b>Where:</b> the first tab of the Chronicle, and a status on the token. The GM puts one on anyone and takes it off; a player puts one on their own character, and asks the GM to let it go."))}`;

      case "strings": {
        const against = (t) => names(SOCIAL_ARCHETYPES.filter(a => a.triad === t));
        return `
        ${lead(_t("A <b>String</b> is something you have on someone: a debt, a secret, a weakness you saw. There's never more than one each way."))}
        <h3>${_t("Where it comes from")}</h3>
        ${table(null, [
          { cls: "tsl-cx-r--strong", cells: [`<b>${_t("Yours on them")}</b>`, _t("a strong hit, when you ask or go all in; or from the talk, when the GM says so: a confession, a favour owed")] },
          { cls: "tsl-cx-r--botch", cells: [`<b>${_t("Theirs on you")}</b>`, _t("a bad miss; any miss with Heart (Appeal, Seduce, Confide); a “yes” you got by Pressure or a Seduce; a price that is a debt")] },
        ], "tsl-cx-res")}
        <h3>${_t("What yours can do")}</h3>
        ${table(null, [
          [`<b>${_t("Remind them")}</b>`, _t("instead of a roll: they agree. Against their interests, the GM says what it would take")],
          [`<b>+${STRING_SPEND_BONUS}</b>`, _t("after a miss against them")],
          [`<b>${_t("Invest")}</b>`, _t("+1 ● in your bond; a hostile one eases by 1 ●")],
          [`<b>${_t("In a fight")}</b>`, _t("+5 to your next attack, check or save against them — or +5 AC until your next turn")],
          [`<b>${_t("Quits")}</b>`, _t("when they use theirs on you: both are gone, and nothing happens")],
        ], "tsl-cx-defs")}
        <h3>${_t("What theirs can do to you")}</h3>
        ${li(_t("<b>At your roll</b>, after the dice — {strike}: −5; {feel}: you're left with an emotion; {terms}: you pay their price.", { strike: against("power"), feel: against("attention"), terms: against("order") }),
             _t("<b>In the talk or later</b> — one of the two moves of their nature. A card asks you: give in, and take Inspiration, or refuse and pay for it."),
             _t("<b>In a fight</b> — the same +5 as yours."))}
        <p class="tsl-cx-small">${_t("They never have two on you: when a roll would give them a second, the GM is asked whether they use the one they have.")}</p>
        ${where(_t("<b>Where:</b> Talk shows both Strings under the name of whoever you face; the Profile says what to do with yours; Bonds shows them all."))}`;
      }

      case "bonds": return `
        ${lead(_t("A bond is <b>who you are to each other</b>, and <b>how deep it runs</b>: ●, ●● or ●●●. You both see the same one. A roll never changes it."))}
        <h3>${_t("How it changes")}</h3>
        ${li(_t("<b>Who you are to each other</b>, the GM sets — or you do, when you invest a String in someone new."),
             _t("<b>How deep</b> — +1 ● for each String you invest. A Rival or an Enemy: −1 ●, a step to peace."))}
        <h3>${_t("What it gives")}</h3>
        ${table(null, [
          [`<b>${_t("In a talk with them")}</b>`, _t("+1 a ● on its approach — Heart for those close to you, Pressure for rivals and enemies, Reason for allies and oaths — and on one skill; −1 a ● on another: you can't frighten a lover, or fool your teacher")],
          [`<b>${_t("How they take you")}</b>`, _t("someone close has their guard down: they're easier to move. An Enemy is wary: harder")],
          [`<b>${_t("The price of closeness")}</b>`, _t("press someone close, or have them act against themselves, and you're Guilty")],
          [`<b>${_t("Close by")}</b>`, _t("within {reach} ft of each other, in a fight or not, a bonus on both sheets — by itself; and a status on both tokens", { reach: TSLBondAuras.reach() })],
          [`<b>●● · ●●●</b>`, _t("an ability, then a signature — each once per long rest: Bonds → open their line")],
        ], "tsl-cx-defs")}
        ${table([_t("Bond"), _t("In a talk, per ●"), _t("Close by"), "●● · ●●●"], BOND_TYPES.filter(t => t.id !== "stranger").map(t => {
          const tap = APPROACHES[SocialArchetypeManager.bondApproach(t.id)];
          const per = [tap ? `+&nbsp;${esc(tap.label)}` : "", t.edge ? `+&nbsp;${esc(SKILL_LABELS[t.edge])}` : "", t.cost ? `−&nbsp;${esc(SKILL_LABELS[t.cost])}` : "", t.hostile ? esc(_t("− the rest")) : ""].filter(Boolean).join("<br>");
          const short = (tally) => esc(TSLBondAuras.short(tally));
          // Its own thing grows +1 a ●; a second one joins at ●●; what it costs is always there.
          const aura = !t.aura?.per ? "" : `<b>${short({ [t.aura.per]: 1 })}</b> ${esc(_t("a ●"))}`
            + (t.aura.plus ? `<small>${esc(_t("from ●●:"))} ${short(t.aura.plus)}</small>` : "")
            + (t.aura.minus ? `<small>${esc(_t("always:"))} ${short(t.aura.minus)}</small>` : "");
          const ab = SocialArchetypeManager.getBondAbility(t.id)?.label ?? "", sig = SocialArchetypeManager.getBondSignature(t.id)?.label ?? "";
          return [`${TSLBondNear.icon(t)} <b>${esc(t.label)}</b>`, per, aura, `${esc(ab)}<small>${esc(sig)}</small>`];
        }), "tsl-cx-bonds")}
        <p class="tsl-cx-small">${_t("Several bonds close by add up to ±3 at most on one thing.")}</p>
        ${more(_t("●● and ●●● — what each does"), table(null, BOND_TYPES.filter(t => t.id !== "stranger").map(t => {
          const ab = SocialArchetypeManager.getBondAbility(t.id), sig = SocialArchetypeManager.getBondSignature(t.id);
          return [`<b>${esc(t.label)}</b>`, `●● <b>${esc(ab?.label ?? "")}</b> — ${esc(ab?.text ?? "")}<br>●●● <b>${esc(sig?.label ?? "")}</b> — ${esc(sig?.text ?? "")}`];
        }), "tsl-cx-adds"))}
        ${where(_t("<b>Where:</b> the Bonds tab, a line for each; a click opens what it gives. On the map — a status on both tokens while you're close, among the system's own statuses."))}`;

      case "gm": return `
        ${lead(_t("You play the people; the module remembers them and counts the few rolls."))}
        <h3>${_t("The DC — only you see it")}</h3>
        ${table(null, [
          [`<b>10 + …</b>`, _t("their proficiency + the better of WIS and INT")],
          [`<b>−4 · 0 · +4</b>`, _t("a small ask · a costly one · against their interests; a lie is sized the same way")],
          [`<b>${_t("−1 · +1 a ●")}</b>`, _t("their bond toward the one who asks: someone close · an Enemy")],
          [`<b>+${WARY_DC}</b>`, _t("they're on their guard: that one's last Question missed")],
          [`<b>+4</b>`, _t("the Hermit's Silence, until it lifts")],
          [`<b>±2</b>`, _t("before witnesses, after the dice: +2 or −2 to the roll, by their nature")],
        ], "tsl-cx-adds")}
        <p class="tsl-cx-small">${_t("It's under their name in Talk, on the roll form with the chance of a hit, and on the card in the chat — marked GM. Players see neither: only what makes it easier or harder. A dial for the whole table is in the module settings.")}</p>
        <h3>${_t("Running a conversation")}</h3>
        ${li(_t("<b>Play how they take it.</b> Their Talk tab says what works on them and how it looks — that's how the table works them out."),
             _t("<b>Mark what the players find out</b> — with the eye beside each fact — and an emotion the words have left. No roll."),
             _t("<b>Show a hint</b> — on the same tab, pick what the players are trying to find out: there's a line for it. The party's guess is there, too."),
             _t("<b>Call for a roll rarely</b> — when they're unwilling and it matters: usually once; three at most."),
             _t("<b>Hold them to their words.</b> A plea that's really a threat is a Demand: say so before the roll."),
             _t("<b>Size the ask</b> by what it costs them, not by how tough they are."),
             _t("<b>After a no</b>, whether they'll hear it again is yours to say. An ask that crosses their Line gets a “no”, with no roll."),
             _t("<b>Give a String</b> when an NPC opens up to someone: in that character's Bonds, click “on them” in the NPC's line."),
             _t("<b>Use their Strings.</b> An NPC who has a String on a character can spend it on a move: their Talk tab, “Their moves”. Do it when it hurts most."))}
        <h3>${_t("Where to do what")}</h3>
        ${table(null, [
          [`<b>${_t("The NPC's Talk tab")}</b>`, _t("how to play them: what works on them, their price, what a miss brings; hints for the players; emotions; their moves; the lies they believe")],
          [`<b>${_t("The NPC's Profile")}</b>`, _t("their nature, and the dossier: how they carry themselves, what they're after, what they want, fear and will never do. The dice fill it at random; a field left empty, their nature answers for")],
          [`<b>${_t("Bonds")}</b>`, _t("who they are to each other, how deep, the Strings both ways — for anyone")],
          [`<b>${_t("The Social Scene")}</b>`, _t("everyone here on one board; its header makes the whole scene public")],
        ], "tsl-cx-defs")}
        <h3>${_t("Content")}</h3>
        <p>${_t("Some maneuvers model real manipulation — blackmail, threats, guilt, seduction, lies. Agree on limits with your table before you play them, and keep them on NPCs unless everyone wants otherwise.")}</p>`;

      default: {
        const said = { pressure: _t("“Open up, or answer to the Duke.”"), heart: _t("“Your people trust no one but you.”"), reason: _t("“Let us in, and the siege is over by morning.”") };
        return `
        <p class="tsl-cx-motto">${_t("Every word is a move. Every favour is a debt. And someone is always watching.")}</p>
        ${lead(_t("You want something from someone who doesn't want to give it. <b>Talk to them as your character</b> — the GM answers for them. You roll only when the GM says so: usually once a conversation."))}
        <h3>${_t("The main idea: the same words work differently on different people")}</h3>
        <p>${_t("Whatever you say, it comes at people in one of three ways — the <b>approaches</b>:")}</p>
        ${table(null, APPROACH_ORDER.map(id => [`<b>${apTag(id)}</b>`, esc(APPROACHES[id].short), `<i>${said[id]}</i>`]), "tsl-cx-adds")}
        <p>${_t("On every person one of the three <b>works best</b>: you roll with advantage. One <b>works worst</b>: with disadvantage. The third is a normal roll. Which is which depends on who they are inside — their hidden <b>nature</b>.")}</p>
        <p>${_t("A Tyrant, say, lives on admiration, so praise — Heart — works best on them. And they meet force with force, so a threat — Pressure — works worst. That's the whole game: work out what moves this person, and ask that way.")}</p>
        <h3>${_t("How a conversation goes")}</h3>
        ${steps([
          [_t("Talk to them"), _t("The GM answers as them, and shows how your words land: they warm up, or go cold.")],
          [_t("Work them out"), _t("From the talk itself — or with a roll, I read them. What the party learns, Talk keeps.")],
          [_t("Ask, and roll"), _t("When the GM says “roll”, press what you did — I persuade, I intimidate or I lie — and pick the approach.")],
          [_t("Take the answer"), _t("“Yes”, “yes, but” — with a price — or “no”.")],
          [_t("It stays"), _t("Strings, emotions and bonds go on into the next scene, and into a fight.")],
        ])}
        <h3>${_t("An example")}</h3>
        ${table([_t("At the table"), _t("In the module")], [
          [_t("Lyra: “Open the gate, or answer to the Duke!” Captain Roell goes cold: “Threaten someone else.”"), _t("That was Pressure, and it doesn't work on him. No roll — but the party has seen it.")],
          [_t("Lyra: “Your people look to you, not to the Duke. Be who they think you are.” Roell straightens up."), _t("That's Heart: praise. This works — he's a Tyrant.")],
          [_t("“So, will you open it?” The GM: “Roll.”"), _t("Talk → I persuade → Heart → Appeal → Roll. Heart works best on him: advantage.")],
          [_t("“Yes. But ask it on your knee, before my people.” Lyra kneels. The gate opens."), _t("A hit: “yes, but”. That's his price — pay it, or walk away.")],
        ], "tsl-cx-play")}
        <h3>${_t("On screen")}</h3>
        ${table(null, [
          [`<b>${_t("The Chronicle")}</b>`, _t("right-click your token → {icon}: Profile (who you are, what you feel, the people here), Bonds, Talk (the roll) and this Codex", { icon: `<i class="fas fa-address-book"></i>` })],
          [`<b>${_t("On the token")}</b>`, _t("emotions, and the bonds with those close by — as statuses, among the system's own")],
          [`<b>${_t("The Social Scene")}</b>`, _t("the Social button on the VTools bar: everyone here and what ties them, on one board")],
        ], "tsl-cx-defs")}
        <h3>${_t("Words you'll see")}</h3>
        <dl class="tsl-cx-terms">${[
          [_t("Approach"), _t("How your words come at someone: Pressure, Heart or Reason.")],
          [_t("Nature"), _t("Who they are inside: what works best on them and what works worst, their price, what a miss with them costs. Hidden, until you work it out.")],
          [_t("Maneuver"), _t("What you're doing: one of ten. Each rolls the better of its two D&D skills.")],
          [_t("Price"), _t("What they want for a “yes” when you persuade them: a favour, a truth, a bent knee. Pay it — or walk away with nothing.")],
          [_t("String"), _t("Something you have on someone: a debt, a secret, a weakness.")],
          [_t("Bond"), _t("Who you are to each other, and how deep it runs: ●, ●● or ●●●.")],
          [_t("Emotion"), _t("What words have left on someone: it gives one thing, takes another, and wants something done.")],
          [_t("Archetype"), _t("How your character comes at people: 4 dots over Pressure, Heart and Reason. Each is +1 on that approach, and on two social skills on your sheet.")],
        ].map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join("")}</dl>`;
      }
    }
  }

  // ── Listeners ───────────────────────────────────────────────────────────────

  activateListeners(html) {
    super.activateListeners(html);
    this._bindListeners(html instanceof HTMLElement ? html : html[0]);
  }

  _bindListeners(el) {
    if (!el) return;
    // A refresh held back while typing runs once the field is left.
    el.addEventListener("focusout", () => { if (this._stale) { this._stale = false; setTimeout(() => this._refresh(), 0); } });
    const on = (sel, ev, fn) => el.querySelectorAll(sel).forEach(n => n.addEventListener(ev, (e) => fn(e, n)));
    const canEdit = game.user.isGM || this._actor.isOwner;

    on("[data-tab]", "click", (_e, n) => { this._tab = n.dataset.tab; this._show(""); });
    // A folding part keeps its state while the window lives (no re-render for it).
    on("[data-fold]", "toggle", (_e, n) => { this._folds.set(n.dataset.fold, n.open); });
    on("[data-codex-cat]", "click", (_e, n) => { this._codexCat = n.dataset.codexCat; this._show(""); });
    const flip = (n, id, opened, shut) => {
      const open = n.getAttribute("aria-expanded") === "true" || !!n.closest(".open");
      (open ? opened : shut).delete(id); (open ? shut : opened).add(id);
      this.render(false);
    };
    on("[data-bond-toggle]", "click", (_e, n) => flip(n, n.dataset.bondToggle, this._expandedBonds, this._shutBonds));
    on("[data-person]", "click", (_e, n) => flip(n, n.dataset.person, this._openPeople, this._shutPeople));
    on("[data-people-all]", "click", () => { this._peopleAll = !this._peopleAll; this.render(false); });
    on("[data-go-held]", "click", () => { this._tab = "bonds"; this._bondFilter = "held"; this._bondQuery = ""; this._show(""); });
    // Many bonds: the search and the filters work on the list that's there.
    on("[data-bond-search]", "input", (e) => { this._bondQuery = e.target.value; this._filterBonds(el); });
    on("[data-bond-filter]", "click", (_e, n) => { this._bondFilter = n.dataset.bondFilter; this._filterBonds(el); });
    if (el.querySelector("[data-bond-row]")) {
      if (!el.querySelector("[data-bond-filter]")) { this._bondFilter = "all"; this._bondQuery = ""; }
      this._filterBonds(el);
    }

    // ── Talk ──
    on("[data-t-as]", "click", (_e, n) => {
      const pc = game.actors.get(n.dataset.tAs);
      if (pc) SocialFencingDialog.open(pc, { tab: "talk", target: this._actor.id });
    });
    on("[data-t-pick]", "click", () => {
      if (this._picking) return this._endPick(_t("Pick cancelled."));
      this._startPick((actor) => {
        if (SocialArchetypeManager.isPC(actor)) { ui.notifications.warn(_t("You ask NPCs — pick someone the GM plays.")); return; }
        this._face(actor.id);
        this.render(false);
      }, "target");
    });
    // What you're doing, now that the GM calls for a roll: the four social checks. Again — put it away.
    // Intimidating and reading have one way to go, so their form opens at once.
    on("[data-t-mode]", "click", (_e, n) => {
      const m = n.dataset.tMode;
      this._tMode = this._modeNow() === m ? null : m;
      this._tTech = this._tMode === "read" ? "read" : this._tMode === "press" ? "demand" : null;
      this._tAsk = null;
      this._tApproach = null;
      this._tLever = null;
      this._tResult = null;
      this._show(this._tMode ? ".tsl-modes" : null);
    });
    // How your words came at them — a lie stays a lie; an ask is plain at first, all in stays all in where there is one.
    on("[data-t-ap]", "click", (_e, n) => {
      const was = TECHNIQUES[this._tTech];
      this._tApproach = n.dataset.tAp;
      this._tTech = this._modeNow() === "lie" ? "deceive" : (was?.job === "gambit" && techniqueFor(this._tApproach, "gambit")) || techniqueFor(this._tApproach, "ask");
      this._show(was ? null : ".tsl-modes"); // the form opens: bring it up, whole
    });
    on("[data-tech]", "click", (e, n) => {
      // A way of reading holds what it can find out: a click on one of those picks both, and stops there.
      e.stopPropagation();
      this._tTech = n.dataset.tech;
      this._tAsk = n.dataset.ask ?? null;
      this._tSkill = null;
      if (TECHNIQUES[this._tTech]?.job !== "ask") this._tLever = null;
      this.render(false);
    });
    // The GM marks what the talk left on them — no roll. The chip answers at once; the writing (every token of
    // theirs on the map is worked out anew) comes after it has been drawn.
    on("[data-gm-feel]", "click", async (_e, n) => {
      if (!game.user.isGM) return;
      await this._pressed(n);
      // On a character here: this NPC's words left it. On the NPC: the talk did.
      await TSLEmotions.mark(n.dataset.on ? game.actors.get(n.dataset.on) : this._actor, n.dataset.gmFeel, { by: n.dataset.on ? this._actor.id : null });
      this._refresh();
    });
    on("[data-size]", "click", (_e, n) => { this._tSize = n.dataset.size; this.render(false); });
    on("[data-wit]", "click", (_e, n) => { this._tWitnesses = n.dataset.wit === "1"; this.render(false); });
    on("[data-lever]", "click", (_e, n) => { this._tLever = this._tLever === n.dataset.lever ? null : n.dataset.lever; this.render(false); });
    on("[data-t-roll]", "click", async (_e, n) => {
      const npc = game.actors.get(this._tTarget);
      if (!npc || !this._tTech) return;
      n.disabled = true;
      const theirHold = !game.user.isGM && TSLStringStore.countOn(npc.id, this._actor.id) > 0;
      const p = await TSLTalk.roll(this._actor, npc, { technique: this._tTech, approach: this._tApproach, size: this._tSize, skill: this._tSkill, lever: this._tLever, witnesses: this._witnessesNow(), ask: this._tAsk });
      if (p) {
        this._tResult = { technique: p.technique, grade: p.grade, total: p.total, dc: p.dc, rel: p.rel, paid: p.paid,
          questions: p.questions, witnesses: p.witnesses, audience: p.audience, theirHold };
        this._tLever = null;
        this._tTech = null;
        this._tAsk = null;
        this._tMode = null;
        this._tApproach = null;
      }
      this.render(false);
    });
    on("[data-remind]", "click", async () => {
      const npc = game.actors.get(this._tTarget);
      if (!npc || !this._tTech) return;
      if (await TSLStringStore.remind(this._actor, npc, { size: this._tSize, technique: this._tTech })) {
        this._tTech = null; this._tMode = null; this._tApproach = null; this._tLever = null;
      }
      this.render(false);
    });
    // The GM: an NPC pulls its String on a character — one of its nature's moves.
    on("[data-ab-use]", "click", async (_e, n) => {
      if (!game.user.isGM) return;
      await TSLAbilities.use(this._actor, game.actors.get(n.dataset.on), n.dataset.abUse);
    });
    on("[data-silence-lift]", "click", async (_e, n) => {
      if (game.user.isGM) await TSLAbilities.setSilence(this._actor, n.dataset.silenceLift, false);
    });
    on("[data-lie-out]", "click", (_e, n) => { if (game.user.isGM) TSLTalk.exposeLie(this._actor, n.dataset.lieOut); });
    on("[data-emo-clear]", "click", async (_e, n) => {
      const actor = game.actors.get(n.dataset.emoClear);
      if (!actor || !(game.user.isGM || actor.isOwner)) return;
      await this._letGo(actor, n.dataset.emo);
      this._refresh();
    });
    on("[data-charm-clear]", "click", async (_e, n) => {
      if (!game.user.isGM) return;
      n.disabled = true;
      await TSLEmotions.uncharm(game.actors.get(n.dataset.charmClear) ?? this._actor);
      this.render(false);
    });
    on("[data-t-clear-result]", "click", () => { this._tResult = null; this.render(false); });
    on("[data-help-toggle]", "click", async () => {
      try { await game.settings.set("tsl-social-conflict", "showHelp", !this._helpOn()); } catch (err) { console.warn("TSL | showHelp:", err); }
      this.render(false);
    });
    // The party's guess at who they are (Talk): it goes through the GM, like any word about an NPC.
    on("select[name='natureGuess']", "change", async (e) => {
      const npc = game.actors.get(this._tTarget);
      if (npc) await TSLTalk.guess(this._actor, npc, e.target.value || null);
    });
    // The GM's hints (an NPC's own Talk tab): what the players are after; another line; show it; take one back; confirm a right guess.
    on("[data-hint-topic]", "click", (_e, n) => { this._hintTopic = n.dataset.hintTopic; this._hintLine = null; this.render(false); });
    on("[data-hint-more]", "click", () => { this._hintLine = SocialArchetypeManager.hintFor(this._actor, this._hintTopic, { not: this._hintLine }).line; this.render(false); });
    on("[data-hint-show]", "click", async (_e, n) => {
      n.disabled = true;
      if (this._hintLine) await TSLTalk.showSign(this._actor, this._hintLine);
      this._refresh();
    });
    // The dossier's dice: every gap at once — or one field, whatever it says now (its own words and what the party knows: only on a yes).
    on("[data-dossier-fill]", "click", async (_e, n) => {
      if (!game.user.isGM) return;
      n.disabled = true;
      await SocialArchetypeManager.rollDossier(this._actor);
      this._refresh();
    });
    on("[data-dossier-roll]", "click", async (_e, n) => {
      if (!game.user.isGM) return;
      const id = n.dataset.dossierRoll, field = n.closest(".tsl-dossier-row")?.querySelector("textarea");
      const now = (field?.value ?? SocialArchetypeManager.ownFact(this._actor, id)).trim();   // what stands there, even if it isn't saved yet
      const own = !!now && !SocialArchetypeManager.tableEntry(now);
      const known = !!SocialArchetypeManager.getKnown(this._actor)[id];
      if (own || known) {
        const why = [own ? _t("Your own words are there now: a random line takes their place.") : "", known ? _t("The party already knows this. The new one will be hidden from them.") : ""].filter(Boolean).join(" ");
        const label = id === "intent" ? _t("Agenda") : PROFILE_POINTS.find(p => p.id === id)?.label ?? "";
        if (!(await this._confirm(_t("{field} — at random", { field: label }), why, _t("Roll")))) return;
      }
      n.disabled = true;
      await SocialArchetypeManager.rollDossier(this._actor, [id]);
      this._refresh();
    });
    on("[data-sign-drop]", "click", async (_e, n) => {
      if (!game.user.isGM) return;
      const line = SocialArchetypeManager.getSigns(this._actor)[Number(n.dataset.signDrop)];
      if (line) await SocialArchetypeManager.removeSign(this._actor, line);
      this.render(false);
    });
    on("[data-guess-name]", "click", async () => { if (game.user.isGM) await SocialArchetypeManager.setRevealed(this._actor, true); });

    // ── What weighs on them: the GM's palette ──
    on("[data-state-open]", "click", () => { if (!TSLEmotions.canEdit(this._actor)) return; this._stateOpen = !this._stateOpen; this.render(false); });
    on("[data-hold-toggle]", "click", async (_e, n) => {
      await this._pressed(n);
      await TSLStringStore.set(n.dataset.holder, n.dataset.target, n.dataset.on === "1");
      this._refresh();
    });
    // A chip: a dim one puts it on (no roll); a lit one asks how it went.
    on("[data-state-emo]", "click", async (_e, n) => {
      if (!TSLEmotions.canEdit(this._actor)) return;
      const id = n.dataset.stateEmo;
      if (TSLEmotions.has(this._actor, id)) await this._letGo(this._actor, id);
      else { await this._pressed(n); await this._toggleState("emo", id); }
      this._refresh();
    });
    // The emotion's power — once per short rest.
    on("[data-emo-power]", "click", async (_e, n) => {
      n.disabled = true;
      await TSLEmotions.usePower(this._actor, n.dataset.emoPower);
      this._refresh();
    });
    if (!canEdit) return;

    // ── Profile ──
    on("[data-lean]", "click", async (_e, n) => {
      if (!(await SocialArchetypeManager.setLeaning(this._actor, n.dataset.lean, Number(n.dataset.value))))
        ui.notifications.warn(_t("Only {n} dots to spread — lower another approach first.", { n: TRIAD_POINT_POOL }));
    });
    on("select[name='archetypeId']", "change", (e) => {
      SocialArchetypeManager.changeNature(this._actor, e.target.value);
    });
    on("input[name='revealed']", "change", (e) => SocialArchetypeManager.setRevealed(this._actor, e.target.checked));
    on("[data-known]", "click", (_e, n) => {
      if (!game.user.isGM) return;
      const k = SocialArchetypeManager.getActorData(this._actor).known ?? {};
      SocialArchetypeManager.setKnown(this._actor, { [n.dataset.known]: !k[n.dataset.known] });
    });
    on("textarea[name='notes']", "change", (e) => SocialArchetypeManager.setActorData(this._actor, { notes: e.target.value.trim() }));
    on("textarea[data-dossier]", "change", (e, n) => {
      const id = n.dataset.dossier, text = e.target.value.trim();
      SocialArchetypeManager.setActorData(this._actor, id === "intent" ? { intent: text } : { points: { [id]: text } });
    });
    // A field of one line: Enter saves it, as it would in an input.
    on("textarea[data-dossier]", "keydown", (e, n) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); n.blur(); } });
    // ── Bonds ──
    on("[data-bond-add]", "click", () => { this._bondAdd = !this._bondAdd; this.render(false); });
    on("[data-bond-target]", "click", (_e, n) => this._bondWith(game.actors.get(n.dataset.bondTarget)));
    on("[data-bond-pick]", "click", () => {
      if (this._picking) this._endPick(_t("Pick cancelled."));
      else this._startPick();
    });
    on(".tsl-bond-type", "change", (e, n) => TSLBondStore.update(this._actor.id, n.dataset.bondId, { type: e.target.value }));
    on(".tsl-str", "click", (_e, n) => {
      const v = Number(n.dataset.strength);
      if (!game.user.isGM && v > (TSLBondStore.getList(this._actor.id).find(b => b.id === n.dataset.bondId)?.attitude ?? 0)) return;
      TSLBondStore.setByHand(this._actor.id, n.dataset.bondId, v);
    });
    // What a bond gives on call — ●● the ability, ●●● the signature — each once per long rest (the GM applies it).
    const invoke = async (bondId, tier) => {
      const bond = TSLBondStore.getList(this._actor.id).find(x => x.id === bondId);
      const power = !bond ? null : tier === 3 ? SocialArchetypeManager.getBondSignature(bond.type) : SocialArchetypeManager.getBondAbility(bond.type);
      if (!power) return;
      const choice = power.fx?.choose ? await this._promptSigChoice(power) : 0;
      if (choice === null) return;
      // An emotion to let go: which one, when they carry more than one.
      let emo = null;
      if (power.fx?.self?.clear) {
        const feels = TSLEmotions.of(this._actor);
        if (feels.length > 1) {
          const picked = await TSLTalk._pickOne(power.label, _t("Which emotion do you let go?"), feels.map(x => ({ id: x.id, label: EMOTIONS[x.id].label })));
          emo = picked?.id ?? null;
        } else emo = feels[0]?.id ?? null;
      }
      await TSLGMActions.request("invokeBond", { actorId: this._actor.id, bondId: bond.id, tier, choice, emo });
      this.render(false);
    };
    on("[data-ab-invoke]", "click", (_e, n) => invoke(n.dataset.abInvoke, 2));
    on("[data-sig-invoke]", "click", (_e, n) => invoke(n.dataset.sigInvoke, 3));
    on("[data-ab-reset]", "click", async (_e, n) => {
      if (game.user.isGM) await TSLBondStore.update(this._actor.id, n.dataset.abReset, { abUsed: false });
    });
    on("[data-sig-reset]", "click", async (_e, n) => {
      if (game.user.isGM) await TSLBondStore.update(this._actor.id, n.dataset.sigReset, { sigUsed: false });
    });
    // The Strings at hand (the first tab): remind them, or Pull it — no digging.
    on("[data-remind-on]", "click", async (_e, n) => {
      const target = game.actors.get(n.dataset.remindOn);
      if (target) await TSLStringStore.remind(this._actor, target, { size: "costly" });
      this.render(false);
    });
    on("[data-pull-on]", "click", async (_e, n) => {
      const target = game.actors.get(n.dataset.pullOn);
      if (target) await TSLStringStore.pull(this._actor, target, n.dataset.mode === "guard" ? "guard" : "strike");
      this.render(false);
    });
    on("[data-invest]", "click", async (_e, n) => {
      const target = game.actors.get(n.dataset.invest);
      if (!target) return;
      const bond = TSLBondStore.find(this._actor.id, target.id);
      const fresh = !bond || SocialArchetypeManager.getBondType(bond.type).id === "stranger";
      const typeId = fresh ? await this._promptBondType(target) : null;
      if (fresh && !typeId) return;
      await TSLStringStore.invest(this._actor, target, typeId);
      this.render(false);
    });
    on(".tsl-bond-notes", "change", (e, n) => TSLBondStore.update(this._actor.id, n.dataset.bondId, { notes: e.target.value.trim() }));
    on(".tsl-bond-label", "change", (e, n) => TSLBondStore.update(this._actor.id, n.dataset.bondId, { label: e.target.value.trim().slice(0, 60) }));
    on(".tsl-bond-remove", "click", async (_e, n) => {
      const esc = foundry.utils.escapeHTML;
      if (await this._confirm(_t("End this bond (on both sides)"), _t("End the bond between <b>{a}</b> and <b>{b}</b>? Its type, dots, caption and notes go — on both sides.", { a: esc(this._actor.name), b: esc(n.dataset.name ?? "") }))) {
        await TSLBondStore.endByHand(this._actor.id, n.dataset.bondId);
      }
    });
    // A bond with anyone: by name (Enter or +), or an actor dragged in from the sidebar.
    const findBond = () => {
      const input = el.querySelector(".tsl-bond-find");
      const name = input?.value?.trim().toLowerCase();
      if (!name) return;
      const actor = this._bondCandidates().find(a => a.name.toLowerCase() === name)
        ?? this._bondCandidates().find(a => a.name.toLowerCase().startsWith(name));
      if (!actor) { ui.notifications.warn(_t("Nobody by that name.")); return; }
      this._bondWith(actor);
    };
    on("[data-bond-find]", "click", () => findBond());
    on(".tsl-bond-find", "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); findBond(); } });
    on(".tsl-bonds-sec", "dragover", (e) => { e.preventDefault(); });
    on(".tsl-bonds-sec", "drop", async (e) => {
      e.preventDefault();
      let data = null;
      try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
      if (data?.type !== "Actor") return;
      const dropped = data.uuid ? (globalThis.fromUuidSync?.(data.uuid) ?? null) : null;
      const actor = game.actors.get(dropped?.id ?? data.id ?? String(data.uuid ?? "").split(".").pop());
      if (!actor) { ui.notifications.warn(_t("Only an actor of this world can be bonded.")); return; }
      this._bondWith(actor);
    });
    on("[data-pull]", "click", async (_e, n) => {
      const target = game.actors.get(n.dataset.pull);
      if (!target) return;
      const mode = await this._promptPull(target);
      if (mode) await TSLStringStore.pull(this._actor, target, mode);
      this.render(false);
    });
  }

  /**
   * A click that writes something: the button shows its new state at once, and
   * the browser gets to draw it before the work begins. (Until 3.26 an emotion
   * on an NPC with many tokens froze the window for seconds with nothing on
   * screen having changed — the user, 2026-12-27: «здається були фрізи».)
   */
  async _pressed(n) {
    const on = n.getAttribute("aria-pressed") !== "true";
    if (on) for (const x of n.parentElement?.querySelectorAll?.("[aria-pressed='true']:not([data-hold-toggle])") ?? []) { x.classList.remove("on"); x.setAttribute("aria-pressed", "false"); }
    n.classList.toggle("on", on);
    n.setAttribute("aria-pressed", String(on));
    n.disabled = true;
    await new Promise(done => { const t = setTimeout(done, 80); globalThis.requestAnimationFrame?.(() => setTimeout(() => { clearTimeout(t); done(); }, 0)); });
  }

  /** A String invested where there's no bond yet: what do they become to each other? */
  async _promptBondType(target) {
    const esc = foundry.utils.escapeHTML;
    const types = BOND_TYPES.filter(t => t.id !== "stranger" && !t.hostile);
    return new Promise(resolve => {
      new Dialog({
        title: _t("{holder} and {target}", { holder: this._actor.name, target: target.name }),
        content: `<div class="tsl-dlg"><p>${_t("You invest your String on <b>{name}</b>: what do you become to each other?", { name: esc(target.name) })}</p>
          <select name="tsl-bond-type">${types.map(t => `<option value="${t.id}">${esc(t.label)}${t.hint ? ` — ${esc(t.hint)}` : ""}</option>`).join("")}</select></div>`,
        buttons: {
          ok: { icon: '<i class="fas fa-link"></i>', label: _t("Invest +1 ●"), callback: (html) => resolve((html?.[0] ?? html)?.querySelector?.("select[name='tsl-bond-type']")?.value || null) },
          cancel: { label: _t("Keep it"), callback: () => resolve(null) },
        },
        default: "ok",
        close: () => resolve(null),
      }, tslDialogOptions({ width: 460 })).render(true);
    });
  }

  /** Does this user want the how-it-works notes? (The "?" by the tabs; off by default.) */
  _helpOn() {
    try { return !!game.settings.get("tsl-social-conflict", "showHelp"); } catch { return false; }
  }

  /**
   * Letting an emotion go. The GM's two answers: it's done (Inspiration) — or
   * just take it off, quietly. A player can't shed one on their own (the user,
   * 2026-11-19: «Інакше вони будуть кидати аби що щоб позбавитися емоції»):
   * they say it's done, and the GM confirms on a card — or undo one they put
   * on themselves.
   */
  async _promptLetGo(actor, id) {
    const esc = foundry.utils.escapeHTML;
    const d = EMOTIONS[id];
    if (!d) return null;
    const gm = game.user.isGM;
    const pc = SocialArchetypeManager.isPC(actor);
    return new Promise(resolve => {
      const buttons = {};
      if (gm) {
        buttons.act = { icon: '<i class="fas fa-masks-theater"></i>', label: pc ? _t("Done — Inspiration") : _t("It's done"), callback: () => resolve("act") };
        buttons.off = { label: pc ? _t("Take it off — no reward") : _t("Take it off"), callback: () => resolve("off") };
      } else {
        buttons.ask = { icon: '<i class="fas fa-masks-theater"></i>', label: _t("I've done it — ask the GM"), callback: () => resolve("ask") };
        if (TSLEmotions.canDrop(actor, id)) buttons.off = { label: _t("Take it off — I put it on by mistake"), callback: () => resolve("off") };
      }
      buttons.cancel = { label: _t("Not yet"), callback: () => resolve(null) };
      new Dialog({
        title: _t("{name} — let go of {emotion}?", { name: actor.name, emotion: d.label }),
        content: `<div class="tsl-dlg"><p>${_t("It goes when this is done:")}</p>
          <p class="tsl-dlg-price">${esc(d.clear)}</p>
          ${pc ? `<p>${_t("Did it happen in the scene? The GM says so, and it earns D&D <b>Inspiration</b>. If not, the emotion passes by itself after a long rest, with no reward.")}</p>` : ""}</div>`,
        buttons,
        default: gm ? "act" : "ask",
        close: () => resolve(null),
      }, tslDialogOptions()).render(true);
    });
  }

  /** Let an emotion go the way the dialog says. */
  async _letGo(actor, id) {
    const how = await this._promptLetGo(actor, id);
    if (how === "ask") await TSLEmotions.requestLetGo(actor, id);
    else if (how === "off") { if (TSLEmotions.canDrop(actor, id)) await TSLEmotions.unset(actor, id); }
    else if (how === "act" && game.user.isGM) await TSLEmotions.clear(actor, id);
  }

  /** Strike or guard? — the choice when a String is pulled. */
  async _promptPull(target) {
    const esc = foundry.utils.escapeHTML;
    return new Promise(resolve => {
      new Dialog({
        title: _t("{holder}: spend the String on {target}?", { holder: this._actor.name, target: target.name }),
        content: `<div class="tsl-dlg"><p>${_t("Spend your String on <b>{name}</b>. The bonus goes on your sheet and ends by itself once used.", { name: esc(target.name) })}</p>
          <ul class="tsl-dlg-list"><li>${_t("<b>Strike</b> — +5 to your next attack, check or save against them.")}</li>
          <li>${_t("<b>Guard</b> — +5 AC for a round: until the start of your next turn.")}</li></ul></div>`,
        buttons: {
          strike: { icon: '<i class="fas fa-crosshairs"></i>', label: _t("Strike +5"), callback: () => resolve("strike") },
          guard:  { icon: '<i class="fas fa-shield-halved"></i>', label: _t("Guard +5 AC"), callback: () => resolve("guard") },
          cancel: { label: _t("Keep it"), callback: () => resolve(null) },
        },
        default: "strike",
        close: () => resolve(null),
      }, tslDialogOptions()).render(true);
    });
  }

  // ── Canvas picking ──────────────────────────────────────────────────────────

  /** The DOM <canvas> of the board (PIXI 8 removed canvas.app.view). */
  _boardEl() {
    return document.getElementById("board") ?? canvas.app?.canvas ?? canvas.app?.view ?? null;
  }

  /**
   * "Click a token on the map" mode. `onPick(actor)` runs with the chosen
   * actor (default: add a Bond). A DOM capture listener on #board — PIXI stage
   * listeners are not reliable across Foundry versions.
   */
  async _startPick(onPick = null, mode = "bond") {
    if (this._picking || !canvas?.stage) return;
    const board = this._boardEl();
    if (!board) { ui.notifications.warn(_t("Can't reach the game canvas.")); return; }
    this._picking = true;
    this._pickMode = mode;
    this._pickHandler = onPick;
    this.render(false);
    await this.minimize();
    board.style.cursor = "crosshair";
    ui.notifications.info(_t("Click a token on the map for {name}. Esc cancels.", { name: this._actor.name }));

    // Caught on the window before the canvas sees it: picking someone must not
    // also select their token (and open whatever opens when a token is selected).
    this._onPickCanvas = (event) => {
      if (event.button !== 0 || !(event.target === board || board.contains?.(event.target))) return;
      let pos;
      if (typeof canvas.canvasCoordinatesFromClient === "function") {
        pos = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
      } else {
        const rect = board.getBoundingClientRect();
        const t = canvas.stage.worldTransform;
        pos = { x: (event.clientX - rect.left - t.tx) / canvas.stage.scale.x, y: (event.clientY - rect.top - t.ty) / canvas.stage.scale.y };
      }
      const hit = canvas.tokens.placeables.find(t => t.actor && t.visible && t.bounds.contains(pos.x, pos.y));
      if (!hit) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (hit.document.hidden && !game.user.isGM) { ui.notifications.warn(_t("That token is hidden.")); return; }
      if (hit.actor.id === this._actor.id) { ui.notifications.warn(_t("That is {name} themselves.", { name: this._actor.name })); return; }
      const handler = this._pickHandler;
      this._endPick();
      if (handler) handler(hit.actor);
      else this._defaultBondPick(hit.actor);
    };
    this._onPickCancel = (event) => { if (event.key === "Escape") this._endPick(_t("Pick cancelled.")); };
    window.addEventListener("pointerdown", this._onPickCanvas, true);
    document.addEventListener("keydown", this._onPickCancel);
  }

  _defaultBondPick(targetActor) { this._bondWith(targetActor); }

  async _endPick(message = null) {
    this._stopPick();
    if (message) ui.notifications.info(message);
    await this.maximize();
    this.render(false);
  }

  _stopPick() {
    if (!this._picking) return;
    this._picking = false;
    this._pickMode = null;
    this._pickHandler = null;
    const board = this._boardEl();
    if (board) board.style.cursor = "";
    if (this._onPickCanvas) window.removeEventListener("pointerdown", this._onPickCanvas, true);
    if (this._onPickCancel) document.removeEventListener("keydown", this._onPickCancel);
    this._onPickCanvas = null;
    this._onPickCancel = null;
  }

  async close(options = {}) {
    this._stopPick();
    for (const [name, id] of this._hooks ?? []) Hooks.off(name, id);
    clearTimeout(this._refreshTimer);
    SocialFencingDialog._instances.delete(this._actor.id);
    return super.close(options);
  }
}
