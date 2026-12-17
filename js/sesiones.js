/* ============================================================================
   sesiones.js · Sesiones en vivo Director / Oyente (como "Music Stand")
   ----------------------------------------------------------------------------
   Uno crea una sesión y la DIRIGE: elige canción, pasa diapositivas o abre la
   letra completa. Los demás se UNEN con su nombre y el código de 6 letras y
   su pantalla lo sigue sola, sin poder tocar nada hasta que salen.

   Cómo se sincroniza: la app ya guarda dónde está en la dirección (#/c/12/3 =
   canción 12, diapositiva 3; #/letra/12 = letra completa). El director sube
   esa dirección a Firebase y los oyentes la copian. Nada más.

   Reglas (decididas por Victor, ver cajones/punto-A-sesiones.md):
     · hasta 5 sesiones a la vez y 15 oyentes por sesión (lo controla la base);
     · nombre automático "Sesión Cancionero N.º N";
     · la sesión se cierra sola tras 30 min sin que el director se mueva
       (cada cambio de canción o diapositiva reinicia la cuenta);
     · si el director se desconecta, la sesión espera 15 min y después muere;
     · el oyente sale cuando quiere; al recargar vuelve a empezar sin sesión.

   La librería de Firebase se descarga SOLO al crear o unirse. Para mostrar
   la lista de sesiones activas basta una consulta corta, sin conexión abierta.
   ============================================================================ */

const BASE = 'https://cancionero-sesiones-default-rtdb.firebaseio.com/sesiones';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const MAX_SALAS = 5;
const MAX_OYENTES = 15;
const VIDA_MS = 30 * 60 * 1000;
const GRACIA_MS = 15 * 60 * 1000;
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // solo mayúsculas, sin 0/O ni 1/I: se dicta y se tipea sin dudas
const CLAVE_NOMBRE = 'cancionero.sesion.nombre';
const CLAVE_DIRECTOR = 'cancionero.sesion.director';

const $ = (s) => document.querySelector(s);
let fb = null;            // { auth, db, D }  identidad del director (la de este navegador)
let fbOy = null;          // { auth, db, D }  identidad propia de oyente, solo en esta pestaña
let actual = null;        // { rol: 'director'|'oyente', codigo, lugar, ... , apagar: [] }
let desfase = 0;          // diferencia reloj local / servidor

/* ---------------------------------------------------------------- base -- */
async function cargarFirebase() {
  if (fb) { return fb; }
  const [nucleo, A, D] = await Promise.all([
    import('./nube-admin.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-database.js')
  ]);
  const { auth, db } = nucleo;
  await new Promise((listo) => { const corte = A.onAuthStateChanged(auth, () => { corte(); listo(); }); });
  // Si ya entraste al panel con tu cuenta, se usa esa; si no, una anónima.
  if (!auth.currentUser) { await A.signInAnonymously(auth); }
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { desfase = s.val() || 0; });
  fb = { auth, db, D };
  return fb;
}
const ahora = () => Date.now() + desfase;
const uid = () => fb.auth.currentUser.uid;
const uidOy = () => fbOy.auth.currentUser.uid;

/* El oyente usa una identidad anónima aparte, que vive solo en esta pestaña.
   Así se puede seguir una sesión desde otra pestaña o ventana del mismo
   navegador (aunque ahí mismo dirijas otra, o hayas entrado al panel). */
async function cargarOyente() {
  if (fbOy) { return fbOy; }
  const [A, D, App, nucleo] = await Promise.all([
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-database.js'),
    import(SDK + 'firebase-app.js'),
    import('./nube-admin.js')
  ]);
  const app = App.initializeApp(nucleo.firebaseConfig, 'oyente');
  const auth = A.initializeAuth(app, { persistence: A.inMemoryPersistence });
  await A.signInAnonymously(auth);
  const db = D.getDatabase(app);
  D.onValue(D.ref(db, '.info/serverTimeOffset'), (s) => { desfase = s.val() || 0; });
  fbOy = { auth, db, D };
  return fbOy;
}

