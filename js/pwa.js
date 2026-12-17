/* ============================================================================
   pwa.js · Instalación como app
   ----------------------------------------------------------------------------
   1. Registra el service worker (sw.js) para que la app abra sin conexión.
   2. Muestra el enlace «Instalar app» del pie SIEMPRE que la app no esté ya
      instalada, y al tocarlo:
        · si el navegador ofrece su cuadro de instalación (Chrome / Edge en
          Android y compu), lo abre;
        · si no lo ofrece, explica cómo hacerlo EN ESE navegador.

   Por qué «a veces no dejaba instalar» (revisado 2026-12-16): la app cumple
   todo lo que pide Chrome (sin errores de instalabilidad), pero el enlace solo
   aparecía cuando Chrome mandaba su aviso. No lo manda, o no existe, en:
     · el navegador interno de WhatsApp, Instagram, Facebook, Telegram… (no
       pueden instalar nada: hay que abrir el enlace en Chrome o Safari);
     · Samsung Internet, Firefox, Opera y otros (se instala desde su menú);
     · Chrome si la persona cerró el aviso antes (lo esconde por un tiempo);
     · iPhone y iPad (Safari y Chrome se instalan desde «Compartir»).
   En todos esos casos ahora se ven los pasos.
   ============================================================================ */
(function () {
  'use strict';

  /* --- 1 · Service worker ------------------------------------------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* sin PWA, la web sigue igual */ });
    });
  }

  /* --- 2 · Enlace «Instalar app» ------------------------------------------ */
  var yaInstalada =
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  if (yaInstalada) { return; }

  var ua = navigator.userAgent || '';
  var esIOS = /iphone|ipad|ipod/i.test(ua) ||
              (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var esAndroid = /android/i.test(ua);
  var esInterno = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Telegram|TikTok|Snapchat|; wv\)/i.test(ua);
  var esSamsung = /SamsungBrowser/i.test(ua);
  var esFirefox = /Firefox|FxiOS/i.test(ua);
  var esOpera = /OPR\/|Opera/i.test(ua);
  var esChromeIOS = /CriOS/i.test(ua);
  var esEdge = /Edg/i.test(ua);

  function pasos() {
    if (esInterno) {
      return 'Estás dentro de otra app (WhatsApp, Instagram…), y desde ahí no se puede instalar. ' +
        'Tocá los tres puntos o el botón de compartir y elegí «Abrir en el navegador» ' +
        '(Chrome en Android, Safari en iPhone). Ahí volvé a tocar «Instalar app».';
    }
    if (esIOS && esChromeIOS) {
      return 'En Chrome del iPhone: tocá el botón Compartir (el cuadrado con flecha, arriba a la derecha) ' +
        'y elegí «Agregar a pantalla de inicio». Si no aparece, abrí esta página en Safari.';
    }
    if (esIOS) {
      return 'En Safari: tocá el botón Compartir (el cuadrado con la flecha hacia arriba) ' +
        'y elegí «Agregar a pantalla de inicio».';
    }
    if (esSamsung) {
      return 'En Samsung Internet: tocá el menú (las tres rayas, abajo a la derecha) → ' +
        '«Agregar página a» → «Pantalla de inicio».';
    }
    if (esFirefox) {
      return 'En Firefox: tocá el menú (los tres puntos) y elegí «Instalar» ' +
        'o «Agregar a la pantalla de inicio».';
    }
    if (esOpera) {
      return 'En Opera: tocá el menú y elegí «Agregar a» → «Pantalla de inicio».';
    }
    if (esAndroid) {
      return 'En Chrome: tocá el menú (los tres puntos, arriba a la derecha) y elegí ' +
        '«Instalar app» o «Agregar a la pantalla principal».';
    }
    if (esEdge) {
      return 'En Edge: menú (los tres puntos) → «Aplicaciones» → «Instalar este sitio como una aplicación».';
    }
    return 'En Chrome o Edge de la compu: tocá el ícono de instalar al final de la barra de direcciones ' +
      '(una pantallita con una flecha), o el menú → «Instalar Cancionero».';
  }

  function iniciar() {
    var boton = document.getElementById('btn-instalar');
    var ayuda = document.getElementById('instalar-ayuda');
    if (!boton) { return; }

    var evento = null; // el aviso de instalación que guarda Chrome/Edge
    boton.hidden = false;

    window.addEventListener('beforeinstallprompt', function (ev) {
      ev.preventDefault();      // se pospone para mostrarlo al tocar el enlace
      evento = ev;
    });

    window.addEventListener('appinstalled', function () {
      evento = null;
      boton.hidden = true;
      if (ayuda) { ayuda.hidden = true; }
    });

    boton.addEventListener('click', function () {
      if (evento) {
        evento.prompt();
        evento.userChoice.then(function (r) {
          evento = null;         // el aviso solo se puede usar una vez
          if (r && r.outcome === 'accepted') { boton.hidden = true; }
        });
        return;
      }
      if (ayuda) {
        ayuda.textContent = pasos();
        ayuda.hidden = !ayuda.hidden;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
