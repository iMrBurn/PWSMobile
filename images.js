/* PWS Mobile — packs graphiques : photos des catcheurs (zip ou images), stockées dans IndexedDB */
const PICS = new Map();
const picKey = s => String(s || "").split(/[\\/]/).pop().toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]/g, "");
function lookupPic(w) {
  if (!PICS.size) return "";
  return PICS.get(picKey(w.pic)) || PICS.get(picKey(w.ringName)) || PICS.get(picKey(w.realName)) || PICS.get(picKey(w.name)) || "";
}

const idbReq = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
function openPicsDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("pwsmobile_pics", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pics");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function loadPics() {
  try {
    const db = await openPicsDB();
    const st = db.transaction("pics").objectStore("pics");
    const [keys, vals] = await Promise.all([idbReq(st.getAllKeys()), idbReq(st.getAll())]);
    keys.forEach((k, i) => PICS.set(k, vals[i]));
    db.close();
  } catch { /* stockage indisponible : pas de photos */ }
  if (PICS.size && typeof render === "function") render();
}
async function savePicBatch(entries) {
  const db = await openPicsDB();
  const tx = db.transaction("pics", "readwrite");
  const st = tx.objectStore("pics");
  entries.forEach(([k, v]) => st.put(v, k));
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  db.close();
}
async function clearPics() {
  const db = await openPicsDB();
  const tx = db.transaction("pics", "readwrite");
  tx.objectStore("pics").clear();
  await new Promise(res => (tx.oncomplete = res));
  db.close();
  PICS.clear();
  if (typeof render === "function") render();
}

const IMG_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp" };
async function toThumb(blob) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const ratio = bmp.width / bmp.height;
  if (ratio < 0.75 || ratio > 1.33) { // logos, ceintures : on garde tout le visuel
    ctx.fillStyle = "#131826"; ctx.fillRect(0, 0, 128, 128);
    const k = Math.min(128 / bmp.width, 128 / bmp.height);
    ctx.drawImage(bmp, (128 - bmp.width * k) / 2, (128 - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  } else {
    const s = Math.min(bmp.width, bmp.height);
    ctx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) * 0.12, s, s, 0, 0, 128, 128);
  }
  bmp.close && bmp.close();
  return c.toDataURL("image/jpeg", 0.7);
}

function loadJSZip() {
  if (window.JSZip) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = "vendor/jszip.min.js"; s.onload = res; s.onerror = () => rej(new Error("JSZip introuvable")); document.head.appendChild(s); });
}

/** Importe des fichiers .zip et/ou des images. onProgress(texte). Retourne le nombre d'images ajoutées. */
async function importPicFiles(files, onProgress) {
  let added = 0, seen = 0, batch = [];
  const flush = async () => { if (batch.length) { await savePicBatch(batch); batch = []; } };
  const addBlob = async (name, blob) => {
    seen++;
    if (blob.size < 200 || blob.size > 4e6) return;
    try { const k = picKey(name); if (!k) return; const url = await toThumb(blob); PICS.set(k, url); batch.push([k, url]); added++; } catch { /* image illisible */ }
    if (batch.length >= 100) await flush();
    if (seen % 20 === 0) { onProgress(`${added} images traitées…`); await new Promise(r => setTimeout(r)); }
  };
  for (const f of files) {
    const ext = f.name.split(".").pop().toLowerCase();
    if (ext === "zip") {
      await loadJSZip();
      const zip = await JSZip.loadAsync(f);
      const entries = Object.values(zip.files).filter(e => !e.dir && IMG_TYPES[e.name.split(".").pop().toLowerCase()] && !/__MACOSX|\/\./.test(e.name));
      for (const e of entries) {
        const data = await e.async("arraybuffer");
        await addBlob(e.name, new Blob([data], { type: IMG_TYPES[e.name.split(".").pop().toLowerCase()] }));
      }
    } else if (IMG_TYPES[ext] || f.type.startsWith("image/")) {
      await addBlob(f.name, f);
    }
  }
  await flush();
  return added;
}

function bindPicsUI() {
  const inp = document.getElementById("picFiles");
  const clr = document.getElementById("picClear");
  const setStatus = t => { const el = document.getElementById("picStatus"); if (el) el.textContent = t; };
  setStatus(PICS.size ? `${PICS.size} image(s) enregistrée(s).` : "Aucune image enregistrée.");
  if (inp) inp.onchange = async e => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    try {
      const n = await importPicFiles(files, setStatus);
      if (typeof render === "function") render();
      setStatus(`${n} image(s) ajoutée(s) · ${PICS.size} au total.`);
    } catch (err) {
      setStatus("Erreur : " + (err.message || err));
    }
  };
  if (clr) clr.onclick = () => { if (confirm("Supprimer toutes les images enregistrées ?")) clearPics(); };
}

if (typeof indexedDB !== "undefined") loadPics();
