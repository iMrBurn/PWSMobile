const KEY = "pwsmobile_save_v1";

const PROD_COSTS = { 1: 150000, 2: 500000, 3: 1500000, 4: 4500000 }; // en centimes

const defaults = {
  week: 1,
  promotion: {
    name: "Pro Wrestling Society",
    abbr: "PWS",
    owner: "Player",
    balance: 10000000, // €100 000
    reputation: 50,
    prodLevel: 1,
    tvDeal: 250000,    // €2 500 / sem
    sponsors: 100000   // €1 000 / sem
  },
  wrestlers: [],
  shows: [],
  titles: [],
  rivalries: [],
  promises: [],
  finances: [],
  matches: []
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
    // Migration douce des anciens catcheurs & shows
    merged.wrestlers = (merged.wrestlers || []).map(w => ({
      image: "",
      gimmick: "",
      finisher: "Finisher",
      popularity: 35,
      morale: 80,
      fatigue: 0,
      wins: 0,
      losses: 0,
      contract: { type: "ppa", pay: 150000, weeksLeft: 24 },
      ...w
    }));
    merged.shows = (merged.shows || []).map((s, idx) => ({
      type: "TV",
      week: idx + 1,
      venue: "Arène locale",
      capacity: 2000,
      ticketPrice: 30,
      image: "",
      status: "Programmé",
      card: [],
      result: null,
      ...s
    }));
    return merged;
  } catch {
    return structuredClone(defaults);
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    const el = document.getElementById("saveState");
    if (el) el.textContent = "ACTIVE";
  } catch (e) {
    alert("Attention : stockage local plein (images trop lourdes). Exporte ta sauvegarde JSON.");
  }
  render();
}

function euro(cents) {
  return (cents / 100).toLocaleString("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0
  });
}

function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function overallOf(w) {
  return Math.round((w.inRing + w.psychology + w.charisma + w.mic + w.stamina) / 5);
}

function avatarHTML(img, fallbackText) {
  if (img) return `<div class="avatar"><img src="${escapeHTML(img)}" alt=""></div>`;
  return `<div class="avatar">${escapeHTML((fallbackText || "?").slice(0, 1).toUpperCase())}</div>`;
}

// Compression automatique d'image sur mobile pour préserver le localStorage
function compressImageFile(file) {
  return new Promise(resolve => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 200;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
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
    if (dataUrl) {
      urlEl.value = dataUrl;
      prevEl.src = dataUrl;
    }
  });
}

function addFinanceEntry(label, amountCents) {
  state.promotion.balance += amountCents;
  state.finances.unshift({
    id: crypto.randomUUID(),
    week: state.week,
    label,
    amount: amountCents
  });
  if (state.finances.length > 40) state.finances.pop();
}

// NAVIGATION
function go(tab) {
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === tab));
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  if (tab === "booking") renderBooking();
}
document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => go(b.dataset.tab)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));
document.getElementById("settingsBtn").onclick = () => document.getElementById("settingsDialog").showModal();

