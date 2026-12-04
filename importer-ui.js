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
    const g = PWSImporter.guessTables(db);
    IMP.db = db; IMP.file = file;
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
      <h3>Tables détectées</h3>
      <p class="muted">${tnames.length} table(s) · format ${db.source}</p>
      <label>Talents<select id="impWorkerTable">${opt(tnames, cfg.workerTable)}</select></label>
      <label>Fédérations<select id="impCompanyTable">${opt(tnames, cfg.companyTable, "— aucune —")}</select></label>
      <label>Titres<select id="impTitleTable">${opt(tnames, cfg.titleTable, "— aucun —")}</select></label>
      <label>Contrats<select id="impContractTable">${opt(tnames, cfg.contractTable, "— aucun —")}</select></label>
      ${companyOptions}
    </div>
    <div class="rp-card" style="margin-top:12px">
      <h3>Colonnes</h3>
      ${single("ringName", "Nom de ring")}${single("realName", "Nom réel")}${single("age", "Âge")}${single("birth", "Date de naissance")}
      ${single("alignment", "Face / Heel")}${single("style", "Style")}${single("finisher", "Finisher")}${single("status", "Statut (retraités ignorés)")}${single("id", "Identifiant")}
      ${multi("inRing", "Compétences in-ring (moyenne des 3 meilleures)")}${multi("psychology", "Psychologie")}${multi("charisma", "Charisme")}${multi("mic", "Micro")}${multi("stamina", "Endurance")}${multi("popularity", "Popularité (meilleure valeur)")}
      <div class="two-col"><label>Taille du roster<input id="impRoster" type="number" min="4" max="40" value="${cfg.rosterSize}"></label><label>Agents libres max<input id="impMax" type="number" min="20" max="600" value="${cfg.maxTotal}"></label></div>
    </div>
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
