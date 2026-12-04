const assert = require("assert");
const path = require("path");
const initSqlJs = require("sql.js");
const I = require("../importer.js");
require("../engine.js");

(async () => {
  const SQL = await initSqlJs();
  const mk = (sqls) => { const d = new SQL.Database(); sqls.forEach(s => d.run(s)); const buf = d.export().buffer; d.close(); return buf; };
  const env = { initSqlJs: async () => SQL };

  // ---- Fixture « style TEW » : colonnes de compétences, popularités régionales, contrats
  const tew = mk([
    "CREATE TABLE tblWorker (UID INTEGER, Name TEXT, Brawling INT, Puroresu INT, Hardcore INT, Mat_Work INT, Chain_Wrestling INT, Submissions INT, Aerial INT, Flashiness INT, Microphone INT, Charisma INT, Acting INT, Stamina INT, Power INT, Basics INT, Psychology INT, Popularity_USA INT, Popularity_Japan INT, DOB TEXT, Status TEXT)",
    "CREATE TABLE tblCompany (UID INTEGER, Name TEXT, Abbreviation TEXT, Popularity INT)",
    "CREATE TABLE tblContract (WorkerUID INTEGER, CompanyUID INTEGER, Pay INT)",
    "CREATE TABLE tblBelt (Name TEXT, Prestige INT)",
    "CREATE TABLE tblWorkerRelationship (A INT, B INT)",
    "INSERT INTO tblWorker VALUES (1,'Rex Hardy',70,40,80,30,30,20,10,40,60,70,50,75,60,70,65,55,20,'1992-05-03','Active')",
    "INSERT INTO tblWorker VALUES (2,'Aero Kid',20,30,10,50,60,40,90,85,50,60,50,80,20,75,70,70,60,'2001-01-01','Active')",
    "INSERT INTO tblWorker VALUES (3,'Old Retiree',50,50,50,50,50,50,50,50,50,50,50,50,50,50,50,30,30,'1960-01-01','Retired')",
    "INSERT INTO tblWorker VALUES (4,'Mat Master',10,20,10,90,85,88,10,20,40,50,40,70,40,90,92,40,30,'1985-07-07','Active')",
    "INSERT INTO tblCompany VALUES (10,'Big Fed','BF',90)", "INSERT INTO tblCompany VALUES (11,'Indy Fed','IF',40)",
    "INSERT INTO tblContract VALUES (1,10,100)", "INSERT INTO tblContract VALUES (2,10,100)", "INSERT INTO tblContract VALUES (4,11,100)",
    "INSERT INTO tblBelt VALUES ('World Title',90)"
  ]);
  assert.strictEqual(I.sniff(tew), "sqlite");
  const db = await I.readDatabase({ name: "x.db", buffer: tew }, env);
  assert(db.tables.tblWorker.rows.length === 4);

  const g = I.guessTables(db);
  assert.deepStrictEqual([g.worker, g.company, g.title, g.contract], ["tblWorker", "tblCompany", "tblBelt", "tblContract"]);
  const map = I.detectWorkerMapping(db.tables.tblWorker.columns);
  assert.strictEqual(map.ringName, "Name");
  assert(map.inRing.includes("Brawling") && map.inRing.includes("Aerial") && map.popularity.length === 2);
  assert.deepStrictEqual(map.mic, ["Microphone"]);

  const res = I.buildDatabase(db, { name: "TEW test", workerTable: g.worker, mapping: map, companyTable: g.company, titleTable: g.title, contractTable: g.contract, companyId: 10, rosterSize: 12, refYear: 2026 });
  const byName = n => [...res.db.starterRoster, ...res.db.freeAgents].find(w => w.ringName === n);
  assert(!byName("Old Retiree"), "les retraités sont ignorés");
  assert.deepStrictEqual(res.db.starterRoster.map(w => w.ringName).sort(), ["Aero Kid", "Rex Hardy"], "roster = contrats de la compagnie");
  assert.strictEqual(byName("Aero Kid").style, "High-flyer");
  assert.strictEqual(byName("Mat Master").style, "Technicien");
  assert.strictEqual(byName("Rex Hardy").age, 34);
  assert.strictEqual(byName("Rex Hardy").popularity, 55, "popularité = meilleure région");
  assert(byName("Rex Hardy").contract.pay > 0 && byName("Mat Master").askingPay > 0);
  assert.strictEqual(res.db.rivalPromotions.length, 1); assert.strictEqual(res.db.rivalPromotions[0].abbr, "IF");
  assert.strictEqual(res.db.starterTitles[0].name, "World Title");
  assert(!JSON.stringify(res.db).includes("_srcId"));

  // ---- Fixture « générique PWS » : table Workers avec notes sur 10 → mise à l'échelle
  const pws = mk([
    "CREATE TABLE Workers (id INTEGER, ring_name TEXT, age INT, alignment TEXT, inring INT, psychology INT, charisma INT, mic INT, stamina INT, popularity INT, finisher TEXT)",
    "INSERT INTO Workers VALUES (1,'Test Face',30,'Face',8,7,6,5,9,7,'Big Move')",
    "INSERT INTO Workers VALUES (2,'Test Heel',41,'Heel',6,9,8,9,5,6,'Low Blow')"
  ]);
  const d2 = await I.readDatabase({ name: "p.db", buffer: pws }, env);
  const g2 = I.guessTables(d2); assert.strictEqual(g2.worker, "Workers");
  const m2 = I.detectWorkerMapping(d2.tables.Workers.columns);
  const r2 = I.buildDatabase(d2, { workerTable: "Workers", mapping: m2, rosterSize: 12, refYear: 2026 });
  const tf = r2.db.starterRoster.find(w => w.ringName === "Test Face");
  assert.strictEqual(tf.inRing, 80); assert.strictEqual(tf.stamina, 90); assert.strictEqual(tf.alignment, "Face");
  assert(r2.db.starterRoster.find(w => w.ringName === "Test Heel").alignment === "Heel");
  assert(r2.db.starterRoster.filter(w => w.role === "Road Agent").length <= 1, "au plus un road agent, jamais la meilleure star");

  // ---- JSON / CSV
  const j = await I.readDatabase({ name: "a.json", text: JSON.stringify({ wrestlers: [{ Name: "J", Charisma: 70, Brawling: 60 }] }) }, env);
  assert(j.tables.wrestlers.rows.length === 1);
  const c = await I.readDatabase({ name: "a.csv", text: "Name;Brawling;Charisma\nA;60;70\nB;50;40" }, env);
  assert(c.tables.csv.rows.length === 2);

  // ---- Erreurs propres
  await assert.rejects(() => I.readDatabase({ name: "z.bin", buffer: new Uint8Array([1, 2, 3]).buffer }, env), /Format non reconnu/);
  assert.throws(() => I.buildDatabase(db, { workerTable: "nope", mapping: map }), /table/);
  assert(I.schemaSummary(db).includes("tblWorker (4 lignes)"));
  // ---- Structure réelle TEW IX (tables séparées : identité / compétences / popularité / contrats)
  const tew9 = mk([
    "CREATE TABLE tblWorker (UID INTEGER, Name TEXT, Shortname TEXT, Gender INT, Birthday TEXT, Retired INT, Dead INT, NonWrestler INT, LeftBusiness INT, Position_Wrestler INT, Position_Roadagent INT)",
    "CREATE TABLE tblWorkerSkill (WorkerUID INTEGER, Brawl INT, Air INT, Technical INT, Power INT, Stamina INT, Athletic INT, Psych INT, Sell INT, Charisma INT, Star INT, Mic INT, Basics INT, Puroresu INT, Hardcore INT, Flash INT, Tough INT)",
    "CREATE TABLE tblWorkerOver (WorkerUID INTEGER, Over1 INT, Over2 INT, Over3 INT)",
    "CREATE TABLE tblFed (UID INTEGER, Name TEXT, Initials TEXT, Prestige INT)",
    "CREATE TABLE tblContract (UID INTEGER, FedUID INT, WorkerUID INT, Face INT, Daysleft INT)",
    "CREATE TABLE tblBelt (UID INTEGER, Name TEXT, Fed INT, Prestige INT, Active INT, Holder1 INT, Holder2 INT)",
    "CREATE TABLE tblInfo (Title TEXT, StartYear INT, StartMonth INT)",
    "INSERT INTO tblInfo VALUES ('Mod test', 2004, 4)",
    "INSERT INTO tblWorker VALUES (1,'Shawn Hart','Shawn Hart',1,'1965-07-22',0,0,0,0,1,0)",
    "INSERT INTO tblWorker VALUES (2,'Retired Guy','Retired Guy',1,'1950-01-01',1,0,0,0,1,0)",
    "INSERT INTO tblWorker VALUES (3,'Lady Fly','Lady Fly',5,'1990-02-02',0,0,0,0,1,0)",
    "INSERT INTO tblWorker VALUES (4,'Free Bird','Free Bird',1,'1995-05-05',0,0,0,0,1,0)",
    "INSERT INTO tblWorkerSkill VALUES (1,80,10,90,50,70,60,92,70,80,85,75,88,40,30,10,60)",
    "INSERT INTO tblWorkerSkill VALUES (2,50,50,50,50,50,50,50,50,50,50,50,50,50,50,50,50)",
    "INSERT INTO tblWorkerSkill VALUES (3,20,92,60,10,70,70,70,60,70,70,50,70,30,10,80,30)",
    "INSERT INTO tblWorkerSkill VALUES (4,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60,60)",
    "INSERT INTO tblWorkerOver VALUES (1,85,70,40)", "INSERT INTO tblWorkerOver VALUES (3,50,50,50)",
    "INSERT INTO tblFed VALUES (1,'Big Fed','BIG',80)", "INSERT INTO tblFed VALUES (2,'Small Fed','SML',40)",
    "INSERT INTO tblContract VALUES (1,1,1,1,90)", "INSERT INTO tblContract VALUES (2,1,3,0,-1)", "INSERT INTO tblContract VALUES (3,1,2,1,50)",
    "INSERT INTO tblBelt VALUES (1,'Big Title',1,85,1,1,0)", "INSERT INTO tblBelt VALUES (2,'Big Tag',1,60,1,1,3)", "INSERT INTO tblBelt VALUES (3,'Old Title',1,60,0,1,0)"
  ]);
  const dT = await I.readDatabase({ name: "tew.db", buffer: tew9 }, env);
  assert(I.isTEW(dT));
  const feds = I.tewFeds(dT);
  assert.deepStrictEqual(feds.map(f => f.abbr), ["BIG"], "seules les fédérations avec des talents éligibles");
  assert.strictEqual(I.tewStartDate(dT), "2004-04-01");
  const rT = I.buildTEW(dT, { fedId: 1, rosterSize: 4, maxTotal: 50, gender: "all" });
  const all = [...rT.db.starterRoster, ...rT.db.freeAgents];
  assert(!all.find(w => w.ringName === "Retired Guy"), "retraités exclus");
  const sh = all.find(w => w.ringName === "Shawn Hart");
  assert.strictEqual(sh.age, 39, "âge calculé à la date de départ du mod");
  assert.strictEqual(sh.alignment, "Face"); assert.strictEqual(sh.style, "Technicien"); assert.strictEqual(sh.popularity, 65);
  assert.strictEqual(all.find(w => w.ringName === "Lady Fly").alignment, "Heel", "Face=false -> Heel");
  assert.strictEqual(all.find(w => w.ringName === "Lady Fly").style, "High-flyer");
  assert(rT.db.starterRoster.every(w => w.contract.weeksLeft >= 26));
  assert.strictEqual(rT.db.startDate, "2004-04-01");
  assert.strictEqual(all.find(w => w.ringName === "Free Bird").fed, "Libre", "agent libre étiqueté");
  const everyone = I.buildTEW(dT, { fedId: 1, rosterSize: 4, maxTotal: 5000, gender: "all" });
  assert.strictEqual(everyone.db.starterRoster.length + everyone.db.freeAgents.length, 3, "tout le monde (sauf retraités)");
  assert.deepStrictEqual(rT.db.starterTitles.map(t => t.name), ["Big Title", "Big Tag"], "titres actifs de la fédération (tag inclus)");
  assert.strictEqual(rT.db.starterTitles[0].holderName, "Shawn Hart");
  const men = I.buildTEW(dT, { fedId: 1, rosterSize: 4, gender: "male" });
  assert(![...men.db.starterRoster, ...men.db.freeAgents].some(w => w.ringName === "Lady Fly"));
  console.log("OK importer");
})().catch(e => { console.error(e); process.exit(1); });
