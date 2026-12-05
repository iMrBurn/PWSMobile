// Copie les fichiers statiques du jeu dans ./www (utilisé par Capacitor et GitHub Pages).
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const out = path.join(root, "www");
const FILES = ["index.html", "styles.css", "app.js", "engine.js", "extras.js", "importer.js", "importer-ui.js", "images.js", "life.js", "league.js", "database.js", "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(root, f), path.join(out, f));
fs.cpSync(path.join(root, "vendor"), path.join(out, "vendor"), { recursive: true });
console.log(`www/ prêt (${FILES.length} fichiers)`);
