/* ============================================================================
   editor-nube.js · Botones "Traer de la nube" y "Publicar en la nube"
   ----------------------------------------------------------------------------
   Se suma al editor existente sin cambiar cómo funciona: los botones solo
   aparecen si entraste al panel con tu cuenta. Sin sesión, el editor queda
   exactamente como antes (exportar canciones.js, etc.).
   Necesita window.CANCIONERO_EDITOR, que expone js/editor.js.
   ============================================================================ */
import {
  alCambiarSesion, esAdmin, leer, publicar, limpiarCanciones, comoLista, mensajeDeError
} from './nube-admin.js';

const ED = () => window.CANCIONERO_EDITOR;
let puestos = false;

function crearBoton(texto, principal) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'boton' + (principal ? ' boton--principal' : '');
  b.textContent = texto;
  return b;
}

async function traer(btn) {
  btn.disabled = true;
  try {
    const rep = await leer('publico/repertorio');
    const canciones = limpiarCanciones(rep && rep.canciones);
    if (!canciones.length) { window.alert('En la nube todavía no hay repertorio. Hacé la carga inicial desde el panel.'); return; }
    const ok = window.confirm('Esto reemplaza lo que hay en el editor por las ' + canciones.length +
      ' canciones de la nube (versión ' + rep.version + '). ¿Seguir?');
    if (!ok) { return; }
    ED().volcarCanciones(canciones, { modo: 'reemplazar' });
    window.alert('Listo: ' + canciones.length + ' canciones traídas de la nube.');
  } catch (e) {
    window.alert(mensajeDeError(e));
  } finally {
    btn.disabled = false;
  }
}

async function publicarRepertorio(btn) {
  btn.disabled = true;
  try {
    const datos = ED().construirDatos();
    const canciones = limpiarCanciones(datos.canciones);
    if (!canciones.length) { window.alert('El editor está vacío: no hay nada para publicar.'); return; }
    const rep = await leer('publico/repertorio');
    const antes = rep ? comoLista(rep.canciones).length : 0;
    const ok = window.confirm('Vas a publicar ' + canciones.length + ' canciones (en la nube hay ' + antes +
      '). Todos los celulares las van a ver. La versión anterior queda en el historial. ¿Publicar?');
    if (!ok) { return; }
    const v = await publicar('repertorio', { generado: datos.generado, canciones });
    window.alert('Publicado. Versión ' + v + ' en la nube.');
  } catch (e) {
    window.alert(mensajeDeError(e));
  } finally {
    btn.disabled = false;
  }
}

alCambiarSesion((user) => {
  if (!esAdmin(user) || puestos || !ED()) { return; }
  puestos = true;
  const ancla = document.getElementById('btn-exportar-json');
  const bTraer = crearBoton('Traer de la nube');
  const bPublicar = crearBoton('Publicar en la nube', true);
  bTraer.addEventListener('click', () => traer(bTraer));
  bPublicar.addEventListener('click', () => publicarRepertorio(bPublicar));
  ancla.parentNode.insertBefore(bTraer, ancla);
  ancla.parentNode.insertBefore(bPublicar, ancla);
});