function ultimaActividad(l) { return l.actividad || l.creada; }
function vigente(l) {
  if (!l || !l.creada) { return false; }
  const t = ahora();
  if (ultimaActividad(l) + VIDA_MS < t) { return false; }
  if (l.conectado === false && l.desconectadoEn && l.desconectadoEn + GRACIA_MS < t) { return false; }
  return true;
}
function minutosRestantes(l) { return Math.max(0, Math.ceil((ultimaActividad(l) + VIDA_MS - ahora()) / 60000)); }

async function listar() {
  const r = await fetch(BASE + '/lugares.json', { cache: 'no-store' });
  if (!r.ok) { throw new Error('HTTP ' + r.status); }
  const d = (await r.json()) || {};
  return Object.keys(d).map((n) => Object.assign({ n: +n }, d[n])).filter(vigente)
    .sort((a, b) => a.creada - b.creada);
}

function nuevoCodigo() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => LETRAS[b % LETRAS.length]).join('');
}
function rutaActual() { return location.hash || '#/'; }

/* ---------------------------------------------------- avisos y banda -- */
function error(texto) {
  const el = $('#sesiones-error');
  el.textContent = texto || '';
  el.hidden = !texto;
}

function banda() {
  let b = $('#sesion-banda');
  if (!b) {
    b = document.createElement('div');
    b.id = 'sesion-banda';
    b.className = 'sesion-banda';
    b.setAttribute('role', 'status');
    document.body.appendChild(b);
  }
  return b;
}
function pintarBanda(partes) {
  const b = banda();
  b.textContent = '';
  partes.forEach((p) => {
    if (typeof p === 'string') {
      const s = document.createElement('span'); s.textContent = p; b.appendChild(s);
    } else { b.appendChild(p); }
  });
  b.hidden = false;
}
function botonBanda(texto, fn, clase) {
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'sesion-banda__boton ' + (clase || '');
  x.textContent = texto;
  x.addEventListener('click', fn);
  return x;
}
function quitarBanda() { const b = $('#sesion-banda'); if (b) { b.hidden = true; } }

/* --------------------------------------------------- avisar a la app -- */
// La app pasa diapositivas con history.replaceState (no dispara hashchange):
// se envuelve una sola vez para enterarse.
const alCambiarRuta = [];
(function envolverReplaceState() {
  const original = history.replaceState.bind(history);
  history.replaceState = function (...args) {
    const r = original(...args);
    alCambiarRuta.forEach((fn) => fn());
    return r;
  };
  window.addEventListener('hashchange', () => alCambiarRuta.forEach((fn) => fn()));
})();

/* ============================================================ DIRECTOR == */
async function crear(nombre) {
  const { db, D } = await cargarFirebase();
  const yo = uid();

  // Lugares libres (y limpieza de los vencidos, que cualquiera puede borrar).
  const lugares = (await D.get(D.ref(db, 'sesiones/lugares'))).val() || {};
  for (const n of Object.keys(lugares)) {
    if (lugares[n] && lugares[n].director === yo && vigente(lugares[n])) {
      throw new Error('Ya estás dirigiendo una sesión en este dispositivo.');
    }
    if (!vigente(lugares[n])) {
      try { await D.remove(D.ref(db, 'sesiones/lugares/' + n)); delete lugares[n]; } catch (e) { /* otro la borró */ }
    }
  }
  if (Object.keys(lugares).length >= MAX_SALAS) {
    throw new Error('Ya hay ' + MAX_SALAS + ' sesiones activas. Esperá que alguna termine.');
  }

  const cont = await D.runTransaction(D.ref(db, 'sesiones/contador'), (c) => (c || 0) + 1);
  const numero = cont.snapshot.val();
  const nombreSala = 'Sesión Cancionero N.º ' + numero;

  // Ocupar un lugar: la base rechaza escribir en uno ocupado, así que es atómico.
  let lugar = null;
  for (let n = 1; n <= MAX_SALAS && !lugar; n++) {
    if (lugares[n]) { continue; }
    try {
      await D.set(D.ref(db, 'sesiones/lugares/' + n), {
        director: yo, nombre: nombreSala, directorNombre: nombre,
        creada: D.serverTimestamp(), actividad: D.serverTimestamp(), conectado: true, oyentes: 0
      });
      lugar = n;
    } catch (e) { /* lo ocupó otro justo ahora: se prueba el siguiente */ }
  }
  if (!lugar) { throw new Error('Ya hay ' + MAX_SALAS + ' sesiones activas. Esperá que alguna termine.'); }
  const creada = (await D.get(D.ref(db, 'sesiones/lugares/' + lugar + '/creada'))).val();

  // Código único: si ya existe, la base rechaza y se prueba otro.
  let codigo = null;
  for (let i = 0; i < 8 && !codigo; i++) {
    const c = nuevoCodigo();
    try {
      await D.set(D.ref(db, 'sesiones/salas/' + c), {
        director: yo, lugar, creada, nombre: nombreSala, directorNombre: nombre,
        estado: { hash: rutaActual(), t: D.serverTimestamp() }
      });
      codigo = c;
    } catch (e) { /* código repetido */ }
  }
  if (!codigo) {
    await D.remove(D.ref(db, 'sesiones/lugares/' + lugar));
    throw new Error('No se pudo crear la sesión. Probá de nuevo.');
  }

  try { sessionStorage.setItem(CLAVE_DIRECTOR, JSON.stringify({ codigo, lugar })); } catch (e) { /* sin memoria */ }
  dirigir({ codigo, lugar, creada, nombre: nombreSala });
}

