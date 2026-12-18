/* =====================================================================
   pmx-planning · Code.gs — script SÉPARÉ, LECTURE SEULE du planning de pose
   ---------------------------------------------------------------------
   Lit le classeur « Planning Publimax 2024 » (onglet de l'année + onglet caché
   _SUIVI_PRODUCTION) et renvoie le planning en JSON à l'appli pmx-planning.
   AUCUNE écriture dans le classeur : seulement getValues / getBackgrounds / getFontColors.

   Installation : voir README du dépôt (déployer en « Application Web »,
   exécuter en tant que : moi, accès : tout le monde), puis coller l'adresse /exec
   dans js/config.js (API).
   Propriétés du script à créer : CODE (lecture seule, tout le monde), CODE_EDITION (Cyril) et CLASSEUR_ID
   (identifiant du planning, la partie entre /d/ et /edit dans son adresse).
   ===================================================================== */

// Identifiant du classeur : propriété du script CLASSEUR_ID (pas écrit ici : dépôt public).
var SEL = 'pmx-planning|';

/* ---------- réglages du classeur (repris du tableur, à ajuster s'il change) ---------- */
var COMMERCIAUX = { c: 'Cyril', e: 'Elie', g: 'Guillaume', j: 'Jérôme', l: 'Laurent', s: 'Sabrina' };
var ETAPES = ['Lancé en production', 'BE OK', 'Production terminée', 'Contrôle qualité OK - prêt à poser'];
// Couleur de fond d'une case chantier -> type (légende ligne 1 du classeur)
var TYPES = {
  mix:  ['#e2efd9', '#d9ead3', '#b6d7a8', '#d9f2d0'],            // vert : enseigne + numérique
  ens:  ['#bdd6ee', '#c9daf8', '#a4c2f4', '#cfe2f3', '#dae3f3'],  // bleu : enseigne seule
  num:  ['#fbe4d5', '#fce5cd', '#f4cccc', '#ead1dc'],            // rose : numérique seul
  pose: ['#d9d9d9', '#d8d8d8', '#cccccc', '#b7b7b7', '#efefef']  // gris : pose uniquement
};
var ROUGES = ['#ff0000', '#cc0000', '#e06666', '#ea4335', '#c00000'];   // texte rouge = lancé
var ABSENCE = /^\s*(arr[eê]t|cong[ée]s?|absent|[ée]cole|maladie|malade|f[ée]ri[ée]|jour de l'an|r[ée]cup|rtt|formation)\b/i;

/* ====================== point d'entrée web ====================== */
function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    var role = roleDe(p.j);
    if (!role) return json({ error: 'code' });
    if (p.a === 'init') { var d = lirePlanning(+p.annee || new Date().getFullYear()); d.role = role; return json(d); }
    return json({ error: 'action inconnue' });
  } catch (err) { return json({ error: String(err && err.message || err) }); }
}
// Écriture refusée tant que la phase 2 n'est pas décidée (accord du propriétaire du tableur).
function doPost() { return json({ error: 'Écriture pas encore branchée : le planning se modifie encore dans le tableur.' }); }

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// Deux codes : CODE (lecture seule, tout le monde) et CODE_EDITION (Cyril).
function roleDe(j) {
  if (!j) return '';
  var pr = PropertiesService.getScriptProperties();
  if (empreinte(pr.getProperty('CODE_EDITION')) === j) return 'edition';
  if (empreinte(pr.getProperty('CODE')) === j) return 'lecture';
  return '';
}
function empreinte(code) {
  if (!code) return '-';
  var h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, SEL + code.normalize('NFC'), Utilities.Charset.UTF_8);
  return h.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function lirePlanning(annee) {
  var cache = CacheService.getScriptCache(), cle = 'planning-' + annee, c = cache.get(cle);
  if (c) return JSON.parse(c);
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('CLASSEUR_ID'));
  var f = ss.getSheetByName(String(annee));
  if (!f) throw new Error('Onglet ' + annee + ' introuvable');
  var r = f.getDataRange();
  var s = ss.getSheetByName('_SUIVI_PRODUCTION');
  var suivi = s ? s.getDataRange().getValues() : [];
  var d = analyser(r.getValues(), r.getBackgrounds(), r.getFontColors(), suivi, annee);
  try { cache.put(cle, JSON.stringify(d), 120); } catch (e) {}   // 2 min : évite de relire le classeur à chaque écran
  return d;
}

