/* =====================================================================
   pmx-planning · api.js — échanges avec le serveur (ou le faux serveur en démo)
   PMX_API.connecter(code) -> données     PMX_API.charger(annee) -> données de l onglet (réseau, sinon cache)
   PMX_API.action(obj)     -> réponse      (refusée : lecture seule pour l instant)
   Le code d'accès n'est jamais enregistré : seulement son empreinte SHA-256.
   ===================================================================== */
(function () {
  'use strict';
  var C = window.PMX_CONFIG;
  var CLE_SESSION = 'pmx-planning-session', CLE_CACHE = 'pmx-planning-cache-';

  function session() { try { return JSON.parse(localStorage.getItem(CLE_SESSION)) || {}; } catch (e) { return {}; } }
  function majSession(m) { var s = session(); Object.keys(m).forEach(function (k) { s[k] = m[k]; }); localStorage.setItem(CLE_SESSION, JSON.stringify(s)); return s; }
  function deconnecter() { localStorage.removeItem(CLE_SESSION); }
  function hacher(code) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(C.SEL + code.normalize('NFC'))).then(function (h) {
      return [].map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }

  function demo() { return !C.API && !!window.PMX_SIMU; }
  function lire(rep) {
    if (!rep.ok) throw new Error('Serveur : HTTP ' + rep.status);
    return rep.json().then(function (j) {
      if (j && j.error) { var e = new Error(j.error === 'code' ? 'Code refusé' : j.error); e.code = j.error; throw e; }
      return j;
    });
  }
  function get(params, jeton) {
    var j = jeton || session().jeton || '';
    if (demo()) return window.PMX_SIMU.get(params, j);
    if (!C.API) return Promise.reject(new Error('Adresse du serveur non réglée (js/config.js).'));
    var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return fetch(C.API + '?' + q + '&j=' + encodeURIComponent(j) + '&_=' + Date.now(), { redirect: 'follow' }).then(lire);
  }
  function action(obj) {
    obj.j = session().jeton; obj.qui = session().prenom;
    if (demo()) return window.PMX_SIMU.post(obj);
    if (!C.API) return Promise.reject(new Error('Adresse du serveur non réglée (js/config.js).'));
    return fetch(C.API, { method: 'POST', body: JSON.stringify(obj), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow' }).then(lire);
  }

  function garderCache(d) { try { localStorage.setItem(CLE_CACHE + d.annee, JSON.stringify({ date: new Date().toISOString(), d: d })); } catch (e) {} }
  function anneeCourante() { return new Date().getFullYear(); }
  function connecter(code) {
    return hacher(code).then(function (j) { return get({ a: 'init', annee: anneeCourante() }, j).then(function (d) { majSession({ jeton: j }); garderCache(d); return d; }); });
  }
  function charger(annee) {
    annee = annee || anneeCourante();
    return get({ a: 'init', annee: annee }).then(function (d) { garderCache(d); d.horsLigne = false; return d; }).catch(function (e) {
      if (e.code === 'code') throw e;
      var c; try { c = JSON.parse(localStorage.getItem(CLE_CACHE + annee)); } catch (x) {}
      if (!c) throw e; c.d.horsLigne = c.date; return c.d;
    });
  }

  window.PMX_API = { session: session, majSession: majSession, deconnecter: deconnecter, demo: demo, connecter: connecter, charger: charger, action: action, garderCache: garderCache };
})();
