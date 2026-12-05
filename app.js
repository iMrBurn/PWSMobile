const KEY = "pwsmobile_save_v3";
const PROD_COSTS = { 1: 150000, 2: 500000, 3: 1500000, 4: 4500000 };

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseISODate(iso) {
  const [y, m, day] = (iso || todayISO()).split("-").map(Number);
  return new Date(y || 2026, (m || 1) - 1, day || 1);
}

function toISODate(dateObj) {
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
}

function addDaysISO(iso, days) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

function formatFullDateFR(iso) {
  const d = parseISODate(iso);
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function getWeekNumberFromDate(startIso, currentIso) {
  const a = parseISODate(startIso);
  const b = parseISODate(currentIso);
  const diffDays = Math.max(0, Math.floor((b - a) / 86400000));
  return Math.floor(diffDays / 7) + 1;
}

const defaults = {
  startDate: "2026-12-03",
  currentDate: "2026-12-03",
  week: 1,
  dbName: typeof DEFAULT_DATABASE !== "undefined" ? DEFAULT_DATABASE.meta.name : "Défaut",
  promotion: {
    name: "Pro Wrestling Society",
    abbr: "PWS",
    owner: "Player",
    balance: 10000000,
    reputation: 50,
    prodLevel: 1,
    broadcasterId: "yt"
  },
  wrestlers: [],
  freeAgents: typeof DEFAULT_DATABASE !== "undefined" ? structuredClone(DEFAULT_DATABASE.freeAgents) : [],
  rivalPromotions: typeof DEFAULT_DATABASE !== "undefined" ? structuredClone(DEFAULT_DATABASE.rivalPromotions) : [],
  broadcasters: typeof DEFAULT_DATABASE !== "undefined" ? structuredClone(DEFAULT_DATABASE.broadcasters) : [],
  matchTypes: typeof DEFAULT_DATABASE !== "undefined" ? structuredClone(DEFAULT_DATABASE.matchTypes) : [],
  shows: [],
  recurringShows: [],
  titles: [],
  rivalries: [],
  promises: [],
  finances: [],
  chemistry: {},
  teams: [],
  angleTemplates: typeof DEFAULT_DATABASE !== "undefined" ? structuredClone(DEFAULT_DATABASE.angleTemplates || []) : []
};

let state = load();
let currentShowFilter = "upcoming";
let selectedBookingShowId = null;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    const merged = {
      ...structuredClone(defaults),
      ...raw,
      promotion: { ...structuredClone(defaults.promotion), ...(raw.promotion || {}) }
    };
    if (!merged.startDate) merged.startDate = merged.currentDate || todayISO();
    if (!merged.currentDate) merged.currentDate = merged.startDate;
    merged.week = getWeekNumberFromDate(merged.startDate, merged.currentDate);

    merged.wrestlers = (merged.wrestlers || []).map(w => ({
      image: "", gimmick: "", finisher: "Finisher", role: "Wrestler",
      popularity: 40, morale: 80, momentum: 50, fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0,
      contract: { type: "ppa", pay: 150000, weeksLeft: 24 },
      ...w
    }));
    merged.shows = (merged.shows || []).map((s, idx) => ({
      type: "TV",
      date: s.date || addDaysISO(merged.startDate, idx * 7),
      week: s.week || idx + 1,
      venue: "Arène locale",
      capacity: 2500,
      ticketPrice: 35,
      image: "",
      status: "Programmé",
      card: [],
      result: null,
      ...s
    }));
    if (!Array.isArray(merged.recurringShows)) merged.recurringShows = [];
    if (!merged.freeAgents?.length && !raw.freeAgents && typeof DEFAULT_DATABASE !== "undefined") {
      merged.freeAgents = structuredClone(DEFAULT_DATABASE.freeAgents);
    }
    if (!merged.rivalPromotions?.length && typeof DEFAULT_DATABASE !== "undefined") {
      merged.rivalPromotions = structuredClone(DEFAULT_DATABASE.rivalPromotions);
    }
    if (!merged.broadcasters?.length && typeof DEFAULT_DATABASE !== "undefined") {
      merged.broadcasters = structuredClone(DEFAULT_DATABASE.broadcasters);
    }
    if (!merged.matchTypes?.length && typeof DEFAULT_DATABASE !== "undefined") {
      merged.matchTypes = structuredClone(DEFAULT_DATABASE.matchTypes);
    } else if (typeof DEFAULT_DATABASE !== "undefined") {
      // nouveaux types de matchs ajoutés par les mises à jour
      DEFAULT_DATABASE.matchTypes.forEach(m => { if (!merged.matchTypes.some(x => x.id === m.id)) merged.matchTypes.push(structuredClone(m)); });
    }
    if (!Array.isArray(merged.teams)) merged.teams = [];
    if (!Array.isArray(merged.angleTemplates)) {
      merged.angleTemplates = typeof DEFAULT_DATABASE !== "undefined" ? structuredClone(DEFAULT_DATABASE.angleTemplates || []) : [];
    }
    return merged;
  } catch {
    return structuredClone(defaults);
  }
}

function save() {
  try {
    state.week = getWeekNumberFromDate(state.startDate, state.currentDate);
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    alert("Stockage local plein : réduis la taille des images ou exporte ta sauvegarde JSON.");
  }
  render();
}

function euro(cents) {
  return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
}

function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function overallOf(w) {
  return Math.round(((w.inRing ?? 65) + (w.psychology ?? 65) + (w.charisma ?? 65) + (w.mic ?? 65) + (w.stamina ?? 65)) / 5);
}

function avatarHTML(img, fallbackText, w) {
  if (!img && w && typeof lookupPic === "function") img = lookupPic(w);
  if (img) return `<div class="avatar"><img src="${escapeHTML(img)}" alt=""></div>`;
  return `<div class="avatar">${escapeHTML((fallbackText || "?").slice(0, 1).toUpperCase())}</div>`;
}

function compressImageFile(file) {
  return new Promise(resolve => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 200; canvas.height = 200;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, 200, 200);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function bindImagePicker(fileInputId, previewId, urlInputSelector) {
  const fileEl = document.getElementById(fileInputId);
  const prevEl = document.getElementById(previewId);
  const urlEl = document.querySelector(urlInputSelector);
  if (!fileEl || !prevEl || !urlEl) return;
  urlEl.addEventListener("input", () => { prevEl.src = urlEl.value.trim(); });
  fileEl.addEventListener("change", async e => {
    const dataUrl = await compressImageFile(e.target.files[0]);
    if (dataUrl) { urlEl.value = dataUrl; prevEl.src = dataUrl; }
  });
}

function addFinanceEntry(label, amountCents) {
  state.promotion.balance += amountCents;
  state.finances.unshift({ id: crypto.randomUUID(), week: state.week, date: state.currentDate, label, amount: amountCents });
  if (state.finances.length > 60) state.finances.pop();
}

function getActiveBroadcaster() {
  return state.broadcasters.find(b => b.id === state.promotion.broadcasterId) || null;
}

function getChemistry(idA, idB) {
  if (!idA || !idB || idA === idB) return 0;
  const key = [idA, idB].sort().join("_");
  if (state.chemistry[key] === undefined) {
    state.chemistry[key] = Math.floor(Math.random() * 17) - 6;
  }
  return state.chemistry[key];
}

// GÉNÉRATION AUTOMATIQUE DES SHOWS RÉCURRENTS
function syncRecurringShows() {
  if (!Array.isArray(state.recurringShows) || !state.recurringShows.length) return;
  const horizonDate = addDaysISO(state.currentDate, 35);

  state.recurringShows.forEach(rule => {
    let cursor = rule.nextDate || state.currentDate;
    let guard = 0;
    while (cursor <= horizonDate && guard < 20) {
      guard += 1;
      if (cursor >= state.currentDate) {
        const exists = state.shows.some(s => s.recurringRuleId === rule.id && s.date === cursor);
        if (!exists) {
          state.shows.push({
            id: crypto.randomUUID(),
            recurringRuleId: rule.id,
            name: rule.name,
            type: rule.type || "TV",
            date: cursor,
            week: getWeekNumberFromDate(state.startDate, cursor),
            venue: rule.venue || "Arène locale",
            capacity: rule.capacity || 3000,
            ticketPrice: rule.ticketPrice || 35,
            image: "",
            pic: rule.pic || "",
            brand: rule.brand || "",
            importance: rule.importance || "",
            status: "Programmé",
            card: [],
            result: null
          });
        }
      }
      cursor = addDaysISO(cursor, rule.intervalDays || 7);
    }
    rule.nextDate = cursor;
  });
}

// CHARGEMENT DU PACK DE DÉPART (DATABASE)
document.getElementById("loadStarterDbBtn").onclick = () => {
  if (typeof DEFAULT_DATABASE === "undefined") return alert("database.js non chargé.");
  DEFAULT_DATABASE.starterRoster.forEach(t => {
    if (!state.wrestlers.some(w => w.ringName === t.ringName)) {
      state.wrestlers.push({ id: crypto.randomUUID(), image: "", momentum: 50, fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0, ...structuredClone(t) });
    }
  });
  DEFAULT_DATABASE.starterTitles.forEach(st => {
    if (!state.titles.some(t => t.name === st.name)) {
      const holder = state.wrestlers.find(w => w.ringName === st.holderName);
      state.titles.push({
        id: crypto.randomUUID(),
        name: st.name,
        image: "",
        prestige: st.prestige,
        holderId: holder ? holder.id : "",
        history: holder ? [{ id: crypto.randomUUID(), holderId: holder.id, holderName: holder.ringName, startWeek: state.week, endWeek: null, showName: "Début de partie" }] : [],
        titleMatches: []
      });
    }
  });
  DEFAULT_DATABASE.starterRivalries.forEach(sr => {
    const w1 = state.wrestlers.find(w => w.ringName === sr.w1Name);
    const w2 = state.wrestlers.find(w => w.ringName === sr.w2Name);
    const title = state.titles.find(t => t.name === sr.titleName);
    if (w1 && w2) {
      state.rivalries.push({ id: crypto.randomUUID(), w1: w1.id, w2: w2.id, heat: sr.heat, titleId: title ? title.id : "" });
    }
  });
  if (Array.isArray(DEFAULT_DATABASE.starterTeams)) {
    DEFAULT_DATABASE.starterTeams.forEach(tm => {
      if (!state.teams.some(x => x.name === tm.name)) {
        state.teams.push({ id: crypto.randomUUID(), ...structuredClone(tm) });
      }
    });
  }
  if (!state.recurringShows.length) {
    state.recurringShows.push({
      id: crypto.randomUUID(),
      name: "PWS Weekly TV",
      type: "TV",
      intervalDays: 7,
      nextDate: state.currentDate,
      venue: "Zénith de Paris",
      capacity: 4500,
      ticketPrice: 35
    });
  }
  syncRecurringShows();
  save();
};

// NAVIGATION
function go(tab) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === tab));
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  if (tab === "booking") renderBooking();
}
document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => go(b.dataset.tab)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));
document.getElementById("settingsBtn").onclick = () => document.getElementById("settingsDialog").showModal();

// MOTEUR CALENDRIER JOUR PAR JOUR + SEMAINE PWS
function advanceSimulationDays(daysCount) {
  for (let i = 0; i < daysCount; i++) {
    const prevWeek = getWeekNumberFromDate(state.startDate, state.currentDate);
    state.currentDate = addDaysISO(state.currentDate, 1);
    const nextWeek = getWeekNumberFromDate(state.startDate, state.currentDate);
    state.week = nextWeek;

    state.wrestlers.forEach(w => {
      w.fatigue = Math.max(0, (w.fatigue || 0) - 4);
    });

    if (nextWeek > prevWeek) {
      const tv = getActiveBroadcaster();
      if (tv && tv.weeklyPay > 0) {
        addFinanceEntry(`Droits TV : ${tv.name} (Sem. ${state.week})`, tv.weeklyPay);
      }

      let exclusiveWages = 0;
      state.wrestlers.forEach(w => {
        if (w.injuryWeeks > 0) w.injuryWeeks -= 1;
        if (w.contract?.type === "exclusive") exclusiveWages += w.contract.pay || 0;
        if (w.contract && w.contract.weeksLeft > 0) {
          w.contract.weeksLeft -= 1;
          if (w.contract.weeksLeft === 0) w.morale = Math.max(10, w.morale - 15);
        }
      });
      if (exclusiveWages > 0) {
        addFinanceEntry(`Salaires exclusifs (Sem. ${state.week})`, -exclusiveWages);
      }
      // frais généraux : voyages, staff, locaux — proportionnels à la taille de la compagnie
      const overhead = Math.round(exclusiveWages * 2.2 + Math.pow(state.promotion.reputation / 100, 3) * 400000000);
      if (overhead > 0) addFinanceEntry(`Frais généraux (Sem. ${state.week})`, -overhead);

      state.rivalries.forEach(r => PWSEngine.rivalryWeeklyDecay(r, state.week));
      if (typeof extrasWeeklyTick === "function") extrasWeeklyTick();
      state.wrestlers.forEach(w => PWSEngine.weeklyProgression(w));

      state.rivalPromotions.forEach(rp => {
        const delta = Math.floor(Math.random() * 3) - 1;
        rp.reputation = Math.max(10, Math.min(98, rp.reputation + delta));
      });

      state.promises.forEach(p => {
        if (p.status === "active" && state.week > p.deadlineWeek) {
          p.status = "broken";
          const w = state.wrestlers.find(x => x.id === p.wrestlerId);
          if (w) w.morale = Math.max(5, w.morale - 25);
        }
      });
    }
  }
  syncRecurringShows();
  save();
}

function ensureDayAdvanceButtons() {
  const topActions = document.querySelector(".topbar-actions");
  const advWeekBtn = document.getElementById("advanceWeekBtn");
  if (topActions && advWeekBtn && !document.getElementById("advanceDayBtn")) {
    advWeekBtn.textContent = "+7j";
    const dayBtn = document.createElement("button");
    dayBtn.className = "pill-btn";
    dayBtn.id = "advanceDayBtn";
    dayBtn.textContent = "+1j";
    dayBtn.title = "Avancer d'un jour";
    dayBtn.onclick = () => advanceSimulationDays(1);
    topActions.insertBefore(dayBtn, advWeekBtn);
  }
}

