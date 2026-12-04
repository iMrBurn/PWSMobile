/* PWS Mobile — interface d'import de bases PWS (.db) / TEW (.mdb) / JSON / CSV */
const IMP = { db: null, cfg: null, file: null };
let _libsPromise = null;

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Impossible de charger " + src + " (hors ligne ?)"));
    document.head.appendChild(s);
  });
}

function importerEnv() {
  return {
    initSqlJs: async () => {
      if (typeof initSqlJs === "undefined") await loadScriptOnce("vendor/sql-wasm.js");
      return initSqlJs({ locateFile: f => "vendor/" + f });
    },
    get MDBReader() { return window.MDBReader; },
    get Buffer() { return window.Buffer; }
  };
}

async function ensureMdbLib() {
  if (window.MDBReader) return;
  await loadScriptOnce("vendor/mdb-reader.bundle.js");
}

function ensureImportDialog() {
  let d = document.getElementById("importDialog");
  if (d) return d;
  d = document.createElement("dialog");
  d.id = "importDialog";
  d.className = "fullscreen-dialog";
  d.innerHTML = `
    <div class="rp-wrap">
      <div class="rp-top">
        <div><div class="eyebrow">IMPORT DE BASE</div><h2 id="impTitle">Importer</h2></div>
        <button class="close-btn" type="button" id="impClose" aria-label="Fermer">✕</button>
      </div>
      <div id="impBody" class="rp-stage"></div>
      <div class="rp-actions">
        <button class="secondary-btn" type="button" id="impSchema">Schéma</button>
        <button class="primary-btn" type="button" id="impGo">Importer</button>
      </div>
    </div>`;
  document.body.appendChild(d);
  document.getElementById("impClose").onclick = () => d.close();
  return d;
}

async function openImporter(file) {
  const d = ensureImportDialog();
  const body = document.getElementById("impBody");
  document.getElementById("impTitle").textContent = file.name;
  body.innerHTML = `<div class="rp-card"><p class="muted">Lecture du fichier…</p></div>`;
  document.getElementById("impGo").disabled = true;
  if (!d.open) d.showModal();
  try {
    const buffer = await file.arrayBuffer();
    if (PWSImporter.sniff(buffer) === "mdb") await ensureMdbLib();
    const isText = /\.(json|csv|txt)$/i.test(file.name);
    const db = await PWSImporter.readDatabase(isText ? { name: file.name, text: new TextDecoder().decode(buffer) } : { name: file.name, buffer }, importerEnv());
    if (!Object.keys(db.tables).length) throw new Error("Aucune table lisible dans ce fichier.");
    IMP.db = db; IMP.file = file;
    if (PWSImporter.isTEW(db)) {
      const feds = PWSImporter.tewFeds(db);
      IMP.tew = { feds, cfg: { fedId: feds[0] ? feds[0].id : "", rosterSize: 24, maxTotal: 5000, gender: "all", name: "TEW" } };
      return renderTEW();
    }
    if (PWSImporter.isPWS(db)) {
      const promos = PWSImporter.pwsPromotions(db);
      IMP.pws = { promos, cfg: { promoId: promos[0] ? promos[0].id : "", rosterSize: 200, maxTotal: 5000, gender: "all" } };
      IMP.tew = null;
      return renderPWS();
    }
    IMP.tew = null; IMP.pws = null;
    const g = PWSImporter.guessTables(db);
    IMP.cfg = {
      name: file.name.replace(/\.[^.]+$/, ""),
      workerTable: g.worker || Object.keys(db.tables)[0], companyTable: g.company || "", titleTable: g.title || "", contractTable: g.contract || "",
      companyId: "", rosterSize: 12, maxTotal: 300, refYear: new Date(state.currentDate || Date.now()).getFullYear(), startDate: state.currentDate
    };
    IMP.cfg.mapping = PWSImporter.detectWorkerMapping(db.tables[IMP.cfg.workerTable]?.columns || []);
    renderImporter();
  } catch (e) {
    body.innerHTML = `<div class="rp-card"><h3>Import impossible</h3><p class="muted">${escapeHTML(e.message || String(e))}</p></div>`;
  }
}

