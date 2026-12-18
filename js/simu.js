/* =====================================================================
   pmx-planning · simu.js — FAUX SERVEUR (mode démo)
   ---------------------------------------------------------------------
   Actif tant que PMX_CONFIG.API est vide. Renvoie EXACTEMENT le format que
   renverra le script apps-script/Code.gs (fonction analyser) :
     lignes     [{ id, nom, groupe: pose | prevoir | st | atelier | vehicule | autre }]
     chantiers  [{ id, date 'AAAA-MM-JJ', lignes [id], texte, titre, ville, heures [], coms [],
                   type: mix | ens | num | pose | nc, lance, etapes [4 x {q,d}|null], pasFab, dossier, nacelles {ligne: texte} }]
     absences   [{ nom, date, motif, ligne? }]
   Noms des poseurs et des lignes = ceux du tableur. Clients, villes, n° de dossier
   et personnel = FICTIFS. Rien n'est lu ni écrit dans le vrai planning.
   Codes de démo : 1234 = lecture seule, 5678 = édition (simulée, gardée dans ce navigateur).
   ===================================================================== */
(function () {
  'use strict';

  var CODE_DEMO = '1234', CODE_EDITION = '5678';   // lecture seule / édition (Cyril)
  var LIGNES = [
    ['r4', 'MERIS', 'pose'], ['r6', 'Mirsad', 'pose'], ['r8', '?', 'pose'], ['r10', '?', 'pose'], ['r12', 'MANU', 'pose'],
    ['r14', 'à prévoir', 'prevoir'],
    ['r15', 'MICA', 'st'], ['r16', 'Sous traitant 2', 'st'], ['r17', 'Sous traitant 3', 'st'], ['r18', 'Sous traitant 1', 'st'], ['r19', 'Sous traitant 4', 'st'], ['r20', 'Resosign', 'st'],
    ['r22', 'FAB HORS POSE', 'atelier'], ['r23', 'FAR HORS POSE Jérôme', 'atelier'], ['r24', 'FAR HORS POSE Commerciaux', 'atelier'],
    ['r25', 'APOSTROPHE Fab hors pose', 'vehicule'], ['r26', 'APOSTROPHE chantier à poser', 'vehicule']
  ];
  var CLIENTS = ['Boulangerie du Centre', 'Garage des Pins', 'Pharmacie de la Gare', 'Optique Lumière', 'Hôtel Le Relais', 'Banque Régionale',
    'Supérette Proxi', 'Brasserie Le Square', 'Auto-école du Lac', 'Cabinet dentaire Soleil', 'Fromagerie Martin', 'Laverie Bulle d\'O',
    'Mutuelle Horizon', 'Fleurs de Lune', 'Salle de sport Énergie', 'Clinique des Coteaux', 'Primeur Bio Vert', 'Agence Immo Sud',
    'Restaurant La Treille', 'Crèche Les Lutins', 'Caviste Le Cep', 'Assurances Lambert', 'Opticien Vision+', 'Pizzeria Bella'];
  var OBJETS = ['', 'Totem', 'Enseigne façade', 'Lettres boîtiers', 'Caisson lumineux', 'Vitrophanie', 'Drapeau', 'Écran LED', 'Dépose', 'SAV'];
  var VILLES = ['Montauban', 'Toulouse', 'Caussade', 'Albi', 'Agen', 'Castres', 'Moissac', 'Castelsarrasin', 'Cahors', 'Auch', 'Rodez', 'Blagnac'];
  var COMS = ['c', 'e', 'g', 'j', 'l', 's'];
  var NACELLES = ['nacelle à réserver', 'Nacelle  VL CDL - OK', 'Nacelle auto CDL - OK', 'Nacelle auto Kiloutou - OK', 'Nacelle auto Loxam - OK'];
  var PERSONNEL = ['Hugo', 'Lucas', 'Nathan', 'Théo', 'Yanis', 'Paul', 'Inès', 'Julie', 'Karim', 'Marc', 'Léa', 'Sarah'];
  var AUTEURS = [['Paul', 'Inès'], ['Paul', 'Inès'], ['Hugo', 'Nathan', 'Théo'], ['Lucas', 'Yanis']];

  /* hasard reproductible : même démo à chaque chargement */
  function alea(graine) { var s = graine % 2147483647; if (s <= 0) s += 2147483646; return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
  function pick(r, l) { return l[Math.floor(r() * l.length)]; }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function lundi(d) { var x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function plus(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function fr(d) { return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear() + ' ' + ('0' + (7 + d.getDate() % 10)).slice(-2) + ':' + ('0' + (d.getDate() * 7 % 60)).slice(-2); }

  function generer(annee) {
    var auj = new Date(); auj.setHours(12, 0, 0, 0);
    var debut = lundi(new Date(annee, 0, 4)), fin = lundi(new Date(annee + 1, 0, 4));   // semaines ISO de l'année, comme les onglets
    var lignes = LIGNES.map(function (l) { return { id: l[0], nom: l[1], groupe: l[2] }; });
    var chantiers = [], absences = [], numDossier = 263000 + (annee - 2026) * 1000;
    // on ne remplit que 6 semaines avant et 8 semaines après aujourd'hui (assez pour la démo)
    var de = plus(lundi(auj), -42), a = plus(lundi(auj), 56);
    if (de < debut) de = debut; if (a > fin) a = fin;
    var equipes = [['r4', 'r6'], ['r8', 'r10'], ['r12']];
    for (var s = new Date(de); s < a; s = plus(s, 7)) {
      var r = alea(+ymd(s).replace(/-/g, ''));
      var conges = r() < 0.25 ? pick(r, ['r12', 'r8']) : '';
      equipes.forEach(function (eq) {
        for (var j = 0; j < 5; j++) {
          var jour = plus(s, j);
          if (conges && eq.indexOf(conges) >= 0) { eq.forEach(function (id) { absences.push({ nom: nomLigne(id), date: ymd(jour), motif: conges === 'r12' ? 'ARRET' : 'congés', ligne: id }); }); continue; }
          if (r() < 0.12) continue;
          var duree = r() < 0.2 ? 2 : 1, n = r() < 0.3 ? 2 : 1;
          var morceaux = [], coms = [], heures = [];
          for (var k = 0; k < n; k++) {
            var cl = pick(r, CLIENTS), ob = pick(r, OBJETS), co = pick(r, COMS), h = n > 1 ? (2 + Math.floor(r() * 4)) + 'h' : (r() < 0.3 ? (6 + Math.floor(r() * 3)) + 'h' : '');
            morceaux.push((h ? h + '-' : '') + cl + (ob ? ' ' + ob : '') + ' (' + co + ')');
            if (coms.indexOf(co) < 0) coms.push(co); if (h) heures.push(h);
          }
          var ville = pick(r, VILLES), texte = morceaux.join(' · ') + ' · ' + ville;
          var type = pick(r, ['mix', 'mix', 'ens', 'ens', 'num', 'pose', 'nc']);
          var pasFab = type === 'pose';
          var ecart = Math.round((jour - auj) / 864e5);
          var faits = pasFab ? 0 : ecart < 0 ? 4 : ecart < 4 ? 2 + Math.floor(r() * 3) : ecart < 15 ? Math.floor(r() * 3) : Math.floor(r() * 2);
          var etapes = [0, 1, 2, 3].map(function (i) {
            if (i >= faits) return null;
            return { q: pick(r, AUTEURS[i]), d: fr(plus(jour, -12 + i * 3)) };
          });
          var nac = r() < 0.35 ? (ecart < 3 ? pick(r, NACELLES.slice(1)) : pick(r, NACELLES)) : '';
          numDossier += 1 + Math.floor(r() * 3);
          for (var dj = 0; dj < duree && j + dj < 5; dj++) {
            var nacelles = {}; if (nac) nacelles[eq[0]] = nac;
            chantiers.push({ id: 'c' + chantiers.length, date: ymd(plus(jour, dj)), lignes: eq.slice(), texte: texte,
              titre: morceaux[0].replace(/^\d+h-/, '').replace(/\s*\(\w+\)$/, ''), ville: ville, heures: heures, coms: coms, type: type,
              lance: !!etapes[0], etapes: etapes, pasFab: pasFab, aPoints: true, dossier: String(numDossier), nacelles: nacelles });
          }
          j += duree - 1;
        }
      });
      // sous-traitants, atelier hors pose, véhicules, à prévoir
      for (var j2 = 0; j2 < 5; j2++) {
        var jr = plus(s, j2);
        [['r15', 0.45], ['r18', 0.3], ['r19', 0.2], ['r20', 0.1], ['r23', 0.25], ['r24', 0.2], ['r14', 0.15], ['r26', 0.2]].forEach(function (x) {
          if (r() > x[1]) return;
          var cl = pick(r, CLIENTS), co = pick(r, COMS), v = pick(r, VILLES), ty = pick(r, ['mix', 'ens', 'num', 'nc']);
          var veh = x[0] === 'r26', ec = Math.round((jr - auj) / 864e5), f2 = ec < 0 ? 4 : Math.floor(r() * 4);
          var et = veh ? [null, null, null, null] : [0, 1, 2, 3].map(function (i) { return i < f2 ? { q: pick(r, AUTEURS[i]), d: fr(plus(jr, -10 + i * 3)) } : null; });
          var t = veh ? pick(r, ['Michel', 'David', 'Patrice']) + ' - véhicule ' + cl + ' (' + co + ')' : cl + ' (' + co + ') · ' + v;
          chantiers.push({ id: 'c' + chantiers.length, date: ymd(jr), lignes: [x[0]], texte: t, titre: veh ? t.replace(/\s*\(\w+\)$/, '') : cl, ville: veh ? '' : v,
            heures: [], coms: [co], type: veh ? 'nc' : ty, lance: !!et[0], etapes: et, pasFab: false, aPoints: !veh, dossier: veh ? '' : String(++numDossier), nacelles: {} });
        });
      }
      // absences du personnel (fictif)
      for (var p = 0; p < 3; p++) {
        if (r() < 0.4) continue;
        var qui = pick(r, PERSONNEL), j0 = Math.floor(r() * 5), nb = 1 + Math.floor(r() * 4), motif = pick(r, ['congés', 'congés', 'congés', 'école', 'arrêt']);
        for (var q = j0; q < Math.min(5, j0 + nb); q++) absences.push({ nom: qui, date: ymd(plus(s, q)), motif: motif });
      }
    }
    return { annee: annee, maj: new Date().toISOString(), lignes: lignes, personnes: PERSONNEL, chantiers: chantiers, absences: absences,
      commerciaux: { c: 'Cyril', e: 'Elie', g: 'Guillaume', j: 'Jérôme', l: 'Laurent', s: 'Sabrina' },
      etapesNoms: ['Lancé en production', 'BE OK', 'Production terminée', 'Contrôle qualité OK - prêt à poser'], demo: true };
  }
  function nomLigne(id) { return LIGNES.filter(function (l) { return l[0] === id; })[0][1]; }

  function hacher(code) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(window.PMX_CONFIG.SEL + code)).then(function (h) {
      return [].map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  /* données de démo : générées une fois, puis gardées dans CE navigateur avec les modifications du mode édition */
  var CLE = 'pmx-planning-simu-';
  function donnees(an) {
    var d; try { d = JSON.parse(localStorage.getItem(CLE + an)); } catch (e) {}
    return d || generer(an);
  }
  function garder(d) { try { localStorage.setItem(CLE + d.annee, JSON.stringify(d)); } catch (e) {} }
  function role(jeton) {
    return Promise.all([hacher(CODE_DEMO), hacher(CODE_EDITION)]).then(function (h) {
      if (jeton === h[1]) return 'edition'; if (jeton === h[0]) return 'lecture';
      var e = new Error('Code refusé'); e.code = 'code'; throw e;
    });
  }
  function get(params, jeton) {
    return role(jeton).then(function (r) {
      var d = donnees(+params.annee || new Date().getFullYear()); d.role = r; return d;
    });
  }
  /* mode édition simulé : { a: 'enregistrer', annee, chantier } ou { a: 'supprimer', annee, id } */
  function post(o) {
    return role(o.j).then(function (r) {
      if (r !== 'edition') throw new Error('Lecture seule : il faut le code édition.');
      var d = donnees(+o.annee);
      if (o.a === 'supprimer') d.chantiers = d.chantiers.filter(function (c) { return c.id !== o.id; });
      else if (o.a === 'enregistrer') {
        var c = o.chantier, i = -1;
        d.chantiers.forEach(function (x, k) { if (x.id === c.id) i = k; });
        if (i < 0) { c.id = 'n' + Date.now().toString(36); d.chantiers.push(c); } else d.chantiers[i] = c;
      } else throw new Error('Action inconnue');
      garder(d); d.role = r; return d;
    });
  }
  function remettreAZero() { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(CLE) === 0) localStorage.removeItem(k); }); }

  window.PMX_SIMU = { CODE: CODE_DEMO, CODE_EDITION: CODE_EDITION, get: get, post: post, remettreAZero: remettreAZero };
})();