document.getElementById("advanceWeekBtn").onclick = () => advanceSimulationDays(7);

// RENDU GLOBAL
function render() {
  ensureDayAdvanceButtons();
  ensureUniverseExtUI();
  ensureQuickDbEditorUI();

  state.week = getWeekNumberFromDate(state.startDate, state.currentDate);
  document.getElementById("currentDateLabel").textContent = `${formatFullDateFR(state.currentDate).toUpperCase()} · SEM. ${state.week}`;
  document.getElementById("fedAbbrBadge").textContent = `${state.promotion.abbr} · DIRECTION`;
  document.getElementById("promotionTitle").textContent = state.promotion.name;
  document.getElementById("activeDbName").textContent = state.dbName || "Défaut";
  document.getElementById("wrestlerCount").textContent = state.wrestlers.length;

  document.getElementById("starterPackBanner").classList.toggle("hidden", state.wrestlers.length > 0);

  const tv = getActiveBroadcaster();
  document.getElementById("broadcasterStat").textContent = tv ? tv.name : "Aucun";
  document.getElementById("tvPayStat").textContent = tv ? `${euro(tv.weeklyPay)} / sem.` : "€0 / sem.";
  document.getElementById("balance").textContent = euro(state.promotion.balance);
  document.getElementById("reputation").textContent = state.promotion.reputation;
  document.getElementById("championSummary").textContent = `${state.titles.length} titre(s) actif(s)`;

  const upcomingShows = state.shows
    .filter(s => s.status !== "Terminé")
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.week - b.week));
  const next = upcomingShows[0];
  const nextBox = document.getElementById("nextShow");
  if (next) {
    nextBox.className = "show-card";
    nextBox.innerHTML = `
      ${avatarHTML(next.image, next.name)}
      <div class="card-main">
        <strong>${escapeHTML(next.name)} <span class="badge">${escapeHTML(next.type)}</span></strong>
        <small>${escapeHTML(next.date || `Sem. ${next.week}`)} · ${escapeHTML(next.venue)} · ${(next.card || []).length} segment(s)</small>
      </div>
      <button class="primary-btn" id="dashBookBtn">Booker</button>
    `;
    document.getElementById("dashBookBtn").onclick = () => { selectedBookingShowId = next.id; go("booking"); };
  } else {
    nextBox.className = "empty-card";
    nextBox.textContent = "Aucun show programmé. Crée ton prochain événement dans l'onglet Shows.";
  }

  renderAlerts();
  renderRoster();
  renderShows();
  renderUniverse();
  renderTeamsPane();
  renderFederation();
  if (typeof renderExtras === "function") renderExtras();
}

function renderAlerts() {
  const box = document.getElementById("dashboardAlerts");
  const alerts = [];
  state.wrestlers.filter(w => w.injuryWeeks > 0).forEach(w => {
    alerts.push(`🏥 <strong>${escapeHTML(w.ringName)}</strong> est blessé (${w.injuryWeeks} sem. d'arrêt).`);
  });
  state.promises.filter(p => p.status === "active").forEach(p => {
    const w = state.wrestlers.find(x => x.id === p.wrestlerId);
    if (w) alerts.push(`⏳ Promesse à <strong>${escapeHTML(w.ringName)}</strong> (${promiseLabel(p)}) — Sem. ${p.deadlineWeek} max`);
  });
  state.wrestlers.filter(w => (w.contract?.weeksLeft ?? 99) <= 6).forEach(w => {
    alerts.push(`📄 Contrat de <strong>${escapeHTML(w.ringName)}</strong> : ${w.contract.weeksLeft} sem. restante(s) — renégocie dans Gestion.`);
  });
  box.innerHTML = alerts.length
    ? alerts.slice(0, 4).map(a => `<div class="item-card"><small style="color:#eee;font-size:12px">${a}</small></div>`).join("")
    : `<div class="empty-card">Vestiaire calme : aucune blessure ni urgence contractuelle.</div>`;
}

// ROSTER
function syncBrandFilter() {
  const sel = document.getElementById("rosterFilter");
  if (!sel) return;
  const want = brandList().map(b => b.name);
  const have = [...sel.options].filter(o => o.value.startsWith("brand:")).map(o => o.value.slice(6));
  if (want.join("|") === have.join("|")) return;
  [...sel.options].filter(o => o.value.startsWith("brand:")).forEach(o => o.remove());
  want.forEach(n => { const o = document.createElement("option"); o.value = "brand:" + n; o.textContent = "Marque : " + n; sel.appendChild(o); });
}

function renderRoster() {
  syncBrandFilter();
  const q = (document.getElementById("rosterSearch").value || "").toLowerCase();
  const filter = document.getElementById("rosterFilter").value;
  const list = document.getElementById("rosterList");
  list.innerHTML = "";

  const heldTitlesMap = {};
  state.titles.forEach(t => {
    titleHolderIds(t).forEach(hid => {
      heldTitlesMap[hid] = heldTitlesMap[hid] || [];
      heldTitlesMap[hid].push(t.name);
    });
  });

  const rows = state.wrestlers.filter(w => {
    const matchText = (w.ringName || "").toLowerCase().includes(q) || (w.gimmick || "").toLowerCase().includes(q) || (w.style || "").toLowerCase().includes(q) || (w.role || "").toLowerCase().includes(q);
    if (!matchText) return false;
    if (filter === "Face" || filter === "Heel") return w.alignment === filter;
    if (filter === "champ") return Boolean(heldTitlesMap[w.id]?.length);
    if (filter === "injured") return (w.injuryWeeks || 0) > 0;
    if (filter === "expiring") return (w.contract?.weeksLeft ?? 99) <= 4;
    if (filter.startsWith("brand:")) return (w.brand || "") === filter.slice(6);
    if (filter === "unhappy") return (w.morale ?? 80) < 50;
    if (filter === "tired") return (w.fatigue || 0) >= 50;
    if (filter === "rookie") return (w.age || 30) <= 25;
    if (filter === "vets") return (w.age || 30) >= 38;
    if (filter === "Female" || filter === "Male") return (w.gender || "Male") === filter;
    return true;
  });
  const sortKey = document.getElementById("rosterSort") ? document.getElementById("rosterSort").value : "name";
  const sorters = {
    name: byName, ovr: (x, y) => overallOf(y) - overallOf(x),
    push: (x, y) => (+y.push || 0) - (+x.push || 0) || byName(x, y),
    morale: (x, y) => (x.morale ?? 80) - (y.morale ?? 80), fatigue: (x, y) => (y.fatigue || 0) - (x.fatigue || 0),
    momentum: (x, y) => (y.momentum ?? 50) - (x.momentum ?? 50), pop: (x, y) => (y.popularity || 0) - (x.popularity || 0),
    age: (x, y) => (y.age || 0) - (x.age || 0)
  };
  rows.sort(sorters[sortKey] || byName);

  if (!rows.length) {
    list.innerHTML = `<div class="empty-card">Aucun talent trouvé.</div>`;
    return;
  }

  rows.forEach(w => {
    const ovr = overallOf(w);
    const titles = heldTitlesMap[w.id] || [];
    const alignClass = w.alignment === "Face" ? "face" : w.alignment === "Heel" ? "heel" : "";
    const el = document.createElement("article");
    el.className = "wrestler-card";
    el.innerHTML = `
      ${avatarHTML(w.image, w.ringName, w)}
      <div class="card-main">
        <strong>${escapeHTML(w.ringName)} ${w.role !== "Wrestler" ? `<span class="badge">${escapeHTML(w.role)}</span>` : ""}</strong>
        <small>${escapeHTML(w.style)}${w.brand ? " · " + escapeHTML(w.brand) : ""} · Pop ${w.popularity} · Mom. ${w.momentum ?? 50} · Moral ${w.morale}%${w.push ? " · " + escapeHTML(w.push) : ""}</small>
        <div class="badge-row">
          <span class="badge ${alignClass}">${escapeHTML(w.alignment)}</span>
          <span class="badge">${w.contract?.type === "exclusive" ? "Exclusif" : "PPA"} · ${euro(w.contract?.pay || 0)} (${w.contract?.weeksLeft ?? 0}s)</span>
          ${w.injuryWeeks > 0 ? `<span class="badge heel">Blessé (${w.injuryWeeks}s)</span>` : ""}
          ${titles.map(t => `<span class="badge gold">🏆 ${escapeHTML(t)}</span>`).join("")}
        </div>
      </div>
      <div class="rating">${ovr}<small>OVR</small></div>
    `;
    el.onclick = () => openWrestlerDetail(w.id);
    list.appendChild(el);
  });
}

function openWrestlerDetail(id) {
  const w = state.wrestlers.find(x => x.id === id);
  if (!w) return;
  const dlg = document.getElementById("wrestlerDetailDialog");
  const held = state.titles.filter(t => titleHolderIds(t).includes(w.id)).map(t => t.name).join(", ") || "Aucun";
  const nextAlign = w.alignment === "Face" ? "Heel" : w.alignment === "Heel" ? "Tweener" : "Face";

  document.getElementById("wrestlerDetailContent").innerHTML = `
    <div class="dialog-head">
      <div style="display:flex;gap:12px;align-items:center">
        ${avatarHTML(w.image, w.ringName, w)}
        <div>
          <div class="eyebrow">${escapeHTML(w.role || "Wrestler")} · ${escapeHTML(w.alignment)} · ${escapeHTML(w.style)}</div>
          <h2>${escapeHTML(w.ringName)}</h2>
        </div>
      </div>
      <button class="close-btn" onclick="document.getElementById('wrestlerDetailDialog').close()">✕</button>
    </div>
    <p class="muted"><strong>Gimmick :</strong> ${escapeHTML(w.gimmick || "Classique")} · <strong>Finisher :</strong> ${escapeHTML(w.finisher || "Finisher")}</p>
    <p class="muted"><strong>Titres :</strong> ${escapeHTML(held)} · <strong>Palmarès :</strong> ${w.wins || 0}V - ${w.losses || 0}D · <strong>Momentum :</strong> ${w.momentum ?? 50}/100</p>
    <div class="stats-grid" style="margin:12px 0">
      <div class="stat"><span>IN-RING</span><strong>${w.inRing}</strong></div>
      <div class="stat"><span>PSYCHOLOGIE</span><strong>${w.psychology}</strong></div>
      <div class="stat"><span>CHARISME</span><strong>${w.charisma}</strong></div>
      <div class="stat"><span>MICRO</span><strong>${w.mic}</strong></div>
      <div class="stat"><span>POPULARITÉ</span><strong>${w.popularity}</strong></div>
      <div class="stat"><span>ÉTAT</span><strong>${w.morale}%</strong><small>Fatigue ${w.fatigue || 0}%${w.injuryWeeks ? ` · Blessé ${w.injuryWeeks}s` : ""}</small></div>
    </div>
    ${w.finisher || (w.moves && w.moves.length) ? `<div class="segment-res"><strong>Prises</strong><p class="muted">${w.finisher ? "Finisher : <strong>" + escapeHTML(w.finisher) + "</strong>" : ""}${w.moves && w.moves.length ? "<br>Signatures : " + w.moves.map(escapeHTML).join(", ") : ""}</p></div>` : ""}
    ${typeof lifeDetailHTML === "function" ? lifeDetailHTML(w) : ""}
    <div class="panel">
      <h3>Booking & Gimmick (PWS)</h3>
      <div class="two-col">
        <button class="secondary-btn" id="turnAlignBtn">Turn → ${nextAlign}</button>
        <button class="secondary-btn" id="changeGimmickBtn">Changer Gimmick</button>
      </div>
    </div>
    <div class="panel">
      <h3>Contrat (${w.contract?.type === "exclusive" ? "Exclusif" : "PPA"} · ${euro(w.contract?.pay || 0)})</h3>
      <div class="two-col">
        <button class="secondary-btn" id="renewContractBtn">Prolonger (+24 sem.)</button>
        <button class="primary-btn" id="editWrestlerBtn">Modifier profil</button>
      </div>
      <button class="danger-btn full" id="releaseWrestlerBtn">Libérer (retour Agents Libres)</button>
    </div>
  `;

  document.getElementById("turnAlignBtn").onclick = () => {
    w.alignment = nextAlign;
    w.popularity = Math.min(100, (w.popularity || 40) + 2);
    w.momentum = Math.min(100, (w.momentum ?? 50) + 5);
    dlg.close(); save();
  };
  document.getElementById("changeGimmickBtn").onclick = () => {
    const g = prompt("Nouveau gimmick :", w.gimmick || "");
    if (g !== null) { w.gimmick = g.trim(); dlg.close(); save(); }
  };
  document.getElementById("renewContractBtn").onclick = () => {
    w.contract.weeksLeft = (w.contract.weeksLeft || 0) + 24;
    w.morale = Math.min(100, w.morale + 10);
    dlg.close(); save();
  };
  document.getElementById("editWrestlerBtn").onclick = () => { dlg.close(); openWrestlerForm(w); };
  document.getElementById("releaseWrestlerBtn").onclick = () => {
    if (confirm(`Libérer ${w.ringName} ? Il rejoindra les Agents Libres.`)) {
      state.titles.forEach(t => { if (t.holderId === w.id) t.holderId = ""; if (t.holder2Id === w.id) t.holder2Id = ""; });
      state.freeAgents.unshift({ ...w, askingPay: w.contract?.pay || 200000 });
      state.wrestlers = state.wrestlers.filter(x => x.id !== w.id);
      dlg.close(); save();
    }
  };
  dlg.showModal();
}

