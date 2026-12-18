/* =====================================================================
   pmx-planning · app.js — planning de pose, LECTURE SEULE
     #/semaine     Semaine : lignes du tableur (poseurs, sous-traitants…) x jours, absents en bas
     #/equipe      Mon planning : la semaine d'une ligne (poseur), jour par jour, pour le téléphone
     #/chantiers   Chantiers : recherche (client, ville, commercial, n° de dossier)
     #/preparer    À préparer : poses des 10 prochains jours pas encore « prêt à poser »
     #/chantier/ID fiche chantier (étapes de prod, nacelle, équipes, liens Suivi de prod / Atelier)
   Le planning se modifie encore dans le tableur (Cyril). L'appli ne fait que le lire.
   ===================================================================== */
(function () {
  'use strict';

  var A = window.PMX_API, C = window.PMX_CONFIG, app = document.getElementById('app');
  var ANNEES = {};          // données par onglet (année)
  var D = null;             // onglet de l'année en cours (lignes, commerciaux, étapes…)
  var etat = { lundi: lundiDe(new Date()), ligne: '', q: '', com: '', tout: false, quand: 'avenir' };
  try { etat.ligne = localStorage.getItem('pmx-planning-ligne') || ''; } catch (e) {}
  var depuisHub = new URLSearchParams(location.search).get('dossier') || '';   // lien du hub : ?dossier=N

  var GROUPES = [['pose', 'Poseurs'], ['prevoir', 'À prévoir'], ['st', 'Sous-traitants'], ['atelier', 'Hors pose'], ['vehicule', 'Véhicules'], ['autre', 'Autres']];
  var TYPES = { mix: 'Enseigne + numérique', ens: 'Enseigne seule', num: 'Numérique seul', pose: 'Pose uniquement', nc: 'Non classé' };
  var ONGLETS = [['semaine', 'Semaine'], ['equipe', 'Mon planning'], ['chantiers', 'Chantiers'], ['preparer', 'À préparer']];
  var PROFILS = {
    'Bureau':     { onglets: ['semaine', 'preparer', 'chantiers', 'equipe'], sous: 'Toute la semaine, ce qui reste à préparer' },
    'Poseur':     { onglets: ['equipe', 'semaine', 'chantiers'], sous: 'Mes chantiers, jour par jour' },
    'Commercial': { onglets: ['chantiers', 'semaine', 'preparer'], sous: 'Mes chantiers, dates et état' },
    'Atelier':    { onglets: ['preparer', 'semaine', 'chantiers'], sous: 'Ce qui part en pose bientôt' }
  };
  function profil() { return PROFILS[A.session().prenom] || PROFILS['Bureau']; }

  /* ---------- outils ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function tous(sel) { return [].slice.call(document.querySelectorAll(sel)); }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function deYmd(s) { var m = String(s).split('-'); return new Date(+m[0], +m[1] - 1, +m[2], 12); }
  function lundiDe(d) { var x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function plus(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function anneeIso(lundi) { return plus(lundi, 3).getFullYear(); }   // l'onglet 2026 commence le lundi de la semaine 1
  function numSemaine(lundi) { var j = plus(lundi, 3), j1 = new Date(j.getFullYear(), 0, 4, 12); return 1 + Math.round((j - lundiDe(j1)) / 6048e5); }
  function aujYmd() { return ymd(new Date()); }
  var JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var JOURS_L = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  function jourCourt(s) { var d = deYmd(s); return JOURS[d.getDay()] + ' ' + d.getDate() + '/' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function jourLong(s) { var d = deYmd(s); return JOURS_L[d.getDay()] + ' ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); }
  function ecartJours(s) { return Math.round((deYmd(s) - deYmd(aujYmd())) / 864e5); }
  var tt; function toast(t) { var el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(tt); tt = setTimeout(function () { el.hidden = true; }, 2600); }
  function chips(id, liste, actif) {
    return '<div class="chips" id="' + id + '">' + liste.map(function (c) { return '<button class="chip' + (actif === c[0] ? ' on' : '') + '" data-v="' + esc(c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>';
  }
  function surChips(id, fn) { tous('#' + id + ' .chip').forEach(function (b) { b.onclick = function () { tous('#' + id + ' .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); fn(b.getAttribute('data-v')); }; }); }

  /* ---------- données (tous onglets chargés) ---------- */
  function tousChantiers() { var l = []; Object.keys(ANNEES).forEach(function (a) { l = l.concat(ANNEES[a].chantiers); }); return l; }
  function toutesAbsences() { var l = []; Object.keys(ANNEES).forEach(function (a) { l = l.concat(ANNEES[a].absences); }); return l; }
  function chantier(id) { var a = id.split(':'); var d = ANNEES[a[0]]; return d && d.chantiers.filter(function (c) { return c.id === a[1]; })[0]; }
  function cleCh(c) { return c._an + ':' + c.id; }
  function lignesDe(an) { return (ANNEES[an] || D).lignes; }
  function nomLigne(id, an) { var l = lignesDe(an).filter(function (x) { return x.id === id; })[0]; return l ? l.nom : id; }
  function preparer(d) { d.chantiers.forEach(function (c) { c._an = d.annee; }); return d; }
  function assurer(lundi) {   // charge les onglets nécessaires à cette semaine
    var ans = [anneeIso(lundi)], manq = ans.filter(function (a) { return !ANNEES[a]; });
    if (!manq.length) return Promise.resolve();
    return Promise.all(manq.map(function (a) { return A.charger(a).then(function (d) { ANNEES[a] = preparer(d); }); }));
  }
  function nbFaites(c) { return c.etapes.filter(Boolean).length; }
  function pret(c) { return c.pasFab || !!c.etapes[3]; }
  function etatCh(c) {
    if (c.pasFab) return { cl: 'gris', t: 'Pose seule' };
    if (pret(c)) return { cl: 'ok', t: 'Prêt à poser' };
    var n = nbFaites(c); if (!n) return { cl: 'gris', t: 'Pas lancé' };
    return { cl: '', t: ['', 'Lancé', 'BE OK', 'Fabriqué'][n] || 'En cours' };
  }
  function nomsComs(c) { return c.coms.map(function (k) { return D.commerciaux[k] || k.toUpperCase(); }); }
  function pastilles(c, liste) {
    if (c.pasFab) return liste ? '' : '<span class="pts sf" title="Pas de fabrication">pose seule</span>';
    if (!c.aPoints && !nbFaites(c)) return '';
    return '<span class="pts">' + c.etapes.map(function (e, i) {
      return '<i class="' + (e ? 'f' : '') + '" title="' + esc(D.etapesNoms[i] + (e ? ' ✓' + (e.q ? ' ' + e.q : '') : '')) + '"></i>';
    }).join('') + '</span>';
  }
  function nacelleHtml(n) {
    if (!n) return '';
    var ok = /ok/i.test(n), t = n.replace(/\s+/g, ' ').replace(/\s*-\s*OK$/i, '').replace(/^nacelle\s*/i, '') || 'nacelle';
    return '<span class="nac' + (ok ? ' ok' : ' att') + '">⬆ ' + esc(ok ? t : 'nacelle à réserver') + '</span>';
  }

  /* ---------- accès ---------- */
  function gate(contenu) { app.innerHTML = '<div id="gate"><div class="gbg"></div><div class="gate-box"><img class="glogo" src="img/logo.png" alt="Publimax">' + contenu + '</div></div>'; }
  function ecranCode(msg) {
    gate('<h2>Planning de pose</h2><p class="gsub">Qui pose quoi, où et quand, lu dans le planning</p>' +
      '<form class="gcard" id="f">' + (A.demo() ? '<div class="gdemo">Mode démo : le code est <b>' + esc(window.PMX_SIMU.CODE) + '</b></div>' : '') +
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
      A.connecter(c).then(function (d) { D = preparer(d); ANNEES[d.annee] = D; ecranQui(); })
        .catch(function (err) { ecranCode(/fetch|network/i.test(err.message) ? 'Pas de réseau.' : err.message); });
    };
  }
  function ecranQui() {
    gate('<h2>Qui es-tu ?</h2><p class="gsub">Tout le monde voit tout. Le profil choisit seulement l\'écran d\'arrivée.</p><div class="gcard"><div class="prenoms">' +
      Object.keys(PROFILS).map(function (p) { return '<button data-p="' + esc(p) + '">' + esc(p) + '<small>' + esc(PROFILS[p].sous) + '</small></button>'; }).join('') + '</div></div>');
    tous('.prenoms button').forEach(function (b) {
      b.onclick = function () { A.majSession({ prenom: b.getAttribute('data-p') }); location.hash = '#/' + profil().onglets[0]; route(); };
    });
  }

  /* ---------- cadre commun ---------- */
  function cadre(onglet, haut, corps, large) {
    var s = A.session(), ordre = profil().onglets;
    app.innerHTML = '<div class="wrap ' + (large ? 'xl' : 'large') + '">' +
      '<header class="head"><div class="logos"><img src="img/logo.png" alt="Publimax"><h1>Planning de pose</h1></div>' +
      '<div class="sync"><span class="dot ' + (D.horsLigne ? 'off' : 'on') + '"></span><span>' + (D.horsLigne ? 'Hors réseau · données du ' + new Date(D.horsLigne).toLocaleString('fr-FR') : A.demo() ? 'Démo · chantiers fictifs' : 'Lu dans le planning · lecture seule') + '</span>' +
      '<a class="qui" href="#/moi"><b>' + esc(s.prenom) + '</b> ▾</a></div></header>' +
      (A.demo() ? '<div class="demo-bar">Mode démo : clients, villes et n° de dossier fictifs. Le vrai planning n\'est ni lu ni modifié.</div>' : '') +
      '<div class="top"><nav class="tabs">' + ordre.map(function (k) {
        var o = ONGLETS.filter(function (x) { return x[0] === k; })[0];
        return '<a class="tab' + (onglet === k ? ' on' : '') + '" href="#/' + k + '">' + o[1] + '</a>';
      }).join('') + '</nav>' + (haut || '') + '</div>' + corps + '</div>';
    tous('[data-ch]').forEach(function (el) { el.onclick = function (e) { e.preventDefault(); fiche(el.getAttribute('data-ch')); }; });
  }
  function navSemaine() {
    var l = etat.lundi, s = plus(l, 5);
    return '<div class="nav-sem"><button class="btn sec small" id="prec" aria-label="Semaine précédente">‹</button>' +
      '<div class="sem"><b>Semaine ' + numSemaine(l) + '</b><span>' + l.getDate() + ' ' + l.toLocaleDateString('fr-FR', { month: 'short' }) + ' → ' + s.getDate() + ' ' + s.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) + '</span></div>' +
      '<button class="btn sec small" id="suiv" aria-label="Semaine suivante">›</button>' +
      (ymd(l) !== ymd(lundiDe(new Date())) ? '<button class="btn small" id="auj">Aujourd\'hui</button>' : '') + '</div>';
  }
  function brancherNav(ecran) {
    function aller(n) { etat.lundi = n; assurer(n).then(ecran).catch(function (e) { toast(e.message); }); }
    $('prec').onclick = function () { aller(plus(etat.lundi, -7)); };
    $('suiv').onclick = function () { aller(plus(etat.lundi, 7)); };
    if ($('auj')) $('auj').onclick = function () { aller(lundiDe(new Date())); };
  }
  function joursSemaine(liste) {   // lundi → vendredi, samedi seulement s'il y a quelque chose
    var j = [0, 1, 2, 3, 4].map(function (i) { return ymd(plus(etat.lundi, i)); }), sam = ymd(plus(etat.lundi, 5));
    if (liste.some(function (c) { return c.date === sam; })) j.push(sam);
    return j;
  }
  function carteMini(c) {
    return '<a class="ch t-' + c.type + (c.lance ? ' lance' : '') + '" href="#" data-ch="' + esc(cleCh(c)) + '">' +
      (c.heures.length ? '<span class="h">' + esc(c.heures.join(' · ')) + '</span>' : '') +
      '<b>' + esc(c.titre) + '</b>' + (c.ville ? '<span class="v">' + esc(c.ville) + '</span>' : '') +
      '<span class="pied">' + pastilles(c) + (c.coms.length ? '<span class="com">' + esc(c.coms.join(' ').toUpperCase()) + '</span>' : '') + '</span></a>';
  }

  /* =================== SEMAINE =================== */
  function ecranSemaine() {
    var ch = tousChantiers(), jours = joursSemaine(ch), auj = aujYmd();
    var semaine = ch.filter(function (c) { return jours.indexOf(c.date) >= 0; });
    var abs = toutesAbsences().filter(function (a) { return jours.indexOf(a.date) >= 0; });
    var lignes = lignesDe(anneeIso(etat.lundi));
    var corps = '<div class="table-zone planning"><table class="pl"><thead><tr><th class="lg"></th>' + jours.map(function (j) {
      return '<th class="' + (j === auj ? 'auj' : '') + '">' + jourCourt(j) + '</th>';
    }).join('') + '</tr></thead><tbody>';
    GROUPES.forEach(function (g) {
      var lg = lignes.filter(function (l) { return l.groupe === g[0]; });
      if (!etat.tout && g[0] !== 'pose') lg = lg.filter(function (l) { return semaine.some(function (c) { return c.lignes.indexOf(l.id) >= 0; }); });
      if (!lg.length) return;
      corps += '<tr class="grp"><td colspan="' + (jours.length + 1) + '"><span>' + g[1] + '</span></td></tr>';
      lg.forEach(function (l) {
        corps += '<tr><th class="lg">' + esc(l.nom) + '</th>' + jours.map(function (j) {
          var ici = semaine.filter(function (c) { return c.date === j && c.lignes.indexOf(l.id) >= 0; });
          var a = abs.filter(function (x) { return x.date === j && x.ligne === l.id; });
          var nac = ici.map(function (c) { return c.nacelles[l.id]; }).filter(Boolean)[0];
          return '<td class="' + (j === auj ? 'auj' : '') + '">' + ici.map(carteMini).join('') +
            a.map(function (x) { return '<span class="absl">' + esc(x.motif) + '</span>'; }).join('') + nacelleHtml(nac) + '</td>';
        }).join('') + '</tr>';
      });
    });
    corps += '<tr class="grp"><td colspan="' + (jours.length + 1) + '"><span>Absents</span></td></tr><tr class="abs"><th class="lg">Personnel</th>' + jours.map(function (j) {
      var a = abs.filter(function (x) { return x.date === j && !x.ligne; });
      return '<td class="' + (j === auj ? 'auj' : '') + '">' + (a.length ? a.map(function (x) { return '<span class="absn" title="' + esc(x.motif) + '">' + esc(x.nom) + ' <small>' + esc(x.motif) + '</small></span>'; }).join('') : '<span class="mute">—</span>') + '</td>';
    }).join('') + '</tr></tbody></table></div>' +
      '<div class="legende">' + Object.keys(TYPES).map(function (t) { return '<span><i class="t-' + t + '"></i>' + TYPES[t] + '</span>'; }).join('') +
      '<span><b class="rouge">Titre rouge</b> = lancé</span><span>' + '<span class="pts"><i class="f"></i><i class="f"></i><i></i><i></i></span> étapes de prod</span></div>';
    cadre('semaine', navSemaine() + '<label class="tout"><input type="checkbox" id="tout"' + (etat.tout ? ' checked' : '') + '> Afficher aussi les lignes vides</label>', corps, true);
    brancherNav(ecranSemaine);
    $('tout').onchange = function () { etat.tout = this.checked; ecranSemaine(); };
    var a = document.querySelector('th.auj'); if (a && a.scrollIntoView && innerWidth < 700) a.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  /* =================== MON PLANNING (une ligne, pour le téléphone) =================== */
  function ecranEquipe() {
    var lignes = lignesDe(anneeIso(etat.lundi)).filter(function (l) { return l.groupe === 'pose' || l.groupe === 'st'; });
    if (!lignes.some(function (l) { return l.id === etat.ligne; })) etat.ligne = (lignes[0] || {}).id || '';
    var ch = tousChantiers(), jours = joursSemaine(ch), auj = aujYmd();
    var ici = ch.filter(function (c) { return jours.indexOf(c.date) >= 0 && c.lignes.indexOf(etat.ligne) >= 0; });
    var abs = toutesAbsences().filter(function (a) { return jours.indexOf(a.date) >= 0 && a.ligne === etat.ligne; });
    var corps = jours.map(function (j) {
      var l = ici.filter(function (c) { return c.date === j; }), a = abs.filter(function (x) { return x.date === j; });
      return '<div class="ray' + (j === auj ? ' auj' : '') + '">' + jourLong(j) + (j === auj ? '<span class="badge ok">aujourd\'hui</span>' : '') + '</div>' +
        (a.length ? a.map(function (x) { return '<div class="vide petit">' + esc(x.motif) + '</div>'; }).join('') : '') +
        (l.length ? '<div class="liste-j">' + l.map(function (c) {
          var avec = c.lignes.filter(function (id) { return id !== etat.ligne; }).map(function (id) { return nomLigne(id, c._an); });
          var e = etatCh(c);
          return '<a class="item jch t-' + c.type + '" href="#" data-ch="' + esc(cleCh(c)) + '">' +
            '<span class="l1"><span class="ref' + (c.lance ? ' rouge' : '') + '">' + (c.heures.length ? '<span class="h">' + esc(c.heures[0]) + '</span> ' : '') + esc(c.titre) + '</span><span class="badge ' + e.cl + '">' + e.t + '</span></span>' +
            '<span class="sub">' + esc(c.texte) + '</span>' +
            '<span class="sub">' + (avec.length ? 'Avec ' + esc(avec.join(', ')) + ' · ' : '') + (nomsComs(c).length ? 'Commercial : ' + esc(nomsComs(c).join(', ')) : '') + '</span>' +
            '<span class="pied">' + pastilles(c, true) + nacelleHtml(c.nacelles[etat.ligne]) + '</span></a>';
        }).join('') + '</div>' : (a.length ? '' : '<div class="vide petit">Rien de prévu</div>'));
    }).join('');
    cadre('equipe', navSemaine() + chips('cl', lignes.map(function (l) { return [l.id, esc(l.nom)]; }), etat.ligne), corps);
    brancherNav(ecranEquipe);
    surChips('cl', function (v) { etat.ligne = v; try { localStorage.setItem('pmx-planning-ligne', v); } catch (e) {} ecranEquipe(); });
  }

  /* =================== CHANTIERS (recherche) =================== */
  function regrouper(liste) {   // un chantier sur plusieurs jours = une seule ligne
    var par = {}, out = [];
    liste.forEach(function (c) {
      var k = c.texte + '|' + c.lignes.join(',');
      var g = par[k];
      if (g && ecartEntre(g.fin, c.date) <= 3) { g.fin = c.date; g.ids.push(cleCh(c)); return; }
      g = par[k] = { c: c, debut: c.date, fin: c.date, ids: [cleCh(c)] }; out.push(g);
    });
    return out;
  }
  function ecartEntre(a, b) { return Math.round((deYmd(b) - deYmd(a)) / 864e5); }
  function quandTxt(g) { return g.debut === g.fin ? jourCourt(g.debut) : jourCourt(g.debut) + ' → ' + jourCourt(g.fin); }
  function ligneChantier(g, extra) {
    var c = g.c, e = etatCh(c), eq = c.lignes.map(function (id) { return nomLigne(id, c._an); }).join(' + ');
    var urg = !pret(c) && ecartJours(c.date) >= 0 && ecartJours(c.date) <= 3 ? ' np' : '';
    return '<a class="item' + urg + '" href="#" data-ch="' + esc(g.ids[0]) + '">' +
      '<span class="l1"><span class="ref' + (c.lance ? ' rouge' : '') + '">' + (c.dossier ? '<span class="num">' + esc(c.dossier) + '</span> ' : '') + esc(c.titre) + '</span><span class="badge ' + e.cl + '">' + e.t + '</span></span>' +
      '<span class="sub"><b>' + quandTxt(g) + '</b> · ' + esc(eq) + (c.ville ? ' · ' + esc(c.ville) : '') + (nomsComs(c).length ? ' · ' + esc(nomsComs(c).join(', ')) : '') + '</span>' +
      '<span class="pied"><span class="tp t-' + c.type + '">' + TYPES[c.type] + '</span>' + pastilles(c, true) + (extra || '') + '</span></a>';
  }
  function ecranChantiers() {
    var coms = Object.keys(D.commerciaux);
    cadre('chantiers', '<div class="filtres"><input class="search" id="q" type="search" placeholder="Client, ville, n° de dossier" value="' + esc(etat.q) + '">' +
      chips('cq', [['avenir', 'À venir'], ['semaine', 'Cette semaine'], ['passe', 'Passés']], etat.quand) +
      chips('cc', [['', 'Tous les commerciaux']].concat(coms.map(function (k) { return [k, esc(D.commerciaux[k])]; })), etat.com) + '</div>',
      '<div id="liste"></div><p class="mute petit">Un chantier sur plusieurs jours apparaît une seule fois. Touche-le pour la fiche.</p>');
    function appliquer() {
      etat.q = $('q').value;
      var q = etat.q.trim().toLowerCase(), auj = aujYmd(), lun = ymd(lundiDe(new Date())), dim = ymd(plus(lundiDe(new Date()), 6));
      var l = tousChantiers().filter(function (c) {
        if (etat.com && c.coms.indexOf(etat.com) < 0) return false;
        if (etat.quand === 'avenir' && c.date < auj) return false;
        if (etat.quand === 'passe' && c.date >= auj) return false;
        if (etat.quand === 'semaine' && (c.date < lun || c.date > dim)) return false;
        return !q || (c.texte + ' ' + c.dossier + ' ' + nomsComs(c).join(' ')).toLowerCase().indexOf(q) >= 0;
      }).sort(function (a, b) { return a.date < b.date ? (etat.quand === 'passe' ? 1 : -1) : a.date > b.date ? (etat.quand === 'passe' ? -1 : 1) : 0; });
      var g = regrouper(l);
      $('liste').innerHTML = g.length ? g.slice(0, 150).map(function (x) { return ligneChantier(x); }).join('') + (g.length > 150 ? '<div class="vide petit">' + (g.length - 150) + ' de plus : affine la recherche.</div>' : '') : '<div class="vide">Aucun chantier ne correspond.</div>';
      tous('#liste [data-ch]').forEach(function (el) { el.onclick = function (e) { e.preventDefault(); fiche(el.getAttribute('data-ch')); }; });
    }
    $('q').oninput = appliquer;
    surChips('cq', function (v) { etat.quand = v; appliquer(); });
    surChips('cc', function (v) { etat.com = v; appliquer(); });
    appliquer();
  }

  /* =================== À PRÉPARER (atelier, bureau) =================== */
  function ecranPreparer() {
    var auj = aujYmd(), fin = ymd(plus(new Date(), 14));
    var l = tousChantiers().filter(function (c) { return c.date >= auj && c.date <= fin && !c.pasFab && c.aPoints; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var g = regrouper(l), pas = g.filter(function (x) { return !pret(x.c); }), ok = g.length - pas.length;
    var urg = pas.filter(function (x) { return ecartJours(x.debut) <= 3; }).length;
    cadre('preparer', '',
      '<div class="kpis big"><div class="np"><b>' + urg + '</b><span>Pas prêts, pose ≤ 3 jours</span></div><div class="ac"><b>' + pas.length + '</b><span>Pas prêts sur 14 jours</span></div>' +
      '<div class="ok"><b>' + ok + '</b><span>Prêts à poser</span></div><div><b>' + g.length + '</b><span>Poses avec fabrication</span></div></div>' +
      (pas.length ? '<div class="ray">Pas encore prêts à poser</div><div id="liste">' + pas.map(function (x) {
        var n = ecartJours(x.debut);
        return ligneChantier(x, '<span class="badge ' + (n <= 3 ? 'res' : '') + '">' + (n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : 'dans ' + n + ' j') + '</span>');
      }).join('') + '</div>' : '<div class="vide">Tout est prêt pour les 14 prochains jours.</div>') +
      '<p class="mute petit">Les étapes viennent de l\'appli « Suivi production » (pastilles du planning). Les poses sans fabrication sont exclues.</p>');
  }

  /* =================== FICHE CHANTIER =================== */
  function fiche(cle) {
    var c = chantier(cle); if (!c) return toast('Chantier introuvable');
    var memes = tousChantiers().filter(function (x) { return x.texte === c.texte && x.lignes.join() === c.lignes.join() && Math.abs(ecartEntre(c.date, x.date)) <= 7; })
      .map(function (x) { return x.date; }).sort();
    var e = etatCh(c), coms = nomsComs(c);
    var ov = document.createElement('div'); ov.className = 'panneau';
    ov.innerHTML = '<div class="pn" role="dialog" aria-modal="true">' +
      '<div class="pn-t"><div><b class="' + (c.lance ? 'rouge' : '') + '" style="font-size:18px">' + esc(c.titre) + '</b><small>' + esc(memes.map(jourLong).join(', ')) + '</small></div><button class="x" id="pn-x" aria-label="Fermer">✕</button></div>' +
      '<div class="fiche-ch">' +
        '<div><span class="tp t-' + c.type + '">' + TYPES[c.type] + '</span> <span class="badge ' + e.cl + '">' + e.t + '</span>' + (c.lance ? ' <span class="badge res">Lancé</span>' : '') + '</div>' +
        '<dl>' +
          (c.dossier ? '<dt>N° de dossier</dt><dd class="mono"><b>' + esc(c.dossier) + '</b></dd>' : '') +
          '<dt>Qui pose</dt><dd>' + esc(c.lignes.map(function (id) { return nomLigne(id, c._an); }).join(' + ')) + '</dd>' +
          (c.heures.length ? '<dt>Heures</dt><dd>' + esc(c.heures.join(', ')) + '</dd>' : '') +
          (coms.length ? '<dt>Commercial</dt><dd>' + esc(coms.join(', ')) + '</dd>' : '') +
          (Object.keys(c.nacelles).length ? '<dt>Nacelle</dt><dd>' + Object.keys(c.nacelles).map(function (id) { return nacelleHtml(c.nacelles[id]); }).join(' ') + '</dd>' : '') +
          '<dt>Dans le planning</dt><dd class="brut">' + esc(c.texte) + '</dd>' +
        '</dl>' +
        '<label class="t">Étapes de prod</label>' +
        (c.pasFab ? '<p class="mute">Pas de fabrication : pose seule.</p>' : '<ol class="etapes">' + c.etapes.map(function (x, i) {
          return '<li class="' + (x ? 'f' : '') + '"><i></i><span><b>' + esc(D.etapesNoms[i]) + '</b>' + (x && (x.q || x.d) ? '<small>' + esc([x.q, x.d].filter(Boolean).join(' · ')) + '</small>' : x ? '<small>fait</small>' : '') + '</span></li>';
        }).join('') + '</ol>') +
      '</div>' +
      '<div class="actions">' +
        (c.dossier ? '<a class="btn" href="' + esc(C.SUIVI) + '?dossier=' + encodeURIComponent(c.dossier) + '">Suivi de prod ›</a><a class="btn sec" href="' + esc(C.ATELIER) + '?dossier=' + encodeURIComponent(c.dossier) + '">Atelier (photos) ›</a>' : '<p class="mute petit">Pas de n° de dossier dans le planning : il se renseigne dans l\'appli « Suivi production ».</p>') +
      '</div>' +
      '<p class="mute petit">Lecture seule. Pour changer ce chantier, c\'est dans le planning (Cyril).</p></div>';
    document.body.appendChild(ov);
    function fermer() { ov.remove(); document.removeEventListener('keydown', esc1); }
    function esc1(ev) { if (ev.key === 'Escape') fermer(); }
    document.addEventListener('keydown', esc1);
    $('pn-x').onclick = fermer; ov.onclick = function (ev) { if (ev.target === ov) fermer(); };
  }

  /* ---------- compte ---------- */
  function ecranMoi() {
    cadre('', '', '<div class="menu"><h3 style="margin:0">' + esc(A.session().prenom) + '</h3>' +
      '<button class="btn sec" id="rel">Recharger le planning</button>' +
      '<button class="btn sec" id="qui">Changer de profil</button>' +
      '<button class="btn danger" id="out">Se déconnecter</button>' +
      '<p class="mute petit">Version ' + esc(C.VERSION) + (A.demo() ? ' · mode démo' : '') + ' · lecture seule · <a href="' + esc(C.HUB) + '">Retour au hub</a></p></div>');
    $('rel').onclick = function () { ANNEES = {}; D = null; recharger(true); };
    $('qui').onclick = ecranQui;
    $('out').onclick = function () { A.deconnecter(); D = null; ANNEES = {}; location.hash = ''; ecranCode(); };
  }

  /* ---------- navigation ---------- */
  function route() {
    var s = A.session();
    if (!s.jeton) return ecranCode();
    if (!D) return recharger(false);
    if (!s.prenom || !PROFILS[s.prenom]) return ecranQui();
    var pan = document.querySelector('.panneau'); if (pan) pan.remove();
    var h = location.hash.replace(/^#\/?/, ''), m;
    window.scrollTo(0, 0);
    if (depuisHub) {   // ouvre le chantier à venir (sinon le plus récent) qui porte ce n° de dossier
      var n = depuisHub; depuisHub = '';
      var l = tousChantiers().filter(function (c) { return c.dossier === n; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      var x = l.filter(function (c) { return c.date >= aujYmd(); })[0] || l[l.length - 1];
      if (x) { etat.lundi = lundiDe(deYmd(x.date)); history.replaceState(null, '', location.pathname + '#/' + profil().onglets[0]); route(); return fiche(cleCh(x)); }
      toast('Dossier ' + n + ' : aucune pose au planning');
    }
    if ((m = h.match(/^chantier\/(.+)$/))) { history.replaceState(null, '', '#/' + profil().onglets[0]); route(); return fiche(decodeURIComponent(m[1])); }
    if (h === 'moi') return ecranMoi();
    if (profil().onglets.indexOf(h) < 0) { h = profil().onglets[0]; history.replaceState(null, '', '#/' + h); }
    var f = { semaine: ecranSemaine, equipe: ecranEquipe, chantiers: ecranChantiers, preparer: ecranPreparer }[h];
    assurer(etat.lundi).then(f).catch(function (e) { toast(e.message); f(); });
  }
  function recharger(msg) {
    if (!D) app.innerHTML = '<p class="mute centre" style="padding:40px">Chargement du planning…</p>';
    A.charger().then(function (d) { D = preparer(d); ANNEES[d.annee] = D; route(); if (msg) toast('Planning à jour'); })
      .catch(function (e) { if (e.code === 'code') { A.deconnecter(); ecranCode('Le code a changé, saisis le nouveau.'); } else app.innerHTML = '<div class="vide" style="margin:20px">' + esc(e.message) + '<br><button class="btn" onclick="location.reload()">Réessayer</button></div>'; });
  }
  window.addEventListener('hashchange', route);
  route();
})();
