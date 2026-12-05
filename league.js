/* PWS Mobile — tournois à élimination, messagerie et objectifs du propriétaire */
const lgUid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function ensureLeagueState() {
  if (!Array.isArray(state.tournaments)) state.tournaments = [];
  if (!Array.isArray(state.mails)) state.mails = [];
  if (!Array.isArray(state.goals) || !state.goals.length) state.goals = lgDefaultGoals();
  state.stats = state.stats || {};
  state.stats.ratings = state.stats.ratings || [];
}

function pushMail(from, subject, body, kind) {
  ensureLeagueState();
  state.mails.unshift({ id: lgUid(), week: state.week, date: state.currentDate, from, subject, body, read: false, kind: kind || "info" });
  if (state.mails.length > 60) state.mails.length = 60;
}

// ------------------------------------------------------------------ OBJECTIFS
function lgDefaultGoals() {
  const rep = Math.round(state.promotion.reputation || 30), bal = state.promotion.balance || 0;
  const r = Math.max(3e7, Math.round(bal * 0.02 / 1e6) * 1e6);
  return [
    { id: "g_rep", label: `Atteindre ${Math.min(100, rep + 8)} de réputation`, type: "rep", target: Math.min(100, rep + 8), reward: r, done: false },
    { id: "g_cash", label: `Atteindre ${euro(Math.round(Math.max(bal * 1.25, 1e8) / 1e6) * 1e6)} en caisse`, type: "cash", target: Math.round(Math.max(bal * 1.25, 1e8) / 1e6) * 1e6, reward: r, done: false },
    { id: "g_rating", label: "4 shows de suite notés 70+", type: "streak", target: 4, reward: r, done: false },
    { id: "g_title", label: "Organiser 5 changements de titres", type: "titlechg", target: 5, reward: r, done: false },
    { id: "g_tourn", label: "Conclure un tournoi", type: "tourn", target: 1, reward: r, done: false },
    { id: "g_arcs", label: "Terminer 3 arcs de storyline", type: "arcs", target: 3, reward: r, done: false }
  ];
}
function lgGoalProgress(g) {
  const s = state.stats || {};
  switch (g.type) {
    case "rep": return state.promotion.reputation || 0;
    case "cash": return state.promotion.balance || 0;
    case "streak": { let n = 0; for (const r of (s.ratings || []).slice().reverse()) { if (r >= 70) n++; else break; } return n; }
    case "titlechg": return s.titleChanges || 0;
    case "tourn": return (state.tournaments || []).filter(t => t.status === "done").length;
    case "arcs": return (state.arcs || []).filter(a => a.status === "done" || a.status === "completed").length;
  }
  return 0;
}
function leagueWeeklyTick() {
  ensureLeagueState();
  state.goals.forEach(g => {
    if (g.done) return;
    if (lgGoalProgress(g) >= g.target) {
      g.done = true;
      addFinanceEntry(`Objectif atteint : ${g.label}`.slice(0, 60), g.reward);
      pushMail("Le conseil d'administration", "Objectif atteint 🎯", `Félicitations : « ${g.label} ». Une prime de ${euro(g.reward)} est versée sur le compte de la fédération.`, "goal");
      pushNews(`🎯 Objectif atteint : ${g.label}.`);
    }
  });
  // talents mécontents : un message par talent et par mois
  state.wrestlers.forEach(w => {
    if ((w.morale ?? 80) < 35 && state.week % 4 === 0 && w.role === "Wrestler" && !(w.mailWeek && state.week - w.mailWeek < 8)) {
      w.mailWeek = state.week;
      pushMail(w.ringName, "Je ne suis pas heureux", `Patron, ${w.ringName} à l'appareil : je me sens ignoré. Donne-moi un vrai match ou une revalorisation, sinon j'écouterai les offres des autres fédérations.`, "talent");
    }
  });
  if (state.promotion.balance < 2000000 && state.week % 2 === 0) pushMail("Comptabilité", "Trésorerie tendue", `Il ne reste que ${euro(state.promotion.balance)} en caisse. Évite les entrées coûteuses et vise un PPV rentable.`, "finance");
}
function leagueAfterShow(rating) {
  ensureLeagueState();
  state.stats.ratings.push(rating);
  if (state.stats.ratings.length > 12) state.stats.ratings.shift();
  if (rating >= 85) pushMail("Les fans", "Show légendaire !", `Les réseaux sociaux s'enflamment : votre dernier show (${rating}/100) est déjà dans les discussions de « meilleur show de l'année ».`, "fans");
  else if (rating < 40) pushMail("Le diffuseur", "Show décevant", `Le show de la semaine (${rating}/100) a déçu. Il faut redresser la barre.`, "tv");
}
function leagueTitleChanged() { ensureLeagueState(); state.stats.titleChanges = (state.stats.titleChanges || 0) + 1; }

