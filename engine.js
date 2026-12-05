/* PWS Mobile — moteur de simulation (match, promo, progression, rivalités)
 * Pur et testable : aucune dépendance au DOM. Utilisable dans le navigateur
 * (window.PWSEngine) et dans Node (module.exports) pour les tests.
 */
(function (root) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  // RNG déterministe optionnel (utile pour tester)
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Compresse les notes hautes : 5 étoiles doivent rester exceptionnelles
  const shape = raw => { const r = raw - 6; return r > 60 ? 60 + (r - 60) * 0.75 : r; };
  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

  // ---------------------------------------------------------------- TEXTES
  const MOVES = {
    technicien: [
      "enchaîne une clé de bras au sol",
      "contre avec un roulé et obtient un décompte de 2",
      "travaille méthodiquement la jambe adverse",
      "place un suplex allemand propre",
      "cherche la soumission avec une prise de cheville"
    ],
    powerhouse: [
      "écrase son adversaire d'un body slam",
      "place un powerslam dévastateur",
      "balance un big boot en pleine face",
      "emprisonne son adversaire dans un bear hug",
      "envoie l'autre dans le coin d'un shoulder tackle"
    ],
    flyer: [
      "plonge depuis la troisième corde",
      "enchaîne un dropkick aérien",
      "tente un moonsault spectaculaire",
      "frappe d'un springboard crossbody",
      "vole au-dessus de la corde pour un plancha"
    ],
    brawler: [
      "multiplie les coups de poing devant le public",
      "envoie son adversaire dans les barrières",
      "enchaîne les coups de coude et de genou",
      "traîne l'autre au sol et le martèle",
      "frappe d'un headbutt qui résonne dans l'arène"
    ],
    generic: [
      "place un dropkick sec",
      "enchaîne une série de clotheslines",
      "balance un suplex vertical",
      "claque une corde et revient avec un coup d'épaule",
      "tente un tombé rapide"
    ]
  };

  const HEEL_TRICKS = [
    "profite de l'arbitre distrait pour un coup bas",
    "tire les cheveux hors de la vue de l'arbitre",
    "ralentit le rythme et provoque le public",
    "écrase la gorge de son adversaire contre la corde"
  ];
  const FACE_COMEBACKS = [
    "déclenche un comeback sous les acclamations",
    "encaisse, se relève et fait vibrer la foule",
    "retourne la situation avec une série d'attaques"
  ];
  const GASSED_TEXT = [
    "semble à bout de souffle",
    "ralentit nettement, le rythme retombe",
    "respire fort — la fatigue se fait sentir"
  ];
  const NEAR_FALL_TEXT = [
    "À DEUX ! L'arène retient son souffle.",
    "Tombé ! L'arbitre compte… 2 ! Il se dégage de justesse.",
    "Le public est debout : il s'en est fallu d'un cheveu !"
  ];

  function styleKey(style) {
    const s = String(style || "").toLowerCase();
    if (s.includes("tech")) return "technicien";
    if (s.includes("power")) return "powerhouse";
    if (s.includes("fly")) return "flyer";
    if (s.includes("brawl") || s.includes("hard")) return "brawler";
    return "generic";
  }

  // ------------------------------------------------------------ NOTATION
  function skillOf(w) {
    return (
      (w.inRing ?? 60) * 0.36 +
      (w.psychology ?? 60) * 0.28 +
      (w.charisma ?? 60) * 0.14 +
      (w.popularity ?? 40) * 0.14 +
      (w.stamina ?? 60) * 0.08
    );
  }

  function styleSynergy(wrestlers) {
    const keys = wrestlers.map(w => styleKey(w.style));
    const has = k => keys.includes(k);
    let bonus = 0;
    if (has("flyer") && has("powerhouse")) bonus += 2; // classique : vitesse vs puissance
    if (has("technicien") && has("brawler")) bonus += 1;
    if (has("technicien") && has("flyer")) bonus += 2;
    if (keys.length > 1 && keys.every(k => k === keys[0] && k === "powerhouse")) bonus -= 2;
    return bonus;
  }

  function alignmentBonus(wrestlers) {
    const faces = wrestlers.filter(w => w.alignment === "Face").length;
    const heels = wrestlers.filter(w => w.alignment === "Heel").length;
    if (faces && heels) return 3; // face vs heel : le public sait pour qui vibrer
    if (faces === wrestlers.length || heels === wrestlers.length) return -2; // public partagé
    return 0;
  }

  function starsFromRating(rating) {
    return clamp(Math.round((rating / 20) * 4) / 4, 0, 5);
  }

  function starsLabel(stars) {
    const full = Math.floor(stars);
    const frac = stars - full;
    let s = "★".repeat(full);
    if (frac >= 0.75) s += "¾";
    else if (frac >= 0.5) s += "½";
    else if (frac >= 0.25) s += "¼";
    return s || "☆";
  }

  function crowdLabel(heat) {
    if (heat >= 90) return "Public en feu 🔥";
    if (heat >= 75) return "Très chaud";
    if (heat >= 55) return "Réceptif";
    if (heat >= 35) return "Tiède";
    return "Froid";
  }

  // --------------------------------------------------------- SIMULATION MATCH
  /**
   * @param {object} o
   * @param {Array<Array<object>>} o.sides      équipes (1v1: [[a],[b]] ; triple: [[a],[b],[c]])
   * @param {number|null} o.winnerSide         index de l'équipe gagnante (null = pas de résultat)
   * @param {string} o.finish                  "clean" | "dq" | "distraction"
   * @param {number} o.duration                minutes
   * @param {object} [o.matchType]             {name, prestigeBonus, injuryRisk}
   * @param {number} [o.bonus]                 bonus externes cumulés (titre, rivalité, agent, momentum…)
   * @param {number} [o.chemistry]             alchimie entre protagonistes
   * @param {Function} [o.rng]
   */

  const ELIM_VERBS = ["élimine", "jette par-dessus la troisième corde", "écarte d'un coup net", "envoie à l'extérieur", "met hors-jeu"];
  /** Récit des matchs à nombreux participants (rumble, battle royal, survivor, chambre…). */
  function fieldBeats(sides, mt, wi, rng, duration, names) {
    const beats = [];
    const flat = sides.flatMap((s, si) => s.map(w => ({ w, si })));
    const n = flat.length;
    const winSide = wi === null || wi === undefined ? 0 : wi;
    const winner = (sides[winSide] || sides[0])[0];
    const staged = !!(mt.rumble || mt.id === "gauntlet" || mt.id === "elimchamber");
    const order = flat.slice().sort(() => rng() - 0.5);
    const label = mt.name || "Match";
    if (mt.rumble) beats.push({ t: 0, type: "intro", text: `${label} : ${order[0].w.ringName} (n°1) et ${order[1].w.ringName} (n°2) ouvrent le match. Une nouvelle entrée toutes les 90 secondes, ${n} participants au total !` });
    else if (mt.id === "elimchamber") beats.push({ t: 0, type: "intro", text: `${label} : ${order[0].w.ringName} et ${order[1].w.ringName} commencent dans la cage, les quatre autres attendent dans leurs pods.` });
    else if (mt.id === "gauntlet") beats.push({ t: 0, type: "intro", text: `${label} : ${order[0].w.ringName} ouvre, et les adversaires défilent un par un.` });
    else beats.push({ t: 0, type: "intro", text: `${n} participants dans le ring pour ${label}. La cloche retentit, c'est la mêlée !` });

    const out = flat.filter(x => x.w !== winner).map(x => ({ x, k: rng() * 40 + skillOf(x.w) + (x.w.popularity ?? 40) * 0.3 })).sort((a, b) => a.k - b.k).map(o => o.x);
    let alive = flat.slice();
    const marks = new Set();
    const pickIdx = [0, Math.floor(out.length * 0.25), Math.floor(out.length * 0.5), Math.floor(out.length * 0.75), out.length - 2, out.length - 1].filter(i => i >= 0 && i < out.length);
    pickIdx.forEach(i => marks.add(i));
    const moments = mt.rumble ? Math.min(3, Math.max(1, Math.floor(n / 8))) : 0;
    out.forEach((v, i) => {
      const killers = alive.filter(a => a !== v);
      const lastIsWinner = i === out.length - 1;
      const killer = lastIsWinner ? flat.find(f => f.w === winner) : (rng() < 0.3 ? flat.find(f => f.w === winner && alive.includes(f)) : null) || killers[Math.floor(rng() * killers.length)];
      alive = alive.filter(a => a !== v);
      if (marks.has(i)) {
        const t = Math.max(1, Math.round(duration * (i + 1) / (out.length + 1)));
        beats.push({ t, type: "elim", text: `${killer.w.ringName} ${pick(ELIM_VERBS, rng)} ${v.w.ringName}. Il reste ${alive.length} participant${alive.length > 1 ? "s" : ""}.` });
      }
    });
    if (mt.rumble && moments) {
      const stars = flat.slice().sort((a, b) => (b.w.popularity ?? 40) - (a.w.popularity ?? 40)).slice(0, moments);
      stars.forEach((s, i) => beats.splice(2 + i, 0, { t: Math.round(duration * (0.3 + i * 0.15)), type: "entry", text: `n°${Math.max(3, Math.round(n * (0.3 + i * 0.15)))} : ${s.w.ringName} fait son entrée, le public explose !` }));
      const iron = pick(flat, rng).w;
      beats.splice(Math.min(beats.length, 5), 0, { t: Math.round(duration * 0.5), type: "iron", text: `${iron.ringName} bat des records d'endurance dans le ring.` });
    }
    const intro = beats.shift();
    return [intro].concat(beats.sort((a, b) => a.t - b.t));
  }


  // ---- Options de booking avancées (finishs, notes de match, objectif, staff)
  const FINISHES = {
    clean: { label: "Propre (tombé / soumission)", adj: 2 },
    unique: { label: "Original (spot mémorable)", adj: 3 },
    cheap: { label: "Tricherie (rouler dans les cordes…)", adj: -1 },
    distraction: { label: "Distraction / Intervention", adj: -2 },
    countout: { label: "Décompte à l'extérieur", adj: -4 },
    dq: { label: "Disqualification", adj: -6 },
    draw: { label: "Match nul / sans décision", adj: -5 },
    promo: { label: "Segment verbal", adj: 0 }
  };
  const MATCH_NOTES = {
    chaotic: { label: "Match chaotique", risk: 0.04, text: "Ambiance désordonnée, le public s'enflamme." },
    relax: { label: "Match posé", risk: -0.03, text: "Rythme tranquille, on ménage les corps." },
    entrance: { label: "Entrée élaborée", cost: 800000, text: "Entrée spectaculaire (coûte 8 000 €)." },
    interference: { label: "Interférence prévue", text: "Un tiers s'invite dans le match." },
    spot: { label: "Spot majeur", risk: 0.1, text: "Un moment-clé risqué est préparé." }
  };
  const finishAdj = f => (FINISHES[f] || FINISHES.clean).adj;
  /** Effets cumulés des options d'un segment : { rating, cost, risk, tags[] }. */
  function segmentFx(seg, ws, ctx) {
    ctx = ctx || {};
    const fx = { rating: 0, cost: 0, risk: 0, tags: [] };
    const notes = seg.notes || [];
    const heels = ws.filter(w => w.alignment === "Heel").length;
    const brawl = ws.filter(w => /brawl|hardcore|strong|power/i.test(w.style || "")).length;
    notes.forEach(n => {
      const d = MATCH_NOTES[n]; if (!d) return;
      fx.risk += d.risk || 0; fx.cost += d.cost || 0; fx.tags.push(d.label);
      if (n === "chaotic") fx.rating += brawl >= ws.length / 2 ? 4 : 1;
      if (n === "relax") fx.rating += ws.length && ws.reduce((a, w) => a + (w.fatigue || 0), 0) / ws.length > 40 ? 2 : -1;
      if (n === "entrance") fx.rating += ctx.isMain ? 3 : 1;
      if (n === "interference") fx.rating += heels ? 2 : -2;
      if (n === "spot") fx.rating += ws.length && ws.reduce((a, w) => a + (w.inRing ?? 60), 0) / ws.length >= 70 ? 5 : 1;
    });
    const staff = ctx.staff || [];
    if (ctx.referee) { fx.rating += clamp(Math.round(((ctx.referee.psychology ?? 60) - 60) * 0.05), -2, 2); fx.risk -= 0.01; fx.tags.push("Arbitre : " + ctx.referee.ringName); }
    if (staff.length) { const m = staff.reduce((a, w) => a + ((w.mic ?? 60) + (w.charisma ?? 60)) / 2, 0) / staff.length; fx.rating += clamp(Math.round((m - 60) * 0.06), -2, 3); fx.tags.push("Commentaire : " + staff.map(w => w.ringName).join(" & ")); }
    return fx;
  }

  function simulateMatch(o) {
    const rng = o.rng || Math.random;
    const sides = o.sides;
    const all = sides.flat();
    const duration = o.duration || 10;
    const mt = o.matchType || { prestigeBonus: 0, injuryRisk: 5, name: "Match" };

    const big = all.length >= 5;
    const gasDur = big ? Math.min(duration, 14) : duration;
    const allSk = all.map(skillOf).sort((a, b) => b - a);
    const skill = big ? avg(allSk.slice(0, Math.max(4, Math.ceil(allSk.length / 4)))) : avg(allSk);
    const synergy = styleSynergy(all);
    const align = alignmentBonus(all);
    const chem = o.chemistry || 0;
    const extBonus = o.bonus || 0;

    // Endurance : durée tenable en minutes selon stamina et fatigue
    const gassed = [];
    let gasPenalty = 0;
    all.forEach(w => {
      const limit = 8 + (w.stamina ?? 60) * 0.25 - (w.fatigue || 0) * 0.1;
      if (gasDur > limit) {
        gassed.push(w.id);
        gasPenalty += Math.min(12, (gasDur - limit) * 1.5);
      }
    });
    gasPenalty = all.length ? gasPenalty / all.length : 0;

    // Accident / botch : plus probable si fatigue élevée ou stipulation extrême
    const avgFatigue = avg(all.map(w => w.fatigue || 0));
    const botchChance = Math.max(0.005, 0.03 + (mt.injuryRisk || 5) / 400 + avgFatigue / 1000 + (o.riskBoost || 0));
    const botch = rng() < botchChance;
    const botchPenalty = botch ? 6 + Math.floor(rng() * 6) : 0;

    // Moment magique : bonus rare pour les profils très complets
    const magicChance = clamp((skill - 70) / 120, 0, 0.18);
    const magic = rng() < magicChance;
    const magicBonus = magic ? 4 + Math.floor(rng() * 5) : 0;

    const finAdj = finishAdj(o.finish);
    const variance = Math.floor(rng() * 11) - 5;

    const rating = clamp(
      Math.round(
        shape(skill + extBonus + chem + (mt.prestigeBonus || 0) + synergy + align +
          finAdj + variance + magicBonus - gasPenalty - botchPenalty)
      ),
      15,
      100
    );
    const stars = starsFromRating(rating);

    // Chaleur du public
    const pop = avg(all.map(w => w.popularity ?? 40));
    const heat = clamp(Math.round(pop * 0.45 + rating * 0.5 + (o.titleBonus || 0) + (magic ? 6 : 0) + align), 0, 100);

    // ------ Texte de match
    const beats = [];
    const nBeats = clamp(Math.round(duration / 3) + 2, 3, 8);
    let control = 0; // >0 : côté 0 domine
    const strength = sides.map(s => avg(s.map(skillOf)));
    const names = s => s.map(w => w.ringName).join(" & ");

    if (big) {
      fieldBeats(sides, mt, o.winnerSide, rng, duration, names).forEach(b => beats.push(b));
    } else {
      beats.push({ t: 0, type: "intro", text: `${names(sides[0])} et ${sides.slice(1).map(names).join(" / ")} se font face. ${mt.name && mt.name !== "Match" && !/1v1/.test(mt.name) ? mt.name + ". " : ""}La cloche retentit.` });

      for (let i = 1; i <= nBeats; i++) {
        const t = Math.round((duration * i) / (nBeats + 1));
        const attackerSide = rng() < 0.5 + (strength[0] - avg(strength.slice(1))) / 200 + control * 0.15 ? 0 : 1 + Math.floor(rng() * (sides.length - 1));
        const atk = pick(sides[attackerSide], rng);
        const roll = rng();
        let text;
        if (gassed.includes(atk.id) && i > nBeats / 2 && roll < 0.35) {
          text = `${atk.ringName} ${pick(GASSED_TEXT, rng)}.`;
          control = clamp(control - (attackerSide === 0 ? 1 : -1) * 0.5, -1, 1);
          beats.push({ t, type: "gassed", text });
          continue;
        }
        if (atk.alignment === "Heel" && roll < 0.3) {
          text = `${atk.ringName} ${pick(HEEL_TRICKS, rng)}.`;
          beats.push({ t, type: "heel", text });
          control = clamp(control + (attackerSide === 0 ? 0.4 : -0.4), -1, 1);
        } else if (atk.alignment === "Face" && i > nBeats / 2 && roll < 0.4) {
          text = `${atk.ringName} ${pick(FACE_COMEBACKS, rng)}.`;
          beats.push({ t, type: "comeback", text });
          control = clamp(control + (attackerSide === 0 ? 0.5 : -0.5), -1, 1);
        } else {
          text = `${atk.ringName} ${pick(MOVES[styleKey(atk.style)], rng)}.`;
          beats.push({ t, type: "move", text });
          control = clamp(control + (attackerSide === 0 ? 0.3 : -0.3), -1, 1);
        }
        // tombés avortés : plus de near-falls pour les matchs bien notés
        if (rating >= 65 && i >= nBeats - 2 && rng() < 0.45) {
          beats.push({ t, type: "nearfall", text: pick(NEAR_FALL_TEXT, rng) });
        }
      }

    }

    if (botch) {
      const w = pick(all, rng);
      beats.splice(1 + Math.floor(rng() * (beats.length - 1)), 0, {
        t: Math.round(duration / 2),
        type: "botch",
        text: `Accroc : ${w.ringName} rate un enchaînement, le rythme en prend un coup.`
      });
    }
    if (magic) {
      const w = pick(all, rng);
      beats.splice(Math.max(1, beats.length - 2), 0, {
        t: Math.round(duration * 0.75),
        type: "magic",
        text: `Moment magique ! ${w.ringName} déclenche un spot que le public n'est pas près d'oublier.`
      });
    }

    // Finish
    let finishText = "";
    let winnerNames = "";
    if (o.winnerSide !== null && o.winnerSide !== undefined && sides[o.winnerSide]) {
      const ws = sides[o.winnerSide];
      const lead = ws[0];
      winnerNames = names(ws);
      if (o.finish === "dq") {
        finishText = `Disqualification ! ${names(sides[o.winnerSide === 0 ? 1 : 0])} perd par DQ — ${winnerNames} l'emporte.`;
      } else if (o.finish === "countout") {
        finishText = `${names(sides[o.winnerSide === 0 ? 1 : 0])} reste dehors trop longtemps : décompte à l'extérieur, ${winnerNames} l'emporte.`;
      } else if (o.finish === "cheap") {
        finishText = `${lead.ringName} triche (pieds dans les cordes) et marque un tombé discutable. ${winnerNames} l'emporte !`;
      } else if (o.finish === "unique") {
        finishText = `${lead.ringName} conclut par un enchaînement inattendu, le public se lève. ${winnerNames} l'emporte !`;
      } else if (o.finish === "distraction") {
        finishText = `Une distraction en dehors du ring… ${lead.ringName} en profite et l'emporte.`;
      } else if (big) {
        finishText = `${lead.ringName} reste seul debout et remporte ${mt.name || "le match"} !`;
      } else {
        finishText = `${lead.ringName} place son finisher, ${lead.finisher || "sa prise de finition"}, et marque le tombé. ${winnerNames} l'emporte !`;
      }
      beats.push({ t: duration, type: "finish", text: finishText });
    }

    // Blessures
    const injuries = [];
    const baseRisk = (mt.injuryRisk || 5) + Math.round(gasPenalty / 2) + (botch ? 6 : 0);
    all.forEach(w => {
      if (rng() * 100 < baseRisk * 0.35) {
        const weeks = 2 + Math.floor(rng() * 4);
        injuries.push({ id: w.id, weeks, text: `${w.ringName} s'est blessé (${weeks} sem.)` });
      }
    });

    return {
      rating, stars, starsLabel: starsLabel(stars),
      crowd: { heat, label: crowdLabel(heat) },
      beats, finishText, winnerNames,
      injuries, gassed, botch, magic,
      breakdown: { skill: Math.round(skill), synergy, align, chem, extBonus, gasPenalty: Math.round(gasPenalty), botchPenalty, magicBonus }
    };
  }


  // ------------------------------------------------------------ STRUCTURE DES SEGMENTS
  const layoutOf = mt => (mt && mt.layout) || (mt && mt.id === "triple" ? "triple" : mt && mt.id === "tag" ? "tag" : "1v1");
  /** Camps d'un match (tableaux d'ids). Gère 1v1, triple, tag et les matchs à pids (équipes ou chacun pour soi). */
  function segSides(seg, mt) {
    if (Array.isArray(seg.pids) && seg.pids.length) {
      if (mt && mt.sizes) { let i = 0; return mt.sizes.map(n => { const s = seg.pids.slice(i, i + n); i += n; return s; }); }
      return seg.pids.map(id => [id]);
    }
    const l = layoutOf(mt);
    if (l === "triple") return [[seg.w1], [seg.w2], [seg.w3]];
    if (l === "tag") return [[seg.w1, seg.w3], [seg.w2, seg.w4]];
    return [[seg.w1], [seg.w2]];
  }
  function segIds(seg, mts) {
    if (seg.kind === "promo" || seg.kind === "angle") return [seg.w1, seg.w2].filter(Boolean);
    const mt = (mts || []).find(m => m.id === seg.matchType);
    return segSides(seg, mt).flat().filter(Boolean);
  }
  /** Indice du camp vainqueur (null = pas de vainqueur). */
  function winnerIndex(seg, n) {
    let i = null;
    if (seg.winnerIdx !== undefined && seg.winnerIdx !== null && seg.winnerIdx !== "") i = +seg.winnerIdx;
    else if (seg.winnerSide === "A") i = 0; else if (seg.winnerSide === "B") i = 1; else if (seg.winnerSide === "C") i = 2;
    return i !== null && i >= 0 && i < n ? i : null;
  }


  // ------------------------------------------------------------ ARCS DE STORYLINE (multi-semaines)
  const ARC_TYPES = {
    feud: { name: "Rivalité classique", tag: false, steps: [
      { label: "Provocation au micro", kind: "promo", heat: 8 },
      { label: "Embuscade en coulisses", kind: "angle", angleId: "backstage_attack", heat: 12 },
      { label: "Premier duel (victoire sale du vilain)", kind: "match", matchType: "1v1", winner: "heel", finish: "distraction", heat: 10, duration: 12 },
      { label: "Revanche extrême", kind: "match", matchType: "hardcore", winner: "face", finish: "clean", heat: 8, duration: 15 },
      { label: "Blow-off en cage", kind: "match", matchType: "cage", winner: "face", finish: "clean", heat: 0, duration: 20, final: true }
    ] },
    title_chase: { name: "Course au titre", tag: false, title: true, steps: [
      { label: "Défi de championnat", kind: "angle", angleId: "title_challenge", heat: 10 },
      { label: "Face-à-face au micro", kind: "promo", heat: 8 },
      { label: "Victoire surprise hors titre", kind: "match", matchType: "1v1", winner: "A", finish: "distraction", heat: 10, duration: 12 },
      { label: "Match pour le titre", kind: "match", matchType: "1v1", winner: "B", finish: "clean", heat: 12, title: true, duration: 18 },
      { label: "Revanche : le sacre", kind: "match", matchType: "1v1", winner: "A", finish: "clean", heat: 0, title: true, duration: 20, final: true }
    ] },
    tag_feud: { name: "Guerre d'équipes", tag: true, steps: [
      { label: "Provocation au micro", kind: "promo", heat: 8 },
      { label: "Intervention surprise", kind: "angle", angleId: "run_in", heat: 12 },
      { label: "Premier duel par équipes", kind: "match", matchType: "tag", winner: "B", finish: "distraction", heat: 10, duration: 12 },
      { label: "Revanche : Tables", kind: "match", matchType: "tag_tables", winner: "A", finish: "clean", heat: 8, duration: 15, title: true },
      { label: "Blow-off : Tag Cage", kind: "match", matchType: "tag_cage", winner: "A", finish: "clean", heat: 0, duration: 20, final: true, title: true }
    ] }
  };
  function newArc(type, o) {
    const t = ARC_TYPES[type];
    return Object.assign({ id: uid(), type, name: "", step: 0, status: "active", startedWeek: 0, lastWeek: 0, w1: "", w2: "", w3: "", w4: "", titleId: "", rivalryId: "", pid: "" }, o, { total: t.steps.length });
  }
  /** Segment à booker pour la prochaine étape de l'arc (ou null si terminé). */
  function arcStepSeg(arc, ctx) {
    const t = ARC_TYPES[arc.type]; const st = t && t.steps[arc.step];
    if (!st || arc.status !== "active") return null;
    const mts = (ctx && ctx.matchTypes) || [];
    const has = id => !mts.length || mts.some(m => m.id === id);
    const byId = id => ((ctx && ctx.wrestlers) || []).find(w => w.id === id);
    const heelIsA = (byId(arc.w1) || {}).alignment === "Heel";
    let winnerSide = "A";
    if (st.winner === "B") winnerSide = "B";
    else if (st.winner === "heel") winnerSide = heelIsA ? "A" : "B";
    else if (st.winner === "face") winnerSide = heelIsA ? "B" : "A";
    const seg = { id: uid(), kind: st.kind === "match" ? "match" : st.kind, matchType: has(st.matchType) ? st.matchType : (t.tag ? "tag" : "1v1"), duration: st.duration || 8,
      w1: arc.w1, w2: arc.w2, w3: arc.w3 || "", w4: arc.w4 || "", roadAgentId: "", winnerSide: st.kind === "match" ? winnerSide : "A", finish: st.kind === "match" ? (st.finish || "clean") : (st.kind === "promo" ? "promo" : "clean"),
      titleId: st.title ? arc.titleId || "" : "", rivalryId: arc.rivalryId || "", angleId: st.kind === "angle" ? st.angleId : "", arcId: arc.id };
    if (!t.tag || st.kind !== "match") { seg.w3 = ""; seg.w4 = ""; }
    return seg;
  }
  /** Fait avancer l'arc après un segment joué. Renvoie { done, heat, label }. */
  function arcAdvance(arc) {
    const t = ARC_TYPES[arc.type]; const st = t.steps[arc.step];
    arc.step += 1;
    const done = arc.step >= t.steps.length;
    if (done) arc.status = "done";
    return { done, heat: st ? st.heat || 0 : 0, label: st ? st.label : "" };
  }


  // ------------------------------------------------------------ ÉCONOMIE D'UN SHOW
  /** Recettes détaillées : billetterie, audience TV, achats PPV, merchandising. Montants en centimes. */
  function showEconomy(o) {
    const rep = clamp(o.reputation ?? 50, 1, 100);
    const ws = o.participants || [];
    const rating = o.rating ?? 60;
    const reach = (o.broadcaster && o.broadcaster.reach) || 0.8;
    const pops = ws.map(w => w.popularity ?? 40).sort((a, b) => b - a);
    const cardPop = pops.length ? avg(pops.slice(0, 4)) : (o.avgPop ?? 40);
    const importance = o.importance || 1;
    const fill = clamp((rep * 0.42 + cardPop * 0.5 + (rating - 60) * 0.25) / 100, 0.22, 1.05);
    const capacity = o.capacity || 3000;
    const attendance = Math.min(capacity, Math.round(capacity * fill));
    const ticketIncome = attendance * (o.ticketPrice || 30) * 100;
    const isPPV = o.type === "PPV";
    // Audience : millions de téléspectateurs
    const viewers = Math.round(((rep / 100) ** 2 * 1.9 * reach * (0.55 + rating / 100 * 0.9) * (0.7 + cardPop / 160) * (o.type === "TV" ? importance : 0.6)) * 100) / 100;
    const ppvPrice = Math.round(20 + rep * 0.25);
    const ppvBuys = isPPV ? Math.round((rep / 100) ** 2 * 330000 * (0.6 + reach * 0.4) * (0.6 + rating / 100 * 0.8) * (0.7 + cardPop / 130) * Math.min(1.3, importance)) : 0;
    const ppvIncome = isPPV ? Math.round(ppvBuys * ppvPrice * 100 * 0.5) : 0;
    // Merchandising : surtout les têtes d'affiche
    const merchIncome = Math.round(ws.reduce((a, w) => a + ((w.popularity ?? 40) / 100) ** 2.2 * (rep / 100) * 1600 * 100, 0) * (0.7 + rating / 200) * (isPPV ? 1.5 : 1));
    const prodCost = o.prodCost || 0, ppaWages = o.ppaWages || 0;
    const revenue = ticketIncome + ppvIncome + merchIncome;
    return { attendance, ticketIncome, viewers, ppvBuys, ppvPrice, ppvIncome, merchIncome, prodCost, ppaWages, revenue, net: revenue - prodCost - ppaWages };
  }

  // ------------------------------------------------------------ PROMO
  const PROMO_LINES = {
    great: [
      "{a} prend le micro et captive toute l'arène.",
      "{a} livre une promo mémorable, le public suspendu à ses lèvres."
    ],
    ok: [
      "{a} s'exprime avec assurance, la foule réagit par vagues.",
      "{a} tient le micro correctement, sans grande étincelle."
    ],
    bad: [
      "{a} s'emmêle les pinceaux, la foule décroche.",
      "{a} peine à convaincre, quelques sifflets se font entendre."
    ]
  };

  function simulatePromo(o) {
    const rng = o.rng || Math.random;
    const ws = o.participants;
    const skill = avg(ws.map(w => (w.mic ?? 60) * 0.55 + (w.charisma ?? 60) * 0.45));
    const rating = clamp(Math.round(shape(skill + (o.bonus || 0) + (o.chemistry || 0) + alignmentBonus(ws) + Math.floor(rng() * 11) - 5)), 15, 100);
    const tier = rating >= 75 ? "great" : rating >= 55 ? "ok" : "bad";
    const a = ws[0].ringName;
    const text = pick(PROMO_LINES[tier], rng).replace("{a}", a) + (ws[1] ? ` ${ws[1].ringName} répond.` : "");
    const heat = clamp(Math.round(avg(ws.map(w => w.popularity ?? 40)) * 0.4 + rating * 0.55), 0, 100);
    return { rating, stars: starsFromRating(rating), starsLabel: starsLabel(starsFromRating(rating)), crowd: { heat, label: crowdLabel(heat) }, beats: [{ t: 0, type: "promo", text }], injuries: [], breakdown: {} };
  }

  // ------------------------------------------------------- PROGRESSION
  /** Évolution hebdomadaire douce. Renvoie la liste des changements notables. */
  function weeklyProgression(w, rng) {
    rng = rng || Math.random;
    const changes = [];
    if ((w.injuryWeeks || 0) > 0) return changes;
    const age = w.age || 28;
    const bump = (key, d) => {
      const before = w[key] ?? 60;
      const after = clamp(before + d, 1, 99);
      if (after !== before) {
        w[key] = after;
        changes.push({ key, delta: after - before });
      }
    };
    if (age <= 27 && rng() < 0.12) bump(pick(["inRing", "psychology", "mic", "charisma"], rng), 1);
    else if (age >= 28 && age <= 33 && rng() < 0.05) bump("psychology", 1);
    if (age >= 34 && rng() < 0.1) bump("stamina", -1);
    if (age >= 37 && rng() < 0.06) bump("inRing", -1);
    return changes;
  }

  // ------------------------------------------------------- RIVALITÉS
  function rivalryStage(heat) {
    if (heat >= 85) return { id: "blowoff", label: "Prête pour le blow-off", bonus: 8 };
    if (heat >= 60) return { id: "hot", label: "Chaude", bonus: 5 };
    if (heat >= 30) return { id: "rising", label: "Montante", bonus: 2 };
    return { id: "cold", label: "Naissante", bonus: 0 };
  }

  /** Décroissance si la rivalité n'est pas bookée pendant plusieurs semaines. */
  function rivalryWeeklyDecay(riv, currentWeek) {
    const idle = currentWeek - (riv.lastBookedWeek ?? currentWeek);
    if (idle >= 2) riv.heat = clamp((riv.heat || 0) - (idle >= 4 ? 6 : 3), 0, 100);
    return riv.heat;
  }


  // ================================================== BOOKING INTELLIGENT
  const ovr = w => Math.round(((w.inRing ?? 65) + (w.psychology ?? 65) + (w.charisma ?? 65) + (w.mic ?? 65) + (w.stamina ?? 65)) / 5);
  const uid = () =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : "id" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const healthy = w => (w.injuryWeeks || 0) === 0 && w.role !== "Road Agent";
  const sameRiv = (r, a, b) => (r.w1 === a && r.w2 === b) || (r.w1 === b && r.w2 === a);

  /** Suggestions de storylines : rivalités naturelles, défis de titre, trahisons, blow-offs, changements d'alignement. */
  function suggestStorylines(ctx, rng) {
    rng = rng || Math.random;
    const W = ctx.wrestlers.filter(healthy);
    const byId = Object.fromEntries(ctx.wrestlers.map(w => [w.id, w]));
    const out = [];

    // 1. Rivalités naturelles Face vs Heel de niveau comparable
    const rivs = [];
    W.filter(w => w.alignment === "Face").forEach(f =>
      W.filter(w => w.alignment === "Heel").forEach(h => {
        if (ctx.rivalries.some(r => sameRiv(r, f.id, h.id))) return;
        const diff = Math.abs(ovr(f) - ovr(h));
        if (diff > 8) return;
        rivs.push({
          id: `riv_${f.id}_${h.id}`, type: "new_rivalry",
          score: 60 - diff + Math.min(f.popularity || 40, h.popularity || 40) / 4,
          title: `${f.ringName} vs ${h.ringName}`,
          text: `Un favori du public face à un vilain de même niveau (${ovr(f)} / ${ovr(h)}) : le duel naturel pour lancer une storyline.`,
          action: "Lancer la rivalité",
          payload: { w1: f.id, w2: h.id, heat: 25 }
        });
      })
    );
    rivs.sort((a, b) => b.score - a.score).slice(0, 3).forEach(x => out.push(x));

    // 2. Défis de titre
    ctx.titles.forEach(t => {
      if (t.tag) return;
      const holder = byId[t.holderId];
      if (!holder) return;
      const c = W.filter(w => w.id !== t.holderId).sort((a, b) => (b.momentum ?? 50) + ovr(b) - ((a.momentum ?? 50) + ovr(a)))[0];
      if (!c) return;
      const existing = ctx.rivalries.find(r => sameRiv(r, c.id, holder.id));
      if (existing && existing.titleId === t.id) return;
      out.push({
        id: `title_${t.id}_${c.id}`, type: "title_feud", score: 70 + (t.prestige || 50) / 5,
        title: `${c.ringName} défie ${holder.ringName}`,
        text: `${c.ringName} (OVR ${ovr(c)}, momentum ${c.momentum ?? 50}) est le prétendant logique à « ${t.name} ».`,
        action: "Annoncer le défi",
        payload: { w1: c.id, w2: holder.id, titleId: t.id, rivalryId: existing ? existing.id : "", heat: 35 }
      });
    });

    // 3. Trahisons dans les équipes
    (ctx.teams || []).forEach(tm => {
      const ms = (tm.members || []).map(n => ctx.wrestlers.find(w => w.ringName === n)).filter(Boolean);
      if (ms.length < 2) return;
      const sorted = ms.slice(0, 2).sort((x, y) => (x.morale ?? 80) - (y.morale ?? 80));
      const [a, b] = sorted;
      const gap = Math.abs((a.popularity || 40) - (b.popularity || 40));
      if ((a.morale ?? 80) < 65 || gap >= 15) {
        out.push({
          id: `betray_${tm.id || tm.name}_${a.id}`, type: "betrayal", score: 75,
          title: `${a.ringName} trahit ${b.ringName}`,
          text: `Moral bas ou jalousie dans « ${tm.name} » : ${a.ringName} peut se retourner contre son partenaire.`,
          action: "Booker la trahison",
          payload: { betrayerId: a.id, victimId: b.id, teamId: tm.id || "", teamName: tm.name, heat: 50 }
        });
      }
    });

    // 4. Blow-offs
    ctx.rivalries.filter(r => r.heat >= 85).forEach(r => {
      const a = byId[r.w1], b = byId[r.w2];
      if (!a || !b) return;
      out.push({
        id: `blowoff_${r.id}`, type: "blowoff", score: 95,
        title: `Blow-off : ${a.ringName} vs ${b.ringName}`,
        text: "La rivalité est au sommet. Un match décisif en stipulation extrême conclura l'histoire.",
        action: "Booker le blow-off", payload: { rivalryId: r.id }
      });
    });

    // 5. Changements d'alignement
    W.forEach(w => {
      if (w.alignment === "Face" && (w.popularity || 40) < 48 && (w.mic || 0) + (w.charisma || 0) >= 150) {
        out.push({
          id: `turn_${w.id}`, type: "turn", score: 40, title: `${w.ringName} : virage Heel`,
          text: "Populaire mais pas assez porteur en Face ; sa répartie au micro ferait un vilain redoutable.",
          action: "Tourner Heel", payload: { id: w.id, alignment: "Heel" }
        });
      } else if (w.alignment === "Heel" && (w.popularity || 40) >= 72) {
        out.push({
          id: `turn_${w.id}`, type: "turn", score: 40, title: `${w.ringName} : virage Face`,
          text: "Le public l'adore malgré son rôle de vilain : le moment est idéal pour un virage Face.",
          action: "Tourner Face", payload: { id: w.id, alignment: "Face" }
        });
      }
    });

    return out.sort((a, b) => b.score - a.score).slice(0, 8);
  }

  /** Auto-booking : rivalités, titres, tag teams, remplissage, ordre de carte, main event. */
  function autoBookCard(ctx, rng) {
    rng = rng || Math.random;
    const max = ctx.maxSegments || 5;
    const mts = ctx.matchTypes || [];
    const has = id => mts.some(m => m.id === id);
    const agents = ctx.wrestlers
      .filter(w => (w.injuryWeeks || 0) === 0 && (w.role === "Road Agent" || (w.psychology || 0) >= 80))
      .sort((a, b) => (b.psychology || 0) - (a.psychology || 0));
    const agentId = agents[0] ? agents[0].id : "";
    const pool = ctx.wrestlers.filter(w => healthy(w) && (w.fatigue || 0) < 70);
    const used = new Set();
    const free = id => { const w = pool.find(x => x.id === id); return w && !used.has(id) ? w : null; };
    const strength = w => ovr(w) + (w.momentum ?? 50) * 0.2;
    const segs = [];
    const mk = o => Object.assign({ id: uid(), kind: "match", matchType: "1v1", duration: 10, w1: "", w2: "", w3: "", w4: "", roadAgentId: agentId, winnerSide: "A", finish: "clean", titleId: "", rivalryId: "", importance: 0 }, o);

    // Arcs de storyline : prochaine étape (2 maximum par show)
    let arcCount = 0;
    (ctx.arcs || []).filter(a => a.status === "active").forEach(a => {
      if (segs.length >= max || arcCount >= 2) return;
      const ids = [a.w1, a.w2, ARC_TYPES[a.type].tag ? a.w3 : "", ARC_TYPES[a.type].tag ? a.w4 : ""].filter(Boolean);
      if (!ids.length || !ids.every(id => free(id))) return;
      const seg = arcStepSeg(a, ctx); if (!seg) return;
      ids.forEach(id => used.add(id));
      seg.roadAgentId = agentId; seg.importance = seg.kind === "match" ? 70 + (seg.titleId ? 20 : 0) : 35; arcCount++;
      segs.push(Object.assign(mk({}), seg));
    });

    // Rivalités (les plus chaudes d'abord)
    [...(ctx.rivalries || [])].sort((a, b) => b.heat - a.heat).forEach(r => {
      if (segs.length >= max) return;
      const a = free(r.w1), b = free(r.w2);
      if (!a || !b) return;
      used.add(a.id); used.add(b.id);
      const stage = rivalryStage(r.heat);
      const fav = strength(a) >= strength(b) ? "A" : "B";
      if (stage.id === "blowoff") {
        const type = has("cage") ? "cage" : has("hardcore") ? "hardcore" : "1v1";
        segs.push(mk({ matchType: type, duration: 20, w1: a.id, w2: b.id, winnerSide: fav, titleId: r.titleId || "", rivalryId: r.id, importance: 90 + r.heat / 10 }));
      } else if (stage.id === "cold") {
        segs.push(mk({ kind: "promo", duration: 5, w1: a.id, w2: b.id, winnerSide: "A", finish: "promo", rivalryId: r.id, importance: 25 }));
      } else {
        const heelSide = a.alignment === "Heel" ? "A" : "B";
        segs.push(mk({ duration: stage.id === "hot" ? 15 : 12, w1: a.id, w2: b.id, winnerSide: heelSide, finish: "distraction", titleId: r.titleId || "", rivalryId: r.id, importance: 60 + r.heat / 5 + (r.titleId ? 15 : 0) }));
      }
    });

    // Défenses de titre
    (ctx.titles || []).forEach(t => {
      if (t.tag || segs.length >= max || segs.some(s => s.titleId === t.id)) return;
      const champ = free(t.holderId);
      if (!champ) return;
      const chal = pool.filter(w => !used.has(w.id) && w.id !== champ.id).sort((a, b) => strength(b) - strength(a))[0];
      if (!chal) return;
      used.add(champ.id); used.add(chal.id);
      const champWins = rng() < 0.7;
      segs.push(mk({ w1: champ.id, w2: chal.id, duration: 15, winnerSide: champWins ? "A" : "B", finish: champWins && champ.alignment === "Heel" ? "distraction" : "clean", titleId: t.id, importance: 55 + (t.prestige || 50) / 3 }));
    });

    // Défenses de titres par équipes
    if (has("tag")) {
      (ctx.titles || []).filter(t => t.tag && t.holderId && t.holder2Id).forEach(t => {
        if (segs.length >= max || segs.some(s => s.titleId === t.id)) return;
        const c1 = free(t.holderId), c2 = free(t.holder2Id);
        if (!c1 || !c2) return;
        const teamPairs = (ctx.teams || []).filter(tm => tm.type !== "Stable").map(tm => (tm.members || []).map(n => pool.find(w => w.ringName === n)).filter(w => w && !used.has(w.id) && w !== c1 && w !== c2)).filter(m => m.length >= 2);
        let opp = teamPairs.sort((a, b) => (ovr(b[0]) + ovr(b[1])) - (ovr(a[0]) + ovr(a[1])))[0];
        if (!opp) opp = pool.filter(w => !used.has(w.id) && w !== c1 && w !== c2).sort((a, b) => strength(b) - strength(a)).slice(0, 2);
        if (!opp || opp.length < 2) return;
        [c1, c2, opp[0], opp[1]].forEach(w => used.add(w.id));
        const champWins = rng() < 0.65;
        segs.push(mk({ matchType: "tag", duration: 14, w1: c1.id, w3: c2.id, w2: opp[0].id, w4: opp[1].id, winnerSide: champWins ? "A" : "B", titleId: t.id, importance: 52 + (t.prestige || 40) / 3 }));
      });
    }

    // Tag teams
    if (has("tag")) {
      (ctx.teams || []).forEach(tm => {
        if (segs.length >= max) return;
        const ms = (tm.members || []).map(n => pool.find(w => w.ringName === n)).filter(w => w && !used.has(w.id));
        if (ms.length < 2) return;
        const opp = pool.filter(w => !used.has(w.id) && !ms.includes(w)).sort((a, b) => Math.abs(ovr(a) - ovr(ms[0])) - Math.abs(ovr(b) - ovr(ms[0]))).slice(0, 2);
        if (opp.length < 2) return;
        [ms[0], ms[1], opp[0], opp[1]].forEach(w => used.add(w.id));
        segs.push(mk({ matchType: "tag", duration: 12, w1: ms[0].id, w3: ms[1].id, w2: opp[0].id, w4: opp[1].id, winnerSide: rng() < 0.6 ? "A" : "B", importance: 45 }));
      });
    }

    // Remplissage : contraste Face/Heel, niveaux proches, un petit coup de pouce aux outsiders
    while (segs.length < max) {
      const rest = pool.filter(w => !used.has(w.id)).sort((a, b) => strength(b) - strength(a));
      if (rest.length < 2) break;
      const a = rest[0];
      const b = rest.slice(1).sort((x, y) => (Math.abs(ovr(a) - ovr(x)) - (a.alignment !== x.alignment ? 4 : 0)) - (Math.abs(ovr(a) - ovr(y)) - (a.alignment !== y.alignment ? 4 : 0)))[0];
      used.add(a.id); used.add(b.id);
      const underdogPush = rng() < 0.35;
      const aWins = underdogPush ? (a.momentum ?? 50) < (b.momentum ?? 50) : strength(a) >= strength(b);
      const flyer = styleKey(a.style) === "flyer" || styleKey(b.style) === "flyer";
      segs.push(mk({ duration: flyer ? 8 : 10, w1: a.id, w2: b.id, winnerSide: aWins ? "A" : "B", importance: 20 + (ovr(a) + ovr(b)) / 8 - (flyer ? 6 : 0) }));
    }

    segs.sort((x, y) => x.importance - y.importance);
    if (segs.length) segs[segs.length - 1].duration = Math.max(segs[segs.length - 1].duration, 20);
    segs.forEach(s => delete s.importance);
    return segs;
  }

  /** Note estimée d'un segment (sans aléatoire). */
  function previewSegment(ctx) {
    const seg = ctx.seg;
    const get = id => ctx.wrestlers.find(w => w.id === id);
    const ids = segIds(seg, ctx.matchTypes);
    const ws = ids.map(get).filter(Boolean);
    if (!ws.length) return { rating: 0, stars: 0, starsLabel: "☆" };
    const riv = (ctx.rivalries || []).find(r => r.id === seg.rivalryId);
    const title = (ctx.titles || []).find(t => t.id === seg.titleId);
    const mt = (ctx.matchTypes || []).find(m => m.id === seg.matchType);
    let rating;
    if (seg.kind === "promo" || seg.kind === "angle") {
      rating = avg(ws.map(w => (w.mic ?? 60) * 0.55 + (w.charisma ?? 60) * 0.45)) + alignmentBonus(ws);
    } else {
      rating = avg(ws.map(skillOf)) + styleSynergy(ws) + alignmentBonus(ws) + (mt ? mt.prestigeBonus || 0 : 0) +
        finishAdj(seg.finish) -
        avg(ws.map(w => (w.fatigue || 0) * 0.12));
    }
    if (riv) rating += riv.heat * 0.08 + rivalryStage(riv.heat).bonus;
    if (title) rating += (title.prestige || 50) * 0.1;
    if (ctx.fx) rating += ctx.fx.rating;
    rating = clamp(Math.round(shape(rating)), 15, 100);
    const stars = starsFromRating(rating);
    return { rating, stars, starsLabel: starsLabel(stars) };
  }

  /** Analyse de la carte : alertes et conseils du booker. */
  function analyzeCard(ctx) {
    const card = ctx.card || [];
    const out = [];
    if (!card.length) return out;
    const get = id => ctx.wrestlers.find(w => w.id === id);
    const idsOf = s => segIds(s, ctx.matchTypes);

    const me = card[card.length - 1];
    if (me.kind === "match" && !me.titleId && !me.rivalryId) out.push({ level: "warn", text: "Le main event n'a ni titre ni rivalité : peu d'enjeu pour le public." });
    if (me.kind !== "match") out.push({ level: "warn", text: "Le main event est un angle, pas un match." });

    const count = {};
    card.forEach(s => idsOf(s).forEach(id => (count[id] = (count[id] || 0) + 1)));
    Object.entries(count).forEach(([id, n]) => { if (n > 1 && get(id)) out.push({ level: "warn", text: `${get(id).ringName} apparaît dans ${n} segments.` }); });

    const seen = new Set();
    card.forEach(s => idsOf(s).forEach(id => {
      const w = get(id);
      if (w && (w.fatigue || 0) >= 60 && !seen.has(id)) { seen.add(id); out.push({ level: "warn", text: `${w.ringName} est épuisé (fatigue ${w.fatigue}) : risque de blessure et match moins bon.` }); }
    }));

    const total = card.reduce((a, s) => a + (s.duration || 0), 0);
    if (total > 95) out.push({ level: "warn", text: `Show très long (${total} min) : le public risque de décrocher.` });
    if (card.length < 3) out.push({ level: "tip", text: "Une carte de 3 à 5 segments donne un meilleur rythme." });
    if ((ctx.titles || []).length && !card.some(s => s.titleId)) out.push({ level: "tip", text: "Aucun titre en jeu ce soir : une défense de ceinture donne du prestige." });

    card.forEach(s => {
      if (s.kind !== "match") return;
      const ws = idsOf(s).map(get).filter(Boolean);
      if (ws.length >= 2 && ws.every(w => w.alignment === ws[0].alignment) && ws[0].alignment !== "Tweener")
        out.push({ level: "tip", text: `${ws.map(w => w.ringName).join(" / ")} : même camp (${ws[0].alignment}), le public sera partagé.` });
    });

    (ctx.rivalries || []).filter(r => r.heat >= 85 && !card.some(s => s.rivalryId === r.id)).forEach(r => {
      const a = get(r.w1), b = get(r.w2);
      if (a && b) out.push({ level: "tip", text: `${a.ringName} vs ${b.ringName} est mûr pour un blow-off.` });
    });

    (ctx.promises || []).filter(p => p.status === "active" && p.deadlineWeek - (ctx.week || 0) <= 1).forEach(p => {
      const w = get(p.wrestlerId);
      if (!w) return;
      const inCard = card.some(s => idsOf(s).includes(p.wrestlerId));
      const ok = p.type === "title_shot" ? card.some(s => s.titleId && idsOf(s).includes(p.wrestlerId)) :
        p.type === "main_event" ? idsOf(me).includes(p.wrestlerId) : inCard;
      if (!ok) out.push({ level: "warn", text: `Promesse à ${w.ringName} bientôt expirée : pense à la tenir sur ce show.` });
    });

    if (!out.length) out.push({ level: "good", text: "Carte équilibrée : rien à signaler." });
    return out;
  }

  // =========================================================== GESTION
  const SPONSORS = ["Volt Energy", "IronGrip Gear", "Nova Télécom", "Arena Burger", "Titan Fitness", "Pixel Games", "Aurora Hôtels", "Crimson Auto"];
  const FIRST = ["Lucas", "Maël", "Noah", "Ilyès", "Théo", "Hugo", "Karim", "Sacha", "Jonas", "Axel", "Léa", "Inès", "Maya", "Nora", "Zoé", "Camille"];
  const LAST = ["Bertrand", "Moreau", "Laurent", "Roux", "Fontaine", "Girard", "Lambert", "Mercier", "Chevalier", "Perrin", "Dumas", "Leclerc"];
  const RING = ["Storm", "Viper", "Titan", "Raven", "Echo", "Rex", "Nyx", "Blaze", "Havoc", "Onyx", "Phantom", "Saber"];
  const FINISHERS = ["Final Cut", "Black Out", "Dernier Round", "Sunset Driver", "Iron Bomb", "Eclipse"];

  function generateSponsorOffers(rep, week, rng, exclude, pool) {
    rng = rng || Math.random;
    const names = (pool && pool.length ? pool : SPONSORS).filter(n => !(exclude || []).includes(n));
    const count = rep >= 60 ? 3 : 2;
    const out = [];
    while (out.length < count && names.length) {
      const name = names.splice(Math.floor(rng() * names.length), 1)[0];
      const weeklyPay = Math.round((500 + rep * 60) * (0.8 + rng() * 0.5)) * 100;
      out.push({ id: uid(), name, weeklyPay, weeks: pick([8, 12, 16, 24], rng), minRating: clamp(Math.round(45 + rep * 0.25 + rng() * 8), 45, 80), signBonus: weeklyPay, createdWeek: week });
    }
    return out;
  }

  function contractAsk(w, weeks) {
    const base = clamp(ovr(w) * 0.6 + (w.popularity || 40) * 0.4 - 35, 5, 80);
    let ask = base * base * 250;
    const morale = w.morale ?? 80;
    if (morale < 60) ask *= 1.15; else if (morale >= 80) ask *= 0.95;
    ask *= weeks >= 52 ? 0.9 : weeks >= 26 ? 0.95 : 1;
    return Math.round(ask / 100) * 100;
  }

  function negotiateContract(w, offerPay, weeks, rng) {
    rng = rng || Math.random;
    const ask = contractAsk(w, weeks);
    const morale = w.morale ?? 80;
    if (morale < 30) return { accepted: false, ask, reason: `${w.ringName} refuse de négocier : trop de rancœur.` };
    const ratio = offerPay / ask;
    if (ratio >= 1) return { accepted: true, ask };
    if (ratio >= 0.9 && rng() < 0.5 + (morale - 60) / 200) return { accepted: true, ask };
    return { accepted: false, ask, reason: `${w.ringName} trouve l'offre insuffisante (il demande ${ask / 100} €/sem.).` };
  }

  function generateFreeAgent(rng) {
    rng = rng || Math.random;
    const style = pick(["Technicien", "Powerhouse", "High-flyer", "Brawler"], rng);
    const base = 55 + Math.floor(rng() * 28);
    const r = () => clamp(base + Math.floor(rng() * 13) - 6, 40, 92);
    const w = {
      ringName: `${pick(RING, rng)} ${pick(LAST, rng)}`, realName: `${pick(FIRST, rng)} ${pick(LAST, rng)}`,
      gimmick: "Nouveau talent", finisher: pick(FINISHERS, rng), age: 20 + Math.floor(rng() * 22),
      alignment: rng() < 0.55 ? "Face" : "Heel", style, role: "Wrestler",
      inRing: r(), psychology: r(), charisma: r(), mic: r(), stamina: r(), popularity: clamp(base - 15 + Math.floor(rng() * 20), 20, 80), morale: 80
    };
    w.askingPay = contractAsk(w, 26);
    return w;
  }

  /** Offres de rivales sur des talents populaires dont le contrat touche à sa fin. */
  function rivalPoachOffers(ctx, rng) {
    rng = rng || Math.random;
    const out = [];
    const rivals = ctx.rivals || [];
    if (!rivals.length) return out;
    ctx.wrestlers.forEach(w => {
      const wl = w.contract ? w.contract.weeksLeft : 99;
      if (wl > 6 || wl < 1 || (w.popularity || 40) < 55) return;
      if ((ctx.offers || []).some(o => o.wrestlerId === w.id)) return;
      if (rng() < 0.12) {
        const rv = pick(rivals, rng);
        out.push({ id: uid(), wrestlerId: w.id, rivalName: rv.name, rivalAbbr: rv.abbr, pay: Math.round(contractAsk(w, 26) * 1.15 / 100) * 100, expiresWeek: (ctx.week || 0) + 2 });
      }
    });
    return out;
  }

  const api = { showEconomy, ARC_TYPES, newArc, arcStepSeg, arcAdvance, layoutOf, segSides, segIds, winnerIndex, mulberry32, simulateMatch, simulatePromo, weeklyProgression, rivalryStage, rivalryWeeklyDecay, starsFromRating, starsLabel, crowdLabel, skillOf, styleKey, ovr, suggestStorylines, autoBookCard, previewSegment, analyzeCard, FINISHES, MATCH_NOTES, segmentFx, generateSponsorOffers, contractAsk, negotiateContract, generateFreeAgent, rivalPoachOffers };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PWSEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