function renderImporter() {
  const { db, cfg } = IMP;
  document.getElementById("impSchema").style.display = "";
  const body = document.getElementById("impBody");
  const tnames = Object.keys(db.tables);
  const opt = (list, sel, none) => (none ? `<option value="">${none}</option>` : "") + list.map(n => `<option value="${escapeHTML(n)}" ${n === sel ? "selected" : ""}>${escapeHTML(n)}</option>`).join("");
  const wt = db.tables[cfg.workerTable];
  const cols = wt ? wt.columns : [];
  const single = (key, label) => `<label>${label}<select data-single="${key}">${opt(cols, cfg.mapping[key], "— aucune —")}</select></label>`;
  const multi = (key, label) => `<label>${label}<input data-multi="${key}" value="${escapeHTML((cfg.mapping[key] || []).join(", "))}" placeholder="colonne1, colonne2"></label>`;

  let companyOptions = "";
  const ct = cfg.companyTable && db.tables[cfg.companyTable];
  if (ct && cfg.contractTable) {
    const idc = ["uid", "id", "companyid", "companyuid"].map(x => ct.columns.find(c => PWSImporter.norm(c) === x)).find(Boolean);
    const nmc = ["name", "companyname", "promotionname", "fullname"].map(x => ct.columns.find(c => PWSImporter.norm(c) === x)).find(Boolean);
    if (idc && nmc) {
      companyOptions = `<label>Ta fédération (son roster sera repris)<select id="impCompany"><option value="">— meilleurs talents —</option>${ct.rows.slice(0, 400).map(r => `<option value="${escapeHTML(String(r[idc]))}" ${String(r[idc]) === String(cfg.companyId) ? "selected" : ""}>${escapeHTML(String(r[nmc]))}</option>`).join("")}</select></label>`;
    }
  }

  let preview = "", warn = "";
  try {
    const res = PWSImporter.buildDatabase(db, cfg);
    IMP.result = res;
    const rows = res.db.starterRoster.slice(0, 5).concat(res.db.freeAgents.slice(0, 3));
    preview = `<table class="imp-table"><tr><th>Nom</th><th>Style</th><th>Âge</th><th>IR</th><th>Pop</th></tr>${rows.map(w => `<tr><td>${escapeHTML(w.ringName)}</td><td>${escapeHTML(w.style)}</td><td>${w.age}</td><td>${w.inRing}</td><td>${w.popularity}</td></tr>`).join("")}</table>
      <p class="muted">${res.report.workers} talents lus → ${res.report.roster} dans ton roster, ${res.report.freeAgents} agents libres, ${res.report.rivals} fédérations rivales, ${res.report.titles} titre(s).</p>`;
    warn = res.report.warnings.map(w => `<p class="insight insight-warn">⚠️ ${escapeHTML(w)}</p>`).join("");
    document.getElementById("impGo").disabled = false;
  } catch (e) {
    IMP.result = null;
    preview = `<p class="insight insight-warn">⚠️ ${escapeHTML(e.message)}</p>`;
    document.getElementById("impGo").disabled = true;
  }

  body.innerHTML = `
    <div class="rp-card">
      <h3>${IMP.result ? "✅ Base reconnue" : "⚠️ À vérifier"}</h3>
      <p class="muted">${IMP.result ? `${IMP.result.report.workers} talents trouvés. Choisis ta fédération ci-dessous (facultatif) puis appuie sur « Importer ».` : "Je n'ai pas tout reconnu. Ouvre « Réglages avancés » ou appuie sur « Schéma » et envoie-moi le texte copié."}</p>
      <label>Talents<select id="impWorkerTable">${opt(tnames, cfg.workerTable)}</select></label>
      <label>Fédérations<select id="impCompanyTable">${opt(tnames, cfg.companyTable, "— aucune —")}</select></label>
      <label>Titres<select id="impTitleTable">${opt(tnames, cfg.titleTable, "— aucun —")}</select></label>
      <label>Contrats<select id="impContractTable">${opt(tnames, cfg.contractTable, "— aucun —")}</select></label>
      ${companyOptions}
    </div>
    <details class="rp-card" style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">Réglages avancés (colonnes)</summary>
      ${single("ringName", "Nom de ring")}${single("realName", "Nom réel")}${single("age", "Âge")}${single("birth", "Date de naissance")}
      ${single("alignment", "Face / Heel")}${single("style", "Style")}${single("finisher", "Finisher")}${single("status", "Statut (retraités ignorés)")}${single("id", "Identifiant")}
      ${multi("inRing", "Compétences in-ring (moyenne des 3 meilleures)")}${multi("psychology", "Psychologie")}${multi("charisma", "Charisme")}${multi("mic", "Micro")}${multi("stamina", "Endurance")}${multi("popularity", "Popularité (meilleure valeur)")}
      <div class="two-col"><label>Taille du roster<input id="impRoster" type="number" min="4" max="200" value="${cfg.rosterSize}"></label><label>Agents libres max<input id="impMax" type="number" min="20" max="600" value="${cfg.maxTotal}"></label></div>
    </details>
    <div class="rp-card" style="margin-top:12px"><h3>Aperçu</h3>${warn}${preview}<pre id="impSchemaBox" class="imp-schema hidden"></pre></div>`;

  const rerender = () => renderImporter();
  const bind = (id, key, reset) => { const el = document.getElementById(id); if (el) el.onchange = () => { cfg[key] = el.value; if (reset) reset(); rerender(); }; };
  bind("impWorkerTable", "workerTable", () => { cfg.mapping = PWSImporter.detectWorkerMapping(db.tables[cfg.workerTable].columns); });
  bind("impCompanyTable", "companyTable"); bind("impTitleTable", "titleTable"); bind("impContractTable", "contractTable");
  const comp = document.getElementById("impCompany"); if (comp) comp.onchange = () => { cfg.companyId = comp.value; rerender(); };
  body.querySelectorAll("[data-single]").forEach(el => (el.onchange = () => { cfg.mapping[el.dataset.single] = el.value; rerender(); }));
  body.querySelectorAll("[data-multi]").forEach(el => (el.onchange = () => {
    cfg.mapping[el.dataset.multi] = el.value.split(",").map(x => x.trim()).filter(x => cols.includes(x));
    rerender();
  }));
  document.getElementById("impRoster").onchange = e => { cfg.rosterSize = +e.target.value || 12; rerender(); };
  document.getElementById("impMax").onchange = e => { cfg.maxTotal = +e.target.value || 300; rerender(); };

  document.getElementById("impSchema").onclick = () => {
    const box = document.getElementById("impSchemaBox");
    box.textContent = PWSImporter.schemaSummary(db);
    box.classList.toggle("hidden");
    if (navigator.clipboard) navigator.clipboard.writeText(box.textContent).catch(() => {});
  };
  document.getElementById("impGo").onclick = () => {
    if (!IMP.result) return;
    if (!confirm(`Charger « ${cfg.name} » ? Cela remplacera le monde actuel (ta sauvegarde actuelle sera perdue : pense à l'exporter).`)) return;
    document.getElementById("importDialog").close();
    applyImportedDatabase(IMP.result.db, cfg.name);
  };
}

