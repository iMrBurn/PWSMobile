/* PWS Mobile — importeur de bases de données (Pro Wrestling Sim .db SQLite, TEW .mdb Access, JSON, CSV)
 *
 * Les schémas réels des jeux varient selon les versions : l'importeur lit n'importe quelle table,
 * devine les colonnes utiles par leurs noms, puis laisse l'utilisateur corriger le mapping.
 * Partie « pure » testable dans Node ; les lecteurs de fichiers reçoivent leurs bibliothèques en paramètre.
 */
(function (root) {
  "use strict";
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const norm = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const getEngine = () => root.PWSEngine || (typeof require !== "undefined" ? require("./engine.js") : null);

  // ----------------------------------------------------------- LECTURE
  const MAX_ROWS = 30000;
  const TEW9_CORE = ["tblWorker", "tblWorkerSkill", "tblWorkerOver", "tblFed", "tblContract", "tblBelt", "tblInfo"];
  const TEW9_EXTRA = ["tblMoveSetArsenal", "tblWrestlingMove", "tblFedBrand", "tblTV", "tblCard", "tblBroadcaster", "tblBroadcasterSlot", "tblStoryline", "tblStorylineInvolved", "tblTeam", "tblStable"];
  const TEW9_TABLES = TEW9_CORE.concat(TEW9_EXTRA);

  function sniff(buffer) {
    const u = new Uint8Array(buffer.slice ? buffer.slice(0, 32) : buffer);
    const head = String.fromCharCode(...u);
    if (head.startsWith("SQLite format 3")) return "sqlite";
    if (head.includes("Standard Jet DB") || head.includes("Standard ACE DB")) return "mdb";
    return "unknown";
  }

  function tablesFromJSON(data) {
    const tables = {};
    const add = (name, arr) => {
      if (!Array.isArray(arr) || !arr.length || typeof arr[0] !== "object") return;
      const cols = [...new Set(arr.flatMap(o => Object.keys(o)))];
      tables[name] = { columns: cols, rows: arr.slice(0, MAX_ROWS) };
    };
    if (Array.isArray(data)) add("data", data);
    else Object.entries(data || {}).forEach(([k, v]) => add(k, v));
    return tables;
  }

  function tablesFromCSV(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) return {};
    const sep = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
    const split = l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, ""));
    const headers = split(lines[0]);
    const rows = lines.slice(1).map(l => { const c = split(l); const o = {}; headers.forEach((h, i) => (o[h] = c[i] ?? "")); return o; });
    return { csv: { columns: headers, rows } };
  }

  /** env : { initSqlJs, MDBReader, Buffer } (fournis par le navigateur ou par les tests). */
  async function readDatabase(file, env) {
    const kind = file.buffer ? sniff(file.buffer) : "unknown";
    if (kind === "sqlite") {
      const SQL = await env.initSqlJs();
      const db = new SQL.Database(new Uint8Array(file.buffer));
      const names = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0]?.values.flat() || [];
      const tables = {};
      names.forEach(n => {
        const res = db.exec(`SELECT * FROM "${n.replace(/"/g, '""')}" LIMIT ${MAX_ROWS}`)[0];
        if (!res) { tables[n] = { columns: db.exec(`PRAGMA table_info("${n.replace(/"/g, '""')}")`)[0]?.values.map(r => r[1]) || [], rows: [] }; return; }
        tables[n] = { columns: res.columns, rows: res.values.map(v => Object.fromEntries(res.columns.map((c, i) => [c, v[i]]))) };
      });
      db.close();
      return { source: "sqlite", tables };
    }
    if (kind === "mdb") {
      let reader;
      try { reader = new env.MDBReader(env.Buffer.from(new Uint8Array(file.buffer))); }
      catch (e) {
        throw new Error(/password|encrypt|decrypt/i.test(String(e && e.message))
          ? "Cette base Access est protégée par mot de passe. Dans TEW, utilise Options → « Create MDB File » pour générer une version non protégée."
          : "Fichier Access illisible : " + (e && e.message));
      }
      const tables = {};
      const all = reader.getTableNames();
      const wanted = TEW9_CORE.every(t => all.includes(t)) ? TEW9_TABLES.filter(t => all.includes(t)) : all;
      wanted.forEach(n => {
        const t = reader.getTable(n);
        tables[n] = { columns: t.getColumnNames(), rows: t.getData().slice(0, MAX_ROWS) };
      });
      return { source: "mdb", tables };
    }
    const text = file.text ?? (file.buffer ? new TextDecoder().decode(file.buffer) : "");
    if (/\.csv$/i.test(file.name || "")) return { source: "csv", tables: tablesFromCSV(text) };
    try { return { source: "json", tables: tablesFromJSON(JSON.parse(text)) }; }
    catch { throw new Error("Format non reconnu : utilise un fichier .db (Pro Wrestling Sim), .mdb (TEW), .json ou .csv."); }
  }

  // ------------------------------------------------------ DÉTECTION
  const INRING = ["brawling", "puroresu", "hardcore", "matwork", "mat", "chainwrestling", "chain", "submissions", "submission", "aerial", "technical", "technique", "inring", "workrate", "wrestling", "basics", "power", "strikes", "highflying", "flying", "grappling", "flashiness"];
  const GROUPS = {
    "High-flyer": ["aerial", "highflying", "flying", "flashiness"],
    Powerhouse: ["power", "toughness"],
    Technicien: ["matwork", "mat", "chainwrestling", "chain", "submissions", "submission", "technical", "technique", "grappling"],
    Brawler: ["brawling", "hardcore", "puroresu", "strikes"]
  };
  const FIELD_CANDIDATES = {
    ringName: ["ringname", "shortname", "name", "workername", "wrestlername", "fullname", "nickname"],
    realName: ["realname", "legalname", "fullname", "birthname"],
    age: ["age"],
    birth: ["dob", "birthdate", "dateofbirth", "born", "birthday", "birth", "yearofbirth", "birthyear"],
    alignment: ["alignment", "disposition", "facheel", "faceheel", "gimmicktype"],
    style: ["style", "wrestlingstyle", "workerstyle"],
    finisher: ["finisher", "finishingmove", "finish", "signaturemove"],
    gimmick: ["gimmick", "character", "persona"],
    status: ["status", "active", "retired"],
    id: ["uid", "id", "workerid", "workeruid", "wrestlerid", "rowid"]
  };
  const STAT_CANDIDATES = {
    psychology: ["psychology", "ringpsychology", "psych"],
    charisma: ["charisma", "starquality", "presence"],
    mic: ["microphone", "mic", "promo", "micwork", "talking", "promoskill"],
    stamina: ["stamina", "endurance", "cardio", "athleticism"]
  };

  const findCol = (cols, cands) => {
    const n = cols.map(c => ({ c, n: norm(c) }));
    for (const cand of cands) { const h = n.find(x => x.n === cand); if (h) return h.c; }
    return null;
  };

  function detectWorkerMapping(columns) {
    const m = {};
    ["ringName", "realName", "age", "birth", "alignment", "style", "finisher", "gimmick", "status", "id"].forEach(k => (m[k] = findCol(columns, FIELD_CANDIDATES[k]) || ""));
    // Éviter que realName = ringName
    if (m.realName && m.realName === m.ringName) m.realName = "";
    const PRE = ["brawl", "puro", "hardc", "matw", "chain", "subm", "aerial", "flash", "basic", "technic", "highfl", "grappl", "strike"];
    m.inRing = columns.filter(c => INRING.includes(norm(c)) || PRE.some(p => norm(c).startsWith(p)));
    Object.entries(STAT_CANDIDATES).forEach(([k, cands]) => {
      const PREF = { psychology: "psych", charisma: "charis", mic: "mic", stamina: "stam" }[k];
      const hits = columns.filter(c => cands.includes(norm(c))).concat(columns.filter(c => norm(c).startsWith(PREF) && !cands.includes(norm(c))));
      m[k] = hits.length ? [hits[0]] : [];
    });
    m.popularity = columns.filter(c => /^pop(ularity)?($|[^a-z])/i.test(String(c)) || ["popularity", "overness", "pop"].includes(norm(c)) || /^popularity/i.test(norm(c)));
    return m;
  }

  function guessTables(db) {
    const names = Object.keys(db.tables);
    const best = (score) => {
      let top = null, ts = 0;
      names.forEach(n => { const s = score(n, db.tables[n]); if (s > ts) { ts = s; top = n; } });
      return top;
    };
    const rowsBonus = t => Math.min(t.rows.length / 100, 5);
    const workerFallback = () => {
      let top = null, tr = 0;
      names.forEach(n => {
        const t = db.tables[n]; const r0 = t.rows[0]; if (!r0) return;
        const numeric = t.columns.filter(c => Number.isFinite(Number(r0[c])) && r0[c] !== "" && r0[c] !== null).length;
        if (numeric >= 8 && t.rows.length > tr) { tr = t.rows.length; top = n; }
      });
      return top;
    };
    const guess = {
      worker: best((n, t) => {
        const k = norm(n); let s = 0;
        if (/worker|wrestler|talent|roster/.test(k)) s += 10;
        if (/relation|contract|history|injur|skill|stat|attribute|setting|log|news|event|team|match|show|title|belt|promotion|company|gimmick/.test(k)) s -= 15;
        const m = detectWorkerMapping(t.columns);
        if (m.inRing.length >= 3) s += 8;
        if (m.ringName) s += 3;
        return s > 0 ? s + rowsBonus(t) : 0;
      }),
      company: best((n, t) => {
        const k = norm(n); let s = 0;
        if (/compan|promotion|federation|fed$/.test(k)) s += 10;
        if (/relation|contract|history|tv|show|event|belt|title|worker|stat|region|broadcast/.test(k)) s -= 15;
        if (findCol(t.columns, ["name", "companyname", "promotionname", "fullname"])) s += 3;
        return s > 0 ? s + rowsBonus(t) : 0;
      }),
      title: best((n, t) => {
        const k = norm(n); let s = 0;
        if (/title|belt|champion/.test(k)) s += 10;
        if (/history|reign|match|worker|relation|stat/.test(k)) s -= 15;
        if (findCol(t.columns, ["name", "titlename", "beltname"])) s += 3;
        return s > 0 ? s + rowsBonus(t) : 0;
      }),
      contract: best((n, t) => {
        const k = norm(n);
        if (!/contract/.test(k)) return 0;
        const w = findCol(t.columns, ["workeruid", "workerid", "worker", "wrestlerid"]);
        const c = findCol(t.columns, ["companyuid", "companyid", "company", "promotionid", "promotion"]);
        return w && c ? 10 + rowsBonus(t) : 0;
      })
    };
    if (!guess.worker) guess.worker = workerFallback();
    return guess;
  }

  // ------------------------------------------------------- CONVERSION
  const num = v => {
    if (v === null || v === undefined || v === "") return NaN;
    if (v instanceof Date) return v.getTime();
    if (typeof v === "boolean") return v ? 1 : 0;
    const n = Number(String(v).replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  };

  function colScale(rows, col) {
    let max = 0;
    for (const r of rows) { const v = num(r[col]); if (Number.isFinite(v) && v > max) max = v; }
    return max > 0 && max <= 10 ? 10 : max > 10 && max <= 20 ? 5 : 1;
  }

  function convertWorkers(rows, mapping, opts) {
    opts = opts || {};
    const refYear = opts.refYear || new Date().getFullYear();
    const Eng = getEngine();
    const cols = [...mapping.inRing, ...mapping.psychology, ...mapping.charisma, ...mapping.mic, ...mapping.stamina, ...mapping.popularity];
    const scale = {};
    cols.forEach(c => (scale[c] = colScale(rows, c)));
    const sc = (r, c) => { const v = num(r[c]); return Number.isFinite(v) ? clamp(v * scale[c], 0, 100) : NaN; };
    const vals = (r, list) => list.map(c => sc(r, c)).filter(Number.isFinite);
    const avgOf = a => a.reduce((x, y) => x + y, 0) / a.length;

    const out = [];
    for (const r of rows) {
      const name = String(r[mapping.ringName] ?? "").trim();
      if (!name) continue;
      if (mapping.status) {
        const st = norm(r[mapping.status]);
        if (/retired|deceased|outofthebusiness|nonwrestler|hiatus|inactive/.test(st)) continue;
      }
      const ir = vals(r, mapping.inRing).sort((a, b) => b - a);
      const inRing = ir.length ? Math.round(avgOf(ir.slice(0, 3))) : 60;
      const take = (list, fb) => { const v = vals(r, list); return v.length ? Math.round(avgOf(v)) : fb; };
      const pops = vals(r, mapping.popularity);
      const popularity = pops.length ? Math.round(Math.max(...pops)) : 40;

      let age = num(r[mapping.age]);
      if (!Number.isFinite(age) && mapping.birth) {
        const b = r[mapping.birth];
        const d = b instanceof Date ? b : new Date(b);
        const y = !isNaN(d) ? d.getFullYear() : num(b);
        if (Number.isFinite(y) && y > 1900 && y < 2100) age = refYear - y;
      }
      age = Number.isFinite(age) && age >= 16 && age <= 80 ? Math.round(age) : 28;

      const alignRaw = String(r[mapping.alignment] ?? "");
      const alignment = /heel|bad|villain/i.test(alignRaw) ? "Heel" : /tween/i.test(alignRaw) ? "Tweener" : "Face";

      // Style : texte si lisible, sinon déduit des compétences
      let style = String(r[mapping.style] ?? "").trim();
      if (!style || /^-?\d+$/.test(style)) {
        let bestG = "Polyvalent", bestV = 50;
        Object.entries(GROUPS).forEach(([g, keys]) => {
          const used = mapping.inRing.filter(c => keys.includes(norm(c)));
          const v = vals(r, used);
          if (v.length && avgOf(v) > bestV) { bestV = avgOf(v); bestG = g; }
        });
        style = bestG;
      }

      const w = {
        ringName: name,
        realName: mapping.realName ? String(r[mapping.realName] ?? "").trim() : "",
        gimmick: mapping.gimmick && !/^-?\d+$/.test(String(r[mapping.gimmick] ?? "")) ? String(r[mapping.gimmick] ?? "").trim() : "",
        finisher: mapping.finisher ? String(r[mapping.finisher] ?? "").trim() || "Finisher" : "Finisher",
        age, alignment, style, role: "Wrestler",
        inRing, psychology: take(mapping.psychology, Math.round(inRing * 0.9)),
        charisma: take(mapping.charisma, 60), mic: take(mapping.mic, 55), stamina: take(mapping.stamina, 65),
        popularity, morale: 80, _srcId: mapping.id ? r[mapping.id] : undefined
      };
      if (Eng) w.askingPay = Eng.contractAsk(w, 26);
      out.push(w);
    }
    return out;
  }

  const overallOf = w => (w.inRing + w.psychology + w.charisma + w.mic + w.stamina) / 5 + w.popularity * 0.3;

  function convertCompanies(table, tmap) {
    if (!table) return [];
    const cols = table.columns;
    const name = findCol(cols, ["name", "companyname", "promotionname", "fullname"]);
    const abbr = findCol(cols, ["abbreviation", "abbr", "shortname", "initials", "acronym"]);
    const pop = findCol(cols, ["popularity", "pop", "prestige", "size"]);
    const style = findCol(cols, ["style", "type"]);
    const id = findCol(cols, ["uid", "id", "companyid", "companyuid"]);
    if (!name) return [];
    const maxPop = Math.max(...table.rows.map(r => num(r[pop])).filter(Number.isFinite), 0);
    const scale = maxPop > 0 && maxPop <= 10 ? 10 : 1;
    return table.rows.filter(r => String(r[name] ?? "").trim()).map(r => {
      const nm = String(r[name]).trim();
      const ab = abbr ? String(r[abbr] ?? "").trim() : "";
      return {
        _srcId: id ? r[id] : undefined,
        id: "imp_" + norm(nm).slice(0, 24),
        name: nm,
        abbr: (ab && !/^-?\d+$/.test(ab) ? ab : nm.split(/\s+/).map(x => x[0]).join("")).slice(0, 5).toUpperCase(),
        reputation: Number.isFinite(num(r[pop])) ? clamp(Math.round(num(r[pop]) * scale), 5, 98) : 50,
        style: style && !/^-?\d+$/.test(String(r[style] ?? "")) ? String(r[style]).trim() : "Mixte"
      };
    });
  }

  function convertTitles(table) {
    if (!table) return [];
    const name = findCol(table.columns, ["name", "titlename", "beltname"]);
    const prestige = findCol(table.columns, ["prestige", "importance", "level", "rank"]);
    const holder = findCol(table.columns, ["holder", "champion", "currentchampion", "holdername"]);
    if (!name) return [];
    return table.rows.filter(r => String(r[name] ?? "").trim()).map(r => ({
      name: String(r[name]).trim(),
      prestige: Number.isFinite(num(r[prestige])) ? clamp(Math.round(num(r[prestige]) * (num(r[prestige]) <= 10 ? 10 : 1)), 10, 100) : 70,
      holderName: holder && !/^-?\d+$/.test(String(r[holder] ?? "")) ? String(r[holder] ?? "").trim() : ""
    }));
  }

  /**
   * Construit la base à injecter dans app.js (applyImportedDatabase).
   * cfg : { name, workerTable, mapping, companyTable, titleTable, contractTable, companyId, rosterSize, maxTotal, refYear, startDate }
   */
  function buildDatabase(db, cfg) {
    const warnings = [];
    const wt = db.tables[cfg.workerTable];
    if (!wt) throw new Error("Choisis une table de talents.");
    if (!cfg.mapping.ringName) throw new Error("Choisis la colonne du nom des catcheurs.");
    let workers = convertWorkers(wt.rows, cfg.mapping, { refYear: cfg.refYear });
    if (!workers.length) throw new Error("Aucun talent lisible dans cette table.");
    if (!cfg.mapping.inRing.length) warnings.push("Aucune colonne de compétences in-ring détectée : stats par défaut utilisées.");

    const companies = convertCompanies(cfg.companyTable ? db.tables[cfg.companyTable] : null);
    const titles = convertTitles(cfg.titleTable ? db.tables[cfg.titleTable] : null);

    // Roster : membres de la compagnie choisie (via la table de contrats), sinon les meilleurs
    let rosterSet = new Set();
    const ct = cfg.contractTable ? db.tables[cfg.contractTable] : null;
    if (ct && cfg.companyId !== undefined && cfg.companyId !== "") {
      const wc = findCol(ct.columns, ["workeruid", "workerid", "worker", "wrestlerid"]);
      const cc = findCol(ct.columns, ["companyuid", "companyid", "company", "promotionid", "promotion"]);
      if (wc && cc) ct.rows.forEach(r => { if (String(r[cc]) === String(cfg.companyId)) rosterSet.add(String(r[wc])); });
    }
    const ranked = workers.slice().sort((a, b) => overallOf(b) - overallOf(a));
    let roster = rosterSet.size ? workers.filter(w => rosterSet.has(String(w._srcId))) : [];
    if (rosterSet.size && !roster.length) warnings.push("La compagnie choisie n'a aucun talent reconnu (identifiants différents) : roster = meilleurs talents.");
    if (!roster.length) roster = ranked.slice(0, cfg.rosterSize || 12);
    roster = roster.sort((a, b) => overallOf(b) - overallOf(a)).slice(0, Math.max(cfg.rosterSize || 12, 12) * 2);

    const rosterNames = new Set(roster.map(w => w.ringName));
    const max = cfg.maxTotal || 300;
    const free = ranked.filter(w => !rosterNames.has(w.ringName)).slice(0, Math.max(0, max - roster.length));

    const Eng = getEngine();
    const strip = w => { const o = { ...w }; delete o._srcId; return o; };
    const starterRoster = roster.map(w => {
      const o = strip(w);
      const pay = o.askingPay || 250000;
      o.contract = { type: "exclusive", pay, weeksLeft: 26 + Math.floor((overallOf(w) % 5) * 6) };
      return o;
    });
    // Un Road Agent au moins : le meilleur en psychologie parmi les plus âgés
    const agent = starterRoster.slice(Math.min(8, starterRoster.length - 1)).filter(w => w.age >= 38).sort((a, b) => b.psychology - a.psychology)[0];
    if (agent) agent.role = "Road Agent";

    const rivals = companies
      .filter(c => !(cfg.companyId !== undefined && cfg.companyId !== "" && String(c._srcId) === String(cfg.companyId)))
      .sort((a, b) => b.reputation - a.reputation).slice(0, 6)
      .map(({ _srcId, ...c }) => c);

    return {
      db: {
        meta: { name: cfg.name || "Base importée", author: "Import", description: "Importée depuis un fichier PWS / TEW" },
        startDate: cfg.startDate,
        rivalPromotions: rivals,
        starterRoster,
        freeAgents: free.map(strip),
        starterTitles: titles.slice(0, 8)
      },
      report: { workers: workers.length, roster: starterRoster.length, freeAgents: free.length, rivals: rivals.length, titles: Math.min(titles.length, 8), warnings }
    };
  }


  // ======================================================== TEW IX (structure réelle)
  // tblWorker (identité) + tblWorkerSkill (compétences) + tblWorkerOver (popularité par région)
  // tblFed (fédérations) + tblContract (qui est sous contrat où) + tblBelt (titres) + tblInfo (date de départ)
  const isTEW = db => !!(db.tables.tblWorker && db.tables.tblWorkerSkill && db.tables.tblFed && db.tables.tblContract);

  const yes = v => v === true || v === 1 || v === "1";
  const tewEligible = w => !yes(w.Retired) && !yes(w.Dead) && !yes(w.NonWrestler) && !yes(w.LeftBusiness) && (yes(w.Position_Wrestler) || yes(w.Position_Roadagent));

  function tewFeds(db) {
    const workers = new Map(db.tables.tblWorker.rows.map(w => [w.UID, w]));
    const count = {};
    db.tables.tblContract.rows.forEach(c => { const w = workers.get(c.WorkerUID); if (w && tewEligible(w)) count[c.FedUID] = (count[c.FedUID] || 0) + 1; });
    return db.tables.tblFed.rows
      .map(f => ({ id: f.UID, name: String(f.Name), abbr: String(f.Initials || ""), prestige: num(f.Prestige), count: count[f.UID] || 0 }))
      .filter(f => f.count > 0).sort((a, b) => b.count - a.count);
  }

  function tewStartDate(db) {
    const i = db.tables.tblInfo && db.tables.tblInfo.rows[0];
    const y = i && num(i.StartYear), m = i && num(i.StartMonth);
    return Number.isFinite(y) && y > 1900 ? `${y}-${String(Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1).padStart(2, "0")}-01` : null;
  }

  /** cfg : { fedId, rosterSize, maxTotal, gender: "all"|"male"|"female", name } */
  function buildTEW(db, cfg) {
    const Eng = getEngine();
    const T = db.tables;
    const startDate = cfg.startDate || tewStartDate(db);
    const refYear = startDate ? Number(startDate.slice(0, 4)) : new Date().getFullYear();
    const skill = new Map(T.tblWorkerSkill.rows.map(r => [r.WorkerUID, r]));
    const over = new Map((T.tblWorkerOver ? T.tblWorkerOver.rows : []).map(r => [r.WorkerUID, r]));
    const contracts = new Map();
    const fedAbbr = new Map(T.tblFed.rows.map(f => [f.UID, String(f.Initials || f.Name || "").slice(0, 8)]));
    const elsewhere = new Map();
    T.tblContract.rows.forEach(c => {
      if (String(c.FedUID) === String(cfg.fedId)) contracts.set(c.WorkerUID, c);
      else if (!elsewhere.has(c.WorkerUID)) elsewhere.set(c.WorkerUID, fedAbbr.get(c.FedUID) || "");
    });

    const brandNames = new Map((T.tblFedBrand ? T.tblFedBrand.rows : []).filter(b => String(b.FedUID) === String(cfg.fedId)).map(b => [num(b.Brand), String(b.Name)]));
    const moveName = new Map((T.tblWrestlingMove ? T.tblWrestlingMove.rows : []).map(m => [m.UID, String(m.MoveName || "").trim()]));
    const arsenal = new Map();
    (T.tblMoveSetArsenal ? T.tblMoveSetArsenal.rows : []).forEach(r => { const a = arsenal.get(r.MoveSetUID) || arsenal.set(r.MoveSetUID, []).get(r.MoveSetUID); a.push({ n: moveName.get(r.Move), l: num(r.MoveLevel) }); });
    const top = (arr, n) => arr.filter(Number.isFinite).sort((a, b) => b - a).slice(0, n);
    const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
    const c100 = v => clamp(Math.round(v), 1, 99);

    const make = w => {
      const sk = skill.get(w.UID);
      if (!sk) return null;
      const g = k => num(sk[k]);
      const ring = [g("Brawl"), g("Air"), g("Technical"), g("Power"), g("Puroresu"), g("Hardcore")];
      const inRing = c100(0.7 * mean(top(ring, 3)) + 0.3 * (Number.isFinite(g("Basics")) ? g("Basics") : mean(top(ring, 3))));
      const ov = over.get(w.UID);
      const overs = ov ? Object.keys(ov).filter(k => /^Over\d+$/.test(k)).map(k => num(ov[k])) : [];
      const popularity = overs.length ? c100(mean(top(overs, 10))) : 40;
      const b = w.Birthday ? new Date(w.Birthday) : null;
      const age = b && !isNaN(b) && b.getFullYear() > 1900 ? clamp(refYear - b.getFullYear(), 16, 80) : 28;
      // Style déduit des compétences dominantes
      const groups = { "High-flyer": [g("Air"), g("Flash")], Powerhouse: [g("Power"), g("Tough")], Technicien: [g("Technical"), g("Basics")], Brawler: [g("Brawl"), g("Hardcore"), g("Puroresu")] };
      let style = "Polyvalent", best = 55;
      Object.entries(groups).forEach(([k, v]) => { const m = mean(v.filter(Number.isFinite)); if (m > best) { best = m; style = k; } });
      const ct = contracts.get(w.UID);
      const rec = {
        ringName: String(w.Shortname || w.Name || "").trim() || String(w.Name),
        realName: String(w.Name || "").trim(),
        gimmick: "", finisher: "Finisher", age,
        alignment: ct && (ct.Face === false || ct.Face === 0) ? "Heel" : "Face",
        style, role: yes(w.Position_Roadagent) && !yes(w.Position_Wrestler) ? "Road Agent" : "Wrestler",
        inRing, psychology: c100(mean([g("Psych"), g("Sell")].filter(Number.isFinite)) || inRing * 0.9),
        charisma: c100(mean([g("Charisma"), g("Star")].filter(Number.isFinite)) || 60),
        mic: c100(g("Mic") || 50), stamina: c100(mean([g("Stamina"), g("Athletic")].filter(Number.isFinite)) || 65),
        popularity, morale: 80
      };
      rec.askingPay = Eng ? Eng.contractAsk(rec, 26) : 250000;
      rec._uid = w.UID;
      rec.pic = w.Picture ? String(w.Picture) : "";
      rec.brand = ct && brandNames.get(num(ct.Brand)) || "";
      const ms = ct && arsenal.get(ct.Moveset);
      if (ms && ms.length) {
        const fin = ms.find(m => m.l === 1 && m.n) || ms.find(m => m.n);
        if (fin) rec.finisher = fin.n;
        rec.moves = ms.filter(m => m.n && (!fin || m.n !== fin.n)).map(m => m.n).slice(0, 8);
      }
      rec.fed = elsewhere.get(w.UID) || (ct ? "" : "Libre");
      rec._days = ct ? num(ct.Daysleft) : NaN;
      return rec;
    };

    const gOk = w => cfg.gender === "male" ? w.Gender === 1 : cfg.gender === "female" ? w.Gender !== 1 : true;
    const all = T.tblWorker.rows.filter(w => tewEligible(w) && gOk(w)).map(make).filter(Boolean);
    if (!all.length) throw new Error("Aucun catcheur lisible dans cette base.");
    const ranked = all.slice().sort((a, b) => overallOf(b) - overallOf(a));
    const members = ranked.filter(w => contracts.has(w._uid));
    const size = Math.max(4, cfg.rosterSize || 24);
    let roster = members.slice(0, size);
    const warnings = [];
    if (!roster.length) { roster = ranked.slice(0, size); warnings.push("Cette fédération n'a aucun talent éligible : roster = meilleurs talents de la base."); }
    const rosterIds = new Set(roster.map(w => w._uid));
    const strip = w => { const o = { ...w }; delete o._uid; delete o._days; return o; };

    const starterRoster = roster.map(w => {
      const o = strip(w);
      const weeks = Number.isFinite(w._days) && w._days > 7 ? Math.round(w._days / 7) : 26;
      o.contract = { type: "exclusive", pay: o.askingPay, weeksLeft: clamp(weeks, 26, 104) };
      return o;
    });
    if (!starterRoster.some(w => w.role === "Road Agent")) {
      const agent = starterRoster.slice(8).filter(w => w.age >= 36).sort((a, b) => b.psychology - a.psychology)[0];
      if (agent) agent.role = "Road Agent";
    }
    const freeAgents = ranked.filter(w => !rosterIds.has(w._uid)).slice(0, Math.max(0, (cfg.maxTotal || 300) - roster.length)).map(strip);

    const feds = tewFeds(db);
    const mine = feds.find(f => String(f.id) === String(cfg.fedId));
    const fedRow = T.tblFed.rows.find(f => String(f.UID) === String(cfg.fedId)) || {};
    const prestige = clamp(num(fedRow.Prestige) || 50, 5, 98);
    const rivals = T.tblFed.rows.filter(f => String(f.UID) !== String(cfg.fedId) && String(f.Name || "").trim())
      .sort((a, b) => (num(b.Prestige) || 0) - (num(a.Prestige) || 0)).slice(0, 8)
      .map(f => ({ id: "tew_" + f.UID, name: String(f.Name).trim(), abbr: String(f.Initials || f.Name).slice(0, 5).toUpperCase(), reputation: clamp(num(f.Prestige) || 50, 5, 98), style: "Mixte", pic: f.Logo ? String(f.Logo) : "" }));

    const workerByUid = new Map(T.tblWorker.rows.map(w => [w.UID, w]));
    const nameOfUid = new Map(roster.map(w => [w._uid, w.ringName]));
    const titles = (T.tblBelt ? T.tblBelt.rows : [])
      .filter(b => yes(b.Active) && String(b.Fed) === String(cfg.fedId) && String(b.Name || "").trim())
      .sort((a, b) => (num(b.Prestige) || 0) - (num(a.Prestige) || 0)).slice(0, 14).map(b => {
        const tag = num(b.Style) === 2 || num(b.Holder2) > 0;
        const hs = [nameOfUid.get(b.Holder1), tag ? nameOfUid.get(b.Holder2) : null].filter(Boolean);
        return { name: String(b.Name).trim(), prestige: clamp(num(b.Prestige) || 70, 10, 100), holderName: hs[0] || "", holder2Name: hs[1] || "", pic: b.Picture ? String(b.Picture) : "", tag, brand: brandNames.get(num(b.Brand)) || "" };
      });

    // --- Calendrier : weeklies (tblTV) et PPV (tblCard)
    const DAY = 86400000;
    const toISO = d => d.toISOString().slice(0, 10);
    const parseD = v => { const d = v ? new Date(v) : null; return d && !isNaN(d) && d.getUTCFullYear() > 1900 ? d : null; };
    const start = startDate ? new Date(startDate + "T00:00:00Z") : null;
    const fsz = clamp(prestige, 10, 98);
    const recurring = [];
    (T.tblTV ? T.tblTV.rows : []).filter(t => String(t.Fed) === String(cfg.fedId) && !yes(t.Dormant) && String(t.Name || "").trim()).forEach(t => {
      let next = null;
      if (start) { const wd = (num(t.Showday) || 1) % 7; next = new Date(start); while (next.getUTCDay() !== wd) next = new Date(+next + DAY); }
      const small = yes(t.B_Show);
      recurring.push({ name: String(t.Name).trim(), type: "TV", intervalDays: 7, nextDate: next ? toISO(next) : "", venue: small ? "Studio / petite salle" : "Grande arène", capacity: Math.round((1000 + fsz * 140) * (small ? 0.5 : 1)), ticketPrice: Math.round((20 + fsz * 0.5) * (small ? 0.7 : 1)), pic: t.Logo ? String(t.Logo) : "", brand: brandNames.get(num(t.Brand)) || "", importance: small ? "Unimportant" : "Normal" });
    });
    (T.tblCard ? T.tblCard.rows : []).filter(c => String(c.Fed) === String(cfg.fedId) && !yes(c.Dormant) && String(c.Name || "").trim()).forEach(c => {
      let d = parseD(c.NextEventDate);
      if (d && start) { while (+d - 364 * DAY >= +start) d = new Date(+d - 364 * DAY); while (+d < +start) d = new Date(+d + 364 * DAY); }
      recurring.push({ name: String(c.Name).trim(), type: "PPV", intervalDays: 364, nextDate: d ? toISO(d) : "", venue: "Méga-arène", capacity: Math.round((1000 + fsz * 140) * 1.4), ticketPrice: Math.round(25 + fsz * 1.1 + (num(c.Importance) || 0) * 0.2), pic: c.Logo ? String(c.Logo) : "", importance: num(c.Importance) || 0 });
    });

    // --- Diffuseurs (tblBroadcaster + tblBroadcasterSlot)
    const bcastById = new Map((T.tblBroadcaster ? T.tblBroadcaster.rows : []).map(b => [b.UID, b]));
    const tvShowUids = new Set((T.tblTV ? T.tblTV.rows : []).filter(t => String(t.Fed) === String(cfg.fedId)).map(t => t.UID));
    const bestBy = new Map();
    (T.tblBroadcasterSlot ? T.tblBroadcasterSlot.rows : []).filter(sl => String(sl.FedUID) === String(cfg.fedId) && num(sl.TVShow) > 0 && tvShowUids.has(sl.TVShow)).forEach(sl => {
      const b = bcastById.get(sl.BroadcasterUID);
      if (!b || !yes(b.Active)) return;
      const q = num(sl.MinimumQuality) || 0, sz = num(b.BroadcasterSize) || 1;
      const prev = bestBy.get(b.UID);
      if (!prev || q > prev.q) bestBy.set(b.UID, { b, q, sz });
    });
    const broadcasters = [{ id: "yt", name: "PWS Network / YouTube", minRep: 0, weeklyPay: 200000, reach: 1.0 }];
    [...bestBy.values()].sort((a, b) => a.sz - b.sz || a.q - b.q).forEach(({ b, q, sz }) => {
      broadcasters.push({ id: "tew_b" + b.UID, name: String(b.Name).trim(), minRep: clamp(Math.round(q * 0.9), 0, Math.max(0, prestige - 5)), weeklyPay: Math.round(sz * sz * (20 + prestige) * 1500 / 10000) * 10000, reach: +(0.9 + sz * 0.25).toFixed(2), pic: b.Logo ? String(b.Logo) : "" });
    });
    let broadcasterId = "yt";
    const mainTV = (T.tblTV ? T.tblTV.rows : []).filter(t => String(t.Fed) === String(cfg.fedId) && !yes(t.B_Show) && !yes(t.Dormant)).sort((a, b) => (num(b.Prestige) || 0) - (num(a.Prestige) || 0))[0];
    if (mainTV) {
      const slots = (T.tblBroadcasterSlot ? T.tblBroadcasterSlot.rows : []).filter(sl => String(sl.FedUID) === String(cfg.fedId) && sl.TVShow === mainTV.UID && bestBy.has(sl.BroadcasterUID));
      slots.sort((a, b) => (bestBy.get(b.BroadcasterUID).sz - bestBy.get(a.BroadcasterUID).sz) || (num(a.MinimumQuality) - num(b.MinimumQuality)));
      const pick = slots.find(sl => broadcasters.some(x => x.id === "tew_b" + sl.BroadcasterUID && x.minRep <= prestige));
      if (pick) broadcasterId = "tew_b" + pick.BroadcasterUID;
    }

    // --- Rivalités (storylines), équipes et clans
    const rivalries = [];
    if (T.tblStoryline && T.tblStorylineInvolved) {
      T.tblStoryline.rows.filter(st => String(st.FedUID) === String(cfg.fedId)).sort((a, b) => (num(b.Heat) || 0) - (num(a.Heat) || 0)).forEach(st => {
        const inv = T.tblStorylineInvolved.rows.filter(i => i.StorylineUID === st.UID && nameOfUid.has(i.WorkerUID) && yes(i.MajorRole));
        const A = inv.filter(i => num(i.Alignment) === 1), B = inv.filter(i => num(i.Alignment) === 2);
        let pair = null;
        if (A.length && B.length) pair = [A[0], B[0]]; else if (inv.length >= 2) pair = [inv[0], inv[1]];
        if (pair && rivalries.length < 8) rivalries.push({ w1Name: nameOfUid.get(pair[0].WorkerUID), w2Name: nameOfUid.get(pair[1].WorkerUID), heat: clamp(num(st.Heat) || 50, 20, 95), titleName: "" });
      });
    }
    const teams = [];
    (T.tblTeam ? T.tblTeam.rows : []).filter(t => String(t.Fed) === String(cfg.fedId) && yes(t.Active)).forEach(t => {
      const m = [t.Worker1, t.Worker2].map(u => nameOfUid.get(u)).filter(Boolean);
      if (m.length === 2 && String(t.Name || "").trim()) teams.push({ name: String(t.Name).trim(), members: m, type: "Tag" });
    });
    (T.tblStable ? T.tblStable.rows : []).filter(t => String(t.Fed) === String(cfg.fedId) && yes(t.Active)).forEach(t => {
      const m = []; for (let i = 1; i <= 12; i++) { const n = nameOfUid.get(t["Member" + i]); if (n) m.push(n); }
      if (m.length >= 2 && String(t.Name || "").trim()) teams.push({ name: String(t.Name).trim(), members: m, type: "Stable" });
    });

    const payroll = starterRoster.reduce((a, w) => a + (w.contract ? w.contract.pay : 0), 0);
    const promotion = { brands: [...brandNames.entries()].map(([k, n]) => ({ id: String(k), name: n, pic: "" })), name: String(fedRow.Name || (mine && mine.name) || "").trim(), abbr: String(fedRow.Initials || "").trim().slice(0, 6).toUpperCase(), reputation: prestige, balance: Math.max((num(fedRow.Money) || 0) * 100, payroll * 12), broadcasterId, pic: fedRow.Logo ? String(fedRow.Logo) : "" };
    const sponsorPool = ["Volt Energy", "IronGrip Gear", "Nova Télécom", "Arena Burger", "Titan Fitness", "Pixel Games", "Aurora Hôtels", "Crimson Auto", "Apex Motors", "Blue Harbor Bank", "Redline Cola", "Summit Outdoor", "Neon Sneakers", "Pioneer Airlines", "Delta Pizza", "Granite Insurance", "Orbit Mobile", "Falcon Beer", "Lion Gym", "Zenith Watches"];

    return {
      db: {
        meta: { name: cfg.name || (mine ? `TEW — ${mine.name}` : "TEW"), author: "Import TEW", description: "Importée depuis TEW IX" },
        startDate: startDate || undefined,
        promotion, recurringShows: recurring, broadcasters, sponsorPool,
        rivalPromotions: rivals, starterRoster, freeAgents, starterTitles: titles, starterRivalries: rivalries, starterTeams: teams
      },
      report: { workers: all.length, roster: starterRoster.length, freeAgents: freeAgents.length, rivals: rivals.length, titles: titles.length, shows: recurring.length, broadcasters: broadcasters.length - 1, rivalries: rivalries.length, teams: teams.length, warnings, fed: mine ? mine.name : "", startDate }
    };
  }


  // ====================================================== PRO WRESTLING SIM (.db SQLite natif)
  const isPWS = db => ["workers", "contracts", "promotions", "titles"].every(t => db.tables[t]) && db.tables.workers.columns.includes("wrestlingSkill");
  const decodePic = p => { try { return decodeURIComponent(String(p || "")); } catch { return String(p || ""); } };
  const pwsElig = w => (w.type === "Wrestler" || w.type === "Occasional Wrestler") && w.status !== "Retired" && String(w.style) !== "Non-Wrestler";

  function pwsPromotions(db) {
    const count = {};
    const wk = new Map(db.tables.workers.rows.map(w => [w.workerID, w]));
    db.tables.contracts.rows.forEach(c => { const w = wk.get(c.workerID); if (w && pwsElig(w) && !c.expired) count[c.promotionID] = (count[c.promotionID] || 0) + 1; });
    return db.tables.promotions.rows.map(p => ({ id: p.promotionID, name: String(p.fullName), abbr: String(p.shortName || ""), prestige: num(p.prestige), status: p.status, count: count[p.promotionID] || 0 }))
      .filter(p => p.count > 0).sort((a, b) => b.prestige - a.prestige);
  }

  const PWS_STYLE = { Traditional: "Technicien", "High Flyer": "High-flyer", Technical: "Technicien", Brawler: "Brawler", Entertainer: "Polyvalent", Powerhouse: "Powerhouse", "Mixed Martial Arts": "Brawler", "Lucha Libre": "High-flyer", Hardcore: "Brawler", "Strong Style": "Brawler", Striker: "Brawler" };
  const PWS_PUSH = { "Main Event": 78, "Upper Midcard": 64, Midcard: 52, "Lower Midcard": 42, "Enhancement Talent": 28 };
  const PWS_TRAITS = { selfish: "Égoïste", partyAnimal: "Fêtard", angry: "Colérique", narcissist: "Narcissique", anxious: "Anxieux", respectful: "Respectueux", sociable: "Sociable", prankster: "Farceur", outspoken: "Franc-parler", explosive: "Explosif", loner: "Solitaire", teacher: "Mentor", leader: "Leader", lifer: "Passionné", injuryProne: "Fragile", tagExpert: "Expert tag", greatSeller: "Grand vendeur", badSeller: "Mauvais vendeur", oldSchool: "Old school", quickLearner: "Apprend vite", slowDecliner: "Déclin lent", fastDecliner: "Déclin rapide", deathmatch: "Deathmatch", lovesHardcore: "Aime le hardcore", lovesComedy: "Aime la comédie" };

  function nthWeekday(year, month, nth, wd) { // wd 0=dim
    const first = new Date(Date.UTC(year, month - 1, 1));
    const delta = (wd - first.getUTCDay() + 7) % 7;
    const d = new Date(Date.UTC(year, month - 1, 1 + delta + (Math.max(1, nth) - 1) * 7));
    if (d.getUTCMonth() !== month - 1) d.setUTCDate(d.getUTCDate() - 7);
    return d;
  }

  /** cfg : { promoId, rosterSize, maxTotal, gender, name } */
  function buildPWS(db, cfg) {
    const Eng = getEngine();
    const T = db.tables;
    const gw = T.gameworld && T.gameworld.rows[0];
    const startDate = cfg.startDate || (gw && gw.currentDate ? String(gw.currentDate).slice(0, 10) : null) || (gw && gw.startDate ? String(gw.startDate).slice(0, 10) : null);
    const start = startDate ? new Date(startDate + "T00:00:00Z") : new Date();
    const refYear = start.getUTCFullYear();
    const promos = new Map(T.promotions.rows.map(p => [p.promotionID, p]));
    const me = promos.get(+cfg.promoId) || promos.get(cfg.promoId);
    if (!me) throw new Error("Promotion introuvable.");
    const myId = me.promotionID;
    const brandRows = (T.brands ? T.brands.rows : []).filter(b => b.promotionID === myId);
    const brandName = new Map(brandRows.map(b => [b.brandID, String(b.brandName)]));
    const wk = new Map(T.workers.rows.map(w => [w.workerID, w]));
    const contractsBy = new Map(); const elsewhere = new Map();
    const promoAbbr = new Map(T.promotions.rows.map(p => [p.promotionID, String(p.shortName || "").slice(0, 8)]));
    const myContractByWorker = new Map();
    T.contracts.rows.forEach(c => {
      if (yes(c.expired)) return;
      if (c.promotionID === myId) { myContractByWorker.set(c.workerID, c); contractsBy.set(c.contractID, c); }
      else if (!elsewhere.has(c.workerID)) elsewhere.set(c.workerID, promoAbbr.get(c.promotionID) || "");
    });
    const gOk = w => cfg.gender === "male" ? w.gender === "Male" : cfg.gender === "female" ? w.gender === "Female" : true;
    const c100 = v => clamp(Math.round(v), 1, 99);
    const n0 = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const pops = w => [w.northAmericaPop, w.southAmericaPop, w.asiaPop, w.oceaniaPop, w.africaPop, w.europePop].map(n0);
    const dayMs = 86400000;

    const make = w => {
      const ct = myContractByWorker.get(w.workerID);
      const ps = pops(w); const pmax = Math.max(...ps), pavg = ps.reduce((a, b) => a + b, 0) / ps.length;
      const b = w.birthDate ? new Date(w.birthDate) : null;
      const age = b && !isNaN(b) && b.getUTCFullYear() > 1900 ? clamp(refYear - b.getUTCFullYear(), 16, 80) : 28;
      const ent = n0(w.entertainment), star = n0(w.starPower), sex = n0(w.sexAppeal);
      const rec = {
        ringName: String((ct && ct.contractName) || w.name || "").trim(), realName: String(w.name || "").trim(),
        gimmick: ct && ct.gimmick ? String(ct.gimmick) : "", finisher: "Finisher", age,
        alignment: ct && ct.role === "Heel" ? "Heel" : "Face",
        style: PWS_STYLE[w.style] || "Polyvalent", role: "Wrestler",
        inRing: c100(n0(w.wrestlingSkill) * 0.9 + n0(w.safety) * 0.1), psychology: c100(n0(w.psychology) || n0(w.wrestlingSkill) * 0.85),
        charisma: c100(ent * 0.45 + star * 0.35 + sex * 0.2), mic: c100(ent * 0.8 + star * 0.2), stamina: c100(n0(w.stamina) || 65),
        popularity: c100(pmax * 0.6 + pavg * 0.4), morale: 80, gender: w.gender === "Female" ? "F" : "M"
      };
      rec.momentum = ct && PWS_PUSH[ct.push] ? PWS_PUSH[ct.push] : 50;
      rec.push = ct ? String(ct.push || "") : "";
      rec.brand = ct && brandName.has(ct.brand) ? brandName.get(ct.brand) : "";
      rec.traits = Object.keys(PWS_TRAITS).filter(k => yes(w[k])).map(k => PWS_TRAITS[k]).slice(0, 6);
      rec.askingPay = Eng ? Eng.contractAsk(rec, 26) : 250000;
      rec.pic = decodePic(w.picture);
      rec.fed = elsewhere.get(w.workerID) || (ct ? "" : "Libre");
      rec._uid = w.workerID; rec._ct = ct || null;
      return rec;
    };
    const all = T.workers.rows.filter(w => pwsElig(w) && gOk(w)).map(make).filter(r => r.ringName);
    if (!all.length) throw new Error("Aucun catcheur lisible dans cette base.");
    const ovr = r => (Eng ? Eng.ovr(r) : (r.inRing + r.charisma) / 2);
    const ranked = all.slice().sort((a, b) => ovr(b) - ovr(a));
    const members = ranked.filter(w => w._ct);
    const size = Math.max(4, cfg.rosterSize || 24);
    const roster = members.slice(0, size);
    const rosterIds = new Set(roster.map(w => w._uid));
    const nameOf = new Map(roster.map(w => [w._uid, w.ringName]));
    const strip = w => { const o = { ...w }; delete o._uid; delete o._ct; return o; };
    const startMs = +start;
    const starterRoster = roster.map(w => {
      const o = strip(w), ct = w._ct;
      const exp = ct.expiryDate ? new Date(ct.expiryDate) : null;
      const weeks = exp && !isNaN(exp) ? clamp(Math.round((+exp - startMs) / (7 * dayMs)), 4, 260) : 52;
      const ppa = String(ct.contractType).toUpperCase() === "PPA";
      const weekly = Math.round(n0(ct.wagePerMonth) * 100 / 4.33 / 100) * 100;
      o.contract = ppa ? { type: "ppa", pay: Math.max(5000, Math.round(n0(ct.wagePerAppearance) * 100)), weeksLeft: weeks } : { type: "exclusive", pay: Math.max(20000, weekly), weeksLeft: weeks };
      o.askingPay = Math.max(o.askingPay || 0, o.contract.pay);
      return o;
    });
    // Road agents : personnel avec un fort score d'agent
    const staffAgents = T.contracts.rows.filter(c => c.promotionID === myId && !yes(c.expired) && /Staff|Personality/.test(String(c.push)) && wk.get(c.workerID) && n0(wk.get(c.workerID).agent) >= 60)
      .map(c => ({ c, w: wk.get(c.workerID) })).sort((a, b) => n0(b.w.agent) - n0(a.w.agent)).slice(0, 3);
    staffAgents.forEach(({ c, w }) => {
      const r = { ringName: String(c.contractName || w.name), realName: String(w.name), gimmick: "", finisher: "", age: 50, alignment: "Face", style: "Polyvalent", role: "Road Agent", inRing: 40, psychology: c100(n0(w.agent)), charisma: 50, mic: 50, stamina: 40, popularity: 20, morale: 80, brand: "", pic: decodePic(w.picture), askingPay: 100000 };
      r.contract = { type: "exclusive", pay: Math.round(n0(c.wagePerMonth) * 100 / 4.33 / 100) * 100 || 100000, weeksLeft: 104 };
      starterRoster.push(r);
    });
    const freeAgents = ranked.filter(w => !rosterIds.has(w._uid)).slice(0, Math.max(0, (cfg.maxTotal || 300) - roster.length)).map(strip);

    // --- marques
    const brands = brandRows.map(b => ({ id: String(b.brandID), name: String(b.brandName), pic: decodePic(b.brandLogo), importance: String(b.importance || "") }));

    // --- titres
    const titles = T.titles.rows.filter(t => t.promotionID === myId && !yes(t.inactive) && !/battle royal|memorial|rumble|money in the bank|king of the ring/i.test(String(t.name)))
      .sort((a, b) => n0(b.prestige) - n0(a.prestige)).slice(0, 14).map(t => {
        const tag = String(t.type) === "Tag";
        const hs = [t.currentChampion, tag ? t.currentChampion2 : null].map(id => nameOf.get(Number(id))).filter(Boolean);
        return { name: String(t.name).trim(), prestige: clamp(Math.round(n0(t.prestige) || 50), 10, 100), holderName: hs[0] || "", holder2Name: hs[1] || "", pic: decodePic(t.titleImage), tag, brand: brandName.get(Number(t.brand)) || "" };
      });

    // --- shows (events)
    const evRows = (T.events ? T.events.rows : []).filter(e => e.promotionID === myId && !yes(e.inactive));
    const wdKeys = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const fsz = clamp(n0(me.prestige), 5, 98);
    const IMP = { Unimportant: 0.4, Normal: 1, High: 1.25, Huge: 1.6 };
    const recurring = [];
    evRows.forEach(e => {
      const wd = wdKeys.findIndex(k => yes(e[k])); const wdi = wd < 0 ? 0 : wd;
      const imp = IMP[e.importance] || 1;
      const base = { name: String(e.eventName).trim(), pic: decodePic(e.logo), brand: brandName.get(Number(e.brand)) || "", importance: String(e.importance || ""), minutes: n0(e.eventLength) };
      const rt = String(e.recurrenceType);
      if (rt === "Weekly") {
        let d = new Date(start); while (d.getUTCDay() !== wdi) d = new Date(+d + dayMs);
        recurring.push({ ...base, type: "TV", intervalDays: 7, nextDate: d.toISOString().slice(0, 10), venue: imp < 1 ? "Studio" : "Grande arène", capacity: Math.round((1000 + fsz * 140) * imp), ticketPrice: Math.round((20 + fsz * 0.5) * Math.min(1, imp)) });
      } else if (rt === "Annual" || rt === "Monthly") {
        const m = clamp(num(e.recurrenceMonth) || 1, 1, 12), wkn = clamp(num(e.recurrenceWeek) || 1, 1, 5);
        if (rt === "Monthly") {
          let d = nthWeekday(start.getUTCFullYear(), start.getUTCMonth() + 1, wkn, wdi); if (+d < +start) d = nthWeekday(start.getUTCFullYear() + (start.getUTCMonth() === 11 ? 1 : 0), ((start.getUTCMonth() + 1) % 12) + 1, wkn, wdi);
          recurring.push({ ...base, type: "PPV", intervalDays: 28, nextDate: d.toISOString().slice(0, 10), venue: "Arène", capacity: Math.round((1000 + fsz * 140) * 1.2), ticketPrice: Math.round(25 + fsz) });
          return;
        }
        let y = start.getUTCFullYear(); let d = nthWeekday(y, m, wkn, wdi); if (+d < +start) d = nthWeekday(y + 1, m, wkn, wdi);
        recurring.push({ ...base, type: "PPV", intervalDays: 364, nextDate: d.toISOString().slice(0, 10), venue: "Méga-arène", capacity: Math.round((1000 + fsz * 140) * 1.4 * (imp >= 1.5 ? 1.2 : 1)), ticketPrice: Math.round(25 + fsz * 1.1 + (imp - 1) * 40) });
      }
    });

    // --- diffuseurs (networkDeals)
    const nets = new Map((T.networks ? T.networks.rows : []).map(n => [n.networkID, n]));
    const broadcasters = [{ id: "yt", name: "PWS Network / YouTube", minRep: 0, weeklyPay: 200000, reach: 1.0 }];
    const deals = (T.networkDeals ? T.networkDeals.rows : []).filter(d => d.promotionID === myId && yes(d.status));
    const seen = new Set(); let broadcasterId = "yt", bestIncome = -1;
    const mainEv = evRows.filter(e => String(e.recurrenceType) === "Weekly").sort((a, b) => (IMP[b.importance] || 1) - (IMP[a.importance] || 1) || n0(b.eventLength) - n0(a.eventLength))[0];
    deals.forEach(d => {
      const n = nets.get(d.networkID); if (!n || seen.has(d.networkID)) return; seen.add(d.networkID);
      const sz = n0(n.size) || 1;
      const income = Math.max(n0(d.incomePerShow), sz * 40000) * 100;
      const bc = { id: "pws_n" + n.networkID, name: String(n.name), minRep: clamp(Math.round((sz - 1) * 18), 0, Math.max(0, n0(me.prestige) - 5)), weeklyPay: Math.round(income / 10000) * 10000, reach: +(0.9 + sz * 0.3).toFixed(2), pic: decodePic(n.logo) };
      broadcasters.push(bc);
      if (mainEv && d.eventID === mainEv.eventID && income > bestIncome) { bestIncome = income; broadcasterId = bc.id; }
    });

    // --- rivalités (relations négatives), relations, équipes, clans
    const rels = (T.relationships ? T.relationships.rows : []).filter(r => nameOf.has(r.worker1) && nameOf.has(r.worker2) && r.worker1 !== r.worker2);
    const relations = rels.filter(r => Math.abs(n0(r.relationship)) >= 40 || yes(r.isMarried) || yes(r.isRelative) || yes(r.isMentor)).slice(0, 400)
      .map(r => ({ a: nameOf.get(r.worker1), b: nameOf.get(r.worker2), v: Math.round(n0(r.relationship)), tag: yes(r.isMarried) ? "Mariés" : yes(r.isRelative) ? "Famille" : yes(r.isMentor) ? "Mentor" : yes(r.isInRelationship) ? "Couple" : "" }));
    const rivalries = rels.filter(r => n0(r.relationship) <= -60).sort((a, b) => n0(a.relationship) - n0(b.relationship)).slice(0, 6)
      .map(r => ({ w1Name: nameOf.get(r.worker1), w2Name: nameOf.get(r.worker2), heat: clamp(Math.round(45 - n0(r.relationship) * 0.4), 30, 85), titleName: "" }));
    const teams = [];
    const promoTag = new Map((T.promotiontagteams ? T.promotiontagteams.rows : []).filter(t => t.promotionID === myId).map(t => [t.tagID, String(t.tagName)]));
    (T.tagteams ? T.tagteams.rows : []).forEach(t => {
      if (!nameOf.has(t.worker1) || !nameOf.has(t.worker2)) return;
      teams.push({ name: promoTag.get(t.tagID) || String(t.defaultName || `${nameOf.get(t.worker1)} & ${nameOf.get(t.worker2)}`), members: [nameOf.get(t.worker1), nameOf.get(t.worker2)], type: "Tag", exp: Math.round(n0(t.tagExperience)) });
    });
    const stableMembers = new Map();
    (T.stableworkers ? T.stableworkers.rows : []).forEach(sw => { const c = contractsBy.get(sw.contractID); if (!c) return; const nm = nameOf.get(c.workerID); if (nm) (stableMembers.get(sw.stableID) || stableMembers.set(sw.stableID, []).get(sw.stableID)).push(nm); });
    (T.stables ? T.stables.rows : []).filter(s => s.promotionID === myId).forEach(s => {
      const m = stableMembers.get(s.stableID) || [];
      if (m.length >= 2) teams.push({ name: String(s.stableName), members: m, type: "Stable" });
    });

    const rivals = [...promos.values()].filter(p => p.promotionID !== myId && p.status === "Active").sort((a, b) => n0(b.prestige) - n0(a.prestige)).slice(0, 8)
      .map(p => ({ id: "pws_" + p.promotionID, name: String(p.fullName), abbr: String(p.shortName || p.fullName).slice(0, 5).toUpperCase(), reputation: clamp(Math.round(n0(p.prestige)), 5, 98), style: String(p.style || "Mixte"), pic: decodePic(p.logo) }));
    const payroll = starterRoster.reduce((a, w) => a + (w.contract ? w.contract.pay : 0), 0);
    const promotion = { name: String(me.fullName), abbr: String(me.shortName || "").slice(0, 6).toUpperCase(), reputation: clamp(Math.round(n0(me.prestige)), 5, 98), balance: Math.max(n0(me.money) * 100, payroll * 20), broadcasterId, pic: decodePic(me.logo), brands };
    const sponsorPool = ["Volt Energy", "IronGrip Gear", "Nova Télécom", "Arena Burger", "Titan Fitness", "Pixel Games", "Aurora Hôtels", "Crimson Auto", "Apex Motors", "Blue Harbor Bank", "Redline Cola", "Summit Outdoor", "Neon Sneakers", "Pioneer Airlines", "Delta Pizza", "Granite Insurance", "Orbit Mobile", "Falcon Beer", "Lion Gym", "Zenith Watches"];
    return {
      db: {
        meta: { name: cfg.name || `PWS — ${me.fullName}`, author: "Import PWS", description: String((gw && gw.worldName) || "Pro Wrestling Sim") },
        startDate, promotion, recurringShows: recurring, broadcasters, sponsorPool, relations,
        rivalPromotions: rivals, starterRoster, freeAgents, starterTitles: titles, starterRivalries: rivalries, starterTeams: teams
      },
      report: { workers: all.length, roster: starterRoster.length, freeAgents: freeAgents.length, rivals: rivals.length, titles: titles.length, shows: recurring.length, broadcasters: broadcasters.length - 1, rivalries: rivalries.length, teams: teams.length, brands: brands.length, relations: relations.length, warnings: [], fed: String(me.fullName), startDate }
    };
  }

  /** Résumé du schéma (noms de tables/colonnes seulement, sans données) pour diagnostic. */
  function schemaSummary(db) {
    return Object.entries(db.tables).map(([n, t]) => `${n} (${t.rows.length} lignes): ${t.columns.join(", ")}`).join("\n");
  }

  const api = { isPWS, pwsPromotions, buildPWS, isTEW, tewFeds, tewStartDate, buildTEW, sniff, readDatabase, guessTables, detectWorkerMapping, convertWorkers, convertCompanies, convertTitles, buildDatabase, schemaSummary, tablesFromJSON, tablesFromCSV, norm };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PWSImporter = api;
})(typeof window !== "undefined" ? window : globalThis);
