/* ============================================================================
   panel.js · Panel de administración (lista semanal, repertorio, historial)
   ----------------------------------------------------------------------------
   Todo lo que escribe pasa por publicar() de nube-admin.js: antes de guardar
   algo nuevo, la versión anterior queda en el historial.
   ============================================================================ */
import {
  alCambiarSesion, entrar, salir, recuperarClave, esAdmin, leer, publicar,
  leerHistorial, limpiarCanciones, comoLista, mensajeDeError
} from './nube-admin.js';

const $ = (s) => document.querySelector(s);
const MAX = 15;

let repertorio = null;        // lo que hay en la nube
let semanas = [];             // lista de { desde, ids }
let elegidas = [];            // ids del formulario
let editandoDesde = null;     // si se está editando una semana existente

/* ---------- utilidades ---------- */
let relojAviso = null;
function avisar(texto, tipo) {
  const el = $('#aviso');
  el.textContent = texto;
  el.className = tipo || '';
  el.style.display = 'block';
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => { el.style.display = 'none'; }, tipo === 'mal' ? 7000 : 3500);
}
function normalizar(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
function cancionesDisponibles() {
  if (repertorio && repertorio.canciones) { return comoLista(repertorio.canciones); }
  return limpiarCanciones((window.CANCIONERO_DATA || {}).canciones);
}
function porId(id) { return cancionesDisponibles().find((c) => c.id === id) || null; }
function tituloDe(id) { const c = porId(id); return c ? c.titulo : '(no existe la nº ' + id + ')'; }
function fechaLocal(txt) {
  const [y, m, d] = String(txt || '').split('-').map((n) => parseInt(n, 10));
  return (y && m && d) ? new Date(y, m - 1, d) : null;
}
function hoyTexto(fecha) {
  const f = fecha || new Date();
  return f.getFullYear() + '-' + String(f.getMonth() + 1).padStart(2, '0') + '-' + String(f.getDate()).padStart(2, '0');
}
function fechaLarga(txt) {
  const f = fechaLocal(txt);
  return f ? f.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : txt;
}
function proximoDomingo() {
  const f = new Date();
  f.setDate(f.getDate() + ((7 - f.getDay()) % 7));
  return hoyTexto(f);
}
function desdeVigente() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  let mejor = null;
  semanas.forEach((s) => {
    const f = fechaLocal(s.desde);
    if (f && f <= hoy && (!mejor || f > fechaLocal(mejor))) { mejor = s.desde; }
  });
  return mejor;
}
function li(...hijos) {
  const el = document.createElement('li');
  hijos.forEach((h) => el.appendChild(typeof h === 'string' ? document.createTextNode(h) : h));
  return el;
}
function span(texto, clase) {
  const el = document.createElement('span');
  el.textContent = texto;
  if (clase) { el.className = clase; }
  return el;
}
function boton(texto, fn, clase) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = texto;
  b.className = 'mini ' + (clase || '');
  b.addEventListener('click', fn);
  return b;
}
async function conBoton(btn, tarea) {
  btn.disabled = true;
  try { await tarea(); } catch (e) { avisar(mensajeDeError(e), 'mal'); console.error(e); }
  btn.disabled = false;
}

/* ---------- carga ---------- */
async function cargarTodo() {
  const publico = (await leer('publico')) || {};
  repertorio = publico.repertorio || null;
  semanas = comoLista(publico.listaSemanal && publico.listaSemanal.semanas)
    .map((s) => ({ desde: s.desde, ids: comoLista(s.ids).map((n) => parseInt(n, 10)) }));

  const vacia = !publico.repertorio && !publico.listaSemanal;
  $('#sec-inicial').hidden = !vacia;
  if (vacia) {
    $('#ini-canciones').textContent = cancionesDisponibles().length;
    $('#ini-semanas').textContent = comoLista(((window.CANCIONERO_CONFIG || {}).listaSemanal || {}).semanas).length;
  }

  $('#rep-estado').textContent = repertorio
    ? comoLista(repertorio.canciones).length + ' canciones en la nube. Última publicación: ' +
      new Date(repertorio.actualizado).toLocaleString('es-AR') + '.'
    : 'Todavía no hay repertorio en la nube.';

  const ls = publico.listaSemanal;
  $('#semanal-estado').textContent = ls
    ? 'Última vez guardada: ' + new Date(ls.actualizado).toLocaleString('es-AR') + '.'
    : 'Todavía no hay lista en la nube.';

  pintarSemanas();
  pintarElegidas();
  pintarHistorial();
}

