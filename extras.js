/* PWS Mobile — extras : rapport de show animé, storylines, analyse de booking,
 * sponsors, contrats & rivales, actualités, thèmes et tutoriel.
 * Chargé après app.js (partage `state`, `save`, `render`, `euro`, `escapeHTML`, …).
 */
const EX = PWSEngine;

// ------------------------------------------------------------------ ÉTAT
function ensureExtrasState() {
  state.ui = Object.assign({ tutorialDone: false, theme: "arene" }, state.ui || {});
  if (!Array.isArray(state.news)) state.news = [];
  if (!Array.isArray(state.sponsors)) state.sponsors = [];
  if (!Array.isArray(state.sponsorOffers)) state.sponsorOffers = [];
  if (!Array.isArray(state.poachOffers)) state.poachOffers = [];
  if (!Array.isArray(state.requests)) state.requests = [];
  if (!Array.isArray(state.arcs)) state.arcs = [];
  if (state.lastShowRating === undefined) state.lastShowRating = null;
  if (!state.sponsorOffers.length && state.sponsors.length < 3) {
    state.sponsorOffers = EX.generateSponsorOffers(state.promotion.reputation, state.week, Math.random, state.sponsors.map(s => s.name), state.sponsorPool);
  }
}

function pushNews(text) {
  ensureExtrasState();
  state.news.unshift({ week: state.week, date: state.currentDate, text });
  if (state.news.length > 30) state.news.length = 30;
}

const THEMES = {
  arene: { label: "Arène", color: "#111114" },
  neon: { label: "Néon", color: "#0b0a14" },
  or: { label: "Or royal", color: "#14110a" },
  minuit: { label: "Minuit", color: "#0a1018" }
};

function applyTheme() {
  const t = THEMES[state.ui.theme] ? state.ui.theme : "arene";
  document.documentElement.dataset.theme = t;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute("content", THEMES[t].color);
}

// ------------------------------------------------- RAPPORT DE SHOW ANIMÉ
function ensureReportDialog() {
  if (document.getElementById("reportDialog")) return;
  const d = document.createElement("dialog");
  d.id = "reportDialog";
  d.className = "fullscreen-dialog";
  d.innerHTML = `
    <div class="rp-wrap">
      <div class="rp-top">
        <div><div class="eyebrow" id="rpEyebrow"></div><h2 id="rpTitle"></h2></div>
        <button class="close-btn" type="button" id="rpClose" aria-label="Fermer">✕</button>
      </div>
      <div id="rpStage" class="rp-stage"></div>
      <div class="rp-actions">
        <button class="secondary-btn" type="button" id="rpSkip">Résumé</button>
        <button class="primary-btn" type="button" id="rpNext">Commencer</button>
      </div>
    </div>`;
  document.body.appendChild(d);
}

function starBarHTML(stars) {
  return `<div class="starbar" aria-label="${stars} étoiles"><span class="starbar-bg">★★★★★</span><span class="starbar-fill" data-target="${(stars / 5) * 100}">★★★★★</span></div>`;
}

function openShowReport(data) {
  ensureReportDialog();
  const d = document.getElementById("reportDialog");
  const stage = document.getElementById("rpStage");
  const nextBtn = document.getElementById("rpNext");
  const skipBtn = document.getElementById("rpSkip");
  const segs = data.segs || [];
  let idx = -1;
  let timer = null;
  let revealing = false;

  const stop = () => { if (timer) { clearInterval(timer); timer = null; } revealing = false; };
  const growStars = () => stage.querySelectorAll(".starbar-fill").forEach(el => requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = el.dataset.target + "%"; })));
  const close = () => { stop(); d.close(); };

  document.getElementById("rpEyebrow").textContent = "RAPPORT DE SHOW";
  document.getElementById("rpTitle").textContent = data.showName;

  function intro() {
    stage.innerHTML = `
      <div class="rp-card rp-intro">
        <div class="eyebrow">AFFLUENCE</div>
        <div class="rp-big">${data.attendance.toLocaleString("fr-FR")}<small> / ${data.capacity.toLocaleString("fr-FR")}</small></div>
        <div class="crowd-bar"><i style="width:${Math.round((data.attendance / data.capacity) * 100)}%"></i></div>
        <p class="muted">${segs.length} segment(s) au programme. Appuie sur « Commencer » pour suivre la soirée.</p>
      </div>`;
    nextBtn.textContent = "Commencer";
    skipBtn.classList.remove("hidden");
  }

  function showSeg(i) {
    const s = segs[i];
    stage.innerHTML = `
      <div class="rp-card">
        <div class="eyebrow">${s.main ? "★ MAIN EVENT" : `SEGMENT ${i + 1} / ${segs.length}`}</div>
        <h3>${escapeHTML(s.title)}</h3>
        ${starBarHTML(s.stars)}
        <div class="rp-meta"><span>${escapeHTML(s.crowd)}</span><span>${s.rating}/100</span></div>
        <div class="crowd-bar"><i style="width:${s.heat}%"></i></div>
        <ul class="rp-beats"></ul>
        <div class="rp-outcome hidden">
          ${s.outcome ? `<strong>Vainqueur : ${escapeHTML(s.outcome)}</strong>` : "<strong>Segment terminé</strong>"}
          ${s.notes.length ? `<div class="rp-notes">${s.notes.map(n => `<span class="badge">${escapeHTML(n)}</span>`).join("")}</div>` : ""}
        </div>
      </div>`;
    growStars();
    const ul = stage.querySelector(".rp-beats");
    const out = stage.querySelector(".rp-outcome");
    let k = 0;
    const add = () => {
      if (k >= s.beats.length) { stop(); out.classList.remove("hidden"); nextBtn.textContent = i === segs.length - 1 ? "Bilan" : "Segment suivant"; return; }
      const b = s.beats[k++];
      const li = document.createElement("li");
      li.className = `beat beat-${b.type} beat-in`;
      li.innerHTML = `<span class="beat-t">${b.t}'</span> ${escapeHTML(b.text)}`;
      ul.appendChild(li);
      li.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    revealing = true;
    nextBtn.textContent = "Accélérer";
    skipBtn.classList.remove("hidden");
    timer = setInterval(add, 650);
    add();
    d._finish = () => { while (revealing) add(); };
  }

  function summary() {
    stop();
    const best = segs.slice().sort((a, b) => b.rating - a.rating)[0];
    const notes = segs.flatMap(s => s.notes.filter(n => /blessé|🏥/.test(n)));
    const stars = Math.round((data.rating / 20) * 4) / 4;
    stage.innerHTML = `
      <div class="rp-card rp-summary">
        <div class="eyebrow">NOTE GLOBALE</div>
        <div class="rp-big">${data.rating}<small>/100</small></div>
        ${starBarHTML(stars)}
        <div class="rp-grid">
          <div><span>Affluence</span><strong>${data.attendance.toLocaleString("fr-FR")}</strong></div>
          <div><span>Bilan net</span><strong style="color:${data.net >= 0 ? "var(--green)" : "#ff737b"}">${euro(data.net)}</strong></div>
          <div><span>Réputation</span><strong>${data.repDelta > 0 ? "+" : ""}${data.repDelta}</strong></div>
        </div>
        ${data.eco ? `<div class="rp-grid" style="margin-top:8px">
          <div><span>Billetterie</span><strong>${euro(data.eco.ticketIncome)}</strong></div>
          <div><span>${data.eco.ppvBuys ? "Achats PPV" : "Audience TV"}</span><strong>${data.eco.ppvBuys ? data.eco.ppvBuys.toLocaleString("fr-FR") : data.eco.viewers.toFixed(2) + " M"}</strong></div>
          <div><span>${data.eco.ppvBuys ? "Recettes PPV" : "Merchandising"}</span><strong>${euro(data.eco.ppvBuys ? data.eco.ppvIncome : data.eco.merchIncome)}</strong></div>
        </div>` : ""}
        ${best ? `<p class="muted">Meilleur segment : <strong>${escapeHTML(best.title)}</strong> (${best.starsLabel}).</p>` : ""}
        ${notes.length ? `<p class="muted">${notes.map(escapeHTML).join("<br>")}</p>` : ""}
      </div>`;
    growStars();
    nextBtn.textContent = "Fermer";
    skipBtn.classList.add("hidden");
    idx = segs.length;
  }

  nextBtn.onclick = () => {
    if (idx >= segs.length) return close();
    if (revealing) { d._finish && d._finish(); return; }
    idx += 1;
    if (idx >= segs.length) summary(); else showSeg(idx);
  };
  skipBtn.onclick = summary;
  document.getElementById("rpClose").onclick = close;
  d.oncancel = stop;

  intro();
  if (!d.open) d.showModal();
}

