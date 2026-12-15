/* ============================================================================
   nube.js · Lectura del repertorio y la lista semanal desde Firebase
   ----------------------------------------------------------------------------
   Lo usa la app pública (index.html). SOLO LEE: no necesita login ni la
   librería de Firebase; pide los datos por la dirección web de la base.

   Orden de confianza al abrir la app:
     1. La nube (lo último que publicaste desde el panel).
     2. La última copia de la nube guardada en este celular (sin internet).
     3. js/data/canciones.js y js/config.js (los archivos del repo).

   Mientras la app está abierta, cada 2 minutos y al volver a ella se mira si
   cambió algo (una consulta chiquita). No se deja una conexión abierta por
   celular a propósito: el plan gratis admite 100 conexiones simultáneas y
   esas quedan para las sesiones Director/Oyente.
   ============================================================================ */
(function () {
  'use strict';

  var BASE = 'https://cancionero-sesiones-default-rtdb.firebaseio.com/publico';
  var CLAVE = 'cancionero.nube.v1';
  var CADA_MS = 120000;
  var actual = null;

  function guardarCopia(d) {
    try { window.localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (e) { /* sin copia */ }
  }
  function leerCopia() {
    try { return JSON.parse(window.localStorage.getItem(CLAVE) || 'null'); } catch (e) { return null; }
  }

  function pedir(ruta, ms) {
    if (!window.fetch) { return Promise.reject(new Error('sin fetch')); }
    var ctrl = window.AbortController ? new AbortController() : null;
    var reloj = setTimeout(function () { if (ctrl) { ctrl.abort(); } }, ms || 4000);
    return fetch(BASE + ruta + '.json', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        clearTimeout(reloj);
        if (!r.ok) { throw new Error('HTTP ' + r.status); }
        return r.json();
      }, function (e) { clearTimeout(reloj); throw e; });
  }

  /* La base devuelve una lista como objeto {"0":…,"1":…} si le falta algún
     número. Se vuelve a convertir en lista para que la app no lo note. */
  function comoLista(x) {
    if (Array.isArray(x)) { return x.filter(function (v) { return v != null; }); }
    if (x && typeof x === 'object') {
      return Object.keys(x).sort(function (a, b) { return a - b; }).map(function (k) { return x[k]; });
    }
    return [];
  }
  function normalizar(d) {
    if (!d || typeof d !== 'object') { return null; }
    if (d.repertorio) {
      d.repertorio.canciones = comoLista(d.repertorio.canciones).map(function (c) {
        c.diapositivas = comoLista(c && c.diapositivas);
        return c;
      });
    }
    if (d.listaSemanal) {
      d.listaSemanal.semanas = comoLista(d.listaSemanal.semanas).map(function (s) {
        s.ids = comoLista(s && s.ids);
        return s;
      });
    }
    return d;
  }

  function leer() {
    return pedir('', 4000)
      .then(function (d) {
        d = normalizar(d);
        if (d) { actual = d; guardarCopia(d); }
        return d;
      })
      .catch(function () {
        actual = normalizar(leerCopia());
        return actual;
      });
  }

  function revisar(alCambiar) {
    Promise.all([pedir('/repertorio/version', 4000), pedir('/listaSemanal', 4000)])
      .then(function (r) {
        var verRep = r[0];
        var lista = r[1];
        var antes = actual || {};
        var cambioLista = !!lista && (!antes.listaSemanal || lista.version !== antes.listaSemanal.version);
        var cambioRep = verRep != null && (!antes.repertorio || verRep !== antes.repertorio.version);
        if (!cambioLista && !cambioRep) { return; }

        var paso = cambioRep ? pedir('/repertorio', 10000) : Promise.resolve(antes.repertorio);
        return paso.then(function (rep) {
          var nuevo = normalizar({ repertorio: rep, listaSemanal: lista || antes.listaSemanal });
          actual = nuevo;
          guardarCopia(nuevo);
          alCambiar(nuevo);
        });
      })
      .catch(function () { /* sin internet: se sigue con lo que hay */ });
  }

  function vigilar(alCambiar) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { revisar(alCambiar); }
    });
    setInterval(function () {
      if (document.visibilityState === 'visible') { revisar(alCambiar); }
    }, CADA_MS);
  }

  window.CANCIONERO_NUBE = { leer: leer, vigilar: vigilar };
})();
