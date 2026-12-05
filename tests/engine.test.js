const E = require("../engine.js");
const assert = require("assert");
const mk = (id, o = {}) => ({ id, ringName: id, finisher: "Fin-" + id, style: "Technicien", alignment: "Face", inRing: 80, psychology: 80, charisma: 70, mic: 70, stamina: 80, popularity: 60, fatigue: 0, ...o });
const rng = E.mulberry32(42);
const r = E.simulateMatch({ sides: [[mk("A")], [mk("B", { alignment: "Heel", style: "Powerhouse" })]], winnerSide: 0, finish: "clean", duration: 15, rng });
assert(r.rating >= 15 && r.rating <= 100); assert(r.beats.at(-1).type === "finish"); assert(/A/.test(r.winnerNames));
// triple + tag
const t = E.simulateMatch({ sides: [[mk("A")], [mk("B")], [mk("C")]], winnerSide: 2, finish: "clean", duration: 12, rng });
assert(t.winnerNames === "C");
const tag = E.simulateMatch({ sides: [[mk("A"), mk("C")], [mk("B"), mk("D")]], winnerSide: 1, finish: "dq", duration: 10, rng });
assert(/DQ/.test(tag.finishText));
// fatigue/stamina: long match with low stamina is rated worse on average
const avgR = (stam, dur) => { let s = 0; for (let i = 0; i < 400; i++) s += E.simulateMatch({ sides: [[mk("A", { stamina: stam })], [mk("B", { stamina: stam })]], winnerSide: 0, finish: "clean", duration: dur, rng }).rating; return s / 400; };
assert(avgR(30, 30) < avgR(90, 30) - 3, "gas penalty");
// skill matters
const sk = (v) => { let s = 0; for (let i = 0; i < 400; i++) s += E.simulateMatch({ sides: [[mk("A", { inRing: v, psychology: v })], [mk("B", { inRing: v, psychology: v })]], winnerSide: 0, finish: "clean", duration: 10, rng }).rating; return s / 400; };
assert(sk(90) > sk(50) + 10);
// promo
const p = E.simulatePromo({ participants: [mk("A", { mic: 90 })], rng }); assert(p.rating >= 15);
// no winner (no crash)
E.simulateMatch({ sides: [[mk("A")], [mk("B")]], winnerSide: null, finish: "clean", duration: 5, rng });
// progression & rivalry
const y = mk("Y", { age: 22 }); for (let i = 0; i < 300; i++) E.weeklyProgression(y, rng); assert(y.inRing >= 80 && y.inRing <= 99);
const rv = { heat: 50, lastBookedWeek: 1 }; E.rivalryWeeklyDecay(rv, 6); assert(rv.heat < 50);
assert(E.rivalryStage(90).id === "blowoff");
console.log("OK", r.starsLabel, r.rating, "\n" + r.beats.map(b => b.t + "' " + b.text).join("\n"));