// ------------------------------------------------------------ STORYLINES
function ensureStoryTab() {
  const uTabs = document.getElementById("universeTabs");
  if (!uTabs || uTabs.querySelector('[data-utab="story"]')) return;
  const btn = document.createElement("button");
  btn.className = "seg";
  btn.dataset.utab = "story";
  btn.textContent = "Idées";
  uTabs.insertBefore(btn, uTabs.querySelector('[data-utab="rivalries"]'));
  const pane = document.createElement("div");
  pane.id = "utab-story";
  pane.className = "utab-pane hidden";
  pane.innerHTML = `
    <div class="section-head" style="margin-top:6px"><h3>Arcs en cours</h3><button class="text-btn" id="newArcBtn">+ Nouvel arc</button></div>
    <div id="arcList" class="list"></div>
    <div class="section-head" style="margin-top:14px"><h3>Idées de storylines</h3><button class="text-btn" id="refreshStoryBtn">Actualiser</button></div>
    <div id="storyList" class="list"></div>`;
  document.getElementById("universe").appendChild(pane);
  btn.onclick = () => {
    uTabs.querySelectorAll(".seg").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".utab-pane").forEach(p => p.classList.add("hidden"));
    pane.classList.remove("hidden");
    renderStorylines();
  };
  document.getElementById("refreshStoryBtn").onclick = renderStorylines;
}

function nextUpcomingShow() {
  return state.shows
    .filter(s => s.status !== "Terminé")
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.week - b.week)[0];
}

function applyStoryline(sg) {
  const p = sg.payload;
  const byId = id => state.wrestlers.find(w => w.id === id);
  const addRiv = (o) => {
    const r = { id: crypto.randomUUID(), w1: o.w1, w2: o.w2, heat: o.heat, titleId: o.titleId || "", lastBookedWeek: state.week };
    state.rivalries.push(r);
    return r;
  };
  if (sg.type === "new_rivalry") {
    pushNews(`⚡ Nouvelle rivalité : ${wName(p.w1)} vs ${wName(p.w2)}.`);
    startArc("feud", { w1: p.w1, w2: p.w2, heat: p.heat });
  } else if (sg.type === "title_feud") {
    if (p.rivalryId) {
      const r = state.rivalries.find(x => x.id === p.rivalryId);
      if (r) { r.titleId = p.titleId; r.heat = Math.min(100, r.heat + 10); r.lastBookedWeek = state.week; }
    } else addRiv(p);
    const c = byId(p.w1);
    if (c) c.momentum = Math.min(100, (c.momentum ?? 50) + 5);
    pushNews(`🏆 ${wName(p.w1)} lance un défi à ${wName(p.w2)}.`);
    if (p.titleId && !state.arcs.some(a => a.status === "active" && a.w1 === p.w1 && a.w2 === p.w2)) startArc("title_chase", { w1: p.w1, w2: p.w2, titleId: p.titleId });
  } else if (sg.type === "betrayal") {
    const a = byId(p.betrayerId), v = byId(p.victimId);
    if (a) { a.alignment = "Heel"; a.momentum = Math.min(100, (a.momentum ?? 50) + 10); }
    if (v) { v.alignment = "Face"; v.popularity = Math.min(100, (v.popularity || 40) + 3); }
    state.teams = state.teams.filter(t => (t.id ? t.id !== p.teamId : t.name !== p.teamName));
    addRiv({ w1: p.victimId, w2: p.betrayerId, heat: p.heat });
    pushNews(`🗡 ${wName(p.betrayerId)} trahit ${wName(p.victimId)} : « ${p.teamName} » explose !`);
  } else if (sg.type === "turn") {
    const w = byId(p.id);
    if (w) { w.alignment = p.alignment; w.momentum = Math.min(100, (w.momentum ?? 50) + 5); }
    pushNews(`🔄 ${wName(p.id)} change de camp : ${p.alignment}.`);
  } else if (sg.type === "blowoff") {
    const r = state.rivalries.find(x => x.id === p.rivalryId);
    const show = nextUpcomingShow();
    if (!r || !show) return alert("Programme d'abord un show à venir pour booker ce blow-off.");
    const a = byId(r.w1), b = byId(r.w2);
    if (!a || !b) return;
    const has = id => state.matchTypes.some(m => m.id === id);
    const ag = state.wrestlers.filter(w => w.role === "Road Agent" || (w.psychology || 0) >= 80)[0];
    show.card = show.card || [];
    show.card.push({
      id: crypto.randomUUID(), kind: "match", matchType: has("cage") ? "cage" : has("hardcore") ? "hardcore" : "1v1",
      duration: 20, w1: a.id, w2: b.id, w3: "", w4: "", roadAgentId: ag ? ag.id : "",
      winnerSide: EX.skillOf(a) + (a.momentum ?? 50) * 0.2 >= EX.skillOf(b) + (b.momentum ?? 50) * 0.2 ? "A" : "B",
      finish: "clean", titleId: r.titleId || "", rivalryId: r.id
    });
    selectedBookingShowId = show.id;
    pushNews(`🔥 Blow-off programmé : ${a.ringName} vs ${b.ringName} à ${show.name}.`);
    save();
    go("booking");
    return;
  }
  save();
}