// Mode simplifié pour une base TEW IX : 1 choix (ta fédération) puis Importer.
function renderPWS() {
  const { db } = IMP, { promos, cfg } = IMP.pws;
  const body = document.getElementById("impBody");
  let res = null, err = "";
  try { res = PWSImporter.buildPWS(db, cfg); } catch (e) { err = e.message; }
  IMP.result = res;
  document.getElementById("impGo").disabled = !res;
  document.getElementById("impSchema").style.display = "none";
  const gw = db.tables.gameworld && db.tables.gameworld.rows[0];
  const rows = res ? res.db.starterRoster.slice(0, 8) : [];
  body.innerHTML = `
    <div class="rp-card">
      <h3>✅ Base Pro Wrestling Sim reconnue</h3>
      <p class="muted">${escapeHTML(String((gw && gw.worldName) || "Monde PWS"))}${res && res.report.startDate ? " · départ " + res.report.startDate : ""}</p>
      <label>Ta fédération
        <select id="pwsPromo">${promos.map(p => `<option value="${p.id}" ${String(p.id) === String(cfg.promoId) ? "selected" : ""}>${escapeHTML(p.name)} (${p.count} talents)</option>`).join("")}</select>
      </label>
      <label>Catcheurs
        <select id="pwsGender"><option value="all">Hommes et femmes</option><option value="male" ${cfg.gender === "male" ? "selected" : ""}>Hommes</option><option value="female" ${cfg.gender === "female" ? "selected" : ""}>Femmes</option></select>
      </label>
      <label>Autres catcheurs du monde
        <select id="pwsMax"><option value="5000" ${cfg.maxTotal === 5000 ? "selected" : ""}>Tout le monde (${res ? res.report.workers : ""} talents)</option><option value="1000" ${cfg.maxTotal === 1000 ? "selected" : ""}>1000 meilleurs</option><option value="300" ${cfg.maxTotal === 300 ? "selected" : ""}>300 meilleurs</option></select>
      </label>
      <label>Taille du roster
        <select id="pwsRoster">${[24, 40, 60, 100, 200].map(n => `<option value="${n}" ${n === cfg.rosterSize ? "selected" : ""}>${n} talents max</option>`).join("")}</select>
      </label>
    </div>
    <div class="rp-card" style="margin-top:12px"><h3>Aperçu</h3>
      ${err ? `<p class="insight insight-warn">⚠️ ${escapeHTML(err)}</p>` : ""}
      ${res ? `<table class="imp-table"><tr><th>Nom</th><th>Marque</th><th>Âge</th><th>IR</th><th>Pop</th></tr>${rows.map(w => `<tr><td>${escapeHTML(w.ringName)}</td><td>${escapeHTML(w.brand || "—")}</td><td>${w.age}</td><td>${w.inRing}</td><td>${w.popularity}</td></tr>`).join("")}</table>
      <p class="muted">${res.report.roster} dans ton roster · ${res.report.freeAgents} agents libres · ${res.report.brands} marques · ${res.report.titles} titres · ${res.report.shows} shows (weeklies + PPV) · ${res.report.broadcasters} diffuseurs · ${res.report.teams} équipes/clans · ${res.report.relations} relations.</p>` : ""}
    </div>`;
  document.getElementById("pwsPromo").onchange = e => { cfg.promoId = +e.target.value; renderPWS(); };
  document.getElementById("pwsGender").onchange = e => { cfg.gender = e.target.value; renderPWS(); };
  document.getElementById("pwsMax").onchange = e => { cfg.maxTotal = +e.target.value; renderPWS(); };
  document.getElementById("pwsRoster").onchange = e => { cfg.rosterSize = +e.target.value; renderPWS(); };
  document.getElementById("impGo").onclick = () => {
    if (!IMP.result) return;
    const p = promos.find(x => String(x.id) === String(cfg.promoId));
    if (!confirm(`Charger la base PWS avec ${p ? p.name : "cette fédération"} ? Cela remplacera le monde actuel (exporte ta sauvegarde avant si besoin).`)) return;
    document.getElementById("importDialog").close();
    applyImportedDatabase(IMP.result.db, `PWS — ${p ? p.name : ""}`);
  };
}

