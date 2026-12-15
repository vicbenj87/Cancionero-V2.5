/* ============================================================================
   admin-nav.js · Barra para moverse entre la app, el panel y el editor
   ----------------------------------------------------------------------------
   La cargan panel.html y editor.html. Pone arriba de todo una barra fija con
   tres destinos, siempre los mismos y en el mismo orden, y marca dónde estás:

     Cancionero         → la app que usa la iglesia (index.html)
     Lista del domingo  → el panel (panel.html): lista semanal e historial
     Letras             → el editor (editor.html)

   Trae sus propios estilos (con los colores de la app) para no tocar
   css/editor.css ni css/app.css.
   ============================================================================ */
(function () {
  'use strict';

  var DESTINOS = [
    { href: './',          archivo: 'index.html',  texto: 'Cancionero' },
    { href: 'panel.html',  archivo: 'panel.html',  texto: 'Lista del domingo' },
    { href: 'editor.html', archivo: 'editor.html', texto: 'Letras' }
  ];

  var css =
    '.admin-nav{position:sticky;top:0;z-index:50;flex:0 0 auto;display:flex;align-items:stretch;gap:4px;' +
    'padding:0 12px;background:#0b1020;border-bottom:1px solid rgba(242,237,225,.10);' +
    'overflow-x:auto;scrollbar-width:none;font-family:"Segoe UI",Inter,-apple-system,BlinkMacSystemFont,Arial,sans-serif}' +
    '.admin-nav::-webkit-scrollbar{display:none}' +
    '.admin-nav__marca{display:flex;align-items:center;padding-right:14px;margin-right:6px;' +
    'border-right:1px solid rgba(242,237,225,.10);color:rgba(242,237,225,.55);font-size:.8rem;white-space:nowrap}' +
    '.admin-nav a{display:flex;align-items:center;min-height:48px;padding:0 14px;white-space:nowrap;' +
    'color:rgba(242,237,225,.72);text-decoration:none;font-size:.95rem;border-bottom:2px solid transparent}' +
    '.admin-nav a:hover{color:#f2ede1}' +
    '.admin-nav a:focus-visible{outline:2px solid #e8d29a;outline-offset:-4px}' +
    '.admin-nav a[aria-current="page"]{color:#f2ede1;border-bottom-color:#c9a44c;' +
    'font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-size:1.02rem}' +
    '@media (max-width:520px){.admin-nav__marca{display:none}.admin-nav{padding:0 4px;gap:0}.admin-nav a{padding:0 11px}}';

  function archivoActual() {
    var ultimo = location.pathname.split('/').pop();
    return ultimo === '' ? 'index.html' : ultimo;
  }

  function poner() {
    if (document.querySelector('.admin-nav')) { return; }
    var estilo = document.createElement('style');
    estilo.textContent = css;
    document.head.appendChild(estilo);

    var nav = document.createElement('nav');
    nav.className = 'admin-nav';
    nav.setAttribute('aria-label', 'Secciones del cancionero');

    var marca = document.createElement('span');
    marca.className = 'admin-nav__marca';
    marca.textContent = 'Administración';
    nav.appendChild(marca);

    var actual = archivoActual();
    DESTINOS.forEach(function (d) {
      var a = document.createElement('a');
      a.href = d.href;
      a.textContent = d.texto;
      if (d.archivo === actual) { a.setAttribute('aria-current', 'page'); }
      nav.appendChild(a);
    });

    document.body.insertBefore(nav, document.body.firstChild);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', poner);
  } else {
    poner();
  }
})();