// ------------------------------------------------------------------ TOURNOIS
function newTournament(name, size, entrantIds, titleId) {
  ensureLeagueState();
  const ids = entrantIds.slice(0, size);
  const shuffled = ids.map(id => ({ id, k: Math.random() })).sort((a, b) => a.k - b.k).map(x => x.id);
  const round = [];
  for (let i = 0; i < shuffled.length; i += 2) round.push({ a: shuffled[i], b: shuffled[i + 1], winner: "", booked: false });
  const t = { id: lgUid(), name, size, titleId: titleId || "", rounds: [round], status: "active", startWeek: state.week, winner: "" };
  state.tournaments.unshift(t);
  pushNews(`🏟️ Tournoi lancé : ${name} (${size} participants).`);
  return t;
}
const roundName = (n, total) => total - n === 1 ? "Finale" : total - n === 2 ? "Demi-finales" : total - n === 3 ? "Quarts de finale" : "Tour " + n;
function tournamentRoundIdx(t) { return t.rounds.length - 1; }
function tournamentPredictWinner(a, b) {
  const wa = state.wrestlers.find(w => w.id === a), wb = state.wrestlers.find(w => w.id === b);
  const sa = PWSEngine.ovr(wa) + ((wa.momentum ?? 50) - 50) * 0.2, sb = PWSEngine.ovr(wb) + ((wb.momentum ?? 50) - 50) * 0.2;
  const p = 1 / (1 + Math.exp(-(sa - sb) / 8));
  return Math.random() < p ? a : b;
}
/** Programme les matchs du tour en cours sur les prochains shows (4 matchs max par show). */
function bookTournamentRound(t) {
  const rd = t.rounds[tournamentRoundIdx(t)];
  const todo = rd.filter(m => !m.winner && !m.booked);
  if (!todo.length) return alert("Tous les matchs de ce tour sont déjà programmés.");
  const shows = state.shows.filter(s => s.status !== "Terminé").sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.week - b.week);
  if (!shows.length) return alert("Aucun show à venir.");
  let si = 0, placed = 0;
  todo.forEach(m => {
    const wa = state.wrestlers.find(w => w.id === m.a), wb = state.wrestlers.find(w => w.id === m.b);
    if (!wa || !wb) { m.winner = wa ? m.a : m.b; return; }
    while (si < shows.length && (shows[si].card || []).length >= 6) si++;
    const sh = shows[si] || shows[shows.length - 1];
    const win = tournamentPredictWinner(m.a, m.b);
    const isFinal = rd.length === 1;
    sh.card = sh.card || [];
    sh.card.push({ id: lgUid(), kind: "match", matchType: "1v1", duration: isFinal ? 25 : 15, w1: m.a, w2: m.b, w3: "", w4: "", roadAgentId: "", winnerSide: win === m.a ? "A" : "B", finish: isFinal ? "unique" : "clean", titleId: isFinal ? t.titleId : "", rivalryId: "", tournamentId: t.id, tournamentMatch: rd.indexOf(m), importance: isFinal ? 90 : 55, notes: isFinal ? ["entrance"] : [] });
    m.booked = true; placed++;
    if (placed % 2 === 0) si++;
  });
  save();
}
/** Appelé après chaque segment joué : enregistre le résultat et avance le tournoi. */
function leagueAfterSegment(seg, winnerIds) {
  if (!seg.tournamentId) return;
  const t = (state.tournaments || []).find(x => x.id === seg.tournamentId);
  if (!t || t.status !== "active") return;
  const rd = t.rounds[tournamentRoundIdx(t)], m = rd[seg.tournamentMatch];
  if (!m || m.winner) return;
  m.winner = winnerIds[0] || m.a;
  const loser = m.winner === m.a ? m.b : m.a;
  pushNews(`🏟️ ${t.name} : ${wName(m.winner)} bat ${wName(loser)} (${roundName(t.rounds.length, Math.log2(t.size) + 1)}).`);
  if (rd.every(x => x.winner)) {
    if (rd.length === 1) {
      t.status = "done"; t.winner = m.winner;
      const w = state.wrestlers.find(x => x.id === m.winner);
      if (w) { w.popularity = Math.min(100, (w.popularity || 40) + 5); w.momentum = Math.min(100, (w.momentum ?? 50) + 15); w.morale = Math.min(100, (w.morale ?? 80) + 10); }
      pushNews(`🏆 ${wName(m.winner)} remporte ${t.name} !`);
      pushMail("Presse", `${wName(m.winner)} remporte ${t.name}`, `Le tournoi s'achève sur la victoire de ${wName(m.winner)}. Le public en redemande.`, "tourn");
    } else {
      const next = [];
      for (let i = 0; i < rd.length; i += 2) next.push({ a: rd[i].winner, b: rd[i + 1].winner, winner: "", booked: false });
      t.rounds.push(next);
      pushMail("Presse", `${t.name} : tour suivant`, `${roundName(t.rounds.length, Math.log2(t.size) + 1)} à programmer.`, "tourn");
    }
  }
}