function renderTEW() {
  const { db } = IMP, { feds, cfg } = IMP.tew;
  const body = document.getElementById("impBody");
  const start = PWSImporter.tewStartDate(db);
  let res = null, err = "";
  try { res = PWSImporter.buildTEW(db, cfg); } catch (e) { err = e.message; }
  IMP.result = res;
  document.getElementById("impGo").disabled = !res;
  document.getElementById("impSchema").style.display = "none";
  const rows = res ? res.db.starterRoster.slice(0, 8) : [];
  body.innerHTML = `
    <div class="rp-card">
      <h3>✅ Base TEW reconnue</h3>
      <p class="muted">${escapeHTML(String((db.tables.tblInfo?.rows[0]?.Title) || "Base TEW"))}${start ? " · départ " + start : ""}</p>
      <label>Ta fédération
        <select id="tewFed">${feds.map(f => `<option value="${f.id}" ${String(f.id) === String(cfg.fedId) ? "selected" : ""}>${escapeHTML(f.name)} (${f.count} talents)</option>`).join("")}</select>
      </label>
      <label>Catcheurs
        <select id="tewGender"><option value="all">Hommes et femmes</option><option value="male" ${cfg.gender === "male" ? "selected" : ""}>Hommes</option><option value="female" ${cfg.gender === "female" ? "selected" : ""}>Femmes</option></select>
      </label>
      <label>Autres catcheurs de la base
        <select id="tewMax"><option value="5000" ${cfg.maxTotal === 5000 ? "selected" : ""}>Tout le monde (${res ? res.report.workers : ""} talents)</option><option value="1000" ${cfg.maxTotal === 1000 ? "selected" : ""}>1000 meilleurs</option><option value="300" ${cfg.maxTotal === 300 ? "selected" : ""}>300 meilleurs</option></select>
      </label>
      <label>Taille du roster
        <select id="tewRoster">${[16, 24, 32, 40, 60, 100, 200].map(n => `<option value="${n}" ${n === cfg.rosterSize ? "selected" : ""}>${n} talents</option>`).join("")}</select>
      </label>
    </div>
    <div class="rp-card" style="margin-top:12px"><h3>Aperçu</h3>
      ${err ? `<p class="insight insight-warn">⚠️ ${escapeHTML(err)}</p>` : ""}
      ${res ? `<table class="imp-table"><tr><th>Nom</th><th>Style</th><th>Âge</th><th>IR</th><th>Pop</th></tr>${rows.map(w => `<tr><td>${escapeHTML(w.ringName)}</td><td>${escapeHTML(w.style)}</td><td>${w.age}</td><td>${w.inRing}</td><td>${w.popularity}</td></tr>`).join("")}</table>
      <p class="muted">${res.report.roster} dans ton roster · ${res.report.freeAgents} agents libres · ${res.report.rivals} fédérations rivales · ${res.report.titles} titres · ${res.report.shows || 0} shows (weeklies + PPV) · ${res.report.broadcasters || 0} diffuseurs · ${res.report.rivalries || 0} rivalités · ${res.report.teams || 0} équipes/clans.${start ? " La date du jeu passera à " + start + "." : ""}</p>` : ""}
    </div>`;
  document.getElementById("tewFed").onchange = e => { cfg.fedId = e.target.value; renderTEW(); };
  document.getElementById("tewGender").onchange = e => { cfg.gender = e.target.value; renderTEW(); };
  document.getElementById("tewMax").onchange = e => { cfg.maxTotal = +e.target.value; renderTEW(); };
  document.getElementById("tewRoster").onchange = e => { cfg.rosterSize = +e.target.value; renderTEW(); };
  document.getElementById("impGo").onclick = () => {
    if (!IMP.result) return;
    const f = feds.find(x => String(x.id) === String(cfg.fedId));
    if (!confirm(`Charger la base TEW avec ${f ? f.name : "cette fédération"} ? Cela remplacera le monde actuel (exporte ta sauvegarde avant si besoin).`)) return;
    document.getElementById("importDialog").close();
    applyImportedDatabase(IMP.result.db, `TEW — ${f ? f.name : ""}`);
  };
}