/* ====================== analyse (fonction pure, testable hors Google) ======================
   v, b, f : valeurs, fonds, couleurs de texte de l'onglet (tableaux [ligne][colonne], ligne 1 = index 0)
   suivi   : valeurs de _SUIVI_PRODUCTION (ID, Chantier, Numéro dossier, Étapes, Alias vers ID, Semaine)
   ========================================================================================= */
function analyser(v, b, f, suivi, annee) {
  var LD = 2;   // ligne 3 = dates
  var cols = [];
  // colonne « repère » (le dimanche répète les noms de la colonne A) : on la saute
  var lRep = LD + 1; while (lRep < v.length && !String(v[lRep][0] || '').trim()) lRep++;
  for (var c = 1; c < v[LD].length; c++) {
    var dt = enDate(v[LD][c]); if (!dt) continue;
    if (lRep < v.length && norm(v[lRep][c]) && norm(v[lRep][c]) === norm(v[lRep][0])) continue;
    cols.push({ c: c, date: dt });
  }

  // 1) classer les lignes d'après la colonne A (libellé + couleur), l'ordre change d'une année à l'autre
  var lignes = [], personnes = [], vuPrevoir = false, derniere = null, classe = [];
  for (var r = LD + 1; r < v.length; r++) {
    var nom = String(v[r][0] == null ? '' : v[r][0]).replace(/\s+/g, ' ').trim(), fond = (b[r][0] || '').toLowerCase();
    if (nom === '0' || nom === '0.0') nom = '';
    var g = null;
    if (/nacelle/i.test(nom) || (!nom && fond === '#efefef' && derniere && derniere.groupe === 'pose')) { classe[r] = { nacelle: derniere }; continue; }
    if (/apostrophe|v[ée]hicule/i.test(nom)) g = 'vehicule';
    else if (/hors pose|exp[ée]dition/i.test(nom)) g = 'atelier';
    else if (/pr[ée]voir/i.test(nom)) { g = 'prevoir'; vuPrevoir = true; }
    else if (fond === '#ffe598' || fond === '#ffe599') g = 'st';
    else if (!vuPrevoir) g = 'pose';
    else if (fond === '#d9e2f3') g = 'personnel';
    else g = 'autre';
    if (!nom) { derniere = null; continue; }
    if (g === 'personnel') { personnes.push(nom); classe[r] = { personne: nom }; derniere = null; continue; }
    derniere = { id: 'r' + (r + 1), nom: nom, groupe: g };
    lignes.push(derniere); classe[r] = { ligne: derniere };
  }

  // 2) étapes enregistrées par l'appli « Suivi production » (onglet caché)
  var etapesPar = {};
  for (var i = 1; i < suivi.length; i++) {
    var t = norm(suivi[i][1]); if (!t) continue;
    var e = []; try { e = JSON.parse(suivi[i][3] || '[]') || []; } catch (x) {}
    etapesPar[t] = { dossier: String(suivi[i][2] || '').trim(), e: e };
  }

  // 3) lire les cases
  var parCle = {}, chantiers = [], absences = [], nacelles = {};
  cols.forEach(function (col) {
    for (var r = LD + 1; r < v.length; r++) {
      var k = classe[r]; if (!k) continue;
      var brut = v[r][col.c]; if (brut === '' || brut == null) continue;
      var txt = String(brut).trim(); if (!txt) continue;
      if (k.nacelle) { if (k.nacelle) nacelles[k.nacelle.id + '|' + col.date] = txt; continue; }
      if (k.personne) { absences.push({ nom: k.personne, date: col.date, motif: txt }); continue; }
      var l = k.ligne, ana = decouper(txt);
      if (ABSENCE.test(ana.texte) && !ana.coms.length) { absences.push({ nom: l.nom, date: col.date, motif: ana.texte, ligne: l.id }); continue; }
      var cle = col.date + '|' + norm(ana.texte), ch = parCle[cle];
      if (!ch) {
        var s = etapesPar[norm(ana.texte)] || null, et = [null, null, null, null], pasFab = false;
        for (var n = 0; n < 4; n++) {
          var x = s && s.e[n];
          et[n] = x ? { q: x.auteur || '', d: x.date || '' } : (ana.points[n] ? { q: '', d: '' } : null);
        }
        if (s && s.e[4]) pasFab = true;
        ch = parCle[cle] = {
          id: 'c' + chantiers.length, date: col.date, lignes: [], texte: ana.texte, titre: ana.titre, ville: ana.ville, heures: ana.heures,
          coms: ana.coms, type: typeDe(b[r][col.c]), lance: ROUGES.indexOf(String(f[r][col.c]).toLowerCase()) >= 0,
          etapes: et, pasFab: pasFab, aPoints: ana.points.length > 0, dossier: (s && s.dossier) || ana.dossier
        };
        chantiers.push(ch);
      }
      if (ch.lignes.indexOf(l.id) < 0) ch.lignes.push(l.id);
    }
  });
  chantiers.forEach(function (ch) {
    ch.nacelles = {};
    ch.lignes.forEach(function (id) { var n = nacelles[id + '|' + ch.date]; if (n) ch.nacelles[id] = n; });
  });
  return { annee: annee, maj: new Date().toISOString(), lignes: lignes, personnes: personnes, chantiers: chantiers, absences: absences,
    commerciaux: COMMERCIAUX, etapesNoms: ETAPES, demo: false };
}

