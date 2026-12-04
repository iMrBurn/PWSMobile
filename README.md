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

## Nouveautés v9
- **Booking intelligent** : Auto-Book (rivalités, titres, tag teams, main event), analyse du booker (alertes + notes estimées par segment)
- **Idées de storylines** (Univers → Idées) : rivalités, défis de titre, trahisons, virages, blow-offs
- **Rapport de show animé** segment par segment, avec bilan final
- **Gestion** : sponsors, renégociation de contrats, offres de rivales, agents libres générés, actualités
- Tutoriel, 4 thèmes, config Capacitor (Android/iOS)

## Nouveautés v10 — import de bases et fonctions « façon PC »
- **Import universel** (Gestion → Importer une base) : Pro Wrestling Sim `.db` (SQLite), TEW `.mdb` (Access, via « Create MDB File » de TEW), JSON, CSV. Détection automatique des tables/colonnes, mapping modifiable, aperçu, bouton « Schéma » pour diagnostiquer une base inconnue.
- Conversion des compétences TEW (Brawling, Mat Work, Aerial, Micro, Charisme, Endurance, Popularité par région…) vers les stats du jeu, style déduit, âge calculé, roster repris depuis les contrats d'une fédération.
- **Demandes des talents** (match contre X, battre X, push, titre) → promesses ; **événements aléatoires** ; **angles à templates**.
- Limites : les images ne sont pas importées ; le lecteur `.mdb` n'a pas pu être testé sur un vrai fichier TEW ; les codes numériques TEW (style, alignement) ne sont pas traduits.

## Déploiement
- **Web (PWA)** : GitHub Pages via `.github/workflows/pages.yml` (à chaque push sur `main`).
- **Android** : `npm install && npm run cap:add:android`, ouvrir `android/` dans Android Studio — ou lancer le workflow « Android debug APK » (non testé) depuis l'onglet Actions.
- **iOS** : nécessite un Mac avec Xcode : `npm install && npm run cap:add:ios && npx cap open ios`.

## Important
Ce prototype doit être hébergé sur une adresse HTTPS pour que le service worker et l'installation PWA fonctionnent. Ouvrir simplement `index.html` depuis l'application Fichiers ne suffit pas pour activer le mode hors ligne/PWA.
Les données sont stockées dans le navigateur de l'appareil. Effacer les données du site peut supprimer la sauvegarde : exporter régulièrement un JSON.
Tests du moteur : `node tests/engine.test.js`.