function dirigir(sala) {
  const { db, D } = fb;
  const refLugar = D.ref(db, 'sesiones/lugares/' + sala.lugar);
  const apagar = [];
  actual = Object.assign({ rol: 'director', oyentes: 0, actividad: sala.actividad || sala.creada, apagar }, sala);
  document.body.classList.add('en-sesion', 'en-sesion--director');

  // Presencia: si se corta internet, la base marca "desconectado" sola.
  apagar.push(D.onValue(D.ref(db, '.info/connected'), (s) => {
    if (s.val() !== true || !actual) { return; }
    D.onDisconnect(refLugar).update({ conectado: false, desconectadoEn: D.serverTimestamp() });
    D.update(refLugar, { conectado: true, desconectadoEn: null }).catch(() => terminar('La sesión ya había vencido.'));
  }));

  // Cierre tras 30 minutos sin movimiento: cada movimiento reinicia el reloj.
  let reloj = null;
  const rearmar = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => terminar('La sesión se cerró tras 30 minutos sin movimiento.'),
      Math.max(0, actual.actividad + VIDA_MS - ahora()));
  };

  // Publicar cada movimiento.
  const publicar = () => {
    if (!actual || actual.rol !== 'director') { return; }
    D.set(D.ref(db, 'sesiones/salas/' + sala.codigo + '/estado'), { hash: rutaActual(), t: D.serverTimestamp() })
      .catch(() => {});
    D.update(refLugar, { actividad: D.serverTimestamp() }).catch(() => {});
    actual.actividad = ahora();
    rearmar();
    pintarDirector();
  };
  alCambiarRuta.push(publicar);
  apagar.push(() => { const i = alCambiarRuta.indexOf(publicar); if (i >= 0) { alCambiarRuta.splice(i, 1); } });
  publicar();

  // Contar oyentes.
  apagar.push(D.onValue(D.ref(db, 'sesiones/oyentes/' + sala.codigo), (s) => {
    actual.oyentes = s.size || 0;
    D.update(refLugar, { oyentes: actual.oyentes }).catch(() => {});
    pintarDirector();
  }));

  rearmar();
  const tic = setInterval(pintarDirector, 30000);
  apagar.push(() => { clearTimeout(reloj); clearInterval(tic); });
  apagar.push(() => D.onDisconnect(refLugar).cancel());

  pintarDirector();
  cerrarPanel();
}

function pintarDirector() {
  if (!actual || actual.rol !== 'director') { return; }
  const cod = document.createElement('b');
  cod.className = 'sesion-banda__codigo';
  cod.textContent = actual.codigo;
  pintarBanda([
    'Dirigís · código ', cod,
    ' · ' + actual.oyentes + '/' + MAX_OYENTES + ' conectados',
    botonBanda('Compartir', compartir),
    botonBanda('Terminar', () => {
      if (window.confirm('¿Terminar la sesión para todos?')) { terminar(); }
    }, 'sesion-banda__boton--peligro')
  ]);
}

