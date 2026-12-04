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