function arcShowFor(arc) {
  const brandOf = id => (state.wrestlers.find(w => w.id === id) || {}).brand || "";
  const bs = [brandOf(arc.w1), brandOf(arc.w2)].filter(Boolean);
  return state.shows.filter(s => s.status !== "Terminé" && !(s.card || []).some(c => c.arcId === arc.id) && (!s.brand || !bs.length || bs.every(b => b === s.brand)))
    .sort((p, q) => (p.date || "").localeCompare(q.date || "") || p.week - q.week)[0];
}
function bookArcStep(arc) {
  const show = arcShowFor(arc);
  if (!show) return alert("Aucun show à venir compatible (marque) pour cette étape.");
  const ctx = { wrestlers: state.wrestlers, matchTypes: state.matchTypes };
  const seg = EX.arcStepSeg(arc, ctx);
  if (!seg) return;
  const agent = state.wrestlers.find(w => w.role === "Road Agent" || (w.psychology || 0) >= 80);
  seg.roadAgentId = agent ? agent.id : "";
  show.card = show.card || [];
  show.card.push(seg);
  pushNews(`📖 ${arc.name} : « ${EX.ARC_TYPES[arc.type].steps[arc.step].label} » ajouté au show ${show.name} (${show.date}).`);
  save();
}
function renderArcs() {
  const box = document.getElementById("arcList");
  if (!box) return;
  const arcs = state.arcs.filter(a => a.status === "active");
  box.innerHTML = arcs.length ? arcs.map(a => {
    const t = EX.ARC_TYPES[a.type], st = t.steps[a.step];
    const inCard = state.shows.some(s => s.status !== "Terminé" && (s.card || []).some(c => c.arcId === a.id));
    return `<article class="item-card story-card"><div class="avatar">📖</div><div class="card-main">
      <strong>${escapeHTML(a.name)}</strong>
      <small>${escapeHTML(t.name)} · étape ${a.step + 1}/${a.total} : <strong>${escapeHTML(st ? st.label : "")}</strong></small>
      <div class="crowd-bar"><i style="width:${Math.round(a.step / a.total * 100)}%"></i></div>
      <div style="display:flex;gap:6px;margin-top:8px"><button class="primary-btn arc-book" data-id="${a.id}" ${inCard ? "disabled" : ""}>${inCard ? "Déjà à la carte" : "Booker l'étape"}</button><button class="secondary-btn arc-drop" data-id="${a.id}">Abandonner</button></div>
    </div></article>`;
  }).join("") : `<div class="empty-card">Aucun arc. Lance une rivalité depuis les idées ci-dessous, ou crée un arc de 5 semaines.</div>`;
  box.querySelectorAll(".arc-book").forEach(b => b.onclick = () => { const a = state.arcs.find(x => x.id === b.dataset.id); if (a) bookArcStep(a); });
  box.querySelectorAll(".arc-drop").forEach(b => b.onclick = () => { const a = state.arcs.find(x => x.id === b.dataset.id); if (a && confirm("Abandonner cet arc ?")) { a.status = "dropped"; save(); } });
}
/** Crée un arc (et la rivalité associée si besoin). */
function startArc(type, o) {
  const t = EX.ARC_TYPES[type];
  let rv = state.rivalries.find(r => (r.w1 === o.w1 && r.w2 === o.w2) || (r.w1 === o.w2 && r.w2 === o.w1));
  if (!rv) { rv = { id: crypto.randomUUID(), w1: o.w1, w2: o.w2, heat: o.heat || 25, titleId: o.titleId || "", lastBookedWeek: state.week }; state.rivalries.push(rv); }
  const names = t.tag ? `${wName(o.w1)} & ${wName(o.w3)} vs ${wName(o.w2)} & ${wName(o.w4)}` : `${wName(o.w1)} vs ${wName(o.w2)}`;
  const arc = EX.newArc(type, Object.assign({}, o, { name: `${t.name} : ${names}`, startedWeek: state.week, lastWeek: state.week, rivalryId: rv.id }));
  state.arcs.push(arc);
  pushNews(`📖 Nouvel arc : ${arc.name}.`);
  return arc;
}
function openNewArcDialog() {
  let d = document.getElementById("arcDialog");
  if (!d) { d = document.createElement("dialog"); d.id = "arcDialog"; document.body.appendChild(d); }
  const opts = state.wrestlers.filter(w => w.role === "Wrestler").map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  d.innerHTML = `<form method="dialog" class="dialog-body" style="padding:16px;display:grid;gap:10px">
    <div class="dialog-head"><div><div class="eyebrow">STORYLINE</div><h2>Nouvel arc de 5 semaines</h2></div><button class="close-btn" type="button" id="arcX">✕</button></div>
    <label>Type<select id="arcType"><option value="feud">Rivalité classique</option><option value="title_chase">Course au titre</option><option value="tag_feud">Guerre d'équipes</option></select></label>
    <label>Protagoniste (A)<select id="arcW1">${opts}</select></label>
    <label>Adversaire (B)<select id="arcW2">${opts}</select></label>
    <div id="arcTagRow" class="hidden" style="display:grid;gap:10px"><label>Partenaire de A<select id="arcW3">${opts}</select></label><label>Partenaire de B<select id="arcW4">${opts}</select></label></div>
    <label id="arcTitleRow" class="hidden">Titre en jeu<select id="arcTitle"><option value="">—</option>${state.titles.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("")}</select></label>
    <button class="primary-btn full" type="button" id="arcGo">Lancer l'arc</button></form>`;
  const g = id => document.getElementById(id);
  const upd = () => { const t = g("arcType").value; g("arcTagRow").classList.toggle("hidden", t !== "tag_feud"); g("arcTitleRow").classList.toggle("hidden", t === "feud"); };
  g("arcType").onchange = upd; upd();
  const sel = [...g("arcW2").options]; if (sel[1]) g("arcW2").value = sel[1].value;
  const s3 = [...g("arcW3").options]; if (s3[2]) g("arcW3").value = s3[2].value; const s4 = [...g("arcW4").options]; if (s4[3]) g("arcW4").value = s4[3].value;
  g("arcX").onclick = () => d.close();
  g("arcGo").onclick = () => {
    const type = g("arcType").value, o = { w1: g("arcW1").value, w2: g("arcW2").value, titleId: g("arcTitle").value || "" };
    if (type === "tag_feud") { o.w3 = g("arcW3").value; o.w4 = g("arcW4").value; }
    const ids = [o.w1, o.w2, o.w3, o.w4].filter(Boolean);
    if (new Set(ids).size !== ids.length) return alert("Choisis des catcheurs différents.");
    if (type === "title_chase" && !o.titleId) return alert("Choisis le titre en jeu (A est le challenger, B le champion).");
    startArc(type, o); d.close(); save();
  };
  d.showModal();
}