// AVANCER D'UNE SEMAINE
document.getElementById("advanceWeekBtn").onclick = () => {
  state.week += 1;

  // Revenus hebdomadaires (TV + Sponsors)
  const weeklyIncome = (state.promotion.tvDeal || 0) + (state.promotion.sponsors || 0);
  if (weeklyIncome > 0) {
    addFinanceEntry(`Droits TV & Sponsors (Sem. ${state.week})`, weeklyIncome);
  }

  // Salaires exclusifs + décompte contrats + récupération fatigue
  let exclusiveWages = 0;
  state.wrestlers.forEach(w => {
    w.fatigue = Math.max(0, (w.fatigue || 0) - 20);
    if (w.contract?.type === "exclusive") {
      exclusiveWages += w.contract.pay || 0;
    }
    if (w.contract && w.contract.weeksLeft > 0) {
      w.contract.weeksLeft -= 1;
      if (w.contract.weeksLeft === 0) {
        w.morale = Math.max(10, w.morale - 15);
      }
    }
  });
  if (exclusiveWages > 0) {
    addFinanceEntry(`Salaires exclusifs (Sem. ${state.week})`, -exclusiveWages);
  }

  // Vérification des promesses expirées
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
  const monthIdx = Math.floor((state.week - 1) / 4) % 12;
  document.getElementById("currentDateLabel").textContent = `SEMAINE ${state.week} · ${months[monthIdx]}`;

  document.getElementById("fedAbbrBadge").textContent = `${state.promotion.abbr} · DIRECTION`;
  document.getElementById("promotionTitle").textContent = state.promotion.name;
  document.getElementById("wrestlerCount").textContent = state.wrestlers.length;

  const upcomingShows = state.shows.filter(s => s.status !== "Terminé").sort((a, b) => a.week - b.week);
  document.getElementById("showCount").textContent = upcomingShows.length;
  document.getElementById("balance").textContent = euro(state.promotion.balance);
  document.getElementById("reputation").textContent = state.promotion.reputation;
  document.getElementById("championSummary").textContent = `${state.titles.length} titre(s) actif(s)`;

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
    document.getElementById("dashBookBtn").onclick = () => {
      selectedBookingShowId = next.id;
      go("booking");
    };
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

  state.promises.filter(p => p.status === "active").forEach(p => {
    const w = state.wrestlers.find(x => x.id === p.wrestlerId);
    if (w) {
      const left = p.deadlineWeek - state.week;
      alerts.push(`⏳ Promesse à <strong>${escapeHTML(w.ringName)}</strong> (${promiseLabel(p)}) — ${left >= 0 ? left + " sem. restante(s)" : "Urgent !"}`);
    }
  });

  state.wrestlers.filter(w => w.contract && w.contract.weeksLeft <= 3).forEach(w => {
    alerts.push(`📄 Contrat de <strong>${escapeHTML(w.ringName)}</strong> : ${w.contract.weeksLeft} semaine(s) restante(s).`);
  });

  state.wrestlers.filter(w => w.morale < 45).forEach(w => {
    alerts.push(`😠 <strong>${escapeHTML(w.ringName)}</strong> est mécontent (Moral : ${w.morale}%).`);
  });

  if (!alerts.length) {
    box.innerHTML = `<div class="empty-card">Vestiaire calme : aucune promesse urgente ni contrat critique.</div>`;
    return;
  }
  box.innerHTML = alerts.slice(0, 4).map(a => `<div class="item-card"><small style="color:#eee;font-size:12px">${a}</small></div>`).join("");
}