async function compartir() {
  const enlace = location.origin + location.pathname + '?sesion=' + actual.codigo;
  const texto = 'Seguí la ' + actual.nombre + ' en el Cancionero. Código: ' + actual.codigo;
  try {
    if (navigator.share) { await navigator.share({ title: actual.nombre, text: texto, url: enlace }); return; }
    await navigator.clipboard.writeText(texto + '\n' + enlace);
    avisoBreve('Enlace copiado.');
  } catch (e) { /* cancelado */ }
}

async function terminar(motivo) {
  if (!actual || actual.rol !== 'director') { return; }
  const s = actual;
  actual = null;
  s.apagar.forEach((fn) => { try { fn(); } catch (e) { /* nada */ } });
  try { sessionStorage.removeItem(CLAVE_DIRECTOR); } catch (e) { /* nada */ }
  const { db, D } = fb;
  try {
    const oy = (await D.get(D.ref(db, 'sesiones/oyentes/' + s.codigo))).val() || {};
    const borrar = {};
    Object.keys(oy).forEach((n) => { borrar['sesiones/oyentes/' + s.codigo + '/' + n] = null; });
    borrar['sesiones/salas/' + s.codigo] = null;
    borrar['sesiones/lugares/' + s.lugar] = null;
    await D.update(D.ref(db), borrar);
  } catch (e) { /* ya estaba vencida */ }
  document.body.classList.remove('en-sesion', 'en-sesion--director');
  quitarBanda();
  if (motivo) { avisoBreve(motivo); }
}

/* Solo la pestaña que creó la sesión la retoma al recargarse (sessionStorage
   es de cada pestaña). Otra pestaña del mismo navegador queda libre para
   unirse como oyente. Por eso tampoco se retoma si se abrió un enlace ?sesion=. */
async function retomarSiCorresponde() {
  try { localStorage.removeItem(CLAVE_DIRECTOR); } catch (e) { /* restos de la versión anterior */ }
  let guardada = null;
  try { guardada = JSON.parse(sessionStorage.getItem(CLAVE_DIRECTOR) || 'null'); } catch (e) { /* nada */ }
  if (!guardada) { return; }
  try {
    const { db, D } = await cargarFirebase();
    const l = (await D.get(D.ref(db, 'sesiones/lugares/' + guardada.lugar))).val();
    const s = (await D.get(D.ref(db, 'sesiones/salas/' + guardada.codigo))).val();
    if (l && s && l.director === uid() && s.director === uid() && vigente(l)) {
      dirigir({ codigo: guardada.codigo, lugar: guardada.lugar, creada: l.creada, actividad: l.actividad, nombre: l.nombre });
      avisoBreve('Retomaste tu sesión.');
      return;
    }
  } catch (e) { /* sin red */ }
  try { sessionStorage.removeItem(CLAVE_DIRECTOR); } catch (e) { /* nada */ }
}