// ---- Booking intelligent, storylines, gestion
{
  const rng2 = E.mulberry32(7);
  const roster = [
    mk("Alex", { alignment: "Face", style: "Technicien" }), mk("Vance", { alignment: "Heel", style: "Powerhouse", inRing: 78 }),
    mk("Kaito", { alignment: "Face", style: "High-flyer", inRing: 86 }), mk("Korolev", { alignment: "Heel", style: "Brawler", inRing: 74 }),
    mk("Jax", { alignment: "Face", style: "Brawler" }), mk("Croix", { alignment: "Heel", style: "Technicien" }),
    mk("Hurt", { injuryWeeks: 3 }), mk("Coach", { role: "Road Agent", psychology: 92 })
  ];
  roster.forEach(w => { w.morale = 80; w.momentum = 50; });
  const mts = [{ id: "1v1", prestigeBonus: 0, injuryRisk: 5 }, { id: "tag", prestigeBonus: 2, injuryRisk: 6 }, { id: "cage", prestigeBonus: 8, injuryRisk: 15 }];
  const titles = [{ id: "T1", name: "World", prestige: 85, holderId: "Vance" }];
  const rivalries = [{ id: "R1", w1: "Alex", w2: "Vance", heat: 90, titleId: "T1" }];
  const teams = [{ id: "TM1", name: "Syndicate", members: ["Vance", "Korolev"] }];

  const card = E.autoBookCard({ wrestlers: roster, rivalries, titles, teams, matchTypes: mts, maxSegments: 4 }, rng2);
  assert(card.length >= 2 && card.length <= 4);
  const ids = card.flatMap(s => [s.w1, s.w2, s.w3, s.w4]).filter(Boolean);
  assert.strictEqual(new Set(ids).size, ids.length, "personne n'apparaît deux fois");
  assert(!ids.includes("Hurt"), "les blessés ne sont pas bookés");
  assert(!ids.includes("Coach"), "le road agent ne combat pas");
  const me = card[card.length - 1];
  assert.strictEqual(me.rivalryId, "R1", "blow-off en main event");
  assert.strictEqual(me.matchType, "cage"); assert(me.duration >= 20);
  assert(card.every(s => s.id && ["match", "promo"].includes(s.kind)));

  const warns = E.analyzeCard({ card, wrestlers: roster, titles, rivalries, promises: [], week: 3 });
  assert(Array.isArray(warns) && warns.length >= 1);
  const bad = E.analyzeCard({ card: [{ kind: "match", matchType: "1v1", w1: "Alex", w2: "Jax", duration: 10, finish: "clean" }], wrestlers: roster, titles, rivalries: [], promises: [], week: 1 });
  assert(bad.some(w => /main event/i.test(w.text)), "main event sans enjeu");
  assert(bad.some(w => /même camp/.test(w.text)), "même camp");

  const pv = E.previewSegment({ seg: card[0], wrestlers: roster, rivalries, titles, matchTypes: mts });
  assert(pv.rating >= 15 && pv.stars >= 0);

  const sg = E.suggestStorylines({ wrestlers: roster, rivalries: [], titles, teams: [{ name: "Syndicate", members: ["Vance", "Korolev"] }], week: 1 }, rng2);
  assert(sg.length && sg.every(s => s.title && s.action && s.payload));
  assert(sg.some(s => s.type === "new_rivalry"));
  const blow = E.suggestStorylines({ wrestlers: roster, rivalries, titles, teams: [], week: 1 });
  assert(blow.some(s => s.type === "blowoff"));
  roster[1].morale = 40;
  const tm = E.suggestStorylines({ wrestlers: roster, rivalries: [], titles: [], teams, week: 1 });
  assert(tm.some(s => s.type === "betrayal"));

  const offers = E.generateSponsorOffers(60, 1, rng2, ["Volt Energy"]);
  assert(offers.length === 3 && offers.every(o => o.weeklyPay > 0 && o.name !== "Volt Energy"));
  const w = mk("Z", { morale: 80 });
  const ask = E.contractAsk(w, 26);
  assert(ask > 0 && E.contractAsk(w, 52) < E.contractAsk(w, 12));
  assert(E.negotiateContract(w, ask, 26, rng2).accepted);
  assert(!E.negotiateContract(w, ask * 0.5, 26, rng2).accepted);
  assert(!E.negotiateContract(mk("Q", { morale: 10 }), ask * 2, 26, rng2).accepted, "moral trop bas = refus");
  const fa = E.generateFreeAgent(rng2); assert(fa.ringName && fa.askingPay > 0 && fa.inRing >= 40);
  let got = 0; for (let i = 0; i < 200; i++) got += E.rivalPoachOffers({ wrestlers: [mk("P", { popularity: 70, contract: { weeksLeft: 3 } })], rivals: [{ name: "APEX", abbr: "APEX" }], offers: [], week: 1 }, rng2).length;
  assert(got > 5 && got < 60, "offres rivales occasionnelles");
  console.log("OK booking/storylines/gestion");
}

// --- matchs à nombreux participants et titres par équipes
{
  const E = require("../engine.js");
  const DB = require("fs").readFileSync(require("path").join(__dirname, "..", "database.js"), "utf8");
  const types = new Function(DB + "; return DEFAULT_DATABASE.matchTypes;")();
  const rr = types.find(m => m.id === "royal_rumble");
  assert(rr && rr.free.max === 30 && rr.rumble, "Royal Rumble 30 défini");
  assert(types.length >= 35, "beaucoup de types de matchs");
  const ws = Array.from({ length: 30 }, (_, i) => ({ id: "w" + i, ringName: "W" + i, style: "Polyvalent", inRing: 60 + i, psychology: 60, charisma: 60, mic: 60, stamina: 70, popularity: 40, alignment: i % 2 ? "Face" : "Heel" }));
  const seg = { kind: "match", matchType: "royal_rumble", pids: ws.map(w => w.id), winnerIdx: 4 };
  const sides = E.segSides(seg, rr);
  assert.strictEqual(sides.length, 30);
  assert.strictEqual(E.segIds(seg, types).length, 30);
  assert.strictEqual(E.winnerIndex(seg, 30), 4);
  const r = E.simulateMatch({ sides: sides.map(s => s.map(id => ws.find(w => w.id === id))), winnerSide: 4, duration: 60, matchType: rr });
  assert(r.rating >= 15 && r.rating <= 100 && /W4 reste seul debout/.test(r.finishText), "finish du rumble");
  const surv = types.find(m => m.id === "survivor");
  const ss = E.segSides({ kind: "match", pids: ws.slice(0, 10).map(w => w.id) }, surv);
  assert.deepStrictEqual(ss.map(s => s.length), [5, 5], "Survivor Series 5v5");
  const tagT = types.find(m => m.id === "tag_tables");
  assert.deepStrictEqual(E.segSides({ kind: "match", w1: "a", w2: "b", w3: "c", w4: "d" }, tagT), [["a", "c"], ["b", "d"]], "tag variants = 2v2");
  console.log("OK matchs multi-participants");
}