// ROSTER & FICHE DÉTAILLÉE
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
    const matchText = w.ringName.toLowerCase().includes(q) || (w.gimmick || "").toLowerCase().includes(q) || w.style.toLowerCase().includes(q);
    if (!matchText) return false;
    if (filter === "Face" || filter === "Heel") return w.alignment === filter;
    if (filter === "champ") return Boolean(heldTitlesMap[w.id]?.length);
    if (filter === "expiring") return (w.contract?.weeksLeft ?? 99) <= 4;
    return true;
  });

  if (!rows.length) {
    list.innerHTML = `<div class="empty-card">Aucun catcheur trouvé. Recrute un talent pour bâtir ton roster.</div>`;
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
        <strong>${escapeHTML(w.ringName)}</strong>
        <small>${escapeHTML(w.style)} · Pop ${w.popularity} · Moral ${w.morale}%</small>
        <div class="badge-row">
          <span class="badge ${alignClass}">${escapeHTML(w.alignment)}</span>
          <span class="badge">${w.contract?.type === "exclusive" ? "Exclusif" : "PPA"} · ${euro(w.contract?.pay || 0)} (${w.contract?.weeksLeft ?? 0}s)</span>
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
          <div class="eyebrow">${escapeHTML(w.alignment)} · ${escapeHTML(w.style)}</div>
          <h2>${escapeHTML(w.ringName)}</h2>
        </div>
      </div>
      <button class="close-btn" onclick="document.getElementById('wrestlerDetailDialog').close()">✕</button>
    </div>
    <p class="muted"><strong>Gimmick :</strong> ${escapeHTML(w.gimmick || "Classique")} · <strong>Finisher :</strong> ${escapeHTML(w.finisher || "Finisher")}</p>
    <p class="muted"><strong>Palmarès actif :</strong> ${escapeHTML(held)} · <strong>Bilan :</strong> ${w.wins || 0}V - ${w.losses || 0}D</p>
    <div class="stats-grid" style="margin:12px 0">
      <div class="stat"><span>IN-RING</span><strong>${w.inRing}</strong></div>
      <div class="stat"><span>PSYCHOLOGIE</span><strong>${w.psychology}</strong></div>
      <div class="stat"><span>CHARISME</span><strong>${w.charisma}</strong></div>
      <div class="stat"><span>MICRO</span><strong>${w.mic}</strong></div>
      <div class="stat"><span>POPULARITÉ</span><strong>${w.popularity}</strong></div>
      <div class="stat"><span>MORAL / FATIGUE</span><strong>${w.morale}%</strong><small>Fatigue ${w.fatigue || 0}%</small></div>
    </div>
    <div class="panel">
      <h3>Contrat actuel</h3>
      <p class="muted">Type : <strong>${w.contract?.type === "exclusive" ? "Exclusif hebdomadaire" : "Pay-Per-Appearance"}</strong> · Salaire : <strong>${euro(w.contract?.pay || 0)}</strong> · Durée restante : <strong>${w.contract?.weeksLeft || 0} semaine(s)</strong></p>
      <div class="two-col">
        <button class="secondary-btn" id="renewContractBtn">Prolonger (+24 sem.)</button>
        <button class="primary-btn" id="editWrestlerBtn">Modifier profil</button>
      </div>
      <button class="danger-btn full" id="releaseWrestlerBtn">Libérer du contrat</button>
    </div>
  `;
  document.getElementById("renewContractBtn").onclick = () => {
    w.contract.weeksLeft = (w.contract.weeksLeft || 0) + 24;
    w.morale = Math.min(100, w.morale + 10);
    dlg.close();
    save();
  };
  document.getElementById("editWrestlerBtn").onclick = () => {
    dlg.close();
    openWrestlerForm(w);
  };
  document.getElementById("releaseWrestlerBtn").onclick = () => {
    if (confirm(`Libérer ${w.ringName} de son contrat ?`)) {
      state.titles.forEach(t => { if (t.holderId === w.id) t.holderId = ""; });
      state.wrestlers = state.wrestlers.filter(x => x.id !== w.id);
      dlg.close();
      save();
    }
  };
  dlg.showModal();
}

function openWrestlerForm(w = null) {
  const form = document.getElementById("wrestlerForm");
  form.reset();
  document.getElementById("wrestlerDialogTitle").textContent = w ? "Modifier le catcheur" : "Nouveau catcheur";
  form.elements.id.value = w ? w.id : "";
  form.elements.imageUrl.value = w?.image || "";
  document.getElementById("wrestlerPreview").src = w?.image || "";
  form.elements.ringName.value = w?.ringName || "";
  form.elements.gimmick.value = w?.gimmick || "";
  form.elements.realName.value = w?.realName || "";
  form.elements.finisher.value = w?.finisher || "";
  form.elements.age.value = w?.age || 26;
  form.elements.alignment.value = w?.alignment || "Face";
  form.elements.style.value = w?.style || "Polyvalent";
  form.elements.contractType.value = w?.contract?.type || "ppa";
  form.elements.pay.value = Math.round((w?.contract?.pay || 150000) / 100);
  form.elements.weeksLeft.value = w?.contract?.weeksLeft ?? 24;

  ["popularity", "inRing", "psychology", "charisma", "mic", "stamina", "morale"].forEach(k => {
    const val = w ? (w[k] ?? 60) : (k === "popularity" ? 35 : k === "morale" ? 80 : 60);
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
    ringName,
    image: (f.get("imageUrl") || "").trim(),
    gimmick: (f.get("gimmick") || "").trim(),
    realName: (f.get("realName") || "").trim(),
    finisher: (f.get("finisher") || "").trim() || "Finisher",
    age: +f.get("age"),
    alignment: f.get("alignment"),
    style: f.get("style"),
    popularity: +f.get("popularity"),
    inRing: +f.get("inRing"),
    psychology: +f.get("psychology"),
    charisma: +f.get("charisma"),
    mic: +f.get("mic"),
    stamina: +f.get("stamina"),
    morale: +f.get("morale"),
    contract: {
      type: f.get("contractType"),
      pay: Math.max(0, Math.round(Number(f.get("pay") || 0) * 100)),
      weeksLeft: Math.max(1, +f.get("weeksLeft"))
    }
  };

  if (id) {
    const idx = state.wrestlers.findIndex(x => x.id === id);
    if (idx !== -1) state.wrestlers[idx] = { ...state.wrestlers[idx], ...payload };
  } else {
    state.wrestlers.push({ id: crypto.randomUUID(), fatigue: 0, wins: 0, losses: 0, ...payload });
  }

  document.getElementById("wrestlerDialog").close();
  save();
});

// SHOWS & CALENDRIER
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
    list.innerHTML = `<div class="empty-card">${currentShowFilter === "completed" ? "Aucun show simulé pour le moment." : "Aucun show à venir. Crée ton prochain événement."}</div>`;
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
        <small>Semaine ${s.week} · ${escapeHTML(s.venue)} (${s.capacity} places)</small>
        <small style="display:block">${s.status === "Terminé" ? `Affluence : ${s.result?.attendance || 0} · Bilan : ${euro(s.result?.net || 0)}` : `${(s.card || []).length} segment(s) prêt(s)`}</small>
      </div>
      ${rightAction}
      <button class="icon-btn delete-s" aria-label="Supprimer">×</button>
    `;
    const bookBtn = el.querySelector(".book-btn");
    if (bookBtn) {
      bookBtn.onclick = () => {
        selectedBookingShowId = s.id;
        go("booking");
      };
    }
    el.querySelector(".delete-s").onclick = () => {
      if (confirm(`Supprimer le show ${s.name} ?`)) {
        state.shows = state.shows.filter(x => x.id !== s.id);
        save();
      }
    };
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
    id: crypto.randomUUID(),
    name: f.get("name").trim(),
    image: (f.get("imageUrl") || "").trim(),
    type: f.get("type"),
    week: Math.max(1, +f.get("week")),
    venue: (f.get("venue") || "Arène locale").trim(),
    capacity: Math.max(100, +f.get("capacity")),
    ticketPrice: Math.max(5, +f.get("ticketPrice")),
    status: "Programmé",
    card: [],
    result: null
  });
  document.getElementById("showDialog").close();
  save();
});