/* ============================================================== OYENTE == */
async function unirse(nombre, codigo) {
  codigo = codigo.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9]{6}$/.test(codigo)) { throw new Error('El código tiene 6 letras o números. Revisalo.'); }
  const { db, D } = await cargarOyente();
  // Los códigos nuevos son solo mayúsculas; se prueba tal cual y en mayúsculas.
  let sala = (await D.get(D.ref(db, 'sesiones/salas/' + codigo))).val();
  if (!sala && codigo !== codigo.toUpperCase()) {
    codigo = codigo.toUpperCase();
    sala = (await D.get(D.ref(db, 'sesiones/salas/' + codigo))).val();
  }
  if (!sala) { throw new Error('No hay ninguna sesión con ese código. Revisá mayúsculas y minúsculas.'); }
  const lugar = (await D.get(D.ref(db, 'sesiones/lugares/' + sala.lugar))).val();
  if (!lugar || lugar.director !== sala.director || lugar.creada !== sala.creada || !vigente(lugar)) {
    throw new Error('Esa sesión ya terminó.');
  }

  const lugarOyente = await ocuparLugarOyente(codigo, nombre);
  if (!lugarOyente) { throw new Error('La sesión está llena (' + MAX_OYENTES + ' personas).'); }

  const apagar = [];
  actual = { rol: 'oyente', codigo, lugar: sala.lugar, lugarOyente, nombre: sala.nombre,
             directorNombre: sala.directorNombre, objetivo: null, apagar };
  document.body.classList.add('en-sesion', 'en-sesion--oyente');

  // Si se corta y vuelve internet, se recupera el lugar.
  let primera = true;
  apagar.push(D.onValue(D.ref(db, '.info/connected'), async (s) => {
    if (s.val() !== true || !actual || actual.rol !== 'oyente') { return; }
    if (primera) { primera = false; return; }
    const n = await ocuparLugarOyente(codigo, nombre, actual.lugarOyente);
    if (!n) { salir('Se cortó la conexión y la sesión se llenó.'); } else { actual.lugarOyente = n; }
  }));

  // Seguir al director.
  apagar.push(D.onValue(D.ref(db, 'sesiones/salas/' + codigo + '/estado/hash'), (s) => {
    const h = s.val();
    if (!h || !actual) { return; }
    actual.objetivo = h;
    seguir();
  }));
  // Si la sesión termina o vence, salir.
  apagar.push(D.onValue(D.ref(db, 'sesiones/lugares/' + sala.lugar), (s) => {
    const l = s.val();
    if (!actual) { return; }
    if (!l || l.creada !== sala.creada || !vigente(l)) { salir('La sesión terminó.'); return; }
    actual.directorConectado = l.conectado !== false;
    pintarOyente();
  }));
  const tic = setInterval(pintarOyente, 30000);
  apagar.push(() => clearInterval(tic));

  // Bloquear todo lo que mueva la pantalla por su cuenta.
  const bloquear = (ev) => {
    if (ev.target.closest && ev.target.closest('#sesion-banda, #sesiones, #btn-pantalla')) { return; }
    if (ev.type === 'keydown') {
      if (['f', 'F', 'b', 'B'].includes(ev.key)) { return; }  // pantalla completa / negro: solo afectan a uno
    }
    ev.stopPropagation();
    if (ev.type !== 'touchstart' && ev.type !== 'touchend') { ev.preventDefault(); }
  };
  ['click', 'keydown', 'touchstart', 'touchend'].forEach((t) => window.addEventListener(t, bloquear, true));
  apagar.push(() => ['click', 'keydown', 'touchstart', 'touchend']
    .forEach((t) => window.removeEventListener(t, bloquear, true)));
  // Si el oyente usa "atrás" del navegador, se vuelve a donde está el director.
  const corregir = () => { if (actual && actual.objetivo && rutaActual() !== actual.objetivo) { setTimeout(seguir, 50); } };
  alCambiarRuta.push(corregir);
  apagar.push(() => { const i = alCambiarRuta.indexOf(corregir); if (i >= 0) { alCambiarRuta.splice(i, 1); } });

  pintarOyente();
  cerrarPanel();
}

async function ocuparLugarOyente(codigo, nombre, preferido) {
  const { db, D } = fbOy;
  const orden = [];
  if (preferido) { orden.push(preferido); }
  for (let n = 1; n <= MAX_OYENTES; n++) { if (n !== preferido) { orden.push(n); } }
  for (const n of orden) {
    const r = D.ref(db, 'sesiones/oyentes/' + codigo + '/' + n);
    try {
      await D.set(r, { uid: uidOy(), nombre });
      D.onDisconnect(r).remove();
      return n;
    } catch (e) { /* ocupado */ }
  }
  return null;
}

