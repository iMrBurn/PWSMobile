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
  function simulateMatch(o) {
    const rng = o.rng || Math.random;
    const sides = o.sides;
    const all = sides.flat();
    const duration = o.duration || 10;
    const mt = o.matchType || { prestigeBonus: 0, injuryRisk: 5, name: "Match" };

    const skill = avg(all.map(skillOf));
    const synergy = styleSynergy(all);
    const align = alignmentBonus(all);
    const chem = o.chemistry || 0;
    const extBonus = o.bonus || 0;

    // Endurance : durée tenable en minutes selon stamina et fatigue
    const gassed = [];
    let gasPenalty = 0;
    all.forEach(w => {
      const limit = 8 + (w.stamina ?? 60) * 0.25 - (w.fatigue || 0) * 0.1;
      if (duration > limit) {
        gassed.push(w.id);
        gasPenalty += Math.min(12, (duration - limit) * 1.5);
      }
    });
    gasPenalty = all.length ? gasPenalty / all.length : 0;

    // Accident / botch : plus probable si fatigue élevée ou stipulation extrême
    const avgFatigue = avg(all.map(w => w.fatigue || 0));
    const botchChance = 0.03 + (mt.injuryRisk || 5) / 400 + avgFatigue / 1000;
    const botch = rng() < botchChance;
    const botchPenalty = botch ? 6 + Math.floor(rng() * 6) : 0;

    // Moment magique : bonus rare pour les profils très complets
    const magicChance = clamp((skill - 70) / 120, 0, 0.18);
    const magic = rng() < magicChance;
    const magicBonus = magic ? 4 + Math.floor(rng() * 5) : 0;

    const finishAdj = o.finish === "dq" ? -6 : o.finish === "distraction" ? -2 : 2;
    const variance = Math.floor(rng() * 11) - 5;

    const rating = clamp(
      Math.round(
        skill + extBonus + chem + (mt.prestigeBonus || 0) + synergy + align +
          finishAdj + variance + magicBonus - gasPenalty - botchPenalty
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
      } else if (o.finish === "distraction") {
        finishText = `Une distraction en dehors du ring… ${lead.ringName} en profite et l'emporte.`;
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
    const rating = clamp(Math.round(skill + (o.bonus || 0) + (o.chemistry || 0) + alignmentBonus(ws) + Math.floor(rng() * 11) - 5), 15, 100);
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

  const api = { mulberry32, simulateMatch, simulatePromo, weeklyProgression, rivalryStage, rivalryWeeklyDecay, starsFromRating, starsLabel, crowdLabel, skillOf, styleKey };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PWSEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