/* ---------- lista semanal ---------- */
function pintarSemanas() {
  const ul = $('#semanas');
  ul.textContent = '';
  if (!semanas.length) { ul.appendChild(li(span('No hay semanas cargadas.', 'tenue'))); return; }
  const vigente = desdeVigente();
  [...semanas].sort((a, b) => (a.desde < b.desde ? 1 : -1)).forEach((s) => {
    const texto = span('Desde el ' + fechaLarga(s.desde) + ' · ' + s.ids.length + ' canciones: ' +
      s.ids.map(tituloDe).join(', '), 'crece');
    const fila = li(texto);
    if (s.desde === vigente) { fila.insertBefore(span('vigente hoy', 'etiqueta'), texto); }
    fila.appendChild(boton('Editar', () => editarSemana(s)));
    fila.appendChild(boton('Quitar', (ev) => quitarSemana(s, ev.target), 'peligro'));
    ul.appendChild(fila);
  });
}

function pintarElegidas() {
  const ul = $('#elegidas');
  ul.textContent = '';
  $('#cuenta').textContent = elegidas.length;
  elegidas.forEach((id, i) => {
    ul.appendChild(li(
      span(String(i + 1), 'num'),
      span(tituloDe(id) + '  (nº ' + id + ')', 'crece'),
      boton('↑', () => mover(i, -1)),
      boton('↓', () => mover(i, 1)),
      boton('✕', () => { elegidas.splice(i, 1); pintarElegidas(); buscar(); }, 'peligro')
    ));
  });
  $('#titulo-form').textContent = editandoDesde ? 'Editando la semana del ' + fechaLarga(editandoDesde) : 'Nueva semana';
}

function mover(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= elegidas.length) { return; }
  [elegidas[i], elegidas[j]] = [elegidas[j], elegidas[i]];
  pintarElegidas();
}

function buscar() {
  const ul = $('#resultados');
  ul.textContent = '';
  const q = normalizar($('#buscar').value.trim());
  if (!q) { return; }
  const num = parseInt(q, 10);
  cancionesDisponibles()
    .filter((c) => (String(c.id) === String(num)) || normalizar(c.titulo).includes(q))
    .slice(0, 25)
    .forEach((c) => {
      const ya = elegidas.includes(c.id);
      ul.appendChild(li(
        span('nº ' + c.id, 'num'),
        span(c.titulo, 'crece'),
        boton(ya ? 'Ya está' : 'Agregar', () => {
          if (ya) { return; }
          if (elegidas.length >= MAX) { avisar('Ya hay 15 canciones elegidas.', 'mal'); return; }
          elegidas.push(c.id);
          pintarElegidas();
          buscar();
        })
      ));
    });
}

function editarSemana(s) {
  editandoDesde = s.desde;
  $('#desde').value = s.desde;
  elegidas = [...s.ids];
  pintarElegidas();
  $('#titulo-form').scrollIntoView({ behavior: 'smooth' });
}

function limpiarFormulario() {
  editandoDesde = null;
  elegidas = [];
  $('#desde').value = proximoDomingo();
  $('#buscar').value = '';
  buscar();
  pintarElegidas();
}

async function guardarSemana() {
  const desde = $('#desde').value;
  if (!fechaLocal(desde)) { avisar('Falta la fecha "Vale desde el".', 'mal'); return; }
  if (!elegidas.length) { avisar('Elegí al menos una canción.', 'mal'); return; }
  const otras = semanas.filter((s) => s.desde !== desde && s.desde !== editandoDesde);
  const nuevas = [...otras, { desde, ids: [...elegidas] }].sort((a, b) => (a.desde < b.desde ? -1 : 1));
  await publicar('listaSemanal', { semanas: nuevas });
  avisar('Semana guardada. Los celulares la ven al abrir la app (o en 2 minutos si ya está abierta).', 'ok');
  limpiarFormulario();
  await cargarTodo();
}

