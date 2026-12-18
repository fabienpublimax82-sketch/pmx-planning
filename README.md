# pmx-planning · Planning de pose Publimax

Le Google Sheet « Planning Publimax » (onglet de l'année) dans une appli propre : **une seule vue**, la grille
(lignes du tableur x jours, absents en bas), sur **Semaine · 15 jours · 3 semaines · Mois**.
Deux modes choisis par le code : **lecture seule** (tout le monde, clic = fiche chantier avec étapes de prod
et liens Suivi de prod / Atelier) et **édition** (Cyril : ajouter, modifier, déplacer, dupliquer, supprimer).
Les 4 étapes de prod ne se modifient pas ici (elles viennent de l'appli « Suivi production »).

**État : démo.** `js/config.js` → `API` vide = faux serveur `js/simu.js` : code 1234 = lecture seule,
5678 = édition (modifications gardées dans le navigateur, menu > Remettre la démo à zéro).
Noms des poseurs et des lignes = ceux du tableur ; clients, villes, n° de dossier et personnel = fictifs.

## Branchement (plus tard)
1. Nouveau projet Apps Script (compte qui a au moins la lecture du planning), coller `apps-script/Code.gs`.
2. Propriétés du script : `CODE` (lecture seule), `CODE_EDITION` (Cyril), `CLASSEUR_ID` (identifiant du planning).
3. Déployer > Application Web, exécuter en tant que : moi, accès : tout le monde. Copier l'adresse `/exec`
   dans `js/config.js` (API).

Le script ne fait que **lire** (valeurs, couleurs de fond, couleur du texte, onglet caché `_SUIVI_PRODUCTION`).
Aucune écriture pour l'instant (doPost refusé) : même avec le code édition, la vraie version ne pourra pas
enregistrer tant que la phase 2 n'est pas branchée. Phase 2 (écriture) seulement après accord
du propriétaire du tableur, pour ne pas marcher sur le script « Suivi production » qui remplit les pastilles.

## Ce que le script comprend du tableur
- 1 colonne = 1 jour (ligne 3 = date) ; la colonne du dimanche qui répète les noms est sautée.
- Lignes classées d'après la colonne A : poseurs (+ ligne nacelle dessous), à prévoir, sous-traitants (fond jaune),
  hors pose, véhicules (Apostrophe), personnel (fond bleu clair = absences). L'ordre peut changer d'une année à l'autre.
- Fond = type (vert enseigne + num, bleu enseigne, rose numérique, gris pose seule, blanc non classé), texte rouge = lancé.
- `(c)`, `(e)`… = commercial ; `6h-` = heure ; `●●○○` = étapes (détail qui/quand pris dans `_SUIVI_PRODUCTION`).
- Testé hors ligne sur l'export du 18/12/2026 : 1 369 chantiers 2026, environ 24 % sans initiale de commercial (texte libre).