function openWrestlerForm(w = null) {
  const form = document.getElementById("wrestlerForm");
  form.reset();
  document.getElementById("wrestlerDialogTitle").textContent = w ? "Modifier le talent" : "Nouveau talent";
  form.elements.id.value = w ? w.id : "";
  form.elements.imageUrl.value = w?.image || "";
  document.getElementById("wrestlerPreview").src = w?.image || "";
  form.elements.ringName.value = w?.ringName || "";
  form.elements.role.value = w?.role || "Wrestler";
  form.elements.brand.innerHTML = `<option value="">Aucune / toutes</option>` + brandList().map(b => `<option value="${escapeHTML(b.name)}">${escapeHTML(b.name)}</option>`).join("");
  form.elements.brand.value = w?.brand || "";
  form.elements.gimmick.value = w?.gimmick || "";
  form.elements.finisher.value = w?.finisher || "";
  form.elements.age.value = w?.age || 27;
  form.elements.alignment.value = w?.alignment || "Face";
  form.elements.style.value = w?.style || "Polyvalent";
  form.elements.contractType.value = w?.contract?.type || "ppa";
  form.elements.pay.value = Math.round((w?.contract?.pay || 200000) / 100);
  form.elements.weeksLeft.value = w?.contract?.weeksLeft ?? 24;

  ["popularity", "inRing", "psychology", "charisma", "mic", "stamina", "morale"].forEach(k => {
    const val = w ? (w[k] ?? 65) : (k === "popularity" ? 40 : k === "morale" ? 85 : 65);
    form.elements[k].value = val;
    document.querySelector(`#wrestlerForm [data-out="${k}"]`).textContent = val;
  });
  document.getElementById("wrestlerDialog").showModal();
}

document.getElementById("rosterSearch").addEventListener("input", renderRoster);
document.getElementById("rosterFilter").addEventListener("change", renderRoster);
document.getElementById("rosterSort").addEventListener("change", renderRoster);
document.getElementById("addWrestlerBtn").onclick = () => openWrestlerForm(null);

document.querySelectorAll('input[type="range"]').forEach(r => {
  r.addEventListener("input", () => {
    const out = r.closest("form")?.querySelector(`[data-out="${r.name}"]`);
    if (out) out.textContent = r.value;
  });
});

document.getElementById("wrestlerForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const id = f.get("id");
  const ringName = (f.get("ringName") || "").trim();
  if (!ringName) return;
  const payload = {
    ringName, role: f.get("role"), brand: f.get("brand") || "", image: (f.get("imageUrl") || "").trim(),
    gimmick: (f.get("gimmick") || "").trim(), finisher: (f.get("finisher") || "").trim() || "Finisher",
    age: +f.get("age"), alignment: f.get("alignment"), style: f.get("style"),
    popularity: +f.get("popularity"), inRing: +f.get("inRing"), psychology: +f.get("psychology"),
    charisma: +f.get("charisma"), mic: +f.get("mic"), stamina: +f.get("stamina"), morale: +f.get("morale"),
    contract: { type: f.get("contractType"), pay: Math.max(0, Math.round(Number(f.get("pay") || 0) * 100)), weeksLeft: Math.max(1, +f.get("weeksLeft")) }
  };
  if (id) {
    const idx = state.wrestlers.findIndex(x => x.id === id);
    if (idx !== -1) state.wrestlers[idx] = { ...state.wrestlers[idx], ...payload };
  } else {
    state.wrestlers.push({ id: crypto.randomUUID(), momentum: 50, fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0, ...payload });
  }
  document.getElementById("wrestlerDialog").close();
  save();
});

// SHOWS AVEC DATE RÉELLE + SHOWS RÉCURRENTS
document.querySelectorAll("#showTabs .seg").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll("#showTabs .seg").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentShowFilter = btn.dataset.showfilter;
    renderShows();
  };
});

function renderShows() {
  const list = document.getElementById("showList");
  list.innerHTML = "";
  const filtered = state.shows
    .filter(s => currentShowFilter === "completed" ? s.status === "Terminé" : s.status !== "Terminé")
    .sort((a, b) => currentShowFilter === "completed"
      ? (b.date || "").localeCompare(a.date || "") || (b.week - a.week)
      : (a.date || "").localeCompare(b.date || "") || (a.week - b.week));

  if (!filtered.length) {
    list.innerHTML = `<div class="empty-card">${currentShowFilter === "completed" ? "Aucun show terminé." : "Aucun show programmé."}</div>`;
    return;
  }

  filtered.forEach(s => {
    const el = document.createElement("article");
    el.className = "show-card";
    const rightAction = s.status === "Terminé"
      ? `<div class="rating">${s.result?.rating || "-"}<small>/100</small></div>`
      : `<button class="primary-btn book-btn">Booker</button>`;
    el.innerHTML = `
      ${avatarHTML(s.image, s.name, s)}
      <div class="card-main">
        <strong>${escapeHTML(s.name)} <span class="badge ${s.type === "PPV" ? "gold" : ""}">${escapeHTML(s.type)}</span></strong>
        <small>${escapeHTML(s.date || `Sem. ${s.week}`)} · ${escapeHTML(s.venue)} (${s.capacity} pl.)</small>
        <small style="display:block">${s.status === "Terminé" ? `Affluence : ${s.result?.attendance || 0} · Bilan : ${euro(s.result?.net || 0)}` : `${(s.card || []).length} segment(s)`}</small>
      </div>
      ${rightAction}
      <button class="icon-btn delete-s">×</button>
    `;
    const bookBtn = el.querySelector(".book-btn");
    if (bookBtn) bookBtn.onclick = () => { selectedBookingShowId = s.id; go("booking"); };
    el.querySelector(".delete-s").onclick = () => { if (confirm(`Supprimer ${s.name} ?`)) { state.shows = state.shows.filter(x => x.id !== s.id); save(); } };
    list.appendChild(el);
  });
}

document.getElementById("addShowBtn").onclick = () => {
  const form = document.getElementById("showForm");
  form.reset();
  document.getElementById("showPreview").src = "";
  let dateInput = form.querySelector('[name="showDate"]');
  let recurInput = form.querySelector('[name="recurringDays"]');
  if (!dateInput) {
    const lbl = document.createElement("label");
    lbl.textContent = "Date réelle du show";
    dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.name = "showDate";
    lbl.appendChild(dateInput);

    const rLbl = document.createElement("label");
    rLbl.textContent = "Récurrence (0 = ponctuel, 7 = hebdo, 28 = mensuel)";
    recurInput = document.createElement("input");
    recurInput.type = "number";
    recurInput.min = "0";
    recurInput.max = "90";
    recurInput.name = "recurringDays";
    recurInput.value = "0";
    rLbl.appendChild(recurInput);

    const submitBtn = form.querySelector('button[type="submit"]');
    form.insertBefore(lbl, submitBtn);
    form.insertBefore(rLbl, submitBtn);
  }
  dateInput.value = state.currentDate;
  recurInput.value = "0";
  form.elements.week.value = state.week;
  document.getElementById("showDialog").showModal();
};

document.getElementById("showForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const chosenDate = f.get("showDate") || state.currentDate;
  const intervalDays = Math.max(0, Number(f.get("recurringDays") || 0));
  const computedWeek = f.get("showDate")
    ? getWeekNumberFromDate(state.startDate, chosenDate)
    : Math.max(1, +f.get("week"));
  const name = f.get("name").trim();
  const type = f.get("type");
  const venue = (f.get("venue") || "Arène locale").trim();
  const capacity = Math.max(100, +f.get("capacity"));
  const ticketPrice = Math.max(5, +f.get("ticketPrice"));

  let ruleId = "";
  if (intervalDays > 0) {
    ruleId = crypto.randomUUID();
    state.recurringShows.push({
      id: ruleId,
      name,
      type,
      intervalDays,
      nextDate: chosenDate,
      venue,
      capacity,
      ticketPrice
    });
  }

  state.shows.push({
    id: crypto.randomUUID(),
    recurringRuleId: ruleId,
    name,
    image: (f.get("imageUrl") || "").trim(),
    type,
    date: chosenDate,
    week: computedWeek,
    venue,
    capacity,
    ticketPrice,
    status: "Programmé",
    card: [],
    result: null
  });
  if (intervalDays > 0) syncRecurringShows();
  document.getElementById("showDialog").close();
  save();
});

// BOOKING AVANCÉ PWS PC + AUTO-BOOKING
function renderBooking() {
  const sel = document.getElementById("bookingShowSelect");
  const upcoming = state.shows
    .filter(s => s.status !== "Terminé")
    .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.week - b.week));
  sel.innerHTML = "";

  if (!upcoming.length) {
    sel.innerHTML = `<option value="">Aucun show programmé</option>`;
    document.getElementById("bookingWorkspace").classList.add("hidden");
    document.getElementById("bookingShowMeta").textContent = "Crée d'abord un show dans l'onglet Shows.";
    return;
  }

  upcoming.forEach(s => {
    const o = document.createElement("option");
    o.value = s.id;
    o.textContent = `${s.date || `Sem. ${s.week}`} — ${s.name} (${s.type})`;
    sel.appendChild(o);
  });

  if (selectedBookingShowId && upcoming.some(s => s.id === selectedBookingShowId)) sel.value = selectedBookingShowId;
  else { selectedBookingShowId = upcoming[0].id; sel.value = selectedBookingShowId; }

  const show = upcoming.find(s => s.id === sel.value);
  document.getElementById("bookingWorkspace").classList.remove("hidden");
  document.getElementById("bookingShowMeta").textContent = `${show.date || `Sem. ${show.week}`} · ${show.venue} · Capacité ${show.capacity} · Billet ${show.ticketPrice}€`;

  const addSegBtn = document.getElementById("addSegmentBtn");
  if (addSegBtn && addSegBtn.parentElement && !document.getElementById("autoBookShowBtn")) {
    const autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.className = "secondary-btn";
    autoBtn.id = "autoBookShowBtn";
    autoBtn.textContent = "🤖 Auto-Book";
    autoBtn.onclick = () => autoBookShow(state.shows.find(s => s.id === selectedBookingShowId));
    addSegBtn.parentElement.insertBefore(autoBtn, addSegBtn);
  }

  const card = show.card || [];
  document.getElementById("cardCount").textContent = card.length;
  const list = document.getElementById("bookingCardList");
  list.innerHTML = "";

  if (!card.length) {
    list.innerHTML = `<div class="empty-card">La carte est vide. Ajoute des matchs/angles ou lance Auto-Book.</div>`;
  } else {
    card.forEach((seg, idx) => {
      const isMainEvent = idx === card.length - 1;
      const titleObj = state.titles.find(t => t.id === seg.titleId);
      const ra = state.wrestlers.find(w => w.id === seg.roadAgentId);
      const el = document.createElement("article");
      el.className = "item-card";
      el.innerHTML = `
        <div class="avatar">${isMainEvent ? "ME" : idx + 1}</div>
        <div class="card-main">
          <strong>${escapeHTML(formatSegmentTitle(seg))}</strong>
          <small>${seg.duration} min · ${escapeHTML(seg.finish)} ${ra ? `· Agent : ${escapeHTML(ra.ringName)}` : ""} ${titleObj ? `· 🏆 ${escapeHTML(titleObj.name)}` : ""}</small>
        </div>
        <div style="display:flex;flex-direction:column;gap:2px">
          <button class="icon-btn up-seg" ${idx === 0 ? "disabled" : ""} aria-label="Monter">▲</button>
          <button class="icon-btn dn-seg" ${idx === card.length - 1 ? "disabled" : ""} aria-label="Descendre">▼</button>
        </div>
        <button class="icon-btn del-seg">×</button>
      `;
      el.querySelector(".del-seg").onclick = () => { show.card.splice(idx, 1); save(); renderBooking(); };
      el.querySelector(".up-seg").onclick = () => { if (idx > 0) { [show.card[idx - 1], show.card[idx]] = [show.card[idx], show.card[idx - 1]]; save(); renderBooking(); } };
      el.querySelector(".dn-seg").onclick = () => { if (idx < show.card.length - 1) { [show.card[idx + 1], show.card[idx]] = [show.card[idx], show.card[idx + 1]]; save(); renderBooking(); } };
      list.appendChild(el);
    });
  }

  const avgPop = state.wrestlers.length ? state.wrestlers.reduce((a, b) => a + (b.popularity || 40), 0) / state.wrestlers.length : 35;
  const tv = getActiveBroadcaster();
  const fillRate = Math.min(1, Math.max(0.25, (state.promotion.reputation * 0.6 + avgPop * 0.5) / 100));
  const estAttendance = Math.round(show.capacity * fillRate);
  const estEco = PWSEngine.showEconomy({ type: show.type, reputation: state.promotion.reputation, rating: 65, capacity: show.capacity, ticketPrice: show.ticketPrice, participants: state.wrestlers.slice().sort((p, q) => q.popularity - p.popularity).slice(0, 6), broadcaster: tv, importance: ({ Unimportant: 0.5, Normal: 1, High: 1.2, Huge: 1.5 })[show.importance] || 1 });
  const estRev = estEco.revenue;

  const usedIds = new Set(card.flatMap(c => PWSEngine.segIds(c, state.matchTypes)));
  let ppaWages = 0;
  usedIds.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w && w.contract?.type === "ppa") ppaWages += w.contract.pay || 0;
  });
  const prodCost = PROD_COSTS[state.promotion.prodLevel || 1] * (show.type === "PPV" ? 2 : 1);

  document.getElementById("estRevenue").textContent = `${euro(estRev)} (~${estEco.attendance} spect.)`;
  document.getElementById("estCost").textContent = euro(prodCost + ppaWages);
  if (typeof renderBookingExtras === "function") renderBookingExtras(show);
}