async function quitarSemana(s, btn) {
  if (!window.confirm('¿Quitar la semana que empieza el ' + s.desde + '? Queda guardada en el historial.')) { return; }
  await conBoton(btn, async () => {
    await publicar('listaSemanal', { semanas: semanas.filter((x) => x.desde !== s.desde) });
    avisar('Semana quitada.', 'ok');
    await cargarTodo();
  });
}

/* ---------- carga inicial ---------- */
async function cargaInicial() {
  const canciones = limpiarCanciones((window.CANCIONERO_DATA || {}).canciones);
  const semanasRepo = comoLista(((window.CANCIONERO_CONFIG || {}).listaSemanal || {}).semanas)
    .map((s) => ({ desde: String(s.desde), ids: comoLista(s.ids).map((n) => parseInt(n, 10)).filter((n) => n > 0) }))
    .filter((s) => fechaLocal(s.desde));
  if (!canciones.length) { avisar('No encontré canciones en js/data/canciones.js.', 'mal'); return; }
  await publicar('repertorio', {
    generado: (window.CANCIONERO_DATA || {}).generado || hoyTexto(),
    canciones
  });
  await publicar('listaSemanal', { semanas: semanasRepo });
  avisar('Listo: ' + canciones.length + ' canciones y ' + semanasRepo.length + ' semana(s) en la nube.', 'ok');
  await cargarTodo();
}

/* ---------- historial ---------- */
async function pintarHistorial() {
  const ul = $('#historial');
  ul.textContent = '';
  const lista = await leerHistorial(40);
  if (!lista.length) { ul.appendChild(li(span('Todavía no hay versiones anteriores.', 'tenue'))); return; }
  lista.forEach((h) => {
    const que = h.que === 'repertorio' ? 'Letras' : 'Lista del domingo';
    const detalle = h.que === 'repertorio'
      ? comoLista(h.datos && h.datos.canciones).length + ' canciones'
      : comoLista(h.datos && h.datos.semanas).length + ' semana(s)';
    ul.appendChild(li(
      span(que + ' v' + h.version + ' · ' + detalle + ' · reemplazada el ' +
        new Date(h.fecha).toLocaleString('es-AR'), 'crece'),
      boton('Recuperar', (ev) => restaurar(h, ev.target))
    ));
  });
}

async function restaurar(h, btn) {
  const que = h.que === 'repertorio' ? 'el repertorio' : 'la lista semanal';
  if (!window.confirm('¿Volver ' + que + ' a la versión ' + h.version + '? Lo que hay ahora queda en el historial.')) { return; }
  await conBoton(btn, async () => {
    const datos = Object.assign({}, h.datos);
    delete datos.version;
    delete datos.actualizado;
    await publicar(h.que, datos);
    avisar('Listo, se volvió a la versión ' + h.version + '.', 'ok');
    await cargarTodo();
  });
}

/* ---------- sesión ---------- */
$('#form-login').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const btn = ev.submitter || $('#form-login button');
  await conBoton(btn, () => entrar($('#correo').value.trim(), $('#clave').value));
});
$('#btn-olvide').addEventListener('click', async () => {
  const correo = $('#correo').value.trim();
  if (!correo) { avisar('Escribí tu correo arriba y volvé a apretar.', 'mal'); return; }
  try { await recuperarClave(correo); avisar('Si el correo existe, te llegó un mensaje para cambiar la contraseña.', 'ok'); }
  catch (e) { avisar(mensajeDeError(e), 'mal'); }
});
$('#btn-salir').addEventListener('click', () => salir());
$('#buscar').addEventListener('input', buscar);
$('#btn-limpiar').addEventListener('click', limpiarFormulario);
$('#btn-guardar-semana').addEventListener('click', (ev) => conBoton(ev.target, guardarSemana));
$('#btn-inicial').addEventListener('click', (ev) => conBoton(ev.target, cargaInicial));

alCambiarSesion(async (user) => {
  $('#cargando').hidden = true;
  if (user && !esAdmin(user)) {
    await salir();
    avisar('Esta cuenta no tiene permiso para el panel.', 'mal');
    return;
  }
  $('#sec-login').hidden = !!user;
  $('#sec-panel').hidden = !user;
  if (!user) { return; }
  $('#quien').textContent = 'Conectado como ' + user.email;
  $('#clave').value = '';
  limpiarFormulario();
  try { await cargarTodo(); } catch (e) { avisar(mensajeDeError(e), 'mal'); console.error(e); }
});