function renderStorylines() {
  renderArcs();
  const nb = document.getElementById("newArcBtn"); if (nb) nb.onclick = openNewArcDialog;
  const list = document.getElementById("storyList");
  if (!list) return;
  const sugg = (typeof relationSuggestions === "function" ? relationSuggestions() : []).concat(EX.suggestStorylines({ wrestlers: state.wrestlers, rivalries: state.rivalries, titles: state.titles, teams: state.teams, week: state.week }));
  if (!sugg.length) {
    list.innerHTML = `<div class="empty-card">Pas d'idée pour l'instant. Charge l'univers de départ ou signe des talents Face et Heel.</div>`;
    return;
  }
  const ICON = { new_rivalry: "⚡", title_feud: "🏆", betrayal: "🗡", blowoff: "🔥", turn: "🔄" };
  list.innerHTML = sugg.map((s, i) => `
    <article class="item-card story-card">
      <div class="avatar">${ICON[s.type] || "✦"}</div>
      <div class="card-main">
        <strong>${escapeHTML(s.title)}</strong>
        <small>${escapeHTML(s.text)}</small>
        <button class="primary-btn story-go" data-i="${i}" style="margin-top:8px">${escapeHTML(s.action)}</button>
      </div>
    </article>`).join("");
  list.querySelectorAll(".story-go").forEach(b => (b.onclick = () => applyStoryline(sugg[+b.dataset.i])));
}

// -------------------------------------------------------- BOOKING : ANALYSE
function renderBrandBar(show) {
  const anchor = document.getElementById("bookingCardList");
  if (!anchor) return;
  let bar = document.getElementById("brandBar");
  if (!bar) { bar = document.createElement("div"); bar.id = "brandBar"; bar.className = "panel"; anchor.before(bar); }
  const b = showBrand(show);
  if (!b) { bar.classList.add("hidden"); return; }
  bar.classList.remove("hidden");
  const n = eligibleFor(show, false).length;
  bar.innerHTML = `<div class="summary-line"><span>Marque du show : <strong>${escapeHTML(b)}</strong> · ${n} talents réservables</span></div>
    <label class="check-row" style="margin-top:6px"><input type="checkbox" id="allBrandsChk" ${state.ui.allBrands ? "checked" : ""}> Autoriser les talents des autres marques</label>`;
  document.getElementById("allBrandsChk").onchange = e => { state.ui.allBrands = e.target.checked; save(); };
}

function renderBookingExtras(show) {
  renderBrandBar(show);
  let box = document.getElementById("bookingInsights");
  const anchor = document.getElementById("bookingCardList");
  if (!anchor) return;
  if (!box) {
    box = document.createElement("div");
    box.id = "bookingInsights";
    box.className = "panel";
    anchor.after(box);
  }
  const card = show.card || [];
  if (!card.length) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const ctx = { wrestlers: state.wrestlers, rivalries: state.rivalries, titles: state.titles, matchTypes: state.matchTypes };
  const lines = card.map((seg, i) => {
    const p = EX.previewSegment(Object.assign({ seg }, ctx));
    return `<div class="summary-line"><span>${i === card.length - 1 ? "★ " : ""}${escapeHTML(formatSegmentTitle(seg))}</span><strong class="stars">${p.starsLabel}</strong></div>`;
  }).join("");
  const warns = EX.analyzeCard({ card, matchTypes: state.matchTypes, wrestlers: state.wrestlers, titles: state.titles, rivalries: state.rivalries, promises: state.promises, week: state.week });
  const ICON = { warn: "⚠️", tip: "💡", good: "✅" };
  const booked = new Set(card.flatMap(c => PWSEngine.segIds(c, state.matchTypes)).concat(card.flatMap(c => [c.refereeId, c.announcerId]).filter(Boolean)));
  const alerts = [];
  booked.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id); if (!w) return;
    if ((w.morale ?? 80) < 40) alerts.push({ level: "warn", text: `${w.ringName} est mécontent (moral ${w.morale}%) : risque de prestation molle ou de départ.` });
    if ((w.fatigue || 0) >= 70) alerts.push({ level: "warn", text: `${w.ringName} est épuisé (fatigue ${w.fatigue}%) : risque de blessure.` });
    if ((w.injuryWeeks || 0) > 0) alerts.push({ level: "warn", text: `${w.ringName} est blessé (${w.injuryWeeks} sem.) mais booké.` });
  });
  box.innerHTML = `
    ${alerts.length ? `<div class="insights">${alerts.slice(0, 6).map(w => `<div class="insight insight-warn">⚠️ ${escapeHTML(w.text)}</div>`).join("")}</div>` : ""}
    <h3>Analyse du booker</h3>
    <p class="muted" style="margin:0 0 8px">Notes estimées (hors aléatoire)</p>
    ${lines}
    <div class="insights">${warns.map(w => `<div class="insight insight-${w.level}">${ICON[w.level]} ${escapeHTML(w.text)}</div>`).join("")}</div>`;
}

// ---------------------------------------------------------- ACTUALITÉS
function renderNews() {
  let panel = document.getElementById("newsPanel");
  const alerts = document.getElementById("dashboardAlerts");
  if (!alerts) return;
  if (!panel) {
    panel = document.createElement("div");
    panel.id = "newsPanel";
    alerts.after(panel);
  }
  const items = state.news.slice(0, 5);
  panel.innerHTML = `
    <div class="section-head"><h3>Actualités</h3></div>
    <div class="list">${items.length ? items.map(n => `<div class="item-card"><div class="card-main"><small style="color:#eee;font-size:12px">${escapeHTML(n.text)}</small><small>${escapeHTML(n.date || "Sem. " + n.week)}</small></div></div>`).join("") : `<div class="empty-card">Rien à signaler pour l'instant.</div>`}</div>`;
}

// ---------------------------------------------------- GESTION : SPONSORS…
function releaseWrestler(id, toMarket) {
  const w = state.wrestlers.find(x => x.id === id);
  if (!w) return;
  state.titles.forEach(t => {
    if (t.holderId === id || t.holder2Id === id) {
      const reign = (t.history || []).find(r => !r.endWeek);
      if (reign) reign.endWeek = state.week;
      t.holderId = ""; t.holder2Id = "";
      pushNews(`🏆 ${t.name} est vacant.`);
    }
  });
  state.rivalries = state.rivalries.filter(r => r.w1 !== id && r.w2 !== id);
  state.promises = state.promises.filter(p => p.wrestlerId !== id);
  state.shows.forEach(s => {
    if (s.status !== "Terminé") s.card = (s.card || []).filter(seg => !PWSEngine.segIds(seg, state.matchTypes).includes(id));
  });
  if (toMarket) {
    const fa = structuredClone(w);
    delete fa.id; delete fa.contract;
    fa.askingPay = EX.contractAsk(w, 26);
    state.freeAgents.push(fa);
  }
  state.wrestlers = state.wrestlers.filter(x => x.id !== id);
  state.poachOffers = state.poachOffers.filter(o => o.wrestlerId !== id);
}

