/* PWS Mobile — vie des talents : relations, alchimie des équipes, vieillissement, retraites, nouvelles recrues, traits de caractère */
const LIFE_MAX_REGENS = 3;
const lifeClamp = (v, a, b) => Math.max(a, Math.min(b, v));

function relBetween(a, b) {
  return (state.relations || []).find(r => (r.a === a && r.b === b) || (r.a === b && r.b === a)) || null;
}
function relationsOf(id) {
  return (state.relations || []).filter(r => r.a === id || r.b === id).map(r => ({ other: r.a === id ? r.b : r.a, v: r.v, tag: r.tag || "" }));
}

/** Bonus/malus de note selon les relations réelles entre les participants. */
function relationBonus(sides) {
  if (!Array.isArray(state.relations) || !state.relations.length) return 0;
  const flat = sides.flatMap((s, i) => s.filter(Boolean).map(id => ({ id, i })));
  let bonus = 0;
  for (let x = 0; x < flat.length; x++) for (let y = x + 1; y < flat.length; y++) {
    const r = relBetween(flat[x].id, flat[y].id);
    if (!r) continue;
    if (flat[x].i === flat[y].i) bonus += lifeClamp(r.v / 22, -4, 4);                     // partenaires : l'entente compte
    else if (r.v <= -40) bonus += lifeClamp(-r.v / 25, 0, 4);                              // vraie haine : le public le sent
    else if (r.tag === "Famille" || r.tag === "Mariés" || r.tag === "Mentor") bonus += 3;  // feud familiale / élève contre maître
  }
  return Math.round(lifeClamp(bonus, -8, 8));
}

/** Alchimie des équipes enregistrées (tag teams, clans) présentes du même côté. */
function teamBonus(sides) {
  let bonus = 0;
  const nameOf = id => (state.wrestlers.find(w => w.id === id) || {}).ringName;
  sides.forEach(side => {
    const names = side.filter(Boolean).map(nameOf).filter(Boolean);
    if (names.length < 2) return;
    (state.teams || []).forEach(t => {
      const inTeam = (t.members || []).filter(m => names.includes(m)).length;
      if (t.type === "Stable") { if (inTeam >= 3) bonus += 3; }
      else if (inTeam >= 2 && (t.members || []).length === 2) bonus += lifeClamp(3 + (t.exp || 0) / 15, 3, 9);
    });
  });
  return Math.round(lifeClamp(bonus, 0, 10));
}

/** Idées de storylines issues des relations (haines, familles, couples, mentors). */
function relationSuggestions() {
  const out = [];
  const byId = id => state.wrestlers.find(w => w.id === id);
  (state.relations || []).forEach(r => {
    const a = byId(r.a), b = byId(r.b);
    if (!a || !b || a.role !== "Wrestler" || b.role !== "Wrestler") return;
    if (state.rivalries.some(x => (x.w1 === r.a && x.w2 === r.b) || (x.w1 === r.b && x.w2 === r.a))) return;
    if (state.arcs && state.arcs.some(x => x.status === "active" && ((x.w1 === r.a && x.w2 === r.b) || (x.w1 === r.b && x.w2 === r.a)))) return;
    if (r.v <= -60) out.push({ id: "rel_" + r.a + r.b, type: "new_rivalry", score: 80, title: `Vraie haine : ${a.ringName} vs ${b.ringName}`, text: "Ces deux-là ne s'apprécient pas en coulisses : une rivalité crédible, le public sentira l'authenticité.", action: "Lancer l'arc (5 semaines)", payload: { w1: a.id, w2: b.id, heat: 55 } });
    else if (r.tag === "Famille" || r.tag === "Mariés" || r.tag === "Mentor") out.push({ id: "rel_" + r.a + r.b, type: "new_rivalry", score: 70, title: `${r.tag === "Mentor" ? "Élève contre maître" : r.tag === "Mariés" ? "Couple en crise" : "Feud familiale"} : ${a.ringName} vs ${b.ringName}`, text: "Un lien personnel fort : l'histoire se raconte toute seule.", action: "Lancer l'arc (5 semaines)", payload: { w1: a.id, w2: b.id, heat: 45 } });
  });
  return out.sort((x, y) => y.score - x.score).slice(0, 3);
}

function lifeBirthWeek(w) {
  if (w.birthWeek == null) { let h = 0; for (const c of String(w.id || w.ringName)) h = (h * 31 + c.charCodeAt(0)) % 52; w.birthWeek = h + 1; }
  return w.birthWeek;
}

function lifeAgeOne(w) {
  w.age = (w.age || 28) + 1;
  const tr = w.traits || [];
  const slow = tr.includes("Déclin lent") ? 0.5 : tr.includes("Déclin rapide") ? 1.8 : 1;
  const notes = [];
  const bump = (k, d) => { const before = w[k] ?? 60; w[k] = lifeClamp(before + d, 1, 99); if (w[k] !== before) notes.push(k); };
  if (w.age <= 25) { bump(["inRing", "psychology", "mic", "charisma", "stamina"][Math.floor(Math.random() * 5)], tr.includes("Apprend vite") ? 2 : 1); }
  else if (w.age >= 33) {
    const d = Math.round((w.age - 31) * 0.5 * slow);
    if (d > 0) { bump("stamina", -Math.min(3, d)); if (w.age >= 36) bump("inRing", -Math.min(2, Math.ceil(d / 2))); }
    if (w.age <= 40) bump("psychology", 1);
  }
}