function autoBookShow(show) {
  if (!show) return;
  const elig = eligibleFor(show);
  const pool = elig.filter(w => (w.injuryWeeks || 0) === 0 && w.role !== "Road Agent");
  if (pool.length < 2) return alert("Il faut au moins 2 catcheurs disponibles pour Auto-Book.");
  if ((show.card || []).length && !confirm("Remplacer la carte actuelle par une carte générée ?")) return;
  const segs = PWSEngine.autoBookCard({
    arcs: state.arcs || [], wrestlers: elig, rivalries: state.rivalries, titles: state.titles.filter(t => !showBrand(show) || !t.brand || t.brand === showBrand(show)), teams: state.teams,
    matchTypes: state.matchTypes, maxSegments: show.type === "PPV" ? 6 : 4
  });
  if (!segs.length) return alert("Impossible de générer une carte avec le roster actuel.");
  show.card = segs;
  save();
  renderBooking();
}

document.getElementById("bookingShowSelect").addEventListener("change", e => { selectedBookingShowId = e.target.value; renderBooking(); });

const brandList = () => (state.promotion.brands || []);
const showBrand = show => (show && show.brand) || "";
/** Talents réservables sur un show : sa marque + les talents sans marque (sauf si « tous » est coché). */
function eligibleFor(show, all) {
  const b = showBrand(show);
  const base = state.wrestlers;
  if (!b || all || (state.ui && state.ui.allBrands)) return base;
  return base.filter(w => !w.brand || w.brand === b);
}
const titleHolderIds = t => [t.holderId, t.holder2Id].filter(Boolean);
const titleHolderLabel = t => titleHolderIds(t).map(id => wName(id)).join(" & ");
const mtOf = seg => state.matchTypes.find(m => m.id === seg.matchType);

function wName(id) {
  return state.wrestlers.find(w => w.id === id)?.ringName || "Inconnu";
}

function formatSegmentTitle(seg) {
  if (seg.kind === "angle") return `Angle : ${state.angleTemplates.find(t => t.id === seg.angleId)?.name || "Segment"} — ${wName(seg.w1)} & ${wName(seg.w2)}`;
  if (seg.kind === "promo") return `Angle Promo : ${wName(seg.w1)} & ${wName(seg.w2)}`;
  if (seg.kind === "brawl") return `Angle Bagarre : ${wName(seg.w1)} vs ${wName(seg.w2)}`;
  const mt = state.matchTypes.find(m => m.id === seg.matchType);
  const prefix = mt && mt.id !== "1v1" ? `[${mt.name}] ` : "";
  const sides = PWSEngine.segSides(seg, mt);
  if (sides.flat().length > 6 && !(mt && mt.sizes)) return `${prefix || "[" + (mt ? mt.name : "Match") + "] "}${sides.length} participants`;
  return prefix + sides.map(s => s.map(wName).join(" & ")).join(" vs ");
}

let multiPick = [];
let segWinnerHTML0 = "";
const byName = (x, y) => String(x.ringName).localeCompare(String(y.ringName), "fr", { sensitivity: "base" });
const titleMark = w => { const t = state.titles.filter(t => t.holderId === w.id || t.holder2Id === w.id); return t.length ? " 🏆" : ""; };
const wLabel = w => `${w.ringName}${titleMark(w)} (OVR ${overallOf(w)})`;
const segAvailable = () => eligibleFor(state.shows.find(s => s.id === selectedBookingShowId)).filter(w => (w.injuryWeeks || 0) === 0).sort(byName);
function multiCfg(mt) {
  if (PWSEngine.layoutOf(mt) !== "multi") return null;
  if (mt.sizes) { const n = mt.sizes.reduce((a, b) => a + b, 0); return { teams: mt.sizes, min: n, max: n, def: n }; }
  const f = mt.free || { min: 3, max: 8, def: 4 };
  return { free: true, min: f.min, max: f.max, def: f.def };
}
function renderMulti() {
  const mt = state.matchTypes.find(m => m.id === document.getElementById("segMatchType").value);
  const cfg = multiCfg(mt);
  const kindMatch = document.getElementById("segKind").value === "match";
  document.getElementById("multiPickRow").classList.toggle("hidden", !cfg || !kindMatch);
  if (!cfg || !kindMatch) return;
  document.getElementById("multiCount").textContent = `${multiPick.length} / ${cfg.min === cfg.max ? cfg.max : cfg.min + "–" + cfg.max}`;
  const letters = "ABCDEF";
  document.getElementById("multiTeams").textContent = cfg.teams ? (() => { let i = 0; return cfg.teams.map((n, k) => { const s = multiPick.slice(i, i + n); i += n; return `Équipe ${letters[k]} : ${s.map(wName).join(", ") || "—"}`; }).join(" · "); })() : "";
  document.getElementById("multiList").innerHTML = segAvailable().map(w => {
    const idx = multiPick.indexOf(w.id);
    return `<button type="button" class="item-card" data-id="${w.id}" style="padding:8px 12px;text-align:left;${idx >= 0 ? "outline:2px solid var(--accent,#e8b84a)" : ""}"><div class="card-main"><strong>${idx >= 0 ? "✔ " : ""}${escapeHTML(w.ringName)}${titleMark(w)}</strong><small>OVR ${overallOf(w)}${idx >= 0 && cfg.teams ? " · Équipe " + letters[(() => { let i = idx, k = 0; while (i >= cfg.teams[k]) { i -= cfg.teams[k]; k++; } return k; })()] : ""}</small></div></button>`;
  }).join("");
  document.querySelectorAll("#multiList button").forEach(b => b.onclick = () => {
    const id = b.dataset.id, i = multiPick.indexOf(id);
    if (i >= 0) multiPick.splice(i, 1); else if (multiPick.length < cfg.max) multiPick.push(id);
    renderMulti();
  });
  // vainqueur
  const sel = document.getElementById("segWinnerSel");
  const prev = sel.value;
  sel.innerHTML = (cfg.teams ? cfg.teams.map((_, k) => `<option value="idx:${k}">Équipe ${letters[k]} gagne</option>`).join("")
    : multiPick.map((id, k) => `<option value="idx:${k}">${escapeHTML(wName(id))} gagne</option>`).join("") || `<option value="idx:0">—</option>`) + `<option value="draw">Sans décision</option>`;
  if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
}
function refreshSegType() {
  const mt = state.matchTypes.find(m => m.id === document.getElementById("segMatchType").value);
  const kindMatch = document.getElementById("segKind").value === "match";
  const l = kindMatch ? PWSEngine.layoutOf(mt) : "1v1";
  document.getElementById("extraWrestlersRow").classList.toggle("hidden", !(l === "triple" || l === "tag"));
  const w1row = document.getElementById("segW1").closest(".two-col");
  if (w1row) w1row.classList.toggle("hidden", l === "multi");
  const sel = document.getElementById("segWinnerSel");
  if (l === "multi") {
    const cfg = multiCfg(mt);
    const av = segAvailable();
    const target = Math.min(cfg.def, cfg.max, av.length);
    if (!multiPick.length || multiPick.length > cfg.max) multiPick = av.slice(0, target).map(w => w.id);
    const dsel = document.querySelector('#segmentForm select[name=duration]');
    if (dsel && !multiPick._set) dsel.value = mt.rumble ? "60" : (mt.elim || cfg.max >= 6) ? "20" : "15";
    renderMulti();
  } else {
    document.getElementById("multiPickRow").classList.add("hidden");
    if (segWinnerHTML0) sel.innerHTML = segWinnerHTML0;
  }
}
document.getElementById("segMatchType").addEventListener("change", () => { multiPick = []; refreshSegType(); });
document.getElementById("segKind").addEventListener("change", refreshSegType);
document.getElementById("multiAuto").onclick = () => {
  const mt = state.matchTypes.find(m => m.id === document.getElementById("segMatchType").value);
  const cfg = multiCfg(mt); if (!cfg) return;
  multiPick = segAvailable().slice(0, Math.min(cfg.max, segAvailable().length)).map(w => w.id);
  renderMulti();
};

function segOptsFrom(f) {
  const notes = [...document.querySelectorAll("#segNotes input:checked")].map(i => i.value);
  const p = String(f.get("purpose") || "");
  const purpose = p ? { kind: p.split(":")[0], id: p.split(":")[1] } : null;
  return { notes, purpose, refereeId: f.get("refereeId") || "", announcerId: f.get("announcerId") || "" };
}
/** Effets des options avancées d'un segment (note, coût, risque). */
function segFxFor(seg, isMain) {
  const get = id => state.wrestlers.find(w => w.id === id);
  const mt = state.matchTypes.find(m => m.id === seg.matchType);
  const ids = seg.kind === "match" ? PWSEngine.segIds(seg, state.matchTypes) : [seg.w1, seg.w2];
  const ws = ids.map(get).filter(Boolean);
  return PWSEngine.segmentFx(seg, ws, { isMain, referee: get(seg.refereeId), staff: [get(seg.announcerId)].filter(Boolean) });
}
function fillSegOptions() {
  document.getElementById("segFinish").innerHTML = Object.entries(PWSEngine.FINISHES).filter(([k]) => k !== "promo" || true).map(([k, v]) => `<option value="${k}">${escapeHTML(v.label)}</option>`).join("");
  const all = state.wrestlers.slice().sort(byName);
  document.getElementById("segReferee").innerHTML = `<option value="">Aucun / automatique</option>` + all.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  document.getElementById("segAnnouncer").innerHTML = `<option value="">Aucun</option>` + all.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  document.getElementById("segNotes").innerHTML = Object.entries(PWSEngine.MATCH_NOTES).map(([k, v]) => `<label class="chip"><input type="checkbox" value="${k}"> ${escapeHTML(v.label)}${v.cost ? " · " + euro(v.cost) : ""}</label>`).join("");
}
function refreshPurposeOptions() {
  const sel = document.getElementById("segPurpose"); const cur = sel.value;
  const ids = PWSEngine.segIds(segDraft(), state.matchTypes).filter(Boolean);
  sel.innerHTML = `<option value="">Aucun objectif particulier</option>` + ids.flatMap(id => [`<option value="look:${id}">Faire briller ${escapeHTML(wName(id))}</option>`, `<option value="emb:${id}">Humilier ${escapeHTML(wName(id))}</option>`]).join("");
  if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
}
function segDraft() {
  const f = new FormData(document.getElementById("segmentForm"));
  const seg = { kind: f.get("kind"), matchType: f.get("matchType"), duration: +f.get("duration"), w1: f.get("w1"), w2: f.get("w2"), w3: f.get("w3"), w4: f.get("w4"), finish: f.get("finish"), titleId: f.get("titleId"), rivalryId: f.get("rivalryId"), ...segOptsFrom(f) };
  const mt = state.matchTypes.find(m => m.id === seg.matchType);
  if (seg.kind === "match" && PWSEngine.layoutOf(mt) === "multi") seg.pids = multiPick.slice();
  return seg;
}
function updateSegPreview() {
  let el = document.getElementById("segPreview");
  if (!el) { el = document.createElement("div"); el.id = "segPreview"; el.className = "insight"; const btn = document.querySelector("#segmentForm button[type=submit]"); btn.before(el); }
  const seg = segDraft();
  const ids = PWSEngine.segIds(seg, state.matchTypes);
  if (!ids.length || (seg.kind === "match" && new Set(ids).size < 2)) { el.textContent = "Note estimée : —"; return; }
  refreshPurposeOptions();
  const fx = segFxFor(seg, false);
  const p = PWSEngine.previewSegment({ seg, wrestlers: state.wrestlers, rivalries: state.rivalries, titles: state.titles, matchTypes: state.matchTypes, fx });
  const bonus = (typeof relationBonus === "function" && seg.kind === "match" ? relationBonus(PWSEngine.segSides(seg, state.matchTypes.find(m => m.id === seg.matchType))) : 0);
  el.innerHTML = `Note estimée : <strong class="stars">${p.starsLabel}</strong> (${p.rating}/100)${bonus ? ` · relations ${bonus > 0 ? "+" : ""}${bonus}` : ""}${fx.rating ? ` · options ${fx.rating > 0 ? "+" : ""}${fx.rating}` : ""}${fx.cost ? ` · coût ${euro(fx.cost)}` : ""}`;
}
["change", "input", "click"].forEach(ev => document.getElementById("segmentForm").addEventListener(ev, () => setTimeout(updateSegPreview, 0)));

document.getElementById("multiClear").onclick = () => { multiPick = []; renderMulti(); };