function ensureNegDialog() {
  if (document.getElementById("negDialog")) return;
  const d = document.createElement("dialog");
  d.id = "negDialog";
  d.innerHTML = `
    <form method="dialog" id="negForm">
      <div class="dialog-head"><div><div class="eyebrow">CONTRAT</div><h2 id="negTitle"></h2></div><button class="close-btn" value="cancel">✕</button></div>
      <p class="muted" id="negInfo"></p>
      <label>Durée<select id="negTerm"><option value="12">12 semaines</option><option value="26" selected>26 semaines (−5 %)</option><option value="52">52 semaines (−10 %)</option></select></label>
      <label>Offre<select id="negOffer"><option value="1">Tarif demandé (accepté)</option><option value="0.9">−10 % (risqué)</option><option value="0.8">−20 % (très risqué)</option></select></label>
      <p id="negAsk" class="muted"></p>
      <button class="primary-btn full" type="button" id="negGo">Proposer le contrat</button>
    </form>`;
  document.body.appendChild(d);
}

function openNegotiation(id) {
  const w = state.wrestlers.find(x => x.id === id);
  if (!w) return;
  ensureNegDialog();
  const d = document.getElementById("negDialog");
  const term = document.getElementById("negTerm");
  const offer = document.getElementById("negOffer");
  const upd = () => {
    const ask = EX.contractAsk(w, +term.value);
    document.getElementById("negAsk").innerHTML = `Demande : <strong>${euro(ask)}</strong> / sem. · Votre offre : <strong>${euro(Math.round(ask * +offer.value / 100) * 100)}</strong>`;
  };
  document.getElementById("negTitle").textContent = w.ringName;
  document.getElementById("negInfo").textContent = `Moral ${w.morale ?? 80}/100 · OVR ${EX.ovr(w)} · Pop ${w.popularity ?? 40} · Contrat actuel : ${w.contract ? euro(w.contract.pay) + " / " + w.contract.weeksLeft + " sem." : "aucun"}`;
  term.onchange = offer.onchange = upd;
  upd();
  document.getElementById("negGo").onclick = () => {
    const weeks = +term.value;
    const pay = Math.round(EX.contractAsk(w, weeks) * +offer.value / 100) * 100;
    const res = EX.negotiateContract(w, pay, weeks);
    d.close();
    if (res.accepted) {
      w.contract = { type: "exclusive", pay, weeksLeft: weeks };
      w.morale = Math.min(100, (w.morale ?? 80) + 8);
      pushNews(`📄 ${w.ringName} prolonge pour ${weeks} semaines (${euro(pay)}/sem.).`);
    } else {
      w.morale = Math.max(5, (w.morale ?? 80) - 4);
      alert(res.reason);
    }
    save();
  };
  d.showModal();
}