/** Retraite : probabilité croissante avec l'âge et la baisse de niveau. */
function lifeRetireChance(w) {
  const o = PWSEngine.ovr(w);
  if (w.age < 40) return 0;
  return lifeClamp((w.age - 39) * 0.07 + (o < 55 ? 0.15 : 0) + (w.age >= 50 ? 0.25 : 0), 0, 0.85);
}

function lifeWeeklyTick() {
  const w0 = state.week;
  // anniversaires, vieillissement, retraites (roster)
  state.wrestlers.slice().forEach(w => {
    if (w.role !== "Wrestler" && w.role !== "Manager") return;
    if (w0 % 52 !== lifeBirthWeek(w) % 52) return;
    lifeAgeOne(w);
    if (Math.random() < lifeRetireChance(w)) {
      state.titles.forEach(t => { if (t.holderId === w.id || t.holder2Id === w.id) { const rg = (t.history || []).find(r => !r.endWeek); if (rg) rg.endWeek = state.week; t.holderId = ""; t.holder2Id = ""; pushNews(`🏆 ${t.name} est vacant (retraite de ${w.ringName}).`); } });
      state.rivalries = state.rivalries.filter(r => r.w1 !== w.id && r.w2 !== w.id);
      state.wrestlers = state.wrestlers.filter(x => x.id !== w.id);
      pushNews(`👋 ${w.ringName} prend sa retraite à ${w.age} ans.`);
    } else if (w.age >= 40 && w.age % 2 === 0) pushNews(`🎂 ${w.ringName} fête ses ${w.age} ans${(w.inRing || 0) < 65 ? " — le corps commence à fatiguer." : "."}`);
  });
  // marché : on vieillit et on retire les plus âgés
  if (w0 % 13 === 0 && Array.isArray(state.freeAgents)) {
    state.freeAgents.forEach(f => { f.age = (f.age || 28) + 1; });
    state.freeAgents = state.freeAgents.filter(f => !(f.age >= 42 && Math.random() < 0.3) && !(f.age >= 50));
  }
  // nouvelles recrues sur le marché
  if (w0 % 4 === 0 && Array.isArray(state.freeAgents)) {
    const n = 1 + Math.floor(Math.random() * LIFE_MAX_REGENS);
    for (let i = 0; i < n; i++) { const f = PWSEngine.generateFreeAgent(); f.age = 18 + Math.floor(Math.random() * 6); f.gimmick = "Jeune espoir"; f.fed = "Nouveau"; f.popularity = Math.min(f.popularity, 35); state.freeAgents.unshift(f); }
    pushNews(`🌱 ${n} jeune${n > 1 ? "s" : ""} espoir${n > 1 ? "s" : ""} arrive${n > 1 ? "nt" : ""} sur le marché des talents.`);
  }
  // traits de caractère
  state.wrestlers.forEach(w => {
    const tr = w.traits || [];
    if (!tr.length) return;
    if (tr.includes("Égoïste") && (w.momentum ?? 50) < 45 && Math.random() < 0.25) w.morale = Math.max(10, (w.morale ?? 80) - 1);
    if (tr.includes("Fêtard") && Math.random() < 0.015) { w.morale = Math.max(10, (w.morale ?? 80) - 8); w.popularity = Math.max(1, (w.popularity || 40) - 1); pushNews(`🍻 ${w.ringName} fait parler de lui après une soirée trop arrosée.`); }
    if ((tr.includes("Colérique") || tr.includes("Explosif")) && Math.random() < 0.012) {
      const o = state.wrestlers.filter(x => x.id !== w.id && x.role === "Wrestler")[Math.floor(Math.random() * Math.max(1, state.wrestlers.length - 1))];
      if (o) { w.morale = Math.max(10, (w.morale ?? 80) - 5); o.morale = Math.max(10, (o.morale ?? 80) - 8); pushNews(`🥊 ${w.ringName} s'accroche avec ${o.ringName} en coulisses.`); }
    }
    if (tr.includes("Mentor") && Math.random() < 0.05) {
      const y = state.wrestlers.filter(x => x.id !== w.id && (x.age || 30) <= 26 && x.role === "Wrestler" && (!w.brand || x.brand === w.brand))[0];
      if (y) { y.inRing = Math.min(99, (y.inRing || 60) + 1); pushNews(`🎓 ${w.ringName} forme ${y.ringName} : progression notable.`); }
    }
  });
}

/** Bloc HTML « Relations & caractère » pour la fiche d'un talent. */
function lifeDetailHTML(w) {
  const rels = relationsOf(w.id).filter(r => state.wrestlers.some(x => x.id === r.other)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 6);
  const tr = (w.traits || []);
  if (!rels.length && !tr.length) return "";
  return `<div class="segment-res"><strong>Caractère & relations</strong>
    ${tr.length ? `<p class="muted">${tr.map(escapeHTML).join(" · ")}</p>` : ""}
    ${rels.map(r => `<p class="muted">${r.v >= 40 ? "🤝" : r.v <= -40 ? "⚔️" : "·"} ${escapeHTML(wName(r.other))} ${r.tag ? "(" + escapeHTML(r.tag) + ")" : ""} <strong>${r.v > 0 ? "+" : ""}${r.v}</strong></p>`).join("")}</div>`;
}
