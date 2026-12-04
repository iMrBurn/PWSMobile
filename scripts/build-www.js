// Copie les fichiers statiques du jeu dans ./www (utilisé par Capacitor et GitHub Pages).
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const out = path.join(root, "www");
const FILES = ["index.html", "styles.css", "app.js", "engine.js", "extras.js", "database.js", "sw.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of FILES) fs.copyFileSync(path.join(root, f), path.join(out, f));
console.log(`www/ prêt (${FILES.length} fichiers)`);