function renderMgmtExtras() {
  const fed = document.getElementById("federation");
  if (!fed) return;
  let box = document.getElementById("mgmtExtras");
  if (!box) {
    box = document.createElement("div");
    box.id = "mgmtExtras";
    fed.querySelector(".page-heading").after(box);
  }
  const sponsorIncome = state.sponsors.reduce((a, s) => a + s.weeklyPay, 0);
  const expiring = state.wrestlers.filter(w => w.contract).sort((a, b) => a.contract.weeksLeft - b.contract.weeksLeft).slice(0, 6);

  box.innerHTML = `
    <div class="panel">
      <h3>Importer une base PWS / TEW</h3>
      <p class="muted">Pro Wrestling Sim : fichier <strong>.db</strong> (dossier Worlds). TEW : fichier <strong>.mdb</strong> créé par « Create MDB File » (non protégé). JSON et CSV acceptés.</p>
      <label class="file-label">Choisir un fichier<input type="file" id="importerFile"></label>
    </div>

    ${brandList().length ? `<div class="panel"><h3>Marques</h3>
      ${brandList().map(b => { const n = state.wrestlers.filter(w => w.brand === b.name).length; return `<div class="summary-line"><span>${escapeHTML(b.name)}</span><strong>${n} talents</strong></div>`; }).join("")}
      <div class="summary-line"><span>Sans marque</span><strong>${state.wrestlers.filter(w => !w.brand && w.role === "Wrestler").length}</strong></div>
      <button class="secondary-btn full" id="draftBtn" type="button" style="margin-top:8px">🎲 Lancer le Draft (répartir les talents)</button></div>` : ""}
    <div class="panel">
      <h3>Pack graphique (photos)</h3>
      <p class="muted">Importe les photos des catcheurs : un fichier <strong>.zip</strong> (le dossier d'images de ton pack TEW/PWS, par exemple « IABA_04 ») ou des images. Elles sont associées par nom de fichier (« Triple H.gif » → Triple H).</p>
      <label class="file-label">Choisir un zip / des images<input type="file" id="picFiles" multiple></label>
      <p class="muted" id="picStatus"></p>
      <button class="secondary-btn full" id="picClear" type="button">Supprimer les images</button>
    </div>

    ${state.requests.length ? `<div class="panel"><h3>Demandes des talents</h3>${state.requests.map(r => `
      <div class="item-card" style="padding:10px 13px;margin-bottom:8px">
        <div class="card-main"><strong>${escapeHTML(requestText(r))}</strong><small>Réponse avant la sem. ${r.expiresWeek} · échéance ${r.deadlineWeek}</small></div>
        <button class="primary-btn rq-yes" data-id="${r.id}">Promettre</button>
        <button class="icon-btn rq-no" data-id="${r.id}">×</button>
      </div>`).join("")}</div>` : ""}

    <div class="panel">
      <h3>Sponsors <small class="muted">· ${euro(sponsorIncome)} / sem.</small></h3>
      ${state.sponsors.length ? state.sponsors.map(s => `
        <div class="item-card" style="padding:10px 13px;margin-bottom:8px">
          <div class="card-main"><strong>${escapeHTML(s.name)}</strong><small>${euro(s.weeklyPay)}/sem. · ${s.weeksLeft} sem. restantes · note min. ${s.minRating}${s.strikes ? ` · ⚠ ${s.strikes}/3` : ""}</small></div>
          <button class="icon-btn sp-cancel" data-id="${s.id}">×</button>
        </div>`).join("") : `<div class="empty-card">Aucun sponsor actif.</div>`}
      <div class="eyebrow" style="margin:12px 0 6px">OFFRES</div>
      ${state.sponsorOffers.length ? state.sponsorOffers.map(o => `
        <div class="item-card" style="padding:10px 13px;margin-bottom:8px">
          <div class="card-main"><strong>${escapeHTML(o.name)}</strong><small>${euro(o.weeklyPay)}/sem. · ${o.weeks} sem. · prime ${euro(o.signBonus)} · exige note ≥ ${o.minRating}</small></div>
          <button class="primary-btn sp-sign" data-id="${o.id}">Signer</button>
        </div>`).join("") : `<div class="empty-card">Pas d'offre pour le moment (nouvelles offres toutes les 4 semaines).</div>`}
    </div>

    <div class="panel">
      <h3>Contrats & rivales</h3>
      ${state.poachOffers.map(o => {
        const w = state.wrestlers.find(x => x.id === o.wrestlerId);
        if (!w) return "";
        return `<div class="item-card poach" style="padding:10px 13px;margin-bottom:8px">
          <div class="card-main"><strong>🚨 ${escapeHTML(o.rivalAbbr)} courtise ${escapeHTML(w.ringName)}</strong><small>Offre rivale : ${euro(o.pay)}/sem. · réponse avant la sem. ${o.expiresWeek}</small></div>
          <button class="primary-btn po-match" data-id="${o.id}">Égaler</button>
          <button class="icon-btn po-let" data-id="${o.id}">×</button>
        </div>`;
      }).join("")}
      ${expiring.length ? expiring.map(w => `
        <div class="item-card" style="padding:10px 13px;margin-bottom:8px">
          <div class="card-main"><strong>${escapeHTML(w.ringName)}</strong><small>${w.contract.weeksLeft > 0 ? w.contract.weeksLeft + " sem. restantes" : "<span style=\"color:#ff737b\">Contrat expiré</span>"} · ${euro(w.contract.pay)}/sem. · moral ${w.morale ?? 80}</small></div>
          <button class="secondary-btn ct-neg" data-id="${w.id}">Renégocier</button>
        </div>`).join("") : `<div class="empty-card">Aucun contrat à gérer.</div>`}
    </div>`;

  const draft = document.getElementById("draftBtn");
  if (draft) draft.onclick = () => {
    if (!confirm("Relancer un Draft ? Les talents seront répartis entre les marques (les champions restent sur leur marque).")) return;
    const bs = brandList().map(b => b.name);
    const champs = new Set(state.titles.flatMap(t => titleHolderIds(t)));
    const pool = state.wrestlers.filter(w => w.role === "Wrestler" && !champs.has(w.id)).sort((p, q) => overallOf(q) - overallOf(p));
    pool.forEach((w, i) => { const r = i % (bs.length * 2); w.brand = bs[r < bs.length ? r : bs.length * 2 - 1 - r]; });
    pushNews(`🎲 Draft : ${pool.length} talents répartis entre ${bs.join(", ")}.`);
    save();
  };
  if (typeof bindPicsUI === "function") bindPicsUI();
  const imp = document.getElementById("importerFile");
  if (imp) imp.onchange = e => { if (e.target.files[0] && typeof openImporter === "function") openImporter(e.target.files[0]); e.target.value = ""; };
  box.querySelectorAll(".rq-yes").forEach(b => (b.onclick = () => answerRequest(b.dataset.id, true)));
  box.querySelectorAll(".rq-no").forEach(b => (b.onclick = () => answerRequest(b.dataset.id, false)));
  box.querySelectorAll(".sp-cancel").forEach(b => (b.onclick = () => {
    const s = state.sponsors.find(x => x.id === b.dataset.id);
    if (s && confirm(`Rompre le contrat avec ${s.name} ? (pénalité : 2 semaines de revenus)`)) {
      addFinanceEntry(`Pénalité de rupture : ${s.name}`, -s.weeklyPay * 2);
      state.sponsors = state.sponsors.filter(x => x.id !== s.id);
      save();
    }
  }));
  box.querySelectorAll(".sp-sign").forEach(b => (b.onclick = () => {
    const o = state.sponsorOffers.find(x => x.id === b.dataset.id);
    if (!o) return;
    if (state.sponsors.length >= 3) return alert("Maximum 3 sponsors simultanés.");
    state.sponsors.push({ id: o.id, name: o.name, weeklyPay: o.weeklyPay, weeksLeft: o.weeks, minRating: o.minRating, strikes: 0 });
    state.sponsorOffers = state.sponsorOffers.filter(x => x.id !== o.id);
    addFinanceEntry(`Prime de signature sponsor : ${o.name}`, o.signBonus);
    pushNews(`🤝 Nouveau sponsor : ${o.name} (${euro(o.weeklyPay)}/sem.).`);
    save();
  }));
  box.querySelectorAll(".ct-neg").forEach(b => (b.onclick = () => openNegotiation(b.dataset.id)));
  box.querySelectorAll(".po-match").forEach(b => (b.onclick = () => {
    const o = state.poachOffers.find(x => x.id === b.dataset.id);
    const w = o && state.wrestlers.find(x => x.id === o.wrestlerId);
    if (!w) return;
    w.contract = { type: "exclusive", pay: o.pay, weeksLeft: 26 };
    w.morale = Math.min(100, (w.morale ?? 80) + 10);
    state.poachOffers = state.poachOffers.filter(x => x.id !== o.id);
    pushNews(`✅ ${w.ringName} refuse ${o.rivalAbbr} et reste (${euro(o.pay)}/sem.).`);
    save();
  }));
  box.querySelectorAll(".po-let").forEach(b => (b.onclick = () => {
    const o = state.poachOffers.find(x => x.id === b.dataset.id);
    if (!o) return;
    const name = wName(o.wrestlerId);
    if (!confirm(`Laisser ${name} partir chez ${o.rivalAbbr} ?`)) return;
    pushNews(`👋 ${name} signe chez ${o.rivalAbbr}.`);
    releaseWrestler(o.wrestlerId, false);
    save();
  }));
}

// Tick hebdomadaire appelé par app.js au changement de semaine
function extrasWeeklyTick() {
  ensureExtrasState();
  if (typeof lifeWeeklyTick === "function") lifeWeeklyTick();
  if (typeof leagueWeeklyTick === "function") leagueWeeklyTick();
  {
    // pression du diffuseur : audience / qualité des shows TV
    const tv = getActiveBroadcaster();
    const recent = (state.tvHistory || []).filter(h => h.type === "TV").slice(-4);
    if (tv && tv.id !== "yt" && recent.length >= 4) {
      const avgR = recent.reduce((a, h) => a + h.rating, 0) / recent.length;
      const need = 35 + ((tv.reach || 1) - 0.9) * 25;
      const pr = state.promotion;
      if (avgR < need - 5) {
        pr.tvStrikes = (pr.tvStrikes || 0) + 1;
        pushNews(`📺 ${tv.name} s'inquiète de la qualité de vos shows (${Math.round(avgR)}/100, ${Math.round(need)} attendus) — avertissement ${pr.tvStrikes}/4.`);
        if (pr.tvStrikes >= 4) { pr.broadcasterId = "yt"; pr.tvStrikes = 0; pushNews(`❌ ${tv.name} rompt le contrat TV. Retour sur la plateforme gratuite.`); }
      } else if (pr.tvStrikes) pr.tvStrikes = Math.max(0, pr.tvStrikes - 1);
    }
  }
  state.arcs.filter(a => a.status === "active").forEach(a => {
    const ids = [a.w1, a.w2, EX.ARC_TYPES[a.type].tag ? a.w3 : "", EX.ARC_TYPES[a.type].tag ? a.w4 : ""].filter(Boolean);
    if (!ids.every(id => state.wrestlers.some(w => w.id === id))) { a.status = "dropped"; pushNews(`📖 Arc annulé (un participant a quitté la compagnie) : ${a.name}.`); }
    else if (state.week - (a.lastWeek || a.startedWeek) >= 6) { const rv = state.rivalries.find(r => r.id === a.rivalryId); if (rv) rv.heat = Math.max(0, rv.heat - 4); }
  });

  // Sponsors
  state.sponsors.slice().forEach(sp => {
    const ok = state.lastShowRating === null || state.lastShowRating >= sp.minRating;
    if (ok) addFinanceEntry(`Sponsor : ${sp.name} (Sem. ${state.week})`, sp.weeklyPay);
    else {
      sp.strikes = (sp.strikes || 0) + 1;
      pushNews(`⚠ ${sp.name} est mécontent de la qualité de vos shows (${sp.strikes}/3).`);
    }
    sp.weeksLeft -= 1;
    if (sp.strikes >= 3) { pushNews(`❌ ${sp.name} rompt son contrat.`); state.sponsors = state.sponsors.filter(x => x.id !== sp.id); }
    else if (sp.weeksLeft <= 0) { pushNews(`📅 Contrat sponsor terminé : ${sp.name}.`); state.sponsors = state.sponsors.filter(x => x.id !== sp.id); }
  });
  if (!state.sponsorOffers.length || state.week % 4 === 1) {
    state.sponsorOffers = EX.generateSponsorOffers(state.promotion.reputation, state.week, Math.random, state.sponsors.map(s => s.name), state.sponsorPool);
  }

  // Offres de rivales
  state.poachOffers.filter(o => o.expiresWeek < state.week).forEach(o => {
    const w = state.wrestlers.find(x => x.id === o.wrestlerId);
    if (w) { pushNews(`👋 ${w.ringName} rejoint ${o.rivalAbbr} (offre non égalée).`); releaseWrestler(w.id, false); }
  });
  state.poachOffers = state.poachOffers.filter(o => o.expiresWeek >= state.week);
  EX.rivalPoachOffers({ wrestlers: state.wrestlers, rivals: state.rivalPromotions, offers: state.poachOffers, week: state.week }).forEach(o => {
    state.poachOffers.push(o);
    pushNews(`🚨 ${o.rivalAbbr} courtise ${wName(o.wrestlerId)} !`);
  });

  // Contrats expirés : 2 semaines de grâce puis départ
  state.wrestlers.slice().forEach(w => {
    if (!w.contract || w.contract.weeksLeft > 0) return;
    if (w.contract.grace === undefined) {
      w.contract.grace = 2;
      pushNews(`📄 Le contrat de ${w.ringName} a expiré : renégocie vite !`);
    } else {
      w.contract.grace -= 1;
      if (w.contract.grace < 0) {
        const toMarket = (w.morale ?? 80) < 70;
        pushNews(toMarket ? `🚪 ${w.ringName} quitte la fédération (agent libre).` : `🚪 ${w.ringName} signe chez une fédération rivale.`);
        releaseWrestler(w.id, toMarket);
      }
    }
  });

  requestsWeeklyTick();

  // Marché vivant
  if (state.freeAgents.length < 12 && Math.random() < 0.18) {
    const fa = EX.generateFreeAgent();
    state.freeAgents.push(fa);
    pushNews(`🆕 Nouvel agent libre : ${fa.ringName} (${fa.style}).`);
  }
}