document.getElementById("addSegmentBtn").onclick = () => {
  const showObj = state.shows.find(s => s.id === selectedBookingShowId);
  const available = eligibleFor(showObj).filter(w => (w.injuryWeeks || 0) === 0).sort(byName);
  if (available.length < 2) return alert("Il faut au moins 2 talents valides (non blessés) pour cette marque.");

  const form = document.getElementById("segmentForm");
  form.reset();

  fillSegOptions();
  document.getElementById("segMatchType").innerHTML = state.matchTypes.map(m => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join("");

  ["segW1", "segW2", "segW3", "segW4"].forEach((id, i) => {
    const sel = document.getElementById(id);
    sel.innerHTML = available.map(w => `<option value="${w.id}">${escapeHTML(wLabel(w))}</option>`).join("");
    if (available[i]) sel.value = available[i].id;
  });

  const agents = available.filter(w => w.role === "Road Agent" || w.psychology >= 80);
  document.getElementById("segRoadAgent").innerHTML = `<option value="">Aucun</option>` +
    agents.map(a => `<option value="${a.id}">${escapeHTML(a.ringName)} (Psy ${a.psychology})</option>`).join("");

  document.getElementById("segTitle").innerHTML = `<option value="">Aucun titre</option>` +
    state.titles.filter(t => { const b = showBrand(showObj); return !b || !t.brand || t.brand === b; }).map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("");

  document.getElementById("segRivalry").innerHTML = `<option value="">Aucune rivalité</option>` +
    state.rivalries.map(r => `<option value="${r.id}">${escapeHTML(wName(r.w1))} vs ${escapeHTML(wName(r.w2))} (Heat ${r.heat})</option>`).join("");

  if (!segWinnerHTML0) segWinnerHTML0 = document.getElementById("segWinnerSel").innerHTML;
  document.getElementById("segWinnerSel").innerHTML = segWinnerHTML0;
  multiPick = [];
  refreshSegType();
  document.getElementById("segmentDialog").showModal();
  updateSegPreview();
};

document.getElementById("segmentForm").addEventListener("submit", e => {
  e.preventDefault();
  const show = state.shows.find(s => s.id === selectedBookingShowId);
  if (!show) return;
  const f = new FormData(e.target);
  const seg = {
    id: crypto.randomUUID(), kind: f.get("kind"), matchType: f.get("matchType"),
    duration: +f.get("duration"), w1: f.get("w1"), w2: f.get("w2"), w3: f.get("w3"), w4: f.get("w4"),
    roadAgentId: f.get("roadAgentId"), winnerSide: f.get("winnerSide"),
    finish: f.get("finish"), titleId: f.get("titleId"), rivalryId: f.get("rivalryId"), angleId: f.get("angleId") || "", ...segOptsFrom(f)
  };
  const mtSel = state.matchTypes.find(m => m.id === seg.matchType);
  if (seg.kind === "match" && PWSEngine.layoutOf(mtSel) === "multi") {
    const cfg = multiCfg(mtSel);
    if (multiPick.length < cfg.min || multiPick.length > cfg.max) return alert(`Choisis ${cfg.min === cfg.max ? cfg.max : cfg.min + " à " + cfg.max} participants (actuellement ${multiPick.length}).`);
    seg.pids = multiPick.slice();
    [seg.w1, seg.w2, seg.w3, seg.w4] = [seg.pids[0] || "", seg.pids[1] || "", seg.pids[2] || "", seg.pids[3] || ""];
    const ws = String(f.get("winnerSide") || "");
    if (ws.startsWith("idx:")) { seg.winnerIdx = +ws.slice(4); seg.winnerSide = ""; }
    else seg.winnerSide = "draw";
  } else if (seg.w1 === seg.w2) return alert("Sélectionne deux catcheurs différents.");
  show.card = show.card || [];
  show.card.push(seg);
  document.getElementById("segmentDialog").close();
  save();
  renderBooking();
});

// SIMULATION COMPLÈTE DU SHOW (MOTEUR PWS PC + MOMENTUM)
document.getElementById("runShowBtn").onclick = () => {
  const show = state.shows.find(s => s.id === selectedBookingShowId);
  if (!show || !(show.card || []).length) return alert("La carte du show est vide.");

  let totalWeightedScore = 0;
  let totalWeight = 0;
  const usedWrestlers = new Set();
  const reportHTML = [];
  const segReports = [];
  const repBefore = state.promotion.reputation;

  show.card.forEach((seg, idx) => {
    const isMainEvent = idx === show.card.length - 1;
    const mtSeg = state.matchTypes.find(m => m.id === seg.matchType);
    const sideIds = seg.kind === "match" ? PWSEngine.segSides(seg, mtSeg) : [[seg.w1], [seg.w2]];
    const participants = (seg.kind === "match" ? sideIds.flat() : [seg.w1, seg.w2])
      .map(id => state.wrestlers.find(w => w.id === id))
      .filter(Boolean);

    participants.forEach(w => usedWrestlers.add(w.id));

    const mtObj = state.matchTypes.find(m => m.id === seg.matchType);
    const titleObj = state.titles.find(t => t.id === seg.titleId);
    const rivObj = state.rivalries.find(r => r.id === seg.rivalryId);
    const raObj = state.wrestlers.find(w => w.id === seg.roadAgentId);
    const chemBonus = getChemistry(seg.w1, seg.w2);
    const avgMomentum = participants.length ? participants.reduce((a, w) => a + (w.momentum ?? 50), 0) / participants.length : 50;

    const bonusMomentum = Math.round((avgMomentum - 50) * 0.1);
    const bonusTitle = titleObj ? (titleObj.prestige * 0.1) : 0;
    const bonusRivalry = rivObj ? (rivObj.heat * 0.08 + PWSEngine.rivalryStage(rivObj.heat).bonus) : 0;
    const bonusAgent = raObj ? Math.round((raObj.psychology - 60) * 0.2) : 0;
    const sideGroups = seg.kind === "match" ? sideIds : [[seg.w1, seg.w2]];
    const bonusLife = (typeof relationBonus === "function" ? relationBonus(seg.kind === "match" ? sideIds : [[seg.w1], [seg.w2]]) : 0) + (seg.kind === "match" && typeof teamBonus === "function" ? teamBonus(sideGroups) : 0);
    const fx = segFxFor(seg, isMainEvent);
    const extBonus = bonusMomentum + bonusTitle + bonusRivalry + bonusAgent + bonusLife + fx.rating;
    const popBefore = new Map(participants.map(w => [w.id, [w.popularity || 40, w.momentum ?? 50]]));
    if (fx.cost) addFinanceEntry(`Entrée élaborée — ${formatSegmentTitle(seg)}`.slice(0, 60), -fx.cost);

    let sim;
    if (seg.kind === "promo" || seg.kind === "angle") {
      sim = PWSEngine.simulatePromo({ participants, bonus: extBonus, chemistry: chemBonus });
    } else {
      const sideObjs = sideIds.map(s => s.map(id => state.wrestlers.find(w => w.id === id)).filter(Boolean));
      const winnerIdx = PWSEngine.winnerIndex(seg, sideObjs.length);
      sim = PWSEngine.simulateMatch({
        sides: sideObjs, winnerSide: winnerIdx, finish: seg.finish, duration: seg.duration,
        matchType: mtObj, bonus: extBonus, chemistry: chemBonus, titleBonus: titleObj ? 4 : 0, riskBoost: fx.risk
      });
    }
    const segRating = sim.rating;
    const weight = isMainEvent ? 2 : 1;
    totalWeightedScore += segRating * weight;
    totalWeight += weight;

    let winnerIds = [];
    let loserIds = [];
    if (seg.kind === "match") {
      const wi = PWSEngine.winnerIndex(seg, sideIds.length);
      if (wi !== null) {
        winnerIds = sideIds[wi].filter(Boolean);
        loserIds = sideIds.filter((_, i) => i !== wi).flat().filter(Boolean);
      }
    }

    let injuryNote = "";
    if (seg.kind === "match") {
      winnerIds.forEach(id => {
        const w = state.wrestlers.find(x => x.id === id);
        if (w) {
          w.wins = (w.wins || 0) + 1;
          w.popularity = Math.min(100, w.popularity + (segRating >= 75 ? 2 : 1));
          w.momentum = Math.min(100, (w.momentum ?? 50) + (segRating >= 70 ? 7 : 4));
          w.morale = Math.min(100, w.morale + 3);
        }
      });
      loserIds.forEach(id => {
        const w = state.wrestlers.find(x => x.id === id);
        if (w) {
          w.losses = (w.losses || 0) + 1;
          w.momentum = Math.max(0, (w.momentum ?? 50) - (seg.finish === "clean" ? 6 : 3));
          w.morale = Math.max(10, w.morale - (seg.finish === "clean" ? 2 : 0));
        }
      });

      sim.injuries.forEach(inj => {
        const w = state.wrestlers.find(x => x.id === inj.id);
        if (w) {
          w.injuryWeeks = inj.weeks;
          injuryNote += ` 🏥 ${inj.text} !`;
        }
      });

      if (titleObj) {
        titleObj.history = titleObj.history || [];
        titleObj.titleMatches = titleObj.titleMatches || [];

        const titleMatchEntry = {
          id: crypto.randomUUID(),
          week: state.week,
          date: show.date || state.currentDate,
          showName: show.name,
          matchLabel: formatSegmentTitle(seg),
          winnerNames: winnerIds.map(wName),
          loserNames: loserIds.map(wName),
          finish: seg.finish,
          rating: segRating,
          changedHands: false
        };

        if (winnerIds.length && seg.finish !== "dq") {
          const newChampId = winnerIds[0];
          const newChamp2 = titleObj.tag ? (winnerIds[1] || "") : "";
          const sameSet = titleObj.tag ? new Set([titleObj.holderId, titleObj.holder2Id].filter(Boolean)).size === new Set([newChampId, newChamp2].filter(Boolean)).size && [newChampId, newChamp2].filter(Boolean).every(id => titleHolderIds(titleObj).includes(id)) : titleObj.holderId === newChampId;
          if (!sameSet) {
            const lastReign = titleObj.history.find(r => !r.endWeek);
            if (lastReign) lastReign.endWeek = state.week;
            titleObj.holderId = newChampId;
            titleObj.holder2Id = newChamp2;
            titleObj.history.unshift({
              id: crypto.randomUUID(),
              holderId: newChampId,
              holder2Id: newChamp2,
              holderName: titleHolderLabel(titleObj),
              startWeek: state.week,
              endWeek: null,
              showName: show.name
            });
            titleMatchEntry.changedHands = true;
            if (typeof leagueTitleChanged === "function") leagueTitleChanged();
            if (typeof pushNews === "function") pushNews(`🏆 ${titleHolderLabel(titleObj)} remporte${titleObj.tag ? "nt" : ""} ${titleObj.name} !`);
          }
        }

        titleObj.titleMatches.unshift(titleMatchEntry);
      }
    } else if (seg.kind === "promo" || seg.kind === "angle") {
      const tpl = seg.kind === "angle" ? state.angleTemplates.find(t => t.id === seg.angleId) : null;
      if (tpl) {
        participants.forEach(w => { w.popularity = Math.min(100, (w.popularity || 40) + (tpl.popGain || 0)); });
        if (rivObj) rivObj.heat = Math.min(100, rivObj.heat + (tpl.heatGain || 0));
      }
      participants.forEach(w => {
        w.momentum = Math.max(0, Math.min(100, (w.momentum ?? 50) + (segRating >= 70 ? 5 : -2)));
      });
    }

    if (seg.purpose && popBefore.has(seg.purpose.id)) {
      const tw = state.wrestlers.find(x => x.id === seg.purpose.id), [p0, m0] = popBefore.get(seg.purpose.id);
      if (tw) {
        const dp = tw.popularity - p0, dm = tw.momentum - m0;
        const adj = d => seg.purpose.kind === "look" ? (d > 0 ? d * 2 : d / 2) : (d < 0 ? d * 2 : 0);
        tw.popularity = Math.max(1, Math.min(100, Math.round(p0 + adj(dp) + (seg.purpose.kind === "emb" ? -1 : 1))));
        tw.momentum = Math.max(0, Math.min(100, Math.round(m0 + adj(dm))));
      }
    }
    if (rivObj) {
      rivObj.heat = Math.min(100, rivObj.heat + (segRating >= 70 ? 14 : 9));
      rivObj.lastBookedWeek = state.week;
    }

    state.promises.forEach(p => {
      if (p.status !== "active") return;
      if (p.type === "title_shot" && titleObj && participants.some(x => x.id === p.wrestlerId)) p.status = "kept";
      if (p.type === "main_event" && isMainEvent && participants.some(x => x.id === p.wrestlerId)) p.status = "kept";
      if (p.type === "match_vs" && seg.kind === "match" && participants.some(x => x.id === p.wrestlerId) && participants.some(x => x.id === p.targetId)) p.status = "kept";
      if (p.type === "beat" && winnerIds.includes(p.wrestlerId) && loserIds.includes(p.targetId)) p.status = "kept";
      if (p.type === "title_win" && titleObj && winnerIds.includes(p.wrestlerId) && titleObj.holderId === p.wrestlerId) p.status = "kept";
      if (p.type === "wins_2" && winnerIds.includes(p.wrestlerId)) {
        p.progress = (p.progress || 0) + 1;
        if (p.progress >= 2) p.status = "kept";
      }
      if (p.status === "kept") {
        const pw = state.wrestlers.find(x => x.id === p.wrestlerId);
        if (pw) pw.morale = Math.min(100, pw.morale + 15);
      }
    });

    if (typeof leagueAfterSegment === "function") leagueAfterSegment(seg, winnerIds);
    if (seg.arcId && Array.isArray(state.arcs)) {
      const arc = state.arcs.find(x => x.id === seg.arcId);
      if (arc && arc.status === "active") {
        const adv = PWSEngine.arcAdvance(arc);
        arc.lastWeek = state.week;
        const rv = state.rivalries.find(r => r.id === arc.rivalryId);
        if (rv) { rv.heat = Math.max(0, Math.min(100, rv.heat + adv.heat + (segRating >= 70 ? 3 : 0))); rv.lastBookedWeek = state.week; }
        if (typeof pushNews === "function") pushNews(adv.done ? `📖 Arc terminé : ${arc.name}.` : `📖 ${arc.name} — étape ${arc.step}/${arc.total} jouée (${adv.label}).`);
        if (adv.done) participants.forEach(w => { w.popularity = Math.min(100, (w.popularity || 40) + 2); w.momentum = Math.min(100, (w.momentum ?? 50) + 5); });
      }
    }

    const chemTag = (chemBonus + bonusLife) >= 5 ? " · ✨ Bonne alchimie" : (chemBonus + bonusLife) <= -4 ? " · ⚠ Mauvaise alchimie" : "";
    const outcomeText = winnerIds.length ? `Vainqueur : <strong>${escapeHTML(winnerIds.map(wName).join(" & "))}</strong>` : "Angle / Sans décision";
    const beatsHTML = (sim.beats || []).map(b => `<li class="beat beat-${b.type}"><span class="beat-t">${b.t}'</span> ${escapeHTML(b.text)}</li>`).join("");
    segReports.push({ title: formatSegmentTitle(seg), main: isMainEvent, stars: sim.stars, starsLabel: sim.starsLabel, rating: segRating, heat: sim.crowd.heat, crowd: sim.crowd.label, outcome: winnerIds.length ? winnerIds.map(wName).join(" & ") : "", finish: seg.finish, beats: sim.beats, notes: [chemTag.replace(/^ · /, ""), sim.botch ? "⚠ Accroc" : "", sim.magic ? "✨ Moment magique" : "", injuryNote.trim()].filter(Boolean) });
    reportHTML.push(`
      <div class="segment-res">
        <div class="seg-head">
          <strong>${isMainEvent ? "★ MAIN EVENT · " : ""}${escapeHTML(formatSegmentTitle(seg))}</strong>
          <span class="stars" title="${segRating}/100">${sim.starsLabel}</span>
        </div>
        <div class="crowd-bar" title="Chaleur du public"><i style="width:${sim.crowd.heat}%"></i></div>
        <p>${outcomeText} (${escapeHTML(seg.finish)}) · ${escapeHTML(sim.crowd.label)}${chemTag}${sim.botch ? " · ⚠ Accroc" : ""}${sim.magic ? " · ✨ Moment magique" : ""}${escapeHTML(injuryNote)}</p>
        <details class="pbp"><summary>Déroulé du match</summary><ul>${beatsHTML}</ul></details>
      </div>
    `);
  });

  usedWrestlers.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w) w.fatigue = Math.min(100, (w.fatigue || 0) + 16);
  });

  const finalRating = Math.round(totalWeightedScore / totalWeight);
  const avgPop = state.wrestlers.length ? state.wrestlers.reduce((a, b) => a + b.popularity, 0) / state.wrestlers.length : 35;
  const tv = getActiveBroadcaster();
  let ppaWages = 0;
  usedWrestlers.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w && w.contract?.type === "ppa") ppaWages += w.contract.pay || 0;
  });
  const prodCost = Math.round(PROD_COSTS[state.promotion.prodLevel || 1] * (0.6 + state.promotion.reputation / 25) * (show.type === "PPV" ? 2 : 1));
  const eco = PWSEngine.showEconomy({
    type: show.type, reputation: state.promotion.reputation, rating: finalRating, capacity: show.capacity, ticketPrice: show.ticketPrice,
    participants: [...usedWrestlers].map(id => state.wrestlers.find(x => x.id === id)).filter(Boolean), broadcaster: tv, avgPop,
    importance: ({ Unimportant: 0.5, Normal: 1, High: 1.2, Huge: 1.5 })[show.importance] || 1, prodCost, ppaWages
  });
  const { attendance, net } = eco;
  state.tvHistory = (state.tvHistory || []).concat([{ week: state.week, name: show.name, viewers: eco.viewers, type: show.type, rating: finalRating }]).slice(-30);
  addFinanceEntry(`Show : ${show.name} (${attendance} spect.)`, net);

  {
    const pr = state.promotion;
    const d = finalRating >= 75 ? 0.45 : finalRating >= 60 ? 0.2 : finalRating < 45 ? -0.5 : 0;
    pr.repFrac = (pr.repFrac || 0) + (d > 0 ? d * Math.max(0.1, 1 - pr.reputation / 105) : d);
    while (pr.repFrac >= 1) { pr.reputation = Math.min(100, pr.reputation + 1); pr.repFrac -= 1; }
    while (pr.repFrac <= -1) { pr.reputation = Math.max(1, pr.reputation - 1); pr.repFrac += 1; }
  }

  show.status = "Terminé";
  show.result = { rating: finalRating, attendance, net, viewers: eco.viewers, ppvBuys: eco.ppvBuys, merch: eco.merchIncome, ticket: eco.ticketIncome, ppvIncome: eco.ppvIncome };
  state.lastShowRating = finalRating;
  if (typeof leagueAfterShow === "function") leagueAfterShow(finalRating);
  if (typeof pushNews === "function") pushNews(`${show.name} : note ${finalRating}/100, ${attendance} spectateurs, ${euro(net)}.`);
  if (typeof openShowReport === "function") openShowReport({ showName: show.name, eco, rating: finalRating, attendance, capacity: show.capacity, net, repDelta: state.promotion.reputation - repBefore, segs: segReports });

  const resBox = document.getElementById("matchResult");
  resBox.classList.remove("hidden");
  resBox.innerHTML = `
    <div class="eyebrow">RAPPORT PWS · NOTE GLOBALE ${finalRating}/100</div>
    <h3>${escapeHTML(show.name)} — ${finalRating}/100</h3>
    <p><strong>Affluence :</strong> ${attendance} / ${show.capacity} · <strong>Bilan net :</strong> ${euro(net)}${show.type === "PPV" ? ` · ${eco.ppvBuys.toLocaleString("fr-FR")} achats PPV` : ` · ${eco.viewers.toFixed(2)} M téléspectateurs`}</p>
    ${reportHTML.join("")}
  `;

  save();
  renderBooking();
};