// BOOKING DE SHOW COMPLET & MOTEUR DE SIMULATION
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

  if (selectedBookingShowId && upcoming.some(s => s.id === selectedBookingShowId)) {
    sel.value = selectedBookingShowId;
  } else {
    selectedBookingShowId = upcoming[0].id;
    sel.value = selectedBookingShowId;
  }

  const show = upcoming.find(s => s.id === sel.value);
  document.getElementById("bookingWorkspace").classList.remove("hidden");
  document.getElementById("bookingShowMeta").textContent = `${show.venue} · Capacité ${show.capacity} · Billet ${show.ticketPrice}€`;

  const card = show.card || [];
  document.getElementById("cardCount").textContent = card.length;
  const list = document.getElementById("bookingCardList");
  list.innerHTML = "";

  if (!card.length) {
    list.innerHTML = `<div class="empty-card">La carte est vide. Ajoute des matchs et promos pour construire ton show.</div>`;
  } else {
    card.forEach((seg, idx) => {
      const label = formatSegmentTitle(seg);
      const titleObj = state.titles.find(t => t.id === seg.titleId);
      const isMainEvent = idx === card.length - 1;
      const el = document.createElement("article");
      el.className = "item-card";
      el.innerHTML = `
        <div class="avatar">${isMainEvent ? "ME" : idx + 1}</div>
        <div class="card-main">
          <strong>${escapeHTML(label)}</strong>
          <small>${seg.duration} min · Fin : ${escapeHTML(seg.finish)} ${titleObj ? `· 🏆 ${escapeHTML(titleObj.name)}` : ""}</small>
        </div>
        <button class="icon-btn del-seg">×</button>
      `;
      el.querySelector(".del-seg").onclick = () => {
        show.card.splice(idx, 1);
        save();
        renderBooking();
      };
      list.appendChild(el);
    });
  }

  // Estimation financière
  const avgPop = state.wrestlers.length ? state.wrestlers.reduce((a, b) => a + b.popularity, 0) / state.wrestlers.length : 30;
  const fillRate = Math.min(1, Math.max(0.25, (state.promotion.reputation * 0.6 + avgPop * 0.5) / 100));
  const estAttendance = Math.round(show.capacity * fillRate);
  const estRev = estAttendance * show.ticketPrice * 100;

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

document.getElementById("bookingShowSelect").addEventListener("change", e => {
  selectedBookingShowId = e.target.value;
  renderBooking();
});

function wName(id) {
  return state.wrestlers.find(w => w.id === id)?.ringName || "Inconnu";
}

function formatSegmentTitle(seg) {
  if (seg.kind === "promo") return `Promo : ${wName(seg.w1)} & ${wName(seg.w2)}`;
  if (seg.kind === "brawl") return `Bagarre : ${wName(seg.w1)} vs ${wName(seg.w2)}`;
  if (seg.kind === "triple") return `Triple Threat : ${wName(seg.w1)} vs ${wName(seg.w2)} vs ${wName(seg.w3)}`;
  if (seg.kind === "tag") return `Tag Team : ${wName(seg.w1)} & ${wName(seg.w3)} vs ${wName(seg.w2)} & ${wName(seg.w4)}`;
  return `${wName(seg.w1)} vs ${wName(seg.w2)}`;
}

