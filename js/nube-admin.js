/* ============================================================================
   nube-admin.js · Conexión con Firebase para el panel y el editor
   ----------------------------------------------------------------------------
   Solo lo cargan panel.html y editor.html. La app pública NO lo usa.

   Nada de esto es secreto: la configuración de Firebase siempre queda
   visible en el navegador. Lo que protege los datos son las reglas de la
   base, que solo dejan escribir al usuario con UID_ADMIN (Victor).
   ============================================================================ */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getDatabase, ref, get, set, push, serverTimestamp, query, limitToLast
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyAm_7HmZhltPI_KDH-aX8TUudu2TZAUBoU',
  authDomain: 'cancionero-sesiones.firebaseapp.com',
  databaseURL: 'https://cancionero-sesiones-default-rtdb.firebaseio.com',
  projectId: 'cancionero-sesiones',
  storageBucket: 'cancionero-sesiones.firebasestorage.app',
  messagingSenderId: '683841628610',
  appId: '1:683841628610:web:a44b51a136209bf24e4e5b'
};

export const UID_ADMIN = 'rAK2bjJkP3PVZCzfcfA0ztHh4oE3';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

export function esAdmin(user) { return !!user && user.uid === UID_ADMIN; }

export function alCambiarSesion(fn) { return onAuthStateChanged(auth, fn); }
export function entrar(correo, clave) { return signInWithEmailAndPassword(auth, correo, clave); }
export function salir() { return signOut(auth); }
export function recuperarClave(correo) { return sendPasswordResetEmail(auth, correo); }

export async function leer(ruta) {
  const snap = await get(ref(db, ruta));
  return snap.exists() ? snap.val() : null;
}

/* La base guarda listas como objetos si les falta un número: se normaliza. */
export function comoLista(x) {
  if (Array.isArray(x)) { return x.filter((v) => v != null); }
  if (x && typeof x === 'object') {
    return Object.keys(x).sort((a, b) => a - b).map((k) => x[k]);
  }
  return [];
}

/* Quita lo que la base no acepta (undefined) y deja cada canción limpia. */
export function limpiarCanciones(canciones) {
  return comoLista(canciones).map((c) => ({
    id: parseInt(c.id, 10),
    titulo: String(c.titulo || '').trim(),
    tipo: [1, 2, 3].includes(parseInt(c.tipo, 10)) ? parseInt(c.tipo, 10) : 1,
    diapositivas: comoLista(c.diapositivas).map((d) => String(d == null ? '' : d))
  })).filter((c) => c.id > 0 && c.titulo);
}

/* Publica algo nuevo en publico/<que> SIN perder lo anterior:
   1. copia lo que hay ahora en historial/ (las reglas no dejan borrarlo),
   2. escribe lo nuevo con el número de versión siguiente.
   que = 'repertorio' | 'listaSemanal'                                      */
export async function publicar(que, contenido) {
  const actual = await leer('publico/' + que);
  if (actual) {
    await push(ref(db, 'historial'), {
      fecha: serverTimestamp(),
      que,
      version: actual.version || 0,
      datos: actual
    });
  }
  const version = ((actual && actual.version) || 0) + 1;
  await set(ref(db, 'publico/' + que), Object.assign({}, contenido, {
    version,
    actualizado: serverTimestamp()
  }));
  return version;
}

export async function leerHistorial(cuantos) {
  const snap = await get(query(ref(db, 'historial'), limitToLast(cuantos || 40)));
  const lista = [];
  snap.forEach((hijo) => { lista.push(Object.assign({ clave: hijo.key }, hijo.val())); });
  return lista.reverse();                       // lo más nuevo primero
}

export function mensajeDeError(e) {
  const c = (e && e.code) || '';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (c.includes('too-many-requests')) { return 'Demasiados intentos. Esperá unos minutos.'; }
  if (c.includes('network')) { return 'Sin conexión a internet.'; }
  if (c.includes('PERMISSION_DENIED') || /permission/i.test(e && e.message)) {
    return 'La base rechazó el cambio (permiso denegado).';
  }
  return 'Error: ' + ((e && e.message) || e);
}