// EXHIBITION RAPIDE
document.getElementById("quickMatchBtn").onclick = () => {
  ["fighterA", "fighterB"].forEach((id, idx) => {
    const sel = document.getElementById(id);
    sel.innerHTML = state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
    if (state.wrestlers[idx]) sel.value = state.wrestlers[idx].id;
  });
  document.getElementById("quickMatchDialog").showModal();
};

document.getElementById("simulateBtn").onclick = () => {
  const a = state.wrestlers.find(w => w.id === document.getElementById("fighterA").value);
  const b = state.wrestlers.find(w => w.id === document.getElementById("fighterB").value);
  const out = document.getElementById("matchResult");
  document.getElementById("quickMatchDialog").close();
  if (!a || !b || a.id === b.id) { out.classList.remove("hidden"); out.innerHTML = "<h3>Deux catcheurs différents requis</h3>"; return; }
  const dur = +document.getElementById("matchDuration").value || 10;
  const winIdx = (a.inRing * 0.3 + a.psychology * 0.25 + a.charisma * 0.2 + a.popularity * 0.25 + Math.random() * 20) >=
                 (b.inRing * 0.3 + b.psychology * 0.25 + b.charisma * 0.2 + b.popularity * 0.25 + Math.random() * 20) ? 0 : 1;
  const sim = PWSEngine.simulateMatch({ sides: [[a], [b]], winnerSide: winIdx, finish: "clean", duration: dur, chemistry: getChemistry(a.id, b.id) });
  const beatsHTML = sim.beats.map(x => `<li class="beat beat-${x.type}"><span class="beat-t">${x.t}'</span> ${escapeHTML(x.text)}</li>`).join("");
  out.classList.remove("hidden");
  out.innerHTML = `<div class="eyebrow">EXHIBITION · ${dur} MIN</div>
    <h3>${escapeHTML(sim.winnerNames)} l'emporte <span class="stars">${sim.starsLabel}</span></h3>
    <div class="crowd-bar"><i style="width:${sim.crowd.heat}%"></i></div>
    <p>Note : <strong>${sim.rating}/100</strong> · ${escapeHTML(sim.crowd.label)}</p>
    <details class="pbp" open><summary>Déroulé du match</summary><ul>${beatsHTML}</ul></details>`;
};

// UNIVERS : MARCHÉ, TITRES, RIVALITÉS, PROMESSES, RIVAUX & ÉQUIPES
document.querySelectorAll("#universeTabs .seg").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll("#universeTabs .seg").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".utab-pane").forEach(p => p.classList.add("hidden"));
    document.getElementById(`utab-${btn.dataset.utab}`).classList.remove("hidden");
  };
});

function promiseLabel(p) {
  if (p.type === "title_shot") return "Match de titre";
  if (p.type === "main_event") return "Main Event";
  if (p.type === "match_vs") return `Match contre ${wName(p.targetId)}`;
  if (p.type === "beat") return `Battre ${wName(p.targetId)}`;
  if (p.type === "title_win") return "Remporter un titre";
  if (p.type === "push") return "Un push (momentum 70+)";
  return `2 victoires (${p.progress || 0}/2)`;
}

let marketQuery = "";
let marketLimit = 40;
function renderUniverse() {
  const mList = document.getElementById("marketList");
  if (!document.getElementById("marketSearch")) {
    const inp = document.createElement("input");
    inp.id = "marketSearch"; inp.className = "search"; inp.placeholder = "Rechercher (nom, style, fédération)…"; inp.autocomplete = "off";
    inp.style.marginBottom = "10px";
    inp.oninput = () => { marketQuery = inp.value.trim().toLowerCase(); marketLimit = 40; renderUniverse(); };
    mList.before(inp);
  }
  const matches = state.freeAgents.map((fa, idx) => ({ fa, idx })).filter(({ fa }) => !marketQuery || `${fa.ringName} ${fa.realName || ""} ${fa.style} ${fa.fed || ""}`.toLowerCase().includes(marketQuery));
  mList.innerHTML = matches.length ? "" : `<div class="empty-card">${state.freeAgents.length ? "Aucun résultat." : "Aucun agent libre disponible sur le marché."}</div>`;
  matches.slice(0, marketLimit).forEach(({ fa, idx }) => {
    const ovr = overallOf(fa);
    const el = document.createElement("article");
    el.className = "item-card";
    el.innerHTML = `
      ${avatarHTML(fa.image, fa.ringName, fa)}
      <div class="card-main">
        <strong>${escapeHTML(fa.ringName)} <span class="badge">${escapeHTML(fa.role || "Wrestler")}</span></strong>
        <small>${escapeHTML(fa.style)} · Pop ${fa.popularity}${fa.fed ? ` · ${escapeHTML(fa.fed)}` : ""} · Demande : ${euro(fa.askingPay || 200000)}</small>
      </div>
      <div class="rating">${ovr}<small>OVR</small></div>
      <button class="primary-btn sign-btn">Signer</button>
    `;
    el.querySelector(".sign-btn").onclick = () => {
      const pay = fa.askingPay || 200000;
      if (state.promotion.balance < pay) return alert("Trésorerie insuffisante pour cette signature.");
      addFinanceEntry(`Prime de signature : ${fa.ringName}`, -pay);
      state.wrestlers.push({
        id: crypto.randomUUID(), image: fa.image || "", ringName: fa.ringName, realName: fa.realName || "",
        gimmick: fa.gimmick || "", finisher: fa.finisher || "Finisher", role: fa.role || "Wrestler",
        age: fa.age || 27, alignment: fa.alignment || "Face", style: fa.style || "Polyvalent",
        inRing: fa.inRing, psychology: fa.psychology, charisma: fa.charisma, mic: fa.mic, stamina: fa.stamina,
        popularity: fa.popularity, momentum: 50, morale: 85, fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0,
        pic: fa.pic || "",
        contract: { type: "exclusive", pay, weeksLeft: 24 }
      });
      state.freeAgents.splice(idx, 1);
      save();
    };
    mList.appendChild(el);
  });
  if (matches.length > marketLimit) {
    const more = document.createElement("button");
    more.className = "secondary-btn full";
    more.textContent = `Voir plus (${matches.length - marketLimit} restants)`;
    more.onclick = () => { marketLimit += 60; renderUniverse(); };
    mList.appendChild(more);
  }

  const tList = document.getElementById("titlesList");
  tList.innerHTML = state.titles.length ? "" : `<div class="empty-card">Aucun championnat créé.</div>`;
  state.titles.forEach(t => {
    const holderLabel = titleHolderLabel(t);
    const el = document.createElement("article");
    el.className = "item-card";
    el.style.cursor = "pointer";
    el.innerHTML = `
      ${avatarHTML(t.image, "🏆", t)}
      <div class="card-main">
        <strong>${escapeHTML(t.name)}</strong>
        <small>${t.tag ? "Champions" : "Champion"} : <strong>${holderLabel ? escapeHTML(holderLabel) : "Vacant"}</strong> · Prestige ${t.prestige}/100 · Historique</small>
      </div>
      <button class="icon-btn del-t" type="button">×</button>
    `;
    el.querySelector(".del-t").onclick = ev => {
      ev.stopPropagation();
      state.titles = state.titles.filter(x => x.id !== t.id);
      save();
    };
    el.onclick = () => openTitleHistory(t.id);
    tList.appendChild(el);
  });

  const rList = document.getElementById("rivalriesList");
  rList.innerHTML = state.rivalries.length ? "" : `<div class="empty-card">Aucune rivalité en cours.</div>`;
  state.rivalries.forEach(r => {
    const heatLabel = PWSEngine.rivalryStage(r.heat).label;
    const el = document.createElement("article");
    el.className = "item-card";
    el.innerHTML = `
      <div class="avatar">⚡</div>
      <div class="card-main">
        <strong>${escapeHTML(wName(r.w1))} vs ${escapeHTML(wName(r.w2))}</strong>
        <small>${heatLabel} (${r.heat}/100)</small>
        <div class="heat-bar"><div class="heat-fill" style="width:${r.heat}%"></div></div>
      </div>
      <button class="icon-btn del-r">×</button>
    `;
    el.querySelector(".del-r").onclick = () => { state.rivalries = state.rivalries.filter(x => x.id !== r.id); save(); };
    rList.appendChild(el);
  });

  const pList = document.getElementById("promisesList");
  pList.innerHTML = state.promises.length ? "" : `<div class="empty-card">Aucune promesse enregistrée.</div>`;
  state.promises.forEach(p => {
    const statusBadge = p.status === "kept" ? `<span class="badge face">Tenue</span>` : p.status === "broken" ? `<span class="badge heel">Brisée</span>` : `<span class="badge warn">Sem. ${p.deadlineWeek} max</span>`;
    const el = document.createElement("article");
    el.className = "item-card";
    el.innerHTML = `
      <div class="avatar">🤝</div>
      <div class="card-main">
        <strong>${escapeHTML(wName(p.wrestlerId))} — ${promiseLabel(p)}</strong>
        <div class="badge-row">${statusBadge}</div>
      </div>
      <button class="icon-btn del-p">×</button>
    `;
    el.querySelector(".del-p").onclick = () => { state.promises = state.promises.filter(x => x.id !== p.id); save(); };
    pList.appendChild(el);
  });

  const rvList = document.getElementById("rivalsList");
  rvList.innerHTML = state.rivalPromotions.map(rp => `
    <article class="item-card">
      ${avatarHTML("", rp.abbr.slice(0, 3), rp)}
      <div class="card-main">
        <strong>${escapeHTML(rp.name)}</strong>
        <small>Style : ${escapeHTML(rp.style)}</small>
      </div>
      <div class="rating">${rp.reputation}<small>RÉP</small></div>
    </article>
  `).join("");
}