// --- économie
{
  const E = require("../engine.js");
  const stars = Array.from({ length: 6 }, (_, i) => ({ id: "s" + i, popularity: 80 }));
  const nobodies = Array.from({ length: 6 }, (_, i) => ({ id: "n" + i, popularity: 25 }));
  const big = E.showEconomy({ type: "PPV", reputation: 90, rating: 80, capacity: 30000, ticketPrice: 100, participants: stars, broadcaster: { reach: 1.8 } });
  const small = E.showEconomy({ type: "PPV", reputation: 30, rating: 60, capacity: 3000, ticketPrice: 30, participants: nobodies, broadcaster: { reach: 1 } });
  assert(big.ppvBuys > small.ppvBuys * 10, "gros PPV >> petit PPV");
  assert(big.attendance <= 30000 && big.attendance > 20000, "salle pleine");
  assert(big.viewers < 20, "audience TV plausible");
  const tvShow = E.showEconomy({ type: "TV", reputation: 90, rating: 75, capacity: 15000, ticketPrice: 60, participants: stars, broadcaster: { reach: 1.8 } });
  assert(tvShow.viewers > 1 && tvShow.viewers < 8, "audience hebdo ~ quelques millions : " + tvShow.viewers);
  assert.strictEqual(tvShow.ppvBuys, 0);
  console.log("OK économie");
}
// --- arcs
{
  const E = require("../engine.js");
  const arc = E.newArc("title_chase", { w1: "a", w2: "b", titleId: "T" });
  const ctx = { wrestlers: [{ id: "a", alignment: "Face" }, { id: "b", alignment: "Heel" }], matchTypes: [{ id: "1v1" }] };
  let n = 0;
  while (arc.status === "active") { const s = E.arcStepSeg(arc, ctx); assert(s && s.arcId === arc.id); E.arcAdvance(arc); n++; }
  assert.strictEqual(n, 5, "5 étapes");
  const tt = E.autoBookCard({ wrestlers: Array.from({ length: 10 }, (_, i) => ({ id: "w" + i, ringName: "W" + i, inRing: 70, psychology: 70, charisma: 70, mic: 70, stamina: 70, alignment: i % 2 ? "Face" : "Heel" })), rivalries: [], titles: [{ id: "TT", name: "Tag", tag: true, holderId: "w0", holder2Id: "w1", prestige: 40 }], teams: [], matchTypes: [{ id: "1v1" }, { id: "tag", layout: "tag" }], maxSegments: 4 }, () => 0.1);
  assert(tt.some(s => s.titleId === "TT" && s.matchType === "tag"), "défense du titre par équipes bookée");
  console.log("OK arcs & titres tag");
}
// --- options de booking avancées
{
  const E = require("../engine.js");
  const ws = [{ id: "a", alignment: "Heel", style: "Brawler", inRing: 80, fatigue: 0 }, { id: "b", alignment: "Face", style: "Brawler", inRing: 80, fatigue: 0 }];
  const none = E.segmentFx({ notes: [] }, ws, {});
  const full = E.segmentFx({ notes: ["chaotic", "spot", "entrance", "interference"] }, ws, { isMain: true, referee: { ringName: "R", psychology: 90 }, staff: [{ ringName: "C", mic: 90, charisma: 90 }] });
  assert.strictEqual(none.rating, 0);
  assert(full.rating > 8 && full.cost === 800000 && full.risk > 0.1, "options cumulées : " + JSON.stringify(full));
  assert(E.FINISHES.dq.adj < E.FINISHES.clean.adj && E.FINISHES.unique.adj > E.FINISHES.clean.adj);
  const sides = [[ws[0]], [ws[1]]];
  const a = E.simulateMatch({ sides, winnerSide: 0, finish: "countout", duration: 10, rng: E.mulberry32(5) });
  assert(/décompte/i.test(a.finishText), a.finishText);
  console.log("OK options de booking");
}
