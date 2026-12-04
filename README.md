# PWS Mobile — Prototype iPhone (PWA)

## Fonctionnalités incluses
- Tableau de bord
- Création, recherche et suppression de catcheurs
- Attributs de base et overall
- Création et suppression de shows
- Profil de fédération et trésorerie
- Moteur de match v8 (`engine.js`) : notes en étoiles, chaleur du public, endurance, accrocs, moments magiques, déroulé texte, blessures
- Rivalités par stades (naissante → blow-off) avec décroissance si non bookées
- Progression hebdomadaire des catcheurs (âge, entraînement)
- Export et import de sauvegarde JSON
- Interface mobile et cache hors ligne via service worker

## Important
Ce prototype doit être hébergé sur une adresse HTTPS pour que le service worker et l'installation PWA fonctionnent. Ouvrir simplement `index.html` depuis l'application Fichiers ne suffit pas pour activer le mode hors ligne/PWA.
Les données sont stockées dans le navigateur de l'appareil. Effacer les données du site peut supprimer la sauvegarde : exporter régulièrement un JSON.
Tests du moteur : `node tests/engine.test.js`.