// ------------------------------------------------------------------ UI
function ensureLeagueTabs() {
  const uTabs = document.getElementById("universeTabs");
  if (!uTabs || uTabs.querySelector('[data-utab="lg_mail"]')) return;
  const mk = (key, label, html) => {
    const btn = document.createElement("button"); btn.className = "seg"; btn.dataset.utab = key; btn.id = "tab_" + key; btn.textContent = label;
    uTabs.appendChild(btn);
    const pane = document.createElement("div"); pane.id = "utab-" + key; pane.className = "utab-pane hidden"; pane.innerHTML = html;
    document.getElementById("universe").appendChild(pane);
    btn.onclick = () => {
      uTabs.querySelectorAll(".seg").forEach(b => b.classList.remove("active")); btn.classList.add("active");
      document.querySelectorAll(".utab-pane").forEach(p => p.classList.add("hidden")); pane.classList.remove("hidden");
      leagueRender();
    };
  };
  mk("lg_mail", "Messages", `<div id="lgMailList" class="list"></div>`);
  mk("lg_goals", "Objectifs", `<div id="lgGoalList" class="list"></div>`);
  mk("lg_tourn", "Tournois", `<div class="section-head" style="margin-top:6px"><h3>Tournois</h3><button class="text-btn" id="lgNewTourn">+ Nouveau</button></div><div id="lgTournList" class="list"></div>`);
  document.getElementById("lgNewTourn").onclick = openTournamentDialog;
}