document.getElementById("segKind").addEventListener("change", e => {
  const showExtra = e.target.value === "triple" || e.target.value === "tag";
  document.getElementById("extraWrestlersRow").classList.toggle("hidden", !showExtra);
});

document.getElementById("addSegmentBtn").onclick = () => {
  if (state.wrestlers.length < 2) {
    alert("Recrute au moins 2 catcheurs dans le Roster avant de booker.");
    return;
  }
  ["segW1", "segW2", "segW3", "segW4"].forEach((id, i) => {
    const sel = document.getElementById(id);
    sel.innerHTML = state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)} (OVR ${overallOf(w)})</option>`).join("");
    if (state.wrestlers[i]) sel.value = state.wrestlers[i].id;
  });

  document.getElementById("segTitle").innerHTML = `<option value="">Aucun titre</option>` +
    state.titles.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("");

  document.getElementById("segRivalry").innerHTML = `<option value="">Aucune rivalité</option>` +
    state.rivalries.map(r => `<option value="${r.id}">${escapeHTML(wName(r.w1))} vs ${escapeHTML(wName(r.w2))} (Heat ${r.heat})</option>`).join("");

  document.getElementById("extraWrestlersRow").classList.add("hidden");
  document.getElementById("segmentForm").reset();
  document.getElementById("segmentDialog").showModal();
};

document.getElementById("segmentForm").addEventListener("submit", e => {
  e.preventDefault();
  const show = state.shows.find(s => s.id === selectedBookingShowId);
  if (!show) return;
  const f = new FormData(e.target);
  const seg = {
    id: crypto.randomUUID(),
    kind: f.get("kind"),
    duration: +f.get("duration"),
    w1: f.get("w1"),
    w2: f.get("w2"),
    w3: f.get("w3"),
    w4: f.get("w4"),
    winnerSide: f.get("winnerSide"),
    finish: f.get("finish"),
    titleId: f.get("titleId"),
    rivalryId: f.get("rivalryId")
  };
  if (seg.w1 === seg.w2) {
    alert("Sélectionne deux catcheurs différents.");
    return;
  }
  show.card = show.card || [];
  show.card.push(seg);
  document.getElementById("segmentDialog").close();
  save();
  renderBooking();
});

// SIMULATION COMPLÈTE DU SHOW
document.getElementById("runShowBtn").onclick = () => {
  const show = state.shows.find(s => s.id === selectedBookingShowId);
  if (!show || !(show.card || []).length) {
    alert("Ajoute au moins un segment à la carte avant de lancer le show.");
    return;
  }

  let totalWeightedScore = 0;
  let totalWeight = 0;
  const usedWrestlers = new Set();
  const reportHTML = [];

  show.card.forEach((seg, idx) => {
    const isMainEvent = idx === show.card.length - 1;
    const participants = [seg.w1, seg.w2, ...(seg.kind === "triple" ? [seg.w3] : seg.kind === "tag" ? [seg.w3, seg.w4] : [])]
      .map(id => state.wrestlers.find(w => w.id === id))
      .filter(Boolean);

    participants.forEach(w => usedWrestlers.add(w.id));

    // Calcul note segment (0-100)
    let baseSkill = 50;
    if (seg.kind === "promo") {
      baseSkill = participants.reduce((acc, w) => acc + (w.mic * 0.55 + w.charisma * 0.45), 0) / participants.length;
    } else {
      baseSkill = participants.reduce((acc, w) => acc + (w.inRing * 0.4 + w.psychology * 0.3 + w.charisma * 0.15 + w.popularity * 0.15), 0) / participants.length;
    }

    const titleObj = state.titles.find(t => t.id === seg.titleId);
    const rivObj = state.rivalries.find(r => r.id === seg.rivalryId);
    const bonusTitle = titleObj ? (titleObj.prestige * 0.1) : 0;
    const bonusRivalry = rivObj ? (rivObj.heat * 0.12) : 0;
    const penaltyFinish = seg.finish === "dq" ? -6 : seg.finish === "distraction" ? -2 : 2;
    const rng = Math.floor(Math.random() * 13) - 6;

    const segRating = Math.max(15, Math.min(100, Math.round(baseSkill + bonusTitle + bonusRivalry + penaltyFinish + rng)));
    const weight = isMainEvent ? 2 : 1;
    totalWeightedScore += segRating * weight;
    totalWeight += weight;

    // Détermination vainqueur & impacts
    let winnerIds = [];
    let loserIds = [];
    if (seg.winnerSide === "A") {
      winnerIds = seg.kind === "tag" ? [seg.w1, seg.w3] : [seg.w1];
      loserIds = seg.kind === "tag" ? [seg.w2, seg.w4] : [seg.w2];
    } else if (seg.winnerSide === "B") {
      winnerIds = seg.kind === "tag" ? [seg.w2, seg.w4] : [seg.w2];
      loserIds = seg.kind === "tag" ? [seg.w1, seg.w3] : [seg.w1];
    } else if (seg.winnerSide === "C" && seg.w3) {
      winnerIds = [seg.w3];
      loserIds = [seg.w1, seg.w2];
    }

    if (seg.kind !== "promo" && seg.kind !== "brawl") {
      winnerIds.forEach(id => {
        const w = state.wrestlers.find(x => x.id === id);
        if (w) {
          w.wins = (w.wins || 0) + 1;
          w.popularity = Math.min(100, w.popularity + (segRating >= 75 ? 2 : 1));
          w.morale = Math.min(100, w.morale + 3);
        }
      });
      loserIds.forEach(id => {
        const w = state.wrestlers.find(x => x.id === id);
        if (w) {
          w.losses = (w.losses || 0) + 1;
          w.morale = Math.max(10, w.morale - (seg.finish === "clean" ? 2 : 0));
        }
      });

      // Changement de titre si match de championnat non-DQ
      if (titleObj && winnerIds.length && seg.finish !== "dq") {
        const newChampId = winnerIds[0];
        if (titleObj.holderId !== newChampId) {
          titleObj.history = titleObj.history || [];
          titleObj.history.unshift({ holderName: wName(newChampId), week: state.week });
          titleObj.holderId = newChampId;
        }
      }
    }

    // Progression de la rivalité
    if (rivObj) {
      rivObj.heat = Math.min(100, rivObj.heat + (segRating >= 70 ? 14 : 9));
    }

    // Avancement des promesses
    state.promises.forEach(p => {
      if (p.status !== "active") return;
      if (p.type === "title_shot" && titleObj && participants.some(x => x.id === p.wrestlerId)) {
        p.status = "kept";
      }
      if (p.type === "main_event" && isMainEvent && participants.some(x => x.id === p.wrestlerId)) {
        p.status = "kept";
      }
      if (p.type === "wins_2" && winnerIds.includes(p.wrestlerId)) {
        p.progress = (p.progress || 0) + 1;
        if (p.progress >= 2) p.status = "kept";
      }
      if (p.status === "kept") {
        const pw = state.wrestlers.find(x => x.id === p.wrestlerId);
        if (pw) pw.morale = Math.min(100, pw.morale + 15);
      }
    });

    const outcomeText = winnerIds.length
      ? `Vainqueur : <strong>${escapeHTML(winnerIds.map(wName).join(" & "))}</strong>`
      : "Sans vainqueur / Segment";
    reportHTML.push(`
      <div class="segment-res">
        <strong>${isMainEvent ? "★ MAIN EVENT · " : ""}${escapeHTML(formatSegmentTitle(seg))} — ${segRating}/100</strong>
        <p>${outcomeText} (${escapeHTML(seg.finish)})</p>
      </div>
    `);
  });

  // Fatigue des participants
  usedWrestlers.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w) w.fatigue = Math.min(100, (w.fatigue || 0) + 15);
  });

  const finalRating = Math.round(totalWeightedScore / totalWeight);

  // Finances du show
  const avgPop = state.wrestlers.length ? state.wrestlers.reduce((a, b) => a + b.popularity, 0) / state.wrestlers.length : 30;
  const fillRate = Math.min(1, Math.max(0.25, (state.promotion.reputation * 0.6 + avgPop * 0.5) / 100));
  const attendance = Math.round(show.capacity * fillRate);
  const ticketIncome = attendance * show.ticketPrice * 100;
  const merchIncome = Math.round(attendance * (finalRating / 10) * 100);

  let ppaWages = 0;
  usedWrestlers.forEach(id => {
    const w = state.wrestlers.find(x => x.id === id);
    if (w && w.contract?.type === "ppa") ppaWages += w.contract.pay || 0;
  });
  const prodCost = PROD_COSTS[state.promotion.prodLevel || 1] * (show.type === "PPV" ? 2 : 1);
  const net = ticketIncome + merchIncome - ppaWages - prodCost;

  addFinanceEntry(`Show : ${show.name} (${attendance} spect.)`, net);

  // Réputation fédération
  if (finalRating >= 75) state.promotion.reputation = Math.min(100, state.promotion.reputation + 2);
  else if (finalRating >= 60) state.promotion.reputation = Math.min(100, state.promotion.reputation + 1);
  else if (finalRating < 45) state.promotion.reputation = Math.max(1, state.promotion.reputation - 1);

  show.status = "Terminé";
  show.result = { rating: finalRating, attendance, net };

  const resBox = document.getElementById("matchResult");
  resBox.classList.remove("hidden");
  resBox.innerHTML = `
    <div class="eyebrow">RAPPORT DU SHOW · NOTE GLOBALE ${finalRating}/100</div>
    <h3>${escapeHTML(show.name)} — ${finalRating}/100</h3>
    <p><strong>Affluence :</strong> ${attendance} / ${show.capacity} · <strong>Bilan net :</strong> ${euro(net)}</p>
    ${reportHTML.join("")}
  `;

  save();
  renderBooking();
};

// MATCH RAPIDE (EXHIBITION)
document.getElementById("quickMatchBtn").onclick = () => {
  ["fighterA", "fighterB"].forEach((id, idx) => {
    const sel = document.getElementById(id);
    sel.innerHTML = state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
    if (state.wrestlers[idx]) sel.value = state.wrestlers[idx].id;
  });
  document.getElementById("quickMatchDialog").showModal();
};

document.getElementById("simulateBtn").onclick = () => {
  const a = state.wrestlers.find(w => w.id === fighterA.value);
  const b = state.wrestlers.find(w => w.id === fighterB.value);
  const out = document.getElementById("matchResult");
  document.getElementById("quickMatchDialog").close();
  if (!a || !b || a.id === b.id) {
    out.classList.remove("hidden");
    out.innerHTML = "<h3>Deux catcheurs différents sont nécessaires</h3>";
    return;
  }
  const score = w => w.inRing * 0.3 + w.psychology * 0.25 + w.charisma * 0.2 + w.popularity * 0.25 + (Math.random() * 20 - 10);
  const winner = score(a) >= score(b) ? a : b;
  const loser = winner.id === a.id ? b : a;
  const rating = Math.min(100, Math.max(20, Math.round((overallOf(a) + overallOf(b)) / 2 + (Math.random() * 14 - 7))));
  out.classList.remove("hidden");
  out.innerHTML = `
    <div class="eyebrow">MATCH D'EXHIBITION · ${matchDuration.value} MIN</div>
    <h3>Vainqueur : ${escapeHTML(winner.ringName)}</h3>
    <p>${escapeHTML(winner.ringName)} bat ${escapeHTML(loser.ringName)} avec <strong>${escapeHTML(winner.finisher || "sa prise de finition")}</strong>.</p>
    <p><strong>Note du match :</strong> ${rating}/100</p>
  `;
};

// UNIVERS : TITRES, RIVALITÉS & PROMESSES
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
  // Titres
  const tList = document.getElementById("titlesList");
  tList.innerHTML = state.titles.length ? "" : `<div class="empty-card">Aucun championnat créé. Crée ta première ceinture mondiale.</div>`;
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
    el.querySelector(".del-t").onclick = () => {
      state.titles = state.titles.filter(x => x.id !== t.id);
      save();
    };
    tList.appendChild(el);
  });

  // Rivalités
  const rList = document.getElementById("rivalriesList");
  rList.innerHTML = state.rivalries.length ? "" : `<div class="empty-card">Aucune rivalité en cours. Lance une feud pour booster les notes de tes matchs.</div>`;
  state.rivalries.forEach(r => {
    const heatLabel = r.heat >= 80 ? "Bouillante 🔥" : r.heat >= 55 ? "Chaude" : "En construction";
    const el = document.createElement("article");
    el.className = "item-card";
    el.innerHTML = `
      <div class="avatar">⚡</div>
      <div class="card-main">
        <strong>${escapeHTML(wName(r.w1))} vs ${escapeHTML(wName(r.w2))}</strong>
        <small>Intensité : ${heatLabel} (${r.heat}/100)</small>
        <div class="heat-bar"><div class="heat-fill" style="width:${r.heat}%"></div></div>
      </div>
      <button class="icon-btn del-r">×</button>
    `;
    el.querySelector(".del-r").onclick = () => {
      state.rivalries = state.rivalries.filter(x => x.id !== r.id);
      save();
    };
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
    el.querySelector(".del-p").onclick = () => {
      state.promises = state.promises.filter(x => x.id !== p.id);
      save();
    };
    pList.appendChild(el);
  });
}

document.getElementById("addTitleBtn").onclick = () => {
  document.getElementById("titleForm").reset();
  document.getElementById("titlePreview").src = "";
  document.getElementById("titleHolderSelect").innerHTML = `<option value="">Vacant</option>` +
    state.wrestlers.map(w => `<option value="${w.id}">${escapeHTML(w.ringName)}</option>`).join("");
  document.getElementById("titleDialog").showModal();
};

document.getElementById("titleForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const holderId = f.get("holderId");
  state.titles.push({
    id: crypto.randomUUID(),
    name: f.get("name").trim(),
    image: (f.get("imageUrl") || "").trim(),
    prestige: +f.get("prestige"),
    holderId,
    history: holderId ? [{ holderName: wName(holderId), week: state.week }] : []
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
  document.getElementById("rivTitle").innerHTML = `<option value="">Aucun</option>` +
    state.titles.map(t => `<option value="${t.id}">${escapeHTML(t.name)}</option>`).join("");
  document.getElementById("rivalryDialog").showModal();
};

document.getElementById("rivalryForm").addEventListener("submit", e => {
  e.preventDefault();
  const f = new FormData(e.target);
  if (f.get("w1") === f.get("w2")) return alert("Choisis deux catcheurs différents.");
  state.rivalries.push({
    id: crypto.randomUUID(),
    w1: f.get("w1"),
    w2: f.get("w2"),
    heat: +f.get("heat"),
    titleId: f.get("titleId")
  });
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
  state.promises.push({
    id: crypto.randomUUID(),
    wrestlerId: f.get("wrestlerId"),
    type: f.get("type"),
    deadlineWeek: state.week + Math.max(1, +f.get("weeks")),
    progress: 0,
    status: "active"
  });
  document.getElementById("promiseDialog").close();
  save();
});

// FÉDÉRATION & FINANCES
function renderFederation() {
  fedName.value = state.promotion.name;
  fedAbbr.value = state.promotion.abbr;
  fedOwner.value = state.promotion.owner;
  fedBalance.value = (state.promotion.balance / 100).toFixed(0);
  fedProdLevel.value = String(state.promotion.prodLevel || 1);
  fedTvDeal.value = Math.round((state.promotion.tvDeal || 0) / 100);
  fedSponsors.value = Math.round((state.promotion.sponsors || 0) / 100);

  const log = document.getElementById("financeLog");
  if (!state.finances.length) {
    log.innerHTML = `<div class="empty-card">Aucune transaction enregistrée pour le moment.</div>`;
    return;
  }
  log.innerHTML = state.finances.slice(0, 12).map(f => `
    <div class="item-card" style="padding:10px 13px">
      <div class="card-main">
        <strong>${escapeHTML(f.label)}</strong>
        <small>Semaine ${f.week}</small>
      </div>
      <strong style="color:${f.amount >= 0 ? "var(--green)" : "#ff737b"}">${f.amount >= 0 ? "+" : ""}${euro(f.amount)}</strong>
    </div>
  `).join("");
}

document.getElementById("saveFedBtn").onclick = () => {
  state.promotion.name = fedName.value.trim() || "Pro Wrestling Society";
  state.promotion.abbr = fedAbbr.value.trim() || "PWS";
  state.promotion.owner = fedOwner.value.trim() || "Player";
  state.promotion.balance = Math.round(Number(fedBalance.value || 0) * 100);
  state.promotion.prodLevel = +fedProdLevel.value;
  state.promotion.tvDeal = Math.max(0, Math.round(Number(fedTvDeal.value || 0) * 100));
  state.promotion.sponsors = Math.max(0, Math.round(Number(fedSponsors.value || 0) * 100));
  save();
  alert("Paramètres de la fédération enregistrés.");
};

// EXPORT / IMPORT / RESET
document.getElementById("exportBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `PWSMobile-Semaine${state.week}.json`;
  a.click();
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
    alert("Sauvegarde importée avec succès.");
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

// INITIALISATION DES PICKERS D'IMAGES & RENDU
bindImagePicker("wrestlerImageFile", "wrestlerPreview", '#wrestlerForm [name="imageUrl"]');
bindImagePicker("showImageFile", "showPreview", '#showForm [name="imageUrl"]');
bindImagePicker("titleImageFile", "titlePreview", '#titleForm [name="imageUrl"]');

render();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}