let reintento = null;
function seguir() {
  if (!actual || actual.rol !== 'oyente' || !actual.objetivo) { return; }
  const h = actual.objetivo;
  if (rutaActual() !== h) { location.hash = h; }
  // Si la app estaba en plena transición y no llegó, se insiste una vez.
  clearTimeout(reintento);
  reintento = setTimeout(() => {
    const app = window.CANCIONERO_APP;
    if (actual && app && app.rutaMostrada && /^#\/c\//.test(h) && app.rutaMostrada() !== h) {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }, 900);
}

function pintarOyente() {
  if (!actual || actual.rol !== 'oyente') { return; }
  pintarBanda([
    'Sesión controlada por ' + actual.directorNombre +
      (actual.directorConectado === false ? ' (se desconectó, esperando…)' : ''),
    botonBanda('Salir', () => salir())
  ]);
}

function salir(motivo) {
  if (!actual || actual.rol !== 'oyente') { return; }
  const s = actual;
  actual = null;
  s.apagar.forEach((fn) => { try { fn(); } catch (e) { /* nada */ } });
  const { db, D } = fbOy;
  const r = D.ref(db, 'sesiones/oyentes/' + s.codigo + '/' + s.lugarOyente);
  D.onDisconnect(r).cancel();
  D.remove(r).catch(() => {});
  document.body.classList.remove('en-sesion', 'en-sesion--oyente');
  quitarBanda();
  avisoBreve(motivo || 'Saliste de la sesión. Ahora manejás tu pantalla.');
}

/* ================================================================ MENÚ == */
function avisoBreve(texto) {
  const a = document.createElement('div');
  a.className = 'sesion-aviso';
  a.setAttribute('role', 'status');
  a.textContent = texto;
  document.body.appendChild(a);
  setTimeout(() => a.remove(), 4500);
}

/* Los menús desplegables (Sesiones y Esta semana) se anclan a su botón.
   Cuando la barra se acomoda en dos filas (celular girado, tablet), el botón
   puede quedar en cualquier lado y el menú salirse de la pantalla: acá se lo
   corre lo justo para que entre entero. En celular vertical Sesiones sale
   como hoja desde abajo (css/sesiones.css) y no se toca. */
const MARGEN_MENU = 12;
function encajarMenu(panel) {
  if (!panel || panel.hidden) { return; }
  panel.style.left = '';
  panel.style.right = '';
  if (getComputedStyle(panel).position === 'fixed') { return; }   // hoja de abajo
  panel.style.left = '0px';
  panel.style.right = 'auto';
  let r = panel.getBoundingClientRect();
  const ancho = document.documentElement.clientWidth;
  let corrimiento = 0;
  if (r.right > ancho - MARGEN_MENU) { corrimiento = (ancho - MARGEN_MENU) - r.right; }
  if (r.left + corrimiento < MARGEN_MENU) { corrimiento = MARGEN_MENU - r.left; }
  if (corrimiento) { panel.style.left = corrimiento + 'px'; }

  // Alto: con el celular acostado queda poco lugar abajo del botón. Primero se
  // sube la página hasta que la barra de búsqueda quede pegada arriba (es
  // "sticky") y después se limita el alto del menú a lo que entra.
  panel.style.maxHeight = '';
  r = panel.getBoundingClientRect();
  const alto = window.innerHeight;
  if (alto - r.top - MARGEN_MENU < 260) {
    const barra = panel.closest('.controles-indice');
    const subir = barra ? barra.getBoundingClientRect().top : 0;
    if (subir > 0) { window.scrollBy(0, subir); r = panel.getBoundingClientRect(); }
  }
  const disponible = alto - r.top - MARGEN_MENU;
  if (r.bottom > alto - MARGEN_MENU) { panel.style.maxHeight = Math.max(160, disponible) + 'px'; }
}
function vigilarMenus() {
  ['#panel-sesiones', '#panel-semanal'].forEach((sel) => {
    const panel = $(sel);
    if (!panel) { return; }
    new MutationObserver(() => encajarMenu(panel)).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
  });
  window.addEventListener('resize', () => {
    ['#panel-sesiones', '#panel-semanal'].forEach((sel) => encajarMenu($(sel)));
  });
}

function panelAbierto() { return !$('#panel-sesiones').hidden; }
function abrirPanel() {
  $('#panel-sesiones').hidden = false;
  $('#btn-sesiones').setAttribute('aria-expanded', 'true');
  pintarMenu();
  document.addEventListener('click', cerrarSiFuera, true);
}
function cerrarPanel() {
  const p = $('#panel-sesiones');
  if (!p) { return; }
  p.hidden = true;
  $('#btn-sesiones').setAttribute('aria-expanded', 'false');
  document.removeEventListener('click', cerrarSiFuera, true);
}
function cerrarSiFuera(ev) { if (!$('#sesiones').contains(ev.target)) { cerrarPanel(); } }

async function pintarMenu() {
  error('');
  const ul = $('#sesiones-lista');
  const enSesion = !!actual;
  $('#sesiones-formularios').hidden = enSesion;
  $('#sesiones-en-curso').hidden = !enSesion;
  if (enSesion) {
    $('#sesiones-en-curso-texto').textContent = actual.rol === 'director'
      ? 'Estás dirigiendo la ' + actual.nombre + ' (código ' + actual.codigo + ').'
      : 'Estás siguiendo la ' + actual.nombre + ' de ' + actual.directorNombre + '.';
  }
  ul.textContent = '';
  const cargando = document.createElement('li');
  cargando.className = 'semanal__vacio';
  cargando.textContent = 'Buscando sesiones…';
  ul.appendChild(cargando);
  let lista = [];
  try { lista = await listar(); } catch (e) {
    cargando.textContent = 'Sin conexión: no se pueden ver ni usar sesiones.';
    return;
  }
  ul.textContent = '';
  if (!lista.length) {
    const li = document.createElement('li');
    li.className = 'semanal__vacio';
    li.textContent = 'No hay sesiones activas.';
    ul.appendChild(li);
  }
  lista.forEach((l) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'semanal__item';
    const nom = document.createElement('span');
    nom.className = 'semanal__nombre';
    nom.textContent = l.nombre + ' · dirige ' + l.directorNombre;
    const det = document.createElement('span');
    det.className = 'sesiones__detalle';
    det.textContent = (l.oyentes || 0) + '/' + MAX_OYENTES + ' conectados';
    b.append(nom, det);
    b.addEventListener('click', () => {
      if (actual) { return; }
      $('#sesion-codigo').focus();
      error('Pedile el código a ' + l.directorNombre + '.');
    });
    li.appendChild(b);
    ul.appendChild(li);
  });
  $('#btn-crear').disabled = enSesion || lista.length >= MAX_SALAS;
  $('#crear-nota').textContent = lista.length >= MAX_SALAS
    ? 'Ya hay ' + MAX_SALAS + ' sesiones activas: hay que esperar que alguna termine.'
    : 'Vos elegís las canciones y todos los conectados las ven en su pantalla.';
}

function nombreEscrito() {
  const n = $('#sesion-nombre').value.trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!n) { error('Escribí tu nombre.'); $('#sesion-nombre').focus(); return null; }
  try { localStorage.setItem(CLAVE_NOMBRE, n); } catch (e) { /* nada */ }
  return n;
}

async function conBoton(btn, tarea) {
  btn.disabled = true;
  error('');
  try { await tarea(); } catch (e) {
    error((e && e.message && !/^[A-Z_]+$/.test(e.message) && !/permission/i.test(e.message))
      ? e.message : 'No se pudo. Revisá la conexión y probá de nuevo.');
    console.error(e);
  }
  btn.disabled = false;
}

function iniciar() {
  if (!$('#sesiones')) { return; }
  vigilarMenus();
  try { $('#sesion-nombre').value = localStorage.getItem(CLAVE_NOMBRE) || ''; } catch (e) { /* nada */ }

  $('#btn-sesiones').addEventListener('click', () => (panelAbierto() ? cerrarPanel() : abrirPanel()));
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && panelAbierto()) { cerrarPanel(); } });

  $('#form-unirse').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const nombre = nombreEscrito();
    if (!nombre) { return; }
    const codigo = $('#sesion-codigo').value.trim();
    conBoton($('#btn-unirse'), () => unirse(nombre, codigo));
  });
  $('#btn-crear').addEventListener('click', () => {
    const nombre = nombreEscrito();
    if (!nombre) { return; }
    conBoton($('#btn-crear'), () => crear(nombre));
  });
  $('#btn-dejar').addEventListener('click', () => {
    if (!actual) { return; }
    if (actual.rol === 'director') {
      if (window.confirm('¿Terminar la sesión para todos?')) { terminar(); cerrarPanel(); }
    } else { salir(); cerrarPanel(); }
  });

  // Enlace compartido: ?sesion=CODIGO abre el menú con el código puesto.
  const param = new URLSearchParams(location.search).get('sesion');
  if (param) {
    history.replaceState(null, '', location.pathname + (location.hash || ''));
    $('#sesion-codigo').value = param;
    abrirPanel();
    $('#sesion-nombre').focus();
  }

  if (!param) { retomarSiCorresponde(); }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', iniciar);
} else {
  iniciar();
}
