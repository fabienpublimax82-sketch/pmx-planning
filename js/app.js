/* =====================================================================
   pmx-planning · app.js — UNE vue : la grille du planning (lignes du tableur x jours)
     Durée : Semaine · 15 jours · 3 semaines · Mois
     Deux modes, choisis par le code d'accès :
       LECTURE SEULE  tout le monde : clic sur un chantier = fiche (étapes, nacelle, liens)
       ÉDITION        Cyril : clic sur une case = ajouter ; clic sur un chantier = modifier,
                      déplacer (jour, équipe), dupliquer au lendemain, supprimer.
     En démo l'édition reste dans ce navigateur. Les 4 étapes de prod ne se modifient pas ici :
     elles viennent de l'appli « Suivi production ».
   ===================================================================== */
(function () {
  'use strict';

  var A = window.PMX_API, C = window.PMX_CONFIG, app = document.getElementById('app');
  var ANNEES = {};          // données par onglet (année)
  var D = null;             // onglet de l'année en cours (commerciaux, étapes, rôle…)
  var etat = { debut: lundiDe(new Date()), duree: 'sem', tout: false };
  try { etat.duree = localStorage.getItem('pmx-planning-duree') || 'sem'; } catch (e) {}
  var depuisHub = new URLSearchParams(location.search).get('dossier') || '';   // lien du hub : ?dossier=N

  var DUREES = [['sem', 'Semaine', 1], ['15', '15 jours', 2], ['3s', '3 semaines', 3], ['mois', 'Mois', 0]];
  var GROUPES = [['pose', 'Poseurs'], ['prevoir', 'À prévoir'], ['st', 'Sous-traitants'], ['atelier', 'Hors pose'], ['vehicule', 'Véhicules'], ['autre', 'Autres']];
  var TYPES = { mix: 'Enseigne + numérique', ens: 'Enseigne seule', num: 'Numérique seul', pose: 'Pose uniquement', nc: 'Non classé' };
  var NACELLES = ['nacelle à réserver', 'Nacelle  VL CDL - OK', 'Nacelle auto CDL - OK', 'Nacelle auto Kiloutou - OK', 'Nacelle auto Loxam - OK', 'Nacelle OK - autre'];

  /* ---------- outils ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function tous(sel) { return [].slice.call(document.querySelectorAll(sel)); }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function deYmd(s) { var m = String(s).split('-'); return new Date(+m[0], +m[1] - 1, +m[2], 12); }
  function lundiDe(d) { var x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function plus(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function premier(d) { return new Date(d.getFullYear(), d.getMonth(), 1, 12); }
  function anneeIso(d) { return plus(lundiDe(d), 3).getFullYear(); }   // l'onglet 2026 commence le lundi de la semaine 1
  function numSemaine(lundi) { var j = plus(lundi, 3), j1 = new Date(j.getFullYear(), 0, 4, 12); return 1 + Math.round((j - lundiDe(j1)) / 6048e5); }
  function aujYmd() { return ymd(new Date()); }
  var JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var JOURS_L = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  function jourCourt(s) { var d = deYmd(s); return JOURS[d.getDay()] + ' ' + d.getDate(); }
  function jourLong(s) { var d = deYmd(s); return JOURS_L[d.getDay()] + ' ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); }
  var tt; function toast(t) { var el = $('toast'); if (!el) return; el.textContent = t; el.hidden = false; clearTimeout(tt); tt = setTimeout(function () { el.hidden = true; }, 2600); }
  function edition() { return !!D && D.role === 'edition'; }

  /* ---------- données (tous onglets chargés) ---------- */
  function tousChantiers() { var l = []; Object.keys(ANNEES).forEach(function (a) { l = l.concat(ANNEES[a].chantiers); }); return l; }
  function toutesAbsences() { var l = []; Object.keys(ANNEES).forEach(function (a) { l = l.concat(ANNEES[a].absences); }); return l; }
  function chantier(cle) { var a = cle.split(':'); var d = ANNEES[a[0]]; return d && d.chantiers.filter(function (c) { return c.id === a[1]; })[0]; }
  function cleCh(c) { return c._an + ':' + c.id; }
  function lignesDe(an) { return (ANNEES[an] || D).lignes; }
  function nomLigne(id, an) { var l = lignesDe(an).filter(function (x) { return x.id === id; })[0]; return l ? l.nom : id; }
  function preparer(d) { d.chantiers.forEach(function (c) { c._an = d.annee; }); return d; }
  function garder(d) { ANNEES[d.annee] = preparer(d); if (D && d.annee === D.annee) D = ANNEES[d.annee]; }
  function charger(an) { return ANNEES[an] ? Promise.resolve() : A.charger(an).then(garder); }
  function periode() {   // { lundis: [...], mois: n° du mois affiché ou -1 }
    var dur = DUREES.filter(function (x) { return x[0] === etat.duree; })[0] || DUREES[0], l = [];
    if (dur[0] === 'mois') {
      var m1 = premier(etat.debut), fin = new Date(m1.getFullYear(), m1.getMonth() + 1, 0, 12);
      for (var x = lundiDe(m1); x <= fin; x = plus(x, 7)) l.push(x);
      return { lundis: l, mois: m1.getMonth() };
    }
    for (var i = 0; i < dur[2]; i++) l.push(plus(etat.debut, 7 * i));
    return { lundis: l, mois: -1 };
  }
  function assurer(p) {   // charge les onglets nécessaires à la période
    var ans = {}; p.lundis.forEach(function (l) { ans[anneeIso(l)] = 1; });
    return Promise.all(Object.keys(ans).map(function (a) { return charger(+a); }));
  }
  function nbFaites(c) { return c.etapes.filter(Boolean).length; }
  function etatCh(c) {
    if (c.pasFab) return { cl: 'gris', t: 'Pose seule' };
    if (c.etapes[3]) return { cl: 'ok', t: 'Prêt à poser' };
    var n = nbFaites(c); if (!n) return { cl: 'gris', t: 'Pas lancé en prod' };
    return { cl: '', t: ['', 'Lancé', 'BE OK', 'Fabriqué'][n] || 'En cours' };
  }
  function nomsComs(c) { return c.coms.map(function (k) { return D.commerciaux[k] || k.toUpperCase(); }); }
  function pastilles(c) {
    if (c.pasFab) return '<span class="pts sf" title="Pas de fabrication">pose seule</span>';
    if (!c.aPoints && !nbFaites(c)) return '';
    return '<span class="pts">' + c.etapes.map(function (e, i) {
      return '<i class="' + (e ? 'f' : '') + '" title="' + esc(D.etapesNoms[i] + (e ? ' ✓' + (e.q ? ' ' + e.q : '') : '')) + '"></i>';
    }).join('') + '</span>';
  }
  function nacelleHtml(n, court) {
    if (!n) return '';
    var ok = /ok/i.test(n), t = n.replace(/\s+/g, ' ').replace(/\s*-\s*OK$/i, '').replace(/^nacelle\s*/i, '') || 'nacelle';
    return '<span class="nac' + (ok ? ' ok' : ' att') + '" title="' + esc(n) + '">⬆' + (court ? '' : ' ' + esc(ok ? t : 'nacelle à réserver')) + '</span>';
  }
  /* même découpage que apps-script/Code.gs (decouper) : le texte reste libre */
  function decouper(txt) {
    var texte = String(txt).replace(/\n/g, ' ').replace(/[ \t]{2,}/g, '   ').trim();
    var coms = [], vus = {};
    texte.replace(/\(\s*([A-Za-z]{1,2})\s*\)/g, function (_, x) { x = x.toLowerCase(); if (!vus[x]) { vus[x] = 1; coms.push(x); } return _; });
    var heures = [];
    texte.replace(/(?:^|\s)(\d{1,2}\s?[hH](?:\d{2})?)\s*-/g, function (_, h) { heures.push(h.replace(/\s/g, '').toLowerCase()); return _; });
    var morceaux = texte.split(/\s{3,}| · /).map(function (m) { return m.trim(); }).filter(Boolean);
    var titre = (morceaux[0] || texte).replace(/^(\d{1,2}\s?[hH](?:\d{2})?|\d\)|\d-)\s*-?\s*/, '').replace(/\s*\(\s*[A-Za-z]{1,2}\s*\)\s*/g, ' ').trim();
    var der = morceaux[morceaux.length - 1] || '';
    var ville = morceaux.length > 1 && !/\([A-Za-z]{1,2}\)|\d\s?h|-/i.test(der) && der.length < 30 ? der : '';
    return { texte: texte.replace(/\s{3,}/g, ' · '), titre: titre || texte, ville: ville, coms: coms, heures: heures };
  }

  /* ---------- accès : le code décide du mode ---------- */
  function gate(contenu) { app.innerHTML = '<div id="gate"><div class="gbg"></div><div class="gate-box"><img class="glogo" src="img/logo.png" alt="Publimax">' + contenu + '</div></div>'; }
  function ecranCode(msg) {
    gate('<h2>Planning de pose</h2><p class="gsub">Qui pose quoi, où et quand</p>' +
      '<form class="gcard" id="f">' + (A.demo() ? '<div class="gdemo">Mode démo : <b>' + esc(window.PMX_SIMU.CODE) + '</b> = lecture seule · <b>' + esc(window.PMX_SIMU.CODE_EDITION) + '</b> = édition</div>' : '') +
      '<label class="t" for="code">Code d\'accès</label>' +
      '<input class="code" id="code" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go">' +
      '<label class="gshow"><input type="checkbox" id="voir"> Afficher le code</label>' +
      '<button class="btn big" id="go">Se connecter ›</button><p class="gmsg" id="msg">' + esc(msg || '') + '</p></form>');
    $('voir').onchange = function () { $('code').classList.toggle('vis', this.checked); };
    $('code').focus();
    $('f').onsubmit = function (e) {
      e.preventDefault();
      var c = $('code').value.trim();
      if (!c) { $('msg').textContent = 'Saisis le code d\'accès.'; return; }
      $('go').disabled = true; $('go').textContent = 'Vérification…';
      A.connecter(c).then(function (d) { ANNEES = {}; D = null; garder(d); D = ANNEES[d.annee]; route(); })
        .catch(function (err) { ecranCode(/fetch|network/i.test(err.message) ? 'Pas de réseau.' : err.message); });
    };
  }

  /* =================== LA GRILLE =================== */
  function ecranGrille() {
    var p = periode(), auj = aujYmd(), ch = tousChantiers();
    var jours = [];   // lundi → vendredi, samedi seulement s'il y a quelque chose
    p.lundis.forEach(function (l) {
      for (var i = 0; i < 6; i++) {
        var d = ymd(plus(l, i));
        if (i === 5 && !ch.some(function (c) { return c.date === d; })) continue;
        jours.push({ d: d, lundi: i === 0, hors: p.mois >= 0 && deYmd(d).getMonth() !== p.mois, sem: numSemaine(l) });
      }
    });
    var liste = jours.map(function (j) { return j.d; });
    var compact = jours.length > 6, ed = edition();
    var visibles = ch.filter(function (c) { return liste.indexOf(c.date) >= 0; });
    var abs = toutesAbsences().filter(function (a) { return liste.indexOf(a.date) >= 0; });
    var lignes = lignesDe(anneeIso(p.lundis[0]));
    var mini = jours.length > 12, largeur = 120 + jours.length * (mini ? 84 : compact ? 118 : 170);
    function cls(j) { return (j.d === auj ? 'auj ' : '') + (j.lundi ? 'lun ' : '') + (j.hors ? 'hors' : ''); }

    var tete = '';
    if (p.lundis.length > 1) tete += '<tr class="sems"><th class="lg"></th>' + p.lundis.map(function (l) {
      var n = jours.filter(function (j) { return j.sem === numSemaine(l); }).length;
      return '<th colspan="' + n + '" class="lun">Semaine ' + numSemaine(l) + '</th>';
    }).join('') + '</tr>';
    tete += '<tr class="jrs"><th class="lg"></th>' + jours.map(function (j) { return '<th class="' + cls(j) + '">' + jourCourt(j.d) + '</th>'; }).join('') + '</tr>';

    var corps = '';
    GROUPES.forEach(function (g) {
      var lg = lignes.filter(function (l) { return l.groupe === g[0]; });
      if (!etat.tout && !ed && g[0] !== 'pose') lg = lg.filter(function (l) { return visibles.some(function (c) { return c.lignes.indexOf(l.id) >= 0; }); });
      if (!lg.length) return;
      corps += '<tr class="grp"><td colspan="' + (jours.length + 1) + '"><span>' + g[1] + '</span></td></tr>';
      lg.forEach(function (l) {
        corps += '<tr><th class="lg">' + esc(l.nom) + '</th>' + jours.map(function (j) {
          var ici = visibles.filter(function (c) { return c.date === j.d && c.lignes.indexOf(l.id) >= 0; });
          var a = abs.filter(function (x) { return x.date === j.d && x.ligne === l.id; });
          var nac = ici.map(function (c) { return c.nacelles[l.id]; }).filter(Boolean)[0];
          return '<td class="' + cls(j) + '"' + (ed ? ' data-add="' + j.d + '|' + l.id + '"' : '') + '>' + ici.map(function (c) { return carte(c, compact); }).join('') +
            a.map(function (x) { return '<span class="absl">' + esc(x.motif) + '</span>'; }).join('') + nacelleHtml(nac, compact) +
            (ed ? '<span class="plus" aria-hidden="true">+</span>' : '') + '</td>';
        }).join('') + '</tr>';
      });
    });
    corps += '<tr class="grp"><td colspan="' + (jours.length + 1) + '"><span>Absents</span></td></tr><tr class="abs"><th class="lg">Personnel</th>' + jours.map(function (j) {
      var a = abs.filter(function (x) { return x.date === j.d && !x.ligne; });
      return '<td class="' + cls(j) + '">' + a.map(function (x) { return '<span class="absn" title="' + esc(x.motif) + '">' + esc(x.nom) + (compact ? '' : ' <small>' + esc(x.motif) + '</small>') + '</span>'; }).join('') + '</td>';
    }).join('') + '</tr>';

    app.innerHTML = '<div class="wrap xl">' +
      '<header class="head"><div class="logos"><img src="img/logo.png" alt="Publimax"><h1>Planning de pose</h1></div>' +
      '<div class="sync"><span class="dot ' + (D.horsLigne ? 'off' : 'on') + '"></span><span>' + (D.horsLigne ? 'Hors réseau · données du ' + new Date(D.horsLigne).toLocaleString('fr-FR') : A.demo() ? 'Démo · chantiers fictifs' : 'Lu dans le planning') + '</span>' +
      '<span class="mode' + (ed ? ' ed' : '') + '">' + (ed ? '✎ Édition' : 'Lecture seule') + '</span>' +
      '<a class="qui" href="#/moi"><b>Menu</b> ▾</a></div></header>' +
      (A.demo() ? '<div class="demo-bar">Mode démo : clients, villes et n° de dossier fictifs. ' + (ed ? 'Les modifications restent dans ce navigateur, le vrai planning n\'est pas touché.' : 'Le vrai planning n\'est ni lu ni modifié.') + '</div>' : '') +
      '<div class="top barre-pl">' + navHtml(p) +
        '<div class="chips" id="cd">' + DUREES.map(function (x) { return '<button class="chip' + (etat.duree === x[0] ? ' on' : '') + '" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        (ed ? '<span class="aide-ed">Clic sur une case : ajouter · clic sur un chantier : modifier</span>' : '<label class="tout"><input type="checkbox" id="tout"' + (etat.tout ? ' checked' : '') + '> Lignes vides</label>') +
      '</div>' +
      '<div class="table-zone planning' + (compact ? ' compact' : '') + (mini ? ' mini' : '') + (ed ? ' ed' : '') + '"><table class="pl" style="min-width:' + largeur + 'px"><thead>' + tete + '</thead><tbody>' + corps + '</tbody></table></div>' +
      '<div class="legende">' + Object.keys(TYPES).map(function (t) { return '<span><i class="t-' + t + '"></i>' + TYPES[t] + '</span>'; }).join('') +
      '<span><b class="rouge">Titre rouge</b> = lancé</span><span><span class="pts"><i class="f"></i><i class="f"></i><i></i><i></i></span> étapes de prod</span></div></div>';

    var mois = etat.duree === 'mois';
    function aller(d) { etat.debut = d; afficher(); }
    $('prec').onclick = function () { aller(mois ? new Date(etat.debut.getFullYear(), etat.debut.getMonth() - 1, 1, 12) : plus(etat.debut, -7 * p.lundis.length)); };
    $('suiv').onclick = function () { aller(mois ? new Date(etat.debut.getFullYear(), etat.debut.getMonth() + 1, 1, 12) : plus(etat.debut, 7 * p.lundis.length)); };
    if ($('auj')) $('auj').onclick = function () { aller(mois ? premier(new Date()) : lundiDe(new Date())); };
    tous('#cd .chip').forEach(function (b) {
      b.onclick = function () {
        var v = b.getAttribute('data-v');
        if (v === 'mois') etat.debut = premier(plus(etat.debut, 3));
        else if (mois) { var t = new Date(); etat.debut = lundiDe(premier(t).getTime() === premier(etat.debut).getTime() ? t : etat.debut); }
        etat.duree = v; try { localStorage.setItem('pmx-planning-duree', v); } catch (e) {} afficher();
      };
    });
    if ($('tout')) $('tout').onchange = function () { etat.tout = this.checked; ecranGrille(); };
    tous('[data-ch]').forEach(function (el) { el.onclick = function (e) { e.preventDefault(); e.stopPropagation(); (ed ? editeur : fiche)(el.getAttribute('data-ch')); }; });
    if (ed) tous('td[data-add]').forEach(function (td) {
      td.onclick = function () { var x = td.getAttribute('data-add').split('|'); editeur(null, x[0], x[1]); };
    });
    var a = document.querySelector('tr.jrs th.auj'); if (a && a.scrollIntoView && innerWidth < 900) a.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  function navHtml(p) {
    var titre, sous, l0 = p.lundis[0], lZ = p.lundis[p.lundis.length - 1], fin = plus(lZ, 5);
    if (p.mois >= 0) { titre = etat.debut.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); sous = 'semaines ' + numSemaine(l0) + ' à ' + numSemaine(lZ); }
    else {
      titre = p.lundis.length === 1 ? 'Semaine ' + numSemaine(l0) : 'Semaines ' + numSemaine(l0) + ' à ' + numSemaine(lZ);
      sous = l0.getDate() + ' ' + l0.toLocaleDateString('fr-FR', { month: 'short' }) + ' → ' + fin.getDate() + ' ' + fin.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
    }
    var dedans = aujYmd() >= ymd(l0) && aujYmd() <= ymd(fin);
    return '<div class="nav-sem"><button class="btn sec small" id="prec" aria-label="Période précédente">‹</button>' +
      '<div class="sem"><b>' + esc(titre.charAt(0).toUpperCase() + titre.slice(1)) + '</b><span>' + esc(sous) + '</span></div>' +
      '<button class="btn sec small" id="suiv" aria-label="Période suivante">›</button>' +
      (dedans ? '' : '<button class="btn small" id="auj">Aujourd\'hui</button>') + '</div>';
  }
  function carte(c, compact) {
    return '<a class="ch t-' + c.type + (c.lance ? ' lance' : '') + '" href="#" data-ch="' + esc(cleCh(c)) + '" title="' + esc(c.texte) + '">' +
      (!compact && c.heures.length ? '<span class="h">' + esc(c.heures.join(' · ')) + '</span>' : '') +
      '<b>' + esc(c.titre) + '</b>' + (!compact && c.ville ? '<span class="v">' + esc(c.ville) + '</span>' : '') +
      '<span class="pied">' + pastilles(c) + (!compact && c.coms.length ? '<span class="com">' + esc(c.coms.join(' ').toUpperCase()) + '</span>' : '') + '</span></a>';
  }
  function afficher() { assurer(periode()).then(ecranGrille).catch(function (e) { ecranGrille(); toast(e.message); }); }

  /* =================== FICHE (lecture seule) =================== */
  function panneau(html) {
    var ov = document.createElement('div'); ov.className = 'panneau';
    ov.innerHTML = '<div class="pn" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(ov);
    function fermer() { ov.remove(); document.removeEventListener('keydown', k); }
    function k(ev) { if (ev.key === 'Escape') fermer(); }
    document.addEventListener('keydown', k);
    $('pn-x').onclick = fermer; ov.onclick = function (ev) { if (ev.target === ov) fermer(); };
    return fermer;
  }
  function etapesHtml(c) {
    if (c.pasFab) return '<p class="mute">Pas de fabrication : pose seule.</p>';
    return '<ol class="etapes">' + c.etapes.map(function (x, i) {
      return '<li class="' + (x ? 'f' : '') + '"><i></i><span><b>' + esc(D.etapesNoms[i]) + '</b>' + (x && (x.q || x.d) ? '<small>' + esc([x.q, x.d].filter(Boolean).join(' · ')) + '</small>' : x ? '<small>fait</small>' : '') + '</span></li>';
    }).join('') + '</ol>';
  }
  function fiche(cle) {
    var c = chantier(cle); if (!c) return toast('Chantier introuvable');
    var e = etatCh(c), coms = nomsComs(c);
    panneau('<div class="pn-t"><div><b class="' + (c.lance ? 'rouge' : '') + '" style="font-size:18px">' + esc(c.titre) + '</b><small>' + esc(jourLong(c.date)) + '</small></div><button class="x" id="pn-x" aria-label="Fermer">✕</button></div>' +
      '<div class="fiche-ch"><div><span class="tp t-' + c.type + '">' + TYPES[c.type] + '</span> <span class="badge ' + e.cl + '">' + e.t + '</span>' + (c.lance ? ' <span class="badge res">Lancé</span>' : '') + '</div>' +
        '<dl>' + (c.dossier ? '<dt>N° de dossier</dt><dd class="mono"><b>' + esc(c.dossier) + '</b></dd>' : '') +
          '<dt>Qui pose</dt><dd>' + esc(c.lignes.map(function (id) { return nomLigne(id, c._an); }).join(' + ')) + '</dd>' +
          (c.heures.length ? '<dt>Heures</dt><dd>' + esc(c.heures.join(', ')) + '</dd>' : '') +
          (coms.length ? '<dt>Commercial</dt><dd>' + esc(coms.join(', ')) + '</dd>' : '') +
          (Object.keys(c.nacelles).length ? '<dt>Nacelle</dt><dd>' + Object.keys(c.nacelles).map(function (id) { return nacelleHtml(c.nacelles[id]); }).join(' ') + '</dd>' : '') +
          '<dt>Dans le planning</dt><dd class="brut">' + esc(c.texte) + '</dd></dl>' +
        '<label class="t">Étapes de prod</label>' + etapesHtml(c) + '</div>' +
      (c.dossier ? '<div class="actions"><a class="btn" href="' + esc(C.SUIVI) + '?dossier=' + encodeURIComponent(c.dossier) + '">Suivi de prod ›</a><a class="btn sec" href="' + esc(C.ATELIER) + '?dossier=' + encodeURIComponent(c.dossier) + '">Atelier (photos) ›</a></div>' : '') +
      '<p class="mute petit">Lecture seule.</p>');
  }

  /* =================== ÉDITEUR (mode édition) =================== */
  function editeur(cle, date, ligne) {
    var c = cle ? chantier(cle) : null;
    var x = c ? JSON.parse(JSON.stringify(c)) : { id: '', date: date, lignes: [ligne], texte: '', type: 'nc', lance: false, etapes: [null, null, null, null], pasFab: false, aPoints: true, dossier: '', nacelles: {}, coms: [] };
    var lignes = lignesDe(anneeIso(deYmd(x.date))), choix = { lignes: x.lignes.slice(), type: x.type, coms: decouper(x.texte).coms };
    var nac = x.nacelles[x.lignes[0]] || '';
    var fermer = panneau('<div class="pn-t"><div><b style="font-size:18px">' + (c ? 'Modifier le chantier' : 'Nouveau chantier') + '</b><small>' + esc(jourLong(x.date)) + ' · ' + esc(nomLigne(x.lignes[0], anneeIso(deYmd(x.date)))) + '</small></div><button class="x" id="pn-x" aria-label="Fermer">✕</button></div>' +
      '<label class="t" for="e-t">Texte (comme dans le planning)</label><textarea id="e-t" rows="3" placeholder="6h-Client (c)   Ville">' + esc(x.texte) + '</textarea>' +
      '<div class="e2"><div><label class="t" for="e-d">Jour</label><input id="e-d" type="date" value="' + esc(x.date) + '"></div>' +
        '<div><label class="t" for="e-n">N° de dossier</label><input id="e-n" inputmode="numeric" value="' + esc(x.dossier) + '" placeholder="facultatif"></div></div>' +
      '<label class="t">Qui pose</label><div class="chips" id="e-l">' + lignes.map(function (l) { return '<button type="button" class="chip' + (choix.lignes.indexOf(l.id) >= 0 ? ' on' : '') + '" data-v="' + l.id + '">' + esc(l.nom) + '</button>'; }).join('') + '</div>' +
      '<label class="t">Type (couleur)</label><div class="chips" id="e-y">' + Object.keys(TYPES).map(function (t) { return '<button type="button" class="chip tc t-' + t + (choix.type === t ? ' on' : '') + '" data-v="' + t + '">' + TYPES[t] + '</button>'; }).join('') + '</div>' +
      '<label class="gshow"><input type="checkbox" id="e-r"' + (x.lance ? ' checked' : '') + '> <b class="rouge">Lancé</b> (titre en rouge)</label>' +
      '<label class="t">Commercial</label><div class="chips" id="e-c">' + Object.keys(D.commerciaux).map(function (k) { return '<button type="button" class="chip' + (choix.coms.indexOf(k) >= 0 ? ' on' : '') + '" data-v="' + k + '">' + esc(D.commerciaux[k]) + '</button>'; }).join('') + '</div>' +
      '<label class="t" for="e-a">Nacelle</label><select id="e-a"><option value="">Pas de nacelle</option>' + NACELLES.concat(nac && NACELLES.indexOf(nac) < 0 ? [nac] : []).map(function (n) { return '<option' + (n === nac ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>' +
      (c ? '<label class="t">Étapes de prod <small class="mute">(viennent de l\'appli Suivi production, pas modifiables ici)</small></label>' + etapesHtml(c) : '') +
      '<div class="actions"><button class="btn" id="e-ok">Enregistrer</button>' + (c ? '<button class="btn sec" id="e-dup">Dupliquer au lendemain</button><button class="btn danger" id="e-del">Supprimer</button>' : '') + '</div>' +
      (A.demo() ? '<p class="mute petit">Démo : enregistré dans ce navigateur seulement.</p>' : ''));
    function bascule(id, multi, k) {
      tous('#' + id + ' .chip').forEach(function (b) {
        b.onclick = function () {
          var v = b.getAttribute('data-v');
          if (multi) { var l = choix[k], i = l.indexOf(v); if (i >= 0) l.splice(i, 1); else l.push(v); b.classList.toggle('on', i < 0); }
          else { choix[k] = v; tous('#' + id + ' .chip').forEach(function (y) { y.classList.toggle('on', y === b); }); }
        };
      });
    }
    bascule('e-l', true, 'lignes'); bascule('e-y', false, 'type'); bascule('e-c', true, 'coms');
    function construire(jour) {
      var t = $('e-t').value.trim();
      if (!t) { toast('Écris le chantier.'); return null; }
      if (!choix.lignes.length) { toast('Choisis au moins une ligne.'); return null; }
      // le commercial vit dans le texte, comme dans le tableur : « (c) »
      decouper(t).coms.forEach(function (k) { if (choix.coms.indexOf(k) < 0) t = t.replace(new RegExp('\\s*\\(\\s*' + k + '\\s*\\)', 'ig'), ''); });
      choix.coms.forEach(function (k) { if (!new RegExp('\\(\\s*' + k + '\\s*\\)', 'i').test(t)) t += ' (' + k + ')'; });
      var ana = decouper(t), n = $('e-a').value, nacelles = {};
      if (n) nacelles[choix.lignes[0]] = n;
      return { id: x.id, date: jour || $('e-d').value || x.date, lignes: choix.lignes.slice(), texte: ana.texte, titre: ana.titre, ville: ana.ville, heures: ana.heures, coms: ana.coms,
        type: choix.type, lance: $('e-r').checked, etapes: x.etapes, pasFab: x.pasFab, aPoints: x.aPoints, dossier: $('e-n').value.trim(), nacelles: nacelles };
    }
    function envoyer(ops, msg) {
      tous('.pn .btn').forEach(function (b) { b.disabled = true; });
      var ans = {}; ops.forEach(function (o) { ans[o.annee] = 1; });
      Promise.all(Object.keys(ans).map(function (a) { return charger(+a); }))
        .then(function () { return ops.reduce(function (pr, o) { return pr.then(function () { return A.action(o).then(garder); }); }, Promise.resolve()); })
        .then(function () { fermer(); ecranGrille(); toast(msg); })
        .catch(function (e) { toast('Pas enregistré : ' + e.message); tous('.pn .btn').forEach(function (b) { b.disabled = false; }); });
    }
    $('e-ok').onclick = function () {
      var n = construire(); if (!n) return;
      var anN = anneeIso(deYmd(n.date)), ops = [];
      if (c && c._an !== anN) { ops.push({ a: 'supprimer', annee: c._an, id: c.id }); n.id = ''; }
      ops.push({ a: 'enregistrer', annee: anN, chantier: n });
      envoyer(ops, c ? 'Chantier modifié' : 'Chantier ajouté');
    };
    if (c) {
      $('e-dup').onclick = function () {
        var d = deYmd(x.date), l = plus(d, d.getDay() === 5 ? 3 : 1), n = construire(ymd(l)); if (!n) return;
        n.id = ''; envoyer([{ a: 'enregistrer', annee: anneeIso(l), chantier: n }], 'Copié au ' + jourLong(ymd(l)));
      };
      $('e-del').onclick = function () { if (confirm('Supprimer « ' + c.titre + ' » du ' + jourLong(c.date) + ' ?')) envoyer([{ a: 'supprimer', annee: c._an, id: c.id }], 'Chantier supprimé'); };
    }
    if (!c) $('e-t').focus();
  }

  /* ---------- menu ---------- */
  function ecranMoi() {
    app.innerHTML = '<div class="wrap"><div class="menu"><h3 style="margin:0">Planning de pose · ' + (edition() ? 'Édition' : 'Lecture seule') + '</h3>' +
      '<a class="btn sec" href="#/">‹ Retour au planning</a>' +
      '<button class="btn sec" id="rel">Recharger le planning</button>' +
      (A.demo() && edition() ? '<button class="btn sec" id="zero">Remettre la démo à zéro</button>' : '') +
      '<button class="btn danger" id="out">Se déconnecter (changer de code)</button>' +
      '<p class="mute petit">Version ' + esc(C.VERSION) + (A.demo() ? ' · mode démo' : '') + ' · <a href="' + esc(C.HUB) + '">Retour au hub</a></p></div></div>';
    $('rel').onclick = function () { ANNEES = {}; D = null; location.hash = '#/'; };
    if ($('zero')) $('zero').onclick = function () { if (confirm('Effacer toutes les modifications faites en démo ?')) { window.PMX_SIMU.remettreAZero(); ANNEES = {}; D = null; location.hash = '#/'; } };
    $('out').onclick = function () { A.deconnecter(); D = null; ANNEES = {}; location.hash = ''; ecranCode(); };
  }

  /* ---------- navigation ---------- */
  function route() {
    var s = A.session();
    if (!s.jeton) return ecranCode();
    if (!D) return recharger();
    var pan = document.querySelector('.panneau'); if (pan) pan.remove();
    if (location.hash === '#/moi') return ecranMoi();
    if (etat.duree === 'mois') etat.debut = premier(etat.debut);
    if (depuisHub) {   // ouvre le chantier à venir (sinon le plus récent) qui porte ce n° de dossier
      var n = depuisHub; depuisHub = '';
      var l = tousChantiers().filter(function (c) { return c.dossier === n; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var x = l.filter(function (c) { return c.date >= aujYmd(); })[0] || l[l.length - 1];
      history.replaceState(null, '', location.pathname);
      if (x) { etat.debut = etat.duree === 'mois' ? premier(deYmd(x.date)) : lundiDe(deYmd(x.date)); return assurer(periode()).then(function () { ecranGrille(); fiche(cleCh(x)); }); }
      afficher(); return setTimeout(function () { toast('Dossier ' + n + ' : aucune pose au planning'); }, 300);
    }
    afficher();
  }
  function recharger() {
    app.innerHTML = '<p class="mute centre" style="padding:40px">Chargement du planning…</p>';
    A.charger().then(function (d) { garder(d); D = ANNEES[d.annee]; route(); })
      .catch(function (e) { if (e.code === 'code') { A.deconnecter(); ecranCode('Le code a changé, saisis le nouveau.'); } else app.innerHTML = '<div class="vide" style="margin:20px">' + esc(e.message) + '<br><button class="btn" onclick="location.reload()">Réessayer</button></div>'; });
  }
  window.addEventListener('hashchange', route);
  route();
})();