function openTournamentDialog() {
  const brands = (state.promotion.brands || []).map(b => b.name);
  const name = prompt("Nom du tournoi :", "Coupe " + (state.promotion.abbr || "PWS")); if (!name) return;
  const size = +(prompt("Nombre de participants (4, 8 ou 16) :", "8") || 8);
  if (![4, 8, 16].includes(size)) return alert("Choisis 4, 8 ou 16 participants.");
  let pool = state.wrestlers.filter(w => w.role === "Wrestler" && !(w.injuryWeeks > 0));
  if (brands.length) { const b = prompt(`Marque (${brands.join(", ")}) ou vide pour toutes :`, ""); if (b) pool = pool.filter(w => !w.brand || w.brand.toLowerCase() === b.trim().toLowerCase()); }
  if (pool.length < size) return alert(`Seulement ${pool.length} talents disponibles.`);
  const chosen = pool.sort((x, y) => PWSEngine.ovr(y) - PWSEngine.ovr(x)).slice(0, size).map(w => w.id);
  const title = state.titles.filter(t => !t.tag)[0];
  const tid = title && confirm(`Mettre « ${title.name} » en jeu en finale ?`) ? title.id : "";
  newTournament(name, size, chosen, tid); save(); leagueRender();
}

function leagueRender() {
  ensureLeagueState(); ensureLeagueTabs();
  const unread = state.mails.filter(m => !m.read).length;
  const mb = document.getElementById("tab_lg_mail"); if (mb) mb.textContent = "Messages" + (unread ? ` (${unread})` : "");
  const ml = document.getElementById("lgMailList");
  if (ml) {
    ml.innerHTML = state.mails.length ? state.mails.slice(0, 30).map(m => `<article class="item-card story-card mail ${m.read ? "" : "unread"}" data-id="${m.id}"><div class="avatar">${m.kind === "goal" ? "🎯" : m.kind === "talent" ? "😠" : m.kind === "finance" ? "💶" : m.kind === "tourn" ? "🏟️" : "✉️"}</div><div class="card-main"><strong>${escapeHTML(m.subject)}</strong><small>${escapeHTML(m.from)} · sem. ${m.week}</small><small>${escapeHTML(m.body)}</small></div></article>`).join("") : `<div class="empty-card">Boîte de réception vide.</div>`;
    ml.querySelectorAll(".mail").forEach(el => el.onclick = () => { const m = state.mails.find(x => x.id === el.dataset.id); if (m && !m.read) { m.read = true; save(); } });
  }
  const gl = document.getElementById("lgGoalList");
  if (gl) gl.innerHTML = state.goals.map(g => { const p = Math.min(1, lgGoalProgress(g) / g.target); return `<article class="item-card story-card"><div class="avatar">${g.done ? "✅" : "🎯"}</div><div class="card-main"><strong>${escapeHTML(g.label)}</strong><small>Prime : ${euro(g.reward)}${g.done ? " · obtenue" : ""}</small><div class="bar"><i style="display:block;height:6px;border-radius:3px;background:var(--green);width:${Math.round(p * 100)}%"></i></div></div></article>`; }).join("");
  const tl = document.getElementById("lgTournList");
  if (tl) tl.innerHTML = state.tournaments.length ? state.tournaments.map(t => {
    const total = Math.log2(t.size) + 1;
    const rounds = t.rounds.map((rd, i) => `<div class="muted" style="margin:6px 0 2px"><strong>${roundName(i + 1, total)}</strong></div>` + rd.map(m => `<div class="summary-line"><span>${escapeHTML(wName(m.a))} vs ${escapeHTML(wName(m.b))}</span><strong>${m.winner ? "✔ " + escapeHTML(wName(m.winner)) : m.booked ? "programmé" : "à programmer"}</strong></div>`).join("")).join("");
    const rd = t.rounds[t.rounds.length - 1];
    return `<article class="panel"><h3>${escapeHTML(t.name)} ${t.status === "done" ? "· 🏆 " + escapeHTML(wName(t.winner)) : ""}</h3>${rounds}${t.status === "active" && rd.some(m => !m.winner && !m.booked) ? `<button class="primary-btn full lg-book" data-id="${t.id}" style="margin-top:8px">Programmer ce tour sur les prochains shows</button>` : ""}</article>`;
  }).join("") : `<div class="empty-card">Aucun tournoi. Lance-en un avec « + Nouveau ».</div>`;
  document.querySelectorAll(".lg-book").forEach(b => b.onclick = () => { bookTournamentRound(state.tournaments.find(t => t.id === b.dataset.id)); leagueRender(); });
}
