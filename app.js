const KEY = "pwsmobile_save_v1";
const PROD_COSTS = { 1: 150000, 2: 500000, 3: 1500000, 4: 4500000 };

const defaults = {
  week: 1,
  dbName: DEFAULT_DATABASE.meta.name,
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
  freeAgents: structuredClone(DEFAULT_DATABASE.freeAgents),
  rivalPromotions: structuredClone(DEFAULT_DATABASE.rivalPromotions),
  broadcasters: structuredClone(DEFAULT_DATABASE.broadcasters),
  matchTypes: structuredClone(DEFAULT_DATABASE.matchTypes),
  shows: [],
  titles: [],
  rivalries: [],
  promises: [],
  finances: [],
  chemistry: {} // Paire "idA_idB" -> bonus (-8 à +10) généré à la première rencontre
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
    merged.wrestlers = (merged.wrestlers || []).map(w => ({
      image: "", gimmick: "", finisher: "Finisher", role: "Wrestler",
      popularity: 40, morale: 80, fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0,
      contract: { type: "ppa", pay: 150000, weeksLeft: 24 },
      ...w
    }));
    merged.shows = (merged.shows || []).map((s, idx) => ({
      type: "TV", week: idx + 1, venue: "Arène locale", capacity: 2500, ticketPrice: 35,
      image: "", status: "Programmé", card: [], result: null, ...s
    }));
    if (!merged.freeAgents?.length && !raw.freeAgents) merged.freeAgents = structuredClone(DEFAULT_DATABASE.freeAgents);
    if (!merged.rivalPromotions?.length) merged.rivalPromotions = structuredClone(DEFAULT_DATABASE.rivalPromotions);
    if (!merged.broadcasters?.length) merged.broadcasters = structuredClone(DEFAULT_DATABASE.broadcasters);
    if (!merged.matchTypes?.length) merged.matchTypes = structuredClone(DEFAULT_DATABASE.matchTypes);
    return merged;
  } catch {
    return structuredClone(defaults);
  }
}