function ensureUniverseExtUI() {
  const uTabs = document.getElementById("universeTabs");
  if (uTabs && !uTabs.querySelector('[data-utab="teams"]')) {
    const btn = document.createElement("button");
    btn.className = "seg";
    btn.dataset.utab = "teams";
    btn.textContent = "Équipes";
    uTabs.appendChild(btn);

    const pane = document.createElement("div");
    pane.id = "utab-teams";
    pane.className = "utab-pane hidden";
    pane.innerHTML = `
      <div class="section-head" style="margin-top:6px">
        <h3>Tag Teams & Stables</h3>
        <button class="primary-btn" id="quickAddTeamBtn">＋ Équipe</button>
      </div>
      <div id="teamsList" class="list"></div>
    `;
    document.getElementById("universe").appendChild(pane);

    btn.onclick = () => {
      uTabs.querySelectorAll(".seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".utab-pane").forEach(p => p.classList.add("hidden"));
      pane.classList.remove("hidden");
      renderTeamsPane();
    };

    document.getElementById("quickAddTeamBtn").onclick = () => {
      if (state.wrestlers.length < 2) return alert("Il faut au moins 2 talents dans le roster.");
      const name = prompt("Nom de l'équipe ou du clan :");
      if (!name || !name.trim()) return;
      const m1 = state.wrestlers[0].ringName;
      const m2 = state.wrestlers[1].ringName;
      state.teams.push({ id: crypto.randomUUID(), name: name.trim(), members: [m1, m2], type: "Tag" });
      save();
      renderTeamsPane();
    };
  }
}

function renderTeamsPane() {
  const list = document.getElementById("teamsList");
  if (!list) return;
  if (!state.teams.length) {
    list.innerHTML = `<div class="empty-card">Aucune équipe ou faction enregistrée.</div>`;
    return;
  }
  list.innerHTML = state.teams.map((tm, i) => `
    <article class="item-card">
      <div class="avatar">👥</div>
      <div class="card-main">
        <strong>${escapeHTML(tm.name)} <span class="badge">${escapeHTML(tm.type || "Tag")}</span></strong>
        <small>Membres : ${escapeHTML((tm.members || []).join(", "))}</small>
      </div>
      <button class="icon-btn del-tm" data-idx="${i}">×</button>
    </article>
  `).join("");

  list.querySelectorAll(".del-tm").forEach(b => {
    b.onclick = () => { state.teams.splice(+b.dataset.idx, 1); save(); renderTeamsPane(); };
  });
}

// HISTORIQUE COMPLET DES CHAMPIONS ET DES MATCHS DE TITRE
function ensureTitleHistoryModal() {
  if (!document.getElementById("titleHistoryDialog")) {
    const dlg = document.createElement("dialog");
    dlg.id = "titleHistoryDialog";
    dlg.innerHTML = `<div id="titleHistoryContent"></div>`;
    document.body.appendChild(dlg);
  }
}

function openTitleHistory(titleId) {
  ensureTitleHistoryModal();
  const t = state.titles.find(x => x.id === titleId);
  if (!t) return;

  const dlg = document.getElementById("titleHistoryDialog");
  const currentHolder = titleHolderIds(t).length ? true : null;
  const history = Array.isArray(t.history) ? t.history : [];
  const matches = Array.isArray(t.titleMatches) ? t.titleMatches : [];

  const reignsHTML = history.length
    ? history.map((r, idx) => {
        const start = r.startWeek ?? r.week ?? 1;
        const endText = r.endWeek ? `Sem. ${r.endWeek}` : (idx === 0 && currentHolder ? "Règne actuel" : "Terminé");
        const duration = r.endWeek ? `${Math.max(1, r.endWeek - start)} sem.` : `Sem. ${start}`;
        return `
          <div class="segment-res">
            <strong>#${history.length - idx} · ${escapeHTML(r.holderName || "Champion")}</strong>
            <p class="muted">Sem. ${start} → ${escapeHTML(endText)} (${escapeHTML(duration)})${r.showName ? ` · ${escapeHTML(r.showName)}` : ""}</p>
          </div>
        `;
      }).join("")
    : `<p class="muted">Aucun historique de règne enregistré pour le moment.</p>`;

  const matchesHTML = matches.length
    ? matches.map(m => `
        <div class="segment-res">
          <strong>${escapeHTML(m.matchLabel)} — ${m.rating}/100</strong>
          <p class="muted">
            Sem. ${m.week} (${escapeHTML(m.showName || "Show")}) · Vainqueur : <strong>${escapeHTML((m.winnerNames || []).join(" & ") || "Aucun")}</strong>
            ${m.loserNames?.length ? ` · Contre : ${escapeHTML(m.loserNames.join(" & "))}` : ""}
            · ${escapeHTML(m.finish || "")}${m.changedHands ? ` · <span style="color:#ffd166">Nouveau champion !</span>` : ""}
          </p>
        </div>
      `).join("")
    : `<p class="muted">Aucun match de championnat disputé pour cette ceinture.</p>`;

  document.getElementById("titleHistoryContent").innerHTML = `
    <div class="dialog-head">
      <div style="display:flex;gap:12px;align-items:center">
        ${avatarHTML(t.image, "🏆", t)}
        <div>
          <div class="eyebrow">PRESTIGE ${t.prestige}/100 · CHAMPIONNAT</div>
          <h2>${escapeHTML(t.name)}</h2>
        </div>
      </div>
      <button class="close-btn" type="button" onclick="document.getElementById('titleHistoryDialog').close()">✕</button>
    </div>
    <p class="muted"><strong>Champion actuel :</strong> ${currentHolder ? escapeHTML(currentHolder.ringName) : "Vacant"}</p>

    <div class="panel">
      <h3>Historique des champions (${history.length})</h3>
      ${reignsHTML}
    </div>

    <div class="panel">
      <h3>Historique des matchs de titre (${matches.length})</h3>
      ${matchesHTML}
    </div>
  `;

  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
}

document.getElementById("addTitleBtn").onclick = () => {
  document.getElementById("titleForm").reset();
  document.getElementById("titlePreview").src = "";
  const holderOpts = `<option value="">Vacant</option>` + state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  document.getElementById("titleHolderSelect").innerHTML = holderOpts;
  document.getElementById("titleHolder2Select").innerHTML = holderOpts;
  document.getElementById("titleTag").checked = false;
  document.getElementById("titleHolder2Row").classList.add("hidden");
  document.getElementById("titleDialog").showModal();
};

document.getElementById("titleTag").addEventListener("change", e => document.getElementById("titleHolder2Row").classList.toggle("hidden", !e.target.checked));
document.getElementById("titleForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const holderId = f.get("holderId");
  const isTag = !!f.get("tagTitle");
  const holder2Id = isTag ? (f.get("holder2Id") || "") : "";
  state.titles.push({
    id: crypto.randomUUID(),
    name: f.get("name").trim(),
    image: (f.get("imageUrl") || "").trim(),
    prestige: +f.get("prestige"),
    holderId, holder2Id, tag: isTag,
    history: holderId ? [{ id: crypto.randomUUID(), holderId, holderName: [holderId, holder2Id].filter(Boolean).map(wName).join(" & "), startWeek: state.week, endWeek: null, showName: "Création du titre" }] : [],
    titleMatches: []
  });
  document.getElementById("titleDialog").close();
  save();
});

document.getElementById("addRivalryBtn").onclick = () => {
  if (state.wrestlers.length < 2) return alert("Il faut au moins 2 catcheurs.");
  ["rivW1", "rivW2"].forEach((id, i) => {
    const sel = document.getElementById(id);
    sel.innerHTML = state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
    if (state.wrestlers[i]) sel.value = state.wrestlers[i].id;
  });
  document.getElementById("rivTitle").innerHTML = `<option value="">Aucun</option>` + state.titles.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("");
  document.getElementById("rivalryDialog").showModal();
};

document.getElementById("rivalryForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (f.get("w1") === f.get("w2")) return alert("Choisis deux catcheurs différents.");
  state.rivalries.push({ id: crypto.randomUUID(), w1: f.get("w1"), w2: f.get("w2"), heat: +f.get("heat"), titleId: f.get("titleId") });
  document.getElementById("rivalryDialog").close();
  save();
});

document.getElementById("addPromiseBtn").onclick = () => {
  if (!state.wrestlers.length) return alert("Recrute d'abord un catcheur.");
  document.getElementById("promWrestler").innerHTML = state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  document.getElementById("promiseDialog").showModal();
};

document.getElementById("promiseForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  state.promises.push({ id: crypto.randomUUID(), wrestlerId: f.get("wrestlerId"), type: f.get("type"), deadlineWeek: state.week + Math.max(1, +f.get("weeks")), progress: 0, status: "active" });
  document.getElementById("promiseDialog").close();
  save();
});

// FÉDÉRATION, DATE DE DÉBUT, DIFFUSEURS TV, ÉDITEUR RAPIDE & DATABASES
function renderFederation() {
  document.getElementById("fedName").value = state.promotion.name;
  document.getElementById("fedAbbr").value = state.promotion.abbr;
  document.getElementById("fedOwner").value = state.promotion.owner;
  document.getElementById("fedBalance").value = (state.promotion.balance / 100).toFixed(0);
  document.getElementById("fedProdLevel").value = String(state.promotion.prodLevel || 1);

  const startInput = document.getElementById("fedStartDate");
  if (startInput) startInput.value = state.startDate || state.currentDate;

  const bSel = document.getElementById("fedBroadcaster");
  bSel.innerHTML = `<option value="">Aucun diffuseur</option>` + state.broadcasters.map(b => {
    const locked = state.promotion.reputation < b.minRep;
    return `<option value="${b.id}" ${locked ? "disabled" : ""}>${escapeHTML(b.name)} (${euro(b.weeklyPay)}/sem. · Rép. ${b.minRep}+)</option>`;
  }).join("");
  bSel.value = state.promotion.broadcasterId || "";

  const log = document.getElementById("financeLog");
  log.innerHTML = state.finances.length
    ? state.finances.slice(0, 12).map(f => `
      <div class="item-card" style="padding:10px 13px">
        <div class="card-main"><strong>${escapeHTML(f.label)}</strong><small>${escapeHTML(f.date || `Semaine ${f.week}`)}</small></div>
        <strong style="color:${f.amount >= 0 ? "var(--green)" : "#ff737b"}">${f.amount >= 0 ? "+" : ""}${euro(f.amount)}</strong>
      </div>`).join("")
    : `<div class="empty-card">Aucune transaction enregistrée.</div>`;
}

function ensureQuickDbEditorUI() {
  const fedSection = document.getElementById("federation");
  if (!fedSection) return;

  if (!document.getElementById("fedStartDate")) {
    const fedPanel = fedSection.querySelector(".panel");
    const saveBtn = document.getElementById("saveFedBtn");
    if (fedPanel && saveBtn) {
      const lbl = document.createElement("label");
      lbl.textContent = "Date de début de la partie";
      const inp = document.createElement("input");
      inp.type = "date";
      inp.id = "fedStartDate";
      inp.value = state.startDate || state.currentDate;
      lbl.appendChild(inp);
      fedPanel.insertBefore(lbl, saveBtn);
    }
  }

  if (!document.getElementById("quickDbEditorPanel")) {
    const dbPanel = document.getElementById("exportDbBtn")?.closest(".panel");
    if (dbPanel) {
      const box = document.createElement("div");
      box.id = "quickDbEditorPanel";
      box.style.marginTop = "12px";
      box.innerHTML = `
        <h4 class="sub-divider">Éditeur rapide de Database</h4>
        <div class="two-col">
          <button type="button" class="secondary-btn" id="quickAddDbWrestlerBtn">＋ Talent DB</button>
          <button type="button" class="secondary-btn" id="quickAddDbTitleBtn">＋ Titre DB</button>
        </div>
      `;
      dbPanel.appendChild(box);

      document.getElementById("quickAddDbWrestlerBtn").onclick = () => {
        const ringName = prompt("Nom de ring du talent à ajouter à la Database :");
        if (!ringName || !ringName.trim()) return;
        const ovr = Math.max(30, Math.min(99, Number(prompt("Niveau général (30 à 99) :", "75") || 75)));
        state.wrestlers.push({
          id: crypto.randomUUID(),
          image: "",
          ringName: ringName.trim(),
          realName: "",
          gimmick: "Nouveau talent",
          finisher: "Finisher",
          role: "Wrestler",
          age: 26,
          alignment: "Face",
          style: "Polyvalent",
          inRing: ovr,
          psychology: ovr,
          charisma: ovr,
          mic: ovr,
          stamina: ovr,
          popularity: 50,
          momentum: 55,
          morale: 85,
          fatigue: 0,
          injuryWeeks: 0,
          wins: 0,
          losses: 0,
          contract: { type: "exclusive", pay: 250000, weeksLeft: 24 }
        });
        save();
        alert(`${ringName.trim()} ajouté au roster de la Database.`);
      };

      document.getElementById("quickAddDbTitleBtn").onclick = () => {
        const titleName = prompt("Nom du championnat à ajouter à la Database :");
        if (!titleName || !titleName.trim()) return;
        const prestige = Math.max(10, Math.min(100, Number(prompt("Prestige (10 à 100) :", "75") || 75)));
        state.titles.push({
          id: crypto.randomUUID(),
          name: titleName.trim(),
          image: "",
          prestige,
          holderId: state.wrestlers[0]?.id || "",
          history: state.wrestlers[0] ? [{ id: crypto.randomUUID(), holderId: state.wrestlers[0].id, holderName: state.wrestlers[0].ringName, startWeek: state.week, endWeek: null, showName: "Création DB" }] : [],
          titleMatches: []
        });
        save();
        alert(`Titre "${titleName.trim()}" ajouté à la Database.`);
      };
    }
  }
}