// ----------------------------------------------- THÈMES, TUTORIEL, RÉGLAGES
function ensureSettingsExtras() {
  const form = document.querySelector("#settingsDialog form");
  if (!form || document.getElementById("themeSelect")) return;
  const wrap = document.createElement("div");
  wrap.innerHTML = `
    <label>Thème
      <select id="themeSelect">${Object.entries(THEMES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("")}</select>
    </label>
    <button class="secondary-btn full" type="button" id="replayTutorialBtn" style="margin-top:10px">Revoir le tutoriel</button>`;
  form.insertBefore(wrap, form.querySelector("p"));
  document.getElementById("themeSelect").onchange = e => { state.ui.theme = e.target.value; save(); };
  document.getElementById("replayTutorialBtn").onclick = () => { document.getElementById("settingsDialog").close(); openTutorial(); };
}

const TUTORIAL = [
  { t: "Bienvenue, booker !", p: "Tu diriges une fédération de catch. Tes décisions de booking font la réputation, l'argent et les histoires de ta compagnie." },
  { t: "1 · Ton roster", p: "Charge l'univers de départ depuis l'accueil, ou crée tes catcheurs. Surveille leur moral, leur fatigue et leurs contrats." },
  { t: "2 · Booker un show", p: "Dans Booking, ajoute des matchs à la main ou lance l'Auto-Book. L'Analyse du booker te prévient des erreurs (main event sans enjeu, catcheurs épuisés…)." },
  { t: "3 · Storylines", p: "Dans Univers → Idées, l'app te propose des rivalités, des défis de titre, des trahisons et des blow-offs. Une rivalité chaude donne de meilleurs matchs." },
  { t: "4 · Gestion", p: "Signe des sponsors, renégocie les contrats et réponds aux offres des rivales avant qu'elles ne te prennent tes stars." },
  { t: "5 · Rapport de show", p: "Après chaque show, suis la soirée segment par segment : étoiles, chaleur du public, blessures et bilan financier." }
];

function openTutorial() {
  let d = document.getElementById("tutorialDialog");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "tutorialDialog";
    d.innerHTML = `<div class="tuto"><div class="eyebrow" id="tutoStep"></div><h2 id="tutoTitle"></h2><p id="tutoText" class="muted"></p>
      <div class="tuto-dots" id="tutoDots"></div>
      <div class="rp-actions"><button class="secondary-btn" type="button" id="tutoSkip">Passer</button><button class="primary-btn" type="button" id="tutoNext">Suivant</button></div></div>`;
    document.body.appendChild(d);
  }
  let i = 0;
  const draw = () => {
    const s = TUTORIAL[i];
    document.getElementById("tutoStep").textContent = `ÉTAPE ${i + 1} / ${TUTORIAL.length}`;
    document.getElementById("tutoTitle").textContent = s.t;
    document.getElementById("tutoText").textContent = s.p;
    document.getElementById("tutoDots").innerHTML = TUTORIAL.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("");
    document.getElementById("tutoNext").textContent = i === TUTORIAL.length - 1 ? "C'est parti !" : "Suivant";
  };
  const finish = () => { d.close(); if (!state.ui.tutorialDone) { state.ui.tutorialDone = true; save(); } };
  document.getElementById("tutoNext").onclick = () => { if (i >= TUTORIAL.length - 1) finish(); else { i++; draw(); } };
  document.getElementById("tutoSkip").onclick = finish;
  draw();
  if (!d.open) d.showModal();
}

// ------------------------------------------------ DEMANDES & ÉVÉNEMENTS
function requestText(r) {
  const w = wName(r.wrestlerId), t = r.targetId ? wName(r.targetId) : "";
  const title = state.titles.find(x => x.id === r.titleId);
  return {
    match_vs: `${w} demande un match contre ${t}.`,
    beat: `${w} veut battre ${t} pour lui rabattre le caquet.`,
    push: `${w} réclame un push : il veut monter en puissance.`,
    title_shot: `${w} exige un match pour ${title ? title.name : "un titre"}.`,
    title_win: `${w} veut remporter un titre.`
  }[r.type] || `${w} a une demande.`;
}