function save() {
  try {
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
  return Math.round((w.inRing + w.psychology + w.charisma + w.mic + w.stamina) / 5);
}

function avatarHTML(img, fallbackText) {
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
  state.finances.unshift({ id: crypto.randomUUID(), week: state.week, label, amount: amountCents });
  if (state.finances.length > 50) state.finances.pop();
}

function getActiveBroadcaster() {
  return state.broadcasters.find(b => b.id === state.promotion.broadcasterId) || null;
}

function getChemistry(idA, idB) {
  if (!idA || !idB || idA === idB) return 0;
  const key = [idA, idB].sort().join("_");
  if (state.chemistry[key] === undefined) {
    const roll = Math.floor(Math.random() * 17) - 6; // -6 à +10
    state.chemistry[key] = roll;
  }
  return state.chemistry[key];
}

// CHARGEMENT DU PACK DE DÉPART (DATABASE)
document.getElementById("loadStarterDbBtn").onclick = () => {
  DEFAULT_DATABASE.starterRoster.forEach(t => {
    if (!state.wrestlers.some(w => w.ringName === t.ringName)) {
      state.wrestlers.push({ id: crypto.randomUUID(), image: "", fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0, ...structuredClone(t) });
    }
  });
  DEFAULT_DATABASE.starterTitles.forEach(st => {
    if (!state.titles.some(t => t.name === st.name)) {
      const holder = state.wrestlers.find(w => w.ringName === st.holderName);
      state.titles.push({
        id: crypto.randomUUID(), name: st.name, image: "", prestige: st.prestige,
        holderId: holder ? holder.id : "",
        history: holder ? [{ holderName: holder.ringName, week: state.week }] : []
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
  if (!state.shows.length) {
    state.shows.push({
      id: crypto.randomUUID(), name: "PWS Monday Night TV", type: "TV", week: state.week,
      venue: "Zénith de Paris", capacity: 4500, ticketPrice: 35, image: "", status: "Programmé", card: [], result: null
    });
  }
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

// AVANCER D'UNE SEMAINE (MOTEUR MONDE PWS)
document.getElementById("advanceWeekBtn").onclick = () => {
  state.week += 1;

  // Revenus TV
  const tv = getActiveBroadcaster();
  if (tv && tv.weeklyPay > 0) {
    addFinanceEntry(`Droits TV : ${tv.name} (Sem. ${state.week})`, tv.weeklyPay);
  }

  // Salaires exclusifs, récupération fatigue & guérison blessures
  let exclusiveWages = 0;
  state.wrestlers.forEach(w => {
    w.fatigue = Math.max(0, (w.fatigue || 0) - 22);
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

  // Évolution dynamique des fédérations concurrentes
  state.rivalPromotions.forEach(rp => {
    const delta = Math.floor(Math.random() * 3) - 1;
    rp.reputation = Math.max(10, Math.min(98, rp.reputation + delta));
  });

  // Vérification promesses
  state.promises.forEach(p => {
    if (p.status === "active" && state.week > p.deadlineWeek) {
      p.status = "broken";
      const w = state.wrestlers.find(x => x.id === p.wrestlerId);
      if (w) w.morale = Math.max(5, w.morale - 25);
    }
  });

  save();
};

// RENDU GLOBAL
function render() {
  const months = ["JANVIER", "FÉVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOÛT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DÉCEMBRE"];
  document.getElementById("currentDateLabel").textContent = `SEMAINE ${state.week} · ${months[Math.floor((state.week - 1) / 4) % 12]}`;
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

  const upcomingShows = state.shows.filter(s => s.status !== "Terminé").sort((a, b) => a.week - b.week);
  const next = upcomingShows[0];
  const nextBox = document.getElementById("nextShow");
  if (next) {
    nextBox.className = "show-card";
    nextBox.innerHTML = `
      ${avatarHTML(next.image, next.name)}
      <div class="card-main">
        <strong>${escapeHTML(next.name)} <span class="badge">${escapeHTML(next.type)}</span></strong>
        <small>Semaine ${next.week} · ${escapeHTML(next.venue)} · ${(next.card || []).length} segment(s)</small>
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
  renderFederation();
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
  state.wrestlers.filter(w => (w.contract?.weeksLeft ?? 99) <= 3).forEach(w => {
    alerts.push(`📄 Contrat de <strong>${escapeHTML(w.ringName)}</strong> : ${w.contract.weeksLeft} sem. restante(s).`);
  });
  box.innerHTML = alerts.length
    ? alerts.slice(0, 4).map(a => `<div class="item-card"><small style="color:#eee;font-size:12px">${a}</small></div>`).join("")
    : `<div class="empty-card">Vestiaire calme : aucune blessure ni urgence contractuelle.</div>`;
}

// ROSTER
function renderRoster() {
  const q = (document.getElementById("rosterSearch").value || "").toLowerCase();
  const filter = document.getElementById("rosterFilter").value;
  const list = document.getElementById("rosterList");
  list.innerHTML = "";

  const heldTitlesMap = {};
  state.titles.forEach(t => {
    if (t.holderId) {
      heldTitlesMap[t.holderId] = heldTitlesMap[t.holderId] || [];
      heldTitlesMap[t.holderId].push(t.name);
    }
  });

  const rows = state.wrestlers.filter(w => {
    const matchText = w.ringName.toLowerCase().includes(q) || (w.gimmick || "").toLowerCase().includes(q) || w.style.toLowerCase().includes(q) || (w.role || "").toLowerCase().includes(q);
    if (!matchText) return false;
    if (filter === "Face" || filter === "Heel") return w.alignment === filter;
    if (filter === "champ") return Boolean(heldTitlesMap[w.id]?.length);
    if (filter === "injured") return (w.injuryWeeks || 0) > 0;
    if (filter === "expiring") return (w.contract?.weeksLeft ?? 99) <= 4;
    return true;
  });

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
      ${avatarHTML(w.image, w.ringName)}
      <div class="card-main">
        <strong>${escapeHTML(w.ringName)} ${w.role !== "Wrestler" ? `<span class="badge">${escapeHTML(w.role)}</span>` : ""}</strong>
        <small>${escapeHTML(w.style)} · Pop ${w.popularity} · Moral ${w.morale}% · Fatigue ${w.fatigue || 0}%</small>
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
  const held = state.titles.filter(t => t.holderId === w.id).map(t => t.name).join(", ") || "Aucun";
  document.getElementById("wrestlerDetailContent").innerHTML = `
    <div class="dialog-head">
      <div style="display:flex;gap:12px;align-items:center">
        ${avatarHTML(w.image, w.ringName)}
        <div>
          <div class="eyebrow">${escapeHTML(w.role || "Wrestler")} · ${escapeHTML(w.alignment)} · ${escapeHTML(w.style)}</div>
          <h2>${escapeHTML(w.ringName)}</h2>
        </div>
      </div>
      <button class="close-btn" onclick="document.getElementById('wrestlerDetailDialog').close()">✕</button>
    </div>
    <p class="muted"><strong>Gimmick :</strong> ${escapeHTML(w.gimmick || "Classique")} · <strong>Finisher :</strong> ${escapeHTML(w.finisher || "Finisher")}</p>
    <p class="muted"><strong>Titres :</strong> ${escapeHTML(held)} · <strong>Palmarès :</strong> ${w.wins || 0}V - ${w.losses || 0}D</p>
    <div class="stats-grid" style="margin:12px 0">
      <div class="stat"><span>IN-RING</span><strong>${w.inRing}</strong></div>
      <div class="stat"><span>PSYCHOLOGIE</span><strong>${w.psychology}</strong></div>
      <div class="stat"><span>CHARISME</span><strong>${w.charisma}</strong></div>
      <div class="stat"><span>MICRO</span><strong>${w.mic}</strong></div>
      <div class="stat"><span>POPULARITÉ</span><strong>${w.popularity}</strong></div>
      <div class="stat"><span>ÉTAT</span><strong>${w.morale}%</strong><small>Fatigue ${w.fatigue || 0}%${w.injuryWeeks ? ` · Blessé ${w.injuryWeeks}s` : ""}</small></div>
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
  document.getElementById("renewContractBtn").onclick = () => {
    w.contract.weeksLeft = (w.contract.weeksLeft || 0) + 24;
    w.morale = Math.min(100, w.morale + 10);
    dlg.close(); save();
  };
  document.getElementById("editWrestlerBtn").onclick = () => { dlg.close(); openWrestlerForm(w); };
  document.getElementById("releaseWrestlerBtn").onclick = () => {
    if (confirm(`Libérer ${w.ringName} ? Il rejoindra les Agents Libres.`)) {
      state.titles.forEach(t => { if (t.holderId === w.id) t.holderId = ""; });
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
    ringName, role: f.get("role"), image: (f.get("imageUrl") || "").trim(),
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
    state.wrestlers.push({ id: crypto.randomUUID(), fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0, ...payload });
  }
  document.getElementById("wrestlerDialog").close();
  save();
});

// SHOWS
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
    .sort((a, b) => currentShowFilter === "completed" ? b.week - a.week : a.week - b.week);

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
      ${avatarHTML(s.image, s.name)}
      <div class="card-main">
        <strong>${escapeHTML(s.name)} <span class="badge ${s.type === "PPV" ? "gold" : ""}">${escapeHTML(s.type)}</span></strong>
        <small>Semaine ${s.week} · ${escapeHTML(s.venue)} (${s.capacity} pl.)</small>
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
  form.elements.week.value = state.week;
  document.getElementById("showDialog").showModal();
};

document.getElementById("showForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  state.shows.push({
    id: crypto.randomUUID(), name: f.get("name").trim(), image: (f.get("imageUrl") || "").trim(),
    type: f.get("type"), week: Math.max(1, +f.get("week")), venue: (f.get("venue") || "Arène locale").trim(),
    capacity: Math.max(100, +f.get("capacity")), ticketPrice: Math.max(5, +f.get("ticketPrice")),
    status: "Programmé", card: [], result: null
  });
  document.getElementById("showDialog").close();
  save();
});

// BOOKING AVANCÉ PWS PC
function renderBooking() {
  const sel = document.getElementById("bookingShowSelect");
  const upcoming = state.shows.filter(s => s.status !== "Terminé").sort((a, b) => a.week - b.week);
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
    o.textContent = `Sem. ${s.week} — ${s.name} (${s.type})`;
    sel.appendChild(o);
  });

  if (selectedBookingShowId && upcoming.some(s => s.id === selectedBookingShowId)) sel.value = selectedBookingShowId;
  else { selectedBookingShowId = upcoming[0].id; sel.value = selectedBookingShowId; }

  const show = upcoming.find(s => s.id === sel.value);
  document.getElementById("bookingWorkspace").classList.remove("hidden");
  document.getElementById("bookingShowMeta").textContent = `${show.venue} · Capacité ${show.capacity} · Billet ${show.ticketPrice}€`;

  const card = show.card || [];
  document.getElementById("cardCount").textContent = card.length;
  const list = document.getElementById("bookingCardList");
  list.innerHTML = "";

  if (!card.length) {
    list.innerHTML = `<div class="empty-card">La carte est vide. Ajoute des matchs et angles pour ton show.</div>`;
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
        <button class="icon-btn del-seg">×</button>
      `;
      el.querySelector(".del-seg").onclick = () => { show.card.splice(idx, 1); save(); renderBooking(); };
      list.appendChild(el);
    });
  }

  const avgPop = state.wrestlers.length ? state.wrestlers.reduce((a, b) => a + b.popularity, 0) / state.wrestlers.length : 35;
  const tv = getActiveBroadcaster();
  const fillRate = Math.min(1, Math.max(0.25, (state.promotion.reputation * 0.6 + avgPop * 0.5) / 100));
  const estAttendance = Math.round(show.capacity * fillRate);
  const estRev = estAttendance * show.ticketPrice * 100 + (show.type === "PPV" && tv ? Math.round(estAttendance * 1500 * tv.reach) : 0);

  const usedIds = new Set(card.flatMap(c => [c.w1, c.w2, c.w3, c.w4]).filter(Boolean));
  let ppaWages = 0;
  usedIds.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w && w.contract?.type === "ppa") ppaWages += w.contract.pay || 0;
  });
  const prodCost = PROD_COSTS[state.promotion.prodLevel || 1] * (show.type === "PPV" ? 2 : 1);

  document.getElementById("estRevenue").textContent = `${euro(estRev)} (~${estAttendance} spect.)`;
  document.getElementById("estCost").textContent = euro(prodCost + ppaWages);
}

document.getElementById("bookingShowSelect").addEventListener("change", e => { selectedBookingShowId = e.target.value; renderBooking(); });

function wName(id) {
  return state.wrestlers.find(w => w.id === id)?.ringName || "Inconnu";
}

function formatSegmentTitle(seg) {
  if (seg.kind === "promo") return `Angle Promo : ${wName(seg.w1)} & ${wName(seg.w2)}`;
  if (seg.kind === "brawl") return `Angle Bagarre : ${wName(seg.w1)} vs ${wName(seg.w2)}`;
  const mt = state.matchTypes.find(m => m.id === seg.matchType);
  const prefix = mt && mt.id !== "1v1" ? `[${mt.name}] ` : "";
  if (seg.matchType === "triple") return `${prefix}${wName(seg.w1)} vs ${wName(seg.w2)} vs ${wName(seg.w3)}`;
  if (seg.matchType === "tag") return `${prefix}${wName(seg.w1)} & ${wName(seg.w3)} vs ${wName(seg.w2)} & ${wName(seg.w4)}`;
  return `${prefix}${wName(seg.w1)} vs ${wName(seg.w2)}`;
}

document.getElementById("segMatchType").addEventListener("change", e => {
  const showExtra = e.target.value === "triple" || e.target.value === "tag";
  document.getElementById("extraWrestlersRow").classList.toggle("hidden", !showExtra);
});

document.getElementById("addSegmentBtn").onclick = () => {
  const available = state.wrestlers.filter(w => (w.injuryWeeks || 0) === 0);
  if (available.length < 2) return alert("Il faut au moins 2 talents valides (non blessés).");

  const form = document.getElementById("segmentForm");
  form.reset();

  document.getElementById("segMatchType").innerHTML = state.matchTypes.map(m => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join("");

  ["segW1", "segW2", "segW3", "segW4"].forEach((id, i) => {
    const sel = document.getElementById(id);
    sel.innerHTML = available.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)} (OVR ${overallOf(w)})</option>`).join("");
    if (available[i]) sel.value = available[i].id;
  });

  const agents = available.filter(w => w.role === "Road Agent" || w.psychology >= 80);
  document.getElementById("segRoadAgent").innerHTML = `<option value="">Aucun</option>` +
    agents.map(a => `<option value="${a.id}">${escapeHTML(a.ringName)} (Psy ${a.psychology})</option>`).join("");

  document.getElementById("segTitle").innerHTML = `<option value="">Aucun titre</option>` +
    state.titles.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("");

  document.getElementById("segRivalry").innerHTML = `<option value="">Aucune rivalité</option>` +
    state.rivalries.map(r => `<option value="${r.id}">${escapeHTML(wName(r.w1))} vs ${escapeHTML(wName(r.w2))} (Heat ${r.heat})</option>`).join("");

  document.getElementById("extraWrestlersRow").classList.add("hidden");
  document.getElementById("segmentDialog").showModal();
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
    finish: f.get("finish"), titleId: f.get("titleId"), rivalryId: f.get("rivalryId")
  };
  if (seg.w1 === seg.w2) return alert("Sélectionne deux catcheurs différents.");
  show.card = show.card || [];
  show.card.push(seg);
  document.getElementById("segmentDialog").close();
  save();
  renderBooking();
});