document.getElementById("saveFedBtn").onclick = () => {
  state.promotion.name = document.getElementById("fedName").value.trim() || "Pro Wrestling Society";
  state.promotion.abbr = document.getElementById("fedAbbr").value.trim() || "PWS";
  state.promotion.owner = document.getElementById("fedOwner").value.trim() || "Player";
  state.promotion.balance = Math.round(Number(document.getElementById("fedBalance").value || 0) * 100);
  state.promotion.prodLevel = +document.getElementById("fedProdLevel").value;
  state.promotion.broadcasterId = document.getElementById("fedBroadcaster").value;

  const startInput = document.getElementById("fedStartDate");
  if (startInput && startInput.value) {
    state.startDate = startInput.value;
    if (state.currentDate < state.startDate) state.currentDate = state.startDate;
    state.week = getWeekNumberFromDate(state.startDate, state.currentDate);
    state.shows.forEach(s => {
      if (s.date) s.week = getWeekNumberFromDate(state.startDate, s.date);
    });
  }

  save();
  alert("Paramètres enregistrés.");
};

function normalizeWorkerRecord(rawW) {
  const clampStat = (v, fb) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fb;
    return Math.max(0, Math.min(100, n <= 10 && fb > 20 ? Math.round(n * 10) : Math.round(n)));
  };
  const ringName = String(rawW.ringName || rawW.Ring_Name || rawW.Name || rawW.Worker_Name || rawW.name || "Talent").trim();
  const alignRaw = String(rawW.alignment || rawW.Disposition || rawW.Face_Heel || "Face");
  const alignment = /heel/i.test(alignRaw) ? "Heel" : /tween/i.test(alignRaw) ? "Tweener" : "Face";

  return {
    id: crypto.randomUUID(),
    image: String(rawW.image || rawW.Picture || "").trim(),
    ringName,
    realName: String(rawW.realName || rawW.Real_Name || "").trim(),
    gimmick: String(rawW.gimmick || rawW.Gimmick || "").trim(),
    finisher: String(rawW.finisher || rawW.Finisher || "Finisher").trim(),
    role: String(rawW.role || rawW.Role || "Wrestler").trim(),
    age: Math.max(16, Math.min(80, Number(rawW.age || rawW.Age || 28) || 28)),
    alignment,
    style: String(rawW.style || rawW.Style || rawW.Wrestling_Style || "Polyvalent").trim(),
    inRing: clampStat(rawW.inRing ?? rawW.In_Ring ?? rawW.Wrestling ?? rawW.Basics, 72),
    psychology: clampStat(rawW.psychology ?? rawW.Psychology, 72),
    charisma: clampStat(rawW.charisma ?? rawW.Charisma ?? rawW.Star_Quality, 70),
    mic: clampStat(rawW.mic ?? rawW.Microphone ?? rawW.Mic, 68),
    stamina: clampStat(rawW.stamina ?? rawW.Stamina ?? rawW.Resilience, 72),
    popularity: clampStat(rawW.popularity ?? rawW.Popularity ?? rawW.Overness, 45),
    momentum: Number.isFinite(Number(rawW.momentum)) ? Math.max(0, Math.min(100, Number(rawW.momentum))) : 50,
    brand: String(rawW.brand || "").trim(),
    push: String(rawW.push || "").trim(),
    traits: Array.isArray(rawW.traits) ? rawW.traits.slice(0, 8) : [],
    moves: Array.isArray(rawW.moves) ? rawW.moves.slice(0, 10).map(String) : [],
    gender: rawW.gender === "F" ? "F" : "M",
    morale: clampStat(rawW.morale ?? rawW.Morale, 85),
    fatigue: 0,
    injuryWeeks: 0,
    wins: 0,
    losses: 0,
    contract: {
      type: rawW.contract?.type === "ppa" ? "ppa" : "exclusive",
      pay: Math.max(5000, Number(rawW.contract?.pay || rawW.askingPay || rawW.Pay || 250000) || 250000),
      weeksLeft: Math.max(1, Number(rawW.contract?.weeksLeft || 24) || 24)
    },
    askingPay: Math.max(10000, Number(rawW.askingPay || rawW.Pay || 250000) || 250000),
    pic: String(rawW.pic || "").trim(),
    fed: String(rawW.fed || "").trim()
  };
}

function parseCSVRows(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(";") ? ";" : ",";
  const headers = lines[0].split(sep).map(h => h.trim().replace(/^"|"$/g, ""));
  return lines.slice(1).map(line => {
    const cols = line.split(sep).map(c => c.trim().replace(/^"|"$/g, ""));
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] ?? ""; });
    return obj;
  });
}

function applyImportedDatabase(db, labelName) {
  const nextState = structuredClone(defaults);
  if (state && state.ui) nextState.ui = structuredClone(state.ui);
  nextState.dbName = db.meta?.name || db.Name || labelName;
  if (db.startDate || db.Start_Date) {
    nextState.startDate = db.startDate || db.Start_Date;
    nextState.currentDate = nextState.startDate;
  }

  if (Array.isArray(db.matchTypes) && db.matchTypes.length) nextState.matchTypes = db.matchTypes;
  if (Array.isArray(db.broadcasters) && db.broadcasters.length) nextState.broadcasters = db.broadcasters;
  if (Array.isArray(db.rivalPromotions) && db.rivalPromotions.length) nextState.rivalPromotions = db.rivalPromotions;
  if (Array.isArray(db.angleTemplates) && db.angleTemplates.length) nextState.angleTemplates = db.angleTemplates;
  if (Array.isArray(db.sponsorPool) && db.sponsorPool.length) nextState.sponsorPool = db.sponsorPool;
  if (db.promotion && typeof db.promotion === "object") {
    const p = db.promotion;
    if (p.name) nextState.promotion.name = p.name;
    if (p.abbr) nextState.promotion.abbr = p.abbr;
    if (p.pic) nextState.promotion.pic = p.pic;
    if (Array.isArray(p.brands)) nextState.promotion.brands = p.brands;
    if (Number.isFinite(p.reputation)) nextState.promotion.reputation = p.reputation;
    if (Number.isFinite(p.balance) && p.balance > 0) nextState.promotion.balance = Math.round(p.balance);
    if (p.broadcasterId && nextState.broadcasters.some(b => b.id === p.broadcasterId)) nextState.promotion.broadcasterId = p.broadcasterId;
  }

  const rawRoster = db.starterRoster || db.wrestlers || db.workers || db.Worker || [];
  const rawFreeAgents = db.freeAgents || db.free_agents || [];
  const rawTitles = db.starterTitles || db.titles || db.championships || db.Titles || [];
  const rawTeams = db.starterTeams || db.teams || db.tagTeams || [];

  if (Array.isArray(rawRoster) && rawRoster.length) {
    nextState.wrestlers = rawRoster.map(normalizeWorkerRecord);
  }
  if (Array.isArray(rawFreeAgents) && rawFreeAgents.length) {
    nextState.freeAgents = rawFreeAgents.map(normalizeWorkerRecord);
  }
  if (Array.isArray(rawTitles) && rawTitles.length) {
    nextState.titles = rawTitles.map(t => {
      const titleName = String(t.name || t.Name || t.Title_Name || "Championship").trim();
      const holderName = String(t.holderName || t.Champion || t.Current_Champion || "").trim();
      const holder = nextState.wrestlers.find(w => w.ringName.toLowerCase() === holderName.toLowerCase());
      const holder2Name = String(t.holder2Name || "").trim();
      const holder2 = holder2Name ? nextState.wrestlers.find(w => w.ringName.toLowerCase() === holder2Name.toLowerCase()) : null;
      const isTag = !!t.tag;
      return {
        id: crypto.randomUUID(),
        name: titleName,
        image: "",
        pic: t.pic || "",
        tag: isTag,
        brand: t.brand || "",
        holder2Id: isTag && holder2 ? holder2.id : "",
        prestige: Math.max(10, Math.min(100, Number(t.prestige || t.Prestige || 75) || 75)),
        holderId: holder ? holder.id : "",
        history: holder ? [{ id: crypto.randomUUID(), holderId: holder.id, holder2Id: isTag && holder2 ? holder2.id : "", holderName: [holder.ringName, isTag && holder2 ? holder2.ringName : ""].filter(Boolean).join(" & "), startWeek: 1, endWeek: null, showName: "Import Database" }] : [],
        titleMatches: []
      };
    });
  }
  if (Array.isArray(rawTeams) && rawTeams.length) {
    nextState.teams = rawTeams.map(tm => ({
      id: crypto.randomUUID(),
      name: String(tm.name || tm.Name || "Team").trim(),
      members: Array.isArray(tm.members) ? tm.members : String(tm.members || tm.Members || "").split("|").map(s => s.trim()).filter(Boolean),
      type: String(tm.type || "Tag"),
      exp: Number(tm.exp) || 0
    }));
  }

  if (Array.isArray(db.recurringShows) && db.recurringShows.length) {
    nextState.recurringShows = db.recurringShows.map(r => ({ id: crypto.randomUUID(), name: r.name, type: r.type || "TV", intervalDays: r.intervalDays || 7, nextDate: r.nextDate || nextState.currentDate, venue: r.venue || "Arène", capacity: r.capacity || 3000, ticketPrice: r.ticketPrice || 30, pic: r.pic || "", brand: r.brand || "", importance: r.importance || "" }));
  }
  nextState.relations = [];
  (db.relations || []).forEach(r => {
    const A = nextState.wrestlers.find(w => w.ringName === r.a), B = nextState.wrestlers.find(w => w.ringName === r.b);
    if (A && B) nextState.relations.push({ a: A.id, b: B.id, v: r.v, tag: r.tag || "" });
  });
  const rawRivalries = db.starterRivalries || [];
  rawRivalries.forEach(sr => {
    const w1 = nextState.wrestlers.find(w => w.ringName === sr.w1Name), w2 = nextState.wrestlers.find(w => w.ringName === sr.w2Name);
    const title = nextState.titles.find(t => t.name === sr.titleName);
    if (w1 && w2 && w1.id !== w2.id) nextState.rivalries.push({ id: crypto.randomUUID(), w1: w1.id, w2: w2.id, heat: sr.heat || 50, titleId: title ? title.id : "" });
  });
  if (!nextState.recurringShows.length) {
    nextState.recurringShows.push({ id: crypto.randomUUID(), name: `${nextState.promotion.abbr} Weekly TV`, type: "TV", intervalDays: 7, nextDate: nextState.currentDate, venue: "Arène locale", capacity: 3000, ticketPrice: 30 });
  }
  state = nextState;
  syncRecurringShows();
  save();
  alert(`Database "${state.dbName}" chargée (${state.wrestlers.length} talents, ${state.titles.length} titres).`);
}

document.getElementById("exportDbBtn").onclick = () => {
  const dbExport = {
    meta: { name: `${state.promotion.name} Custom DB`, author: state.promotion.owner, exportedWeek: state.week, date: state.currentDate },
    startDate: state.startDate,
    matchTypes: state.matchTypes,
    broadcasters: state.broadcasters,
    rivalPromotions: state.rivalPromotions,
    angleTemplates: state.angleTemplates,
    starterRoster: state.wrestlers,
    freeAgents: state.freeAgents,
    starterTeams: state.teams,
    starterTitles: state.titles.map(t => ({ name: t.name, prestige: t.prestige, holderName: wName(t.holderId), holder2Name: t.holder2Id ? wName(t.holder2Id) : "", tag: !!t.tag }))
  };
  const blob = new Blob([JSON.stringify(dbExport, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `Database-${state.promotion.abbr}.json`; a.click();
  URL.revokeObjectURL(url);
};

const importDbEl = document.getElementById("importDbFile");
if (importDbEl) {
  importDbEl.removeAttribute("accept");
  importDbEl.onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (typeof openImporter === "function") { openImporter(file); e.target.value = ""; return; }
    try {
      const content = await file.text();
      if (file.name.toLowerCase().endsWith(".csv")) {
        const rows = parseCSVRows(content);
        if (!rows.length) throw Error("CSV vide");
        if (confirm(`Charger le CSV "${file.name}" (${rows.length} talents) ? Cela remplacera le monde actuel.`)) {
          applyImportedDatabase({ meta: { name: file.name }, starterRoster: rows }, file.name);
        }
      } else {
        const db = JSON.parse(content);
        const hasAnyData = db.meta || db.starterRoster || db.freeAgents || db.wrestlers || db.workers || db.Worker || db.titles || db.championships;
        if (!hasAnyData) throw Error("Database invalide");
        if (confirm(`Charger la Database "${db.meta?.name || db.Name || file.name}" ? Cela remplacera le monde actuel.`)) {
          applyImportedDatabase(db, file.name);
        }
      }
    } catch {
      alert("Fichier Database invalide. Utilise un fichier .json (PWS / TEW exporté) ou .csv.");
    }
    e.target.value = "";
  };
}

// EXPORT / IMPORT / RESET SAUVEGARDE
document.getElementById("exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `PWSMobile-${state.currentDate}.json`; a.click();
  URL.revokeObjectURL(url);
};

document.getElementById("importFile").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const incoming = JSON.parse(await file.text());
    if (!incoming.promotion || !Array.isArray(incoming.wrestlers)) throw Error("Format invalide");
    localStorage.setItem(KEY, JSON.stringify(incoming));
    state = load();
    save();
    alert("Sauvegarde importée.");
  } catch {
    alert("Impossible de lire ce fichier JSON.");
  }
  e.target.value = "";
};

document.getElementById("resetBtn").onclick = () => {
  if (confirm("Réinitialiser toute la partie PWS Mobile ?")) {
    const chosenStart = prompt("Date de début (AAAA-MM-JJ) :", state.startDate || "2026-12-03") || "2026-12-03";
    state = structuredClone(defaults);
    state.startDate = chosenStart;
    state.currentDate = chosenStart;
    save();
  }
};

bindImagePicker("wrestlerImageFile", "wrestlerPreview", '#wrestlerForm [name="imageUrl"]');
bindImagePicker("showImageFile", "showPreview", '#showForm [name="imageUrl"]');
bindImagePicker("titleImageFile", "titlePreview", '#titleForm [name="imageUrl"]');

render();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