function generateRequest() {
  if (state.requests.length >= 3) return;
  const busy = new Set([...state.requests.map(r => r.wrestlerId), ...state.promises.filter(p => p.status === "active").map(p => p.wrestlerId)]);
  const cands = state.wrestlers.filter(w => w.role !== "Road Agent" && (w.injuryWeeks || 0) === 0 && !busy.has(w.id));
  if (cands.length < 2) return;
  const w = cands[Math.floor(Math.random() * cands.length)];
  const types = ["match_vs", "beat", "push"];
  if (state.titles.length) types.push("title_shot", "title_win");
  const type = types[Math.floor(Math.random() * types.length)];
  const others = state.wrestlers.filter(x => x.id !== w.id && x.role !== "Road Agent");
  const target = others[Math.floor(Math.random() * others.length)];
  const title = state.titles[Math.floor(Math.random() * state.titles.length)];
  const req = { id: crypto.randomUUID(), wrestlerId: w.id, type, targetId: ["match_vs", "beat"].includes(type) ? target.id : "", titleId: ["title_shot", "title_win"].includes(type) && title ? title.id : "", expiresWeek: state.week + 3, deadlineWeek: state.week + 8 };
  state.requests.push(req);
  pushNews(`🗣 ${requestText(req)}`);
}

const RANDOM_EVENTS = [
  () => { const w = pickHealthy(); if (!w) return null; w.injuryWeeks = 2; return `🏥 ${w.ringName} se blesse à l'entraînement (2 sem.).`; },
  () => { const w = pickHealthy(); if (!w) return null; w.popularity = Math.min(100, w.popularity + 4); w.momentum = Math.min(100, (w.momentum ?? 50) + 10); return `📱 Un moment de ${w.ringName} devient viral : popularité +4.`; },
  () => { const a = pickHealthy(), b = pickHealthy(); if (!a || !b || a.id === b.id) return null; a.morale = Math.max(5, a.morale - 8); b.morale = Math.max(5, b.morale - 8); const k = [a.id, b.id].sort().join("_"); state.chemistry[k] = (state.chemistry[k] ?? 0) - 4; return `💢 Clash créatif entre ${a.ringName} et ${b.ringName} : moral en baisse, alchimie dégradée.`; },
  () => { const w = pickHealthy(); if (!w) return null; addFinanceEntry(`Apparition médiatique : ${w.ringName}`, 500000); w.popularity = Math.min(100, w.popularity + 2); return `🎬 ${w.ringName} fait une apparition télé : +${euro(500000)} et un peu de notoriété.`; },
  () => { state.promotion.reputation = Math.max(1, state.promotion.reputation - 2); const w = pickHealthy(); if (w) w.momentum = Math.max(0, (w.momentum ?? 50) - 8); return `📉 Polémique sur les réseaux autour de ${w ? w.ringName : "la fédération"} : réputation −2.`; },
  () => { const w = state.wrestlers.find(x => x.alignment === "Face" && x.charisma >= 75); if (!w) return null; w.popularity = Math.min(100, w.popularity + 2); return `❤️ ${w.ringName} est élu fan favori de la semaine.`; },
  () => { const w = state.wrestlers.find(x => (x.contract?.weeksLeft ?? 99) <= 10 && x.morale > 30); if (!w) return null; w.morale = Math.max(5, w.morale - 10); return `📄 ${w.ringName} s'agace de son contrat et réclame une renégociation.`; },
  () => { const bonus = Math.round((300 + state.promotion.reputation * 20)) * 100; addFinanceEntry("Sponsor surprise (don exceptionnel)", bonus); return `💶 Un sponsor offre une prime exceptionnelle : +${euro(bonus)}.`; }
];
function pickHealthy() {
  const c = state.wrestlers.filter(w => (w.injuryWeeks || 0) === 0 && w.role !== "Road Agent");
  return c.length ? c[Math.floor(Math.random() * c.length)] : null;
}

function requestsWeeklyTick() {
  state.requests.filter(r => r.expiresWeek < state.week).forEach(r => {
    const w = state.wrestlers.find(x => x.id === r.wrestlerId);
    if (w) { w.morale = Math.max(5, w.morale - 6); pushNews(`😠 ${w.ringName} est frustré : sa demande est restée sans réponse.`); }
  });
  state.requests = state.requests.filter(r => r.expiresWeek >= state.week && state.wrestlers.some(w => w.id === r.wrestlerId));
  if (Math.random() < 0.3) generateRequest();
  state.promises.forEach(p => {
    if (p.status === "active" && p.type === "push") {
      const w = state.wrestlers.find(x => x.id === p.wrestlerId);
      if (w && (w.momentum ?? 50) >= 70) { p.status = "kept"; w.morale = Math.min(100, w.morale + 15); pushNews(`✅ Promesse tenue : ${w.ringName} a son push.`); }
    }
  });
  if (Math.random() < 0.3) {
    const ev = RANDOM_EVENTS[Math.floor(Math.random() * RANDOM_EVENTS.length)]();
    if (ev) pushNews(ev);
  }
}

function answerRequest(id, accept) {
  const r = state.requests.find(x => x.id === id);
  if (!r) return;
  const w = state.wrestlers.find(x => x.id === r.wrestlerId);
  if (accept) {
    state.promises.push({ id: crypto.randomUUID(), wrestlerId: r.wrestlerId, type: r.type, targetId: r.targetId, titleId: r.titleId, status: "active", deadlineWeek: r.deadlineWeek, progress: 0 });
    if (w) w.morale = Math.min(100, w.morale + 3);
    pushNews(`🤝 Promesse faite à ${w ? w.ringName : "un talent"} : ${requestText(r)}`);
  } else if (w) {
    w.morale = Math.max(5, w.morale - 4);
  }
  state.requests = state.requests.filter(x => x.id !== id);
  save();
}

function ensureAngleUI() {
  const kind = document.getElementById("segKind");
  if (!kind || kind._angleBound) return;
  kind._angleBound = true;
  const row = document.getElementById("segAngleRow");
  const upd = () => row.classList.toggle("hidden", kind.value !== "angle");
  kind.addEventListener("change", upd);
  document.getElementById("addSegmentBtn").addEventListener("click", () => {
    document.getElementById("segAngle").innerHTML = state.angleTemplates.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("");
    upd();
  });
}

// ------------------------------------------------------------ RENDU GLOBAL
let _tutorialScheduled = false;
function renderExtras() {
  ensureExtrasState();
  applyTheme();
  ensureStoryTab();
  ensureAngleUI();
  ensureSettingsExtras();
  const ts = document.getElementById("themeSelect");
  if (ts) ts.value = state.ui.theme;
  renderNews();
  renderMgmtExtras();
  if (typeof leagueRender === "function") leagueRender();
  if (!document.getElementById("utab-story").classList.contains("hidden")) renderStorylines();
  if (!state.ui.tutorialDone && !_tutorialScheduled) {
    _tutorialScheduled = true;
    setTimeout(openTutorial, 400);
  }
}

render();