// SIMULATION COMPLÈTE DU SHOW (MOTEUR PWS PC)
document.getElementById("runShowBtn").onclick = () => {
  const show = state.shows.find(s => s.id === selectedBookingShowId);
  if (!show || !(show.card || []).length) return alert("La carte du show est vide.");

  let totalWeightedScore = 0;
  let totalWeight = 0;
  const usedWrestlers = new Set();
  const reportHTML = [];

  show.card.forEach((seg, idx) => {
    const isMainEvent = idx === show.card.length - 1;
    const participants = [seg.w1, seg.w2, ...(seg.matchType === "triple" ? [seg.w3] : seg.matchType === "tag" ? [seg.w3, seg.w4] : [])]
      .map(id => state.wrestlers.find(w => w.id === id))
      .filter(Boolean);

    participants.forEach(w => usedWrestlers.add(w.id));

    let baseSkill = 50;
    if (seg.kind === "promo") {
      baseSkill = participants.reduce((acc, w) => acc + (w.mic * 0.55 + w.charisma * 0.45), 0) / participants.length;
    } else {
      baseSkill = participants.reduce((acc, w) => acc + (w.inRing * 0.38 + w.psychology * 0.28 + w.charisma * 0.16 + w.popularity * 0.18), 0) / participants.length;
    }

    const mtObj = state.matchTypes.find(m => m.id === seg.matchType);
    const titleObj = state.titles.find(t => t.id === seg.titleId);
    const rivObj = state.rivalries.find(r => r.id === seg.rivalryId);
    const raObj = state.wrestlers.find(w => w.id === seg.roadAgentId);
    const chemBonus = getChemistry(seg.w1, seg.w2);

    const bonusTitle = titleObj ? (titleObj.prestige * 0.1) : 0;
    const bonusRivalry = rivObj ? (rivObj.heat * 0.12) : 0;
    const bonusStip = (seg.kind === "match" && mtObj) ? mtObj.prestigeBonus : 0;
    const bonusAgent = raObj ? Math.round((raObj.psychology - 60) * 0.2) : 0;
    const fatiguePenalty = Math.round(participants.reduce((a, w) => a + (w.fatigue || 0), 0) / participants.length * 0.12);
    const penaltyFinish = seg.finish === "dq" ? -6 : seg.finish === "distraction" ? -2 : 2;
    const rng = Math.floor(Math.random() * 11) - 5;

    const segRating = Math.max(15, Math.min(100, Math.round(baseSkill + bonusTitle + bonusRivalry + bonusStip + bonusAgent + chemBonus - fatiguePenalty + penaltyFinish + rng)));
    const weight = isMainEvent ? 2 : 1;
    totalWeightedScore += segRating * weight;
    totalWeight += weight;

    let winnerIds = [];
    let loserIds = [];
    if (seg.winnerSide === "A") {
      winnerIds = seg.matchType === "tag" ? [seg.w1, seg.w3] : [seg.w1];
      loserIds = seg.matchType === "tag" ? [seg.w2, seg.w4] : [seg.w2];
    } else if (seg.winnerSide === "B") {
      winnerIds = seg.matchType === "tag" ? [seg.w2, seg.w4] : [seg.w2];
      loserIds = seg.matchType === "tag" ? [seg.w1, seg.w3] : [seg.w1];
    } else if (seg.winnerSide === "C" && seg.w3) {
      winnerIds = [seg.w3];
      loserIds = [seg.w1, seg.w2];
    }

    let injuryNote = "";
    if (seg.kind === "match") {
      winnerIds.forEach(id => {
        const w = state.wrestlers.find(x => x.id === id);
        if (w) { w.wins = (w.wins || 0) + 1; w.popularity = Math.min(100, w.popularity + (segRating >= 75 ? 2 : 1)); w.morale = Math.min(100, w.morale + 3); }
      });
      loserIds.forEach(id => {
        const w = state.wrestlers.find(x => x.id === id);
        if (w) { w.losses = (w.losses || 0) + 1; w.morale = Math.max(10, w.morale - (seg.finish === "clean" ? 2 : 0)); }
      });

      // Risque de blessure selon stipulation et fatigue
      const risk = (mtObj?.injuryRisk || 5) + Math.round(fatiguePenalty / 2);
      participants.forEach(w => {
        if (Math.random() * 100 < risk * 0.35) {
          w.injuryWeeks = Math.floor(Math.random() * 4) + 2;
          injuryNote += ` 🏥 ${w.ringName} s'est blessé (${w.injuryWeeks} sem.) !`;
        }
      });

      if (titleObj && winnerIds.length && seg.finish !== "dq") {
        const newChampId = winnerIds[0];
        if (titleObj.holderId !== newChampId) {
          titleObj.history = titleObj.history || [];
          titleObj.history.unshift({ holderName: wName(newChampId), week: state.week });
          titleObj.holderId = newChampId;
        }
      }
    }

    if (rivObj) rivObj.heat = Math.min(100, rivObj.heat + (segRating >= 70 ? 14 : 9));

    state.promises.forEach(p => {
      if (p.status !== "active") return;
      if (p.type === "title_shot" && titleObj && participants.some(x => x.id === p.wrestlerId)) p.status = "kept";
      if (p.type === "main_event" && isMainEvent && participants.some(x => x.id === p.wrestlerId)) p.status = "kept";
      if (p.type === "wins_2" && winnerIds.includes(p.wrestlerId)) {
        p.progress = (p.progress || 0) + 1;
        if (p.progress >= 2) p.status = "kept";
      }
      if (p.status === "kept") {
        const pw = state.wrestlers.find(x => x.id === p.wrestlerId);
        if (pw) pw.morale = Math.min(100, pw.morale + 15);
      }
    });

    const chemTag = chemBonus >= 5 ? " · ✨ Bonne alchimie" : chemBonus <= -4 ? " · ⚠ Mauvaise alchimie" : "";
    const outcomeText = winnerIds.length ? `Vainqueur : <strong>${escapeHTML(winnerIds.map(wName).join(" & "))}</strong>` : "Angle / Sans décision";
    reportHTML.push(`
      <div class="segment-res">
        <strong>${isMainEvent ? "★ MAIN EVENT · " : ""}${escapeHTML(formatSegmentTitle(seg))} — ${segRating}/100</strong>
        <p>${outcomeText} (${escapeHTML(seg.finish)})${chemTag}${escapeHTML(injuryNote)}</p>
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
  const fillRate = Math.min(1, Math.max(0.25, (state.promotion.reputation * 0.6 + avgPop * 0.5) / 100));
  const attendance = Math.round(show.capacity * fillRate);
  const ticketIncome = attendance * show.ticketPrice * 100;
  const ppvBonus = (show.type === "PPV" && tv) ? Math.round(attendance * 1500 * tv.reach) : 0;
  const merchIncome = Math.round(attendance * (finalRating / 10) * 100);

  let ppaWages = 0;
  usedWrestlers.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w && w.contract?.type === "ppa") ppaWages += w.contract.pay || 0;
  });
  const prodCost = PROD_COSTS[state.promotion.prodLevel || 1] * (show.type === "PPV" ? 2 : 1);
  const net = ticketIncome + ppvBonus + merchIncome - ppaWages - prodCost;

  addFinanceEntry(`Show : ${show.name} (${attendance} spect.)`, net);

  if (finalRating >= 75) state.promotion.reputation = Math.min(100, state.promotion.reputation + 2);
  else if (finalRating >= 60) state.promotion.reputation = Math.min(100, state.promotion.reputation + 1);
  else if (finalRating < 45) state.promotion.reputation = Math.max(1, state.promotion.reputation - 1);

  show.status = "Terminé";
  show.result = { rating: finalRating, attendance, net };

  const resBox = document.getElementById("matchResult");
  resBox.classList.remove("hidden");
  resBox.innerHTML = `
    <div class="eyebrow">RAPPORT PWS · NOTE GLOBALE ${finalRating}/100</div>
    <h3>${escapeHTML(show.name)} — ${finalRating}/100</h3>
    <p><strong>Affluence :</strong> ${attendance} / ${show.capacity} · <strong>Bilan net :</strong> ${euro(net)}</p>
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
  const score = w => w.inRing * 0.3 + w.psychology * 0.25 + w.charisma * 0.2 + w.popularity * 0.25 + (Math.random() * 20 - 10);
  const winner = score(a) >= score(b) ? a : b;
  const loser = winner.id === a.id ? b : a;
  const rating = Math.min(100, Math.max(20, Math.round((overallOf(a) + overallOf(b)) / 2 + (Math.random() * 14 - 7))));
  out.classList.remove("hidden");
  out.innerHTML = `<div class="eyebrow">EXHIBITION · ${document.getElementById("matchDuration").value} MIN</div><h3>Vainqueur : ${escapeHTML(winner.ringName)}</h3><p>${escapeHTML(winner.ringName)} bat ${escapeHTML(loser.ringName)} (${escapeHTML(winner.finisher)}). Note : <strong>${rating}/100</strong></p>`;
};

// UNIVERS : MARCHÉ, TITRES, RIVALITÉS, PROMESSES, RIVAUX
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
  return `2 victoires (${p.progress || 0}/2)`;
}

function renderUniverse() {
  // Marché des Agents Libres
  const mList = document.getElementById("marketList");
  mList.innerHTML = state.freeAgents.length ? "" : `<div class="empty-card">Aucun agent libre disponible sur le marché.</div>`;
  state.freeAgents.forEach((fa, idx) => {
    const ovr = overallOf(fa);
    const el = document.createElement("article");
    el.className = "item-card";
    el.innerHTML = `
      ${avatarHTML(fa.image, fa.ringName)}
      <div class="card-main">
        <strong>${escapeHTML(fa.ringName)} <span class="badge">${escapeHTML(fa.role || "Wrestler")}</span></strong>
        <small>${escapeHTML(fa.style)} · Pop ${fa.popularity} · Demande : ${euro(fa.askingPay || 200000)}</small>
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
        popularity: fa.popularity, morale: 85, fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0,
        contract: { type: "exclusive", pay, weeksLeft: 24 }
      });
      state.freeAgents.splice(idx, 1);
      save();
    };
    mList.appendChild(el);
  });

  // Titres
  const tList = document.getElementById("titlesList");
  tList.innerHTML = state.titles.length ? "" : `<div class="empty-card">Aucun championnat créé.</div>`;
  state.titles.forEach(t => {
    const holder = state.wrestlers.find(w => w.id === t.holderId);
    const el = document.createElement("article");
    el.className = "item-card";
    el.innerHTML = `
      ${avatarHTML(t.image, "🏆")}
      <div class="card-main">
        <strong>${escapeHTML(t.name)}</strong>
        <small>Champion : <strong>${holder ? escapeHTML(holder.ringName) : "Vacant"}</strong> · Prestige ${t.prestige}/100</small>
      </div>
      <button class="icon-btn del-t">×</button>
    `;
    el.querySelector(".del-t").onclick = () => { state.titles = state.titles.filter(x => x.id !== t.id); save(); };
    tList.appendChild(el);
  });

  // Rivalités
  const rList = document.getElementById("rivalriesList");
  rList.innerHTML = state.rivalries.length ? "" : `<div class="empty-card">Aucune rivalité en cours.</div>`;
  state.rivalries.forEach(r => {
    const heatLabel = r.heat >= 80 ? "Bouillante 🔥" : r.heat >= 55 ? "Chaude" : "En construction";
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

  // Promesses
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

  // Fédérations concurrentes
  const rvList = document.getElementById("rivalsList");
  rvList.innerHTML = state.rivalPromotions.map(rp => `
    <article class="item-card">
      <div class="avatar">${escapeHTML(rp.abbr.slice(0, 3))}</div>
      <div class="card-main">
        <strong>${escapeHTML(rp.name)}</strong>
        <small>Style : ${escapeHTML(rp.style)}</small>
      </div>
      <div class="rating">${rp.reputation}<small>RÉP</small></div>
    </article>
  `).join("");
}

document.getElementById("addTitleBtn").onclick = () => {
  document.getElementById("titleForm").reset();
  document.getElementById("titlePreview").src = "";
  document.getElementById("titleHolderSelect").innerHTML = `<option value="">Vacant</option>` + state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  document.getElementById("titleDialog").showModal();
};

document.getElementById("titleForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const holderId = f.get("holderId");
  state.titles.push({
    id: crypto.randomUUID(), name: f.get("name").trim(), image: (f.get("imageUrl") || "").trim(),
    prestige: +f.get("prestige"), holderId, history: holderId ? [{ holderName: wName(holderId), week: state.week }] : []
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

// FÉDÉRATION, DIFFUSEURS TV & DATABASES
function renderFederation() {
  document.getElementById("fedName").value = state.promotion.name;
  document.getElementById("fedAbbr").value = state.promotion.abbr;
  document.getElementById("fedOwner").value = state.promotion.owner;
  document.getElementById("fedBalance").value = (state.promotion.balance / 100).toFixed(0);
  document.getElementById("fedProdLevel").value = String(state.promotion.prodLevel || 1);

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
        <div class="card-main"><strong>${escapeHTML(f.label)}</strong><small>Semaine ${f.week}</small></div>
        <strong style="color:${f.amount >= 0 ? "var(--green)" : "#ff737b"}">${f.amount >= 0 ? "+" : ""}${euro(f.amount)}</strong>
      </div>`).join("")
    : `<div class="empty-card">Aucune transaction enregistrée.</div>`;
}

document.getElementById("saveFedBtn").onclick = () => {
  state.promotion.name = document.getElementById("fedName").value.trim() || "Pro Wrestling Society";
  state.promotion.abbr = document.getElementById("fedAbbr").value.trim() || "PWS";
  state.promotion.owner = document.getElementById("fedOwner").value.trim() || "Player";
  state.promotion.balance = Math.round(Number(document.getElementById("fedBalance").value || 0) * 100);
  state.promotion.prodLevel = +document.getElementById("fedProdLevel").value;
  state.promotion.broadcasterId = document.getElementById("fedBroadcaster").value;
  save();
  alert("Paramètres enregistrés.");
};

// EXPORT / IMPORT DATABASE MODS
document.getElementById("exportDbBtn").onclick = () => {
  const dbExport = {
    meta: { name: `${state.promotion.name} Custom DB`, author: state.promotion.owner, exportedWeek: state.week },
    matchTypes: state.matchTypes,
    broadcasters: state.broadcasters,
    rivalPromotions: state.rivalPromotions,
    starterRoster: state.wrestlers,
    freeAgents: state.freeAgents,
    starterTitles: state.titles.map(t => ({ name: t.name, prestige: t.prestige, holderName: wName(t.holderId) }))
  };
  const blob = new Blob([JSON.stringify(dbExport, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `Database-${state.promotion.abbr}.json`; a.click();
  URL.revokeObjectURL(url);
};

document.getElementById("importDbFile").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const db = JSON.parse(await file.text());
    if (!db.meta && !db.starterRoster && !db.freeAgents) throw Error("Database invalide");
    if (confirm(`Charger la Database "${db.meta?.name || file.name}" ? Cela remplacera le monde actuel.`)) {
      state = structuredClone(defaults);
      state.dbName = db.meta?.name || file.name;
      if (Array.isArray(db.matchTypes)) state.matchTypes = db.matchTypes;
      if (Array.isArray(db.broadcasters)) state.broadcasters = db.broadcasters;
      if (Array.isArray(db.rivalPromotions)) state.rivalPromotions = db.rivalPromotions;
      if (Array.isArray(db.freeAgents)) state.freeAgents = db.freeAgents;
      if (Array.isArray(db.starterRoster)) {
        state.wrestlers = db.starterRoster.map(w => ({
          id: crypto.randomUUID(), image: "", fatigue: 0, injuryWeeks: 0, wins: 0, losses: 0,
          contract: { type: "exclusive", pay: 250000, weeksLeft: 24 }, ...w
        }));
      }
      if (Array.isArray(db.starterTitles)) {
        state.titles = db.starterTitles.map(t => {
          const h = state.wrestlers.find(w => w.ringName === t.holderName);
          return { id: crypto.randomUUID(), name: t.name, image: "", prestige: t.prestige || 70, holderId: h ? h.id : "", history: [] };
        });
      }
      save();
      alert("Database chargée avec succès !");
    }
  } catch {
    alert("Fichier Database JSON invalide.");
  }
  e.target.value = "";
};

// EXPORT / IMPORT / RESET SAUVEGARDE
document.getElementById("exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `PWSMobile-Semaine${state.week}.json`; a.click();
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
    state = structuredClone(defaults);
    save();
  }
};

bindImagePicker("wrestlerImageFile", "wrestlerPreview", '#wrestlerForm [name="imageUrl"]');
bindImagePicker("showImageFile", "showPreview", '#showForm [name="imageUrl"]');
bindImagePicker("titleImageFile", "titlePreview", '#titleForm [name="imageUrl"]');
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
  const currentHolder = state.wrestlers.find(w => w.id === t.holderId);
  const history = Array.isArray(t.history) ? t.history : [];
  const matches = Array.isArray(t.titleMatches) ? t.titleMatches : [];

  // Rétrocompatibilité si un ancien règne n'a que { holderName, week }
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
        ${avatarHTML(t.image, "🏆")}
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

  dlg.showModal();
}

function bindTitleCardsClick() {
  const tList = document.getElementById("titlesList");
  if (!tList) return;
  tList.querySelectorAll("article.item-card").forEach((card, idx) => {
    const titleObj = state.titles[idx];
    if (!titleObj) return;
    card.style.cursor = "pointer";
    card.onclick = ev => {
      if (ev.target.closest(".del-t")) return;
      openTitleHistory(titleObj.id);
    };
  });
}

const _prevRenderFn = typeof render === "function" ? render : null;
if (_prevRenderFn) {
  render = function () {
    _prevRenderFn();
    bindTitleCardsClick();
  };
}
render();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
// EXTENSIONS PWS : ÉQUIPES, HISTORIQUE TITRES & ÉDITEUR DATABASE
if (!Array.isArray(state.teams)) state.teams = [];
if (!Array.isArray(state.angleTemplates)) state.angleTemplates = structuredClone(DEFAULT_DATABASE.angleTemplates || []);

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

const _origRender = render;
render = function () {
  ensureUniverseExtUI();
  _origRender();
  renderTeamsPane();
};
if (seg.kind === "match" && titleObj) {
  titleObj.history = titleObj.history || [];
  titleObj.titleMatches = titleObj.titleMatches || [];

  const titleMatchEntry = {
    id: crypto.randomUUID(),
    week: state.week,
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
    const prevHolder = state.wrestlers.find(x => x.id === titleObj.holderId);
    if (titleObj.holderId !== newChampId) {
      if (prevHolder) {
        const lastReign = titleObj.history.find(r => r.holderId === prevHolder.id && !r.endWeek);
        if (lastReign) lastReign.endWeek = state.week;
      }
      titleObj.history.unshift({
        id: crypto.randomUUID(),
        holderId: newChampId,
        holderName: wName(newChampId),
        startWeek: state.week,
        endWeek: null,
        showName: show.name
      });
      titleObj.holderId = newChampId;
      titleMatchEntry.changedHands = true;
    }
  }

  titleObj.titleMatches.unshift(titleMatchEntry);
}