/* « 6h-SNCF        Carcassonne (e)\n●●●● » -> morceaux utiles. Le texte reste libre : on n'invente rien. */
function decouper(txt) {
  var lignesT = String(txt).split(/\n/), points = [];
  lignesT = lignesT.filter(function (l) { var m = l.trim().match(/^[●○]{3,5}$/); if (m) { points = m[0].split('').map(function (p) { return p === '●'; }); return false; } return true; });
  var texte = lignesT.join(' ').replace(/[ \t]{2,}/g, '   ').trim();
  var coms = [], vus = {};
  texte.replace(/\(\s*([A-Za-z]{1,2})\s*\)/g, function (_, x) { x = x.toLowerCase(); if (!vus[x]) { vus[x] = 1; coms.push(x); } return _; });
  var heures = [];
  texte.replace(/(?:^|\s)(\d{1,2}\s?[hH](?:\d{2})?)\s*-/g, function (_, h) { heures.push(h.replace(/\s/g, '').toLowerCase()); return _; });
  var morceaux = texte.split(/\s{3,}/).map(function (m) { return m.trim(); }).filter(Boolean);
  var titre = (morceaux[0] || texte).replace(/^(\d{1,2}\s?[hH](?:\d{2})?|\d\)|\d-)\s*-?\s*/, '').replace(/\s*\(\s*[A-Za-z]{1,2}\s*\)\s*/g, ' ').trim();
  var ville = morceaux.length > 1 && !/\([A-Za-z]{1,2}\)|\d\s?h|-/i.test(morceaux[1]) && morceaux[1].length < 30 ? morceaux[1] : '';
  var dm = texte.match(/\b(?:BC)?(2\d{5})\b/);
  return { texte: texte.replace(/\s{3,}/g, ' · '), titre: titre || texte, ville: ville, coms: coms, heures: heures, points: points, dossier: dm ? dm[1] : '' };
}
function typeDe(fond) {
  fond = String(fond || '').toLowerCase();
  for (var t in TYPES) if (TYPES[t].indexOf(fond) >= 0) return t;
  return 'nc';
}
function norm(s) { return String(s == null ? '' : s).replace(/\n?[●○]{3,5}\s*$/, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
function enDate(x) {
  if (x instanceof Date) return Utilities.formatDate(x, 'Europe/Paris', 'yyyy-MM-dd');
  var m = String(x || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : '';
}
