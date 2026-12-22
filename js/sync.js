// Sincronización con Claude: el repo privado mi-negocio-datos es el buzón (API de contenidos, token fino).
//   inicial/arranque-v2.json (una sola vez), tandas/*.json, cambios/*.json, aprendizajes/*.json y migraciones/*.json -> los escribe Claude
//   estado/estado.json y estado/respaldo.json -> los escribe la app
// Cada archivo se aplica una sola vez por versión (sha).
import { s, guardar, alCambiar } from './datos.js';
import { hoyISO } from './util.js';
import { validarTanda, prepararTanda, aplicarTanda, completarTanda, mantener } from './logica/prospectos.js';
import { validarCambios, aplicarCambios } from './logica/cambios.js';
import { validarArranque, aplicarArranque, construirEstado, construirRespaldo, restaurarFinanzas, huella, sinHora, aBase64 } from './logica/nube.js';

export const REPO = 'mi-negocio-datos';
const API = 'https://api.github.com';
const ESPERA_MS = 20000;

export const config = () => s.meta.sync || null;
export const conectado = () => !!config()?.token;
const guardarConfig = async c => { s.meta.sync = c; await guardar({ avisar: false }); };

class ErrorSync extends Error {}
const explicar = st => ({
  401: 'El token no sirve o ya venció. Crea uno nuevo en GitHub.',
  403: 'El token no tiene permiso. Tiene que poder leer y escribir Contenidos del repo.',
  404: `No encuentro el repo ${REPO}. Revisa el usuario y que el token tenga acceso a ese repo.`,
}[st] || `GitHub respondió con el error ${st}.`);

async function api(ruta, { metodo = 'GET', cuerpo, raw = false, c = config() } = {}) {
  if (!c?.token) throw new ErrorSync('Falta conectar con Claude.');
  try {
    return await fetch(`${API}/repos/${c.usuario}/${REPO}${ruta}`, {
      method: metodo, cache: 'no-store',
      headers: { Authorization: `Bearer ${c.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch { throw new ErrorSync('No hay internet.'); }
}

export async function conectar(usuario, token) {
  const c = { usuario: usuario.trim(), token: token.trim(), aplicados: config()?.aplicados || {}, huellas: {} };
  try {
    const res = await api('', { c });
    if (!res.ok) return { ok: false, mensaje: explicar(res.status) };
    const repo = await res.json();
    if (repo.permissions && repo.permissions.push === false) return { ok: false, mensaje: 'Puede leer pero no escribir. Falta el permiso de Contenidos: lectura y escritura.' };
  } catch (e) { return { ok: false, mensaje: e.message }; }
  await guardarConfig(c);
  return { ok: true, mensaje: 'Conectado. La app ya habla con Claude.' };
}
export async function desconectar() { s.meta.sync = null; await guardar({ avisar: false }); }

// ---------- Recibir ----------
async function listar(carpeta) {
  const res = await api(`/contents/${carpeta}`);
  if (res.status === 404) return [];
  if (!res.ok) throw new ErrorSync(explicar(res.status));
  // En tandas/ también vive el registro de revisados (revisados-NN.json): solo AAAA-MM-DD-N.json es una tanda.
  const esTanda = f => carpeta !== 'tandas' || /^\d{4}-\d{2}-\d{2}-\d+\.json$/.test(f.name);
  return (await res.json()).filter(f => f.type === 'file' && f.name.endsWith('.json') && esTanda(f)).sort((a, b) => a.name.localeCompare(b.name));
}
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Aplica un archivo ya leído. También lo usa «Pegar tanda». Devuelve el aviso para mostrar.
export function aplicarTexto(carpeta, texto, archivo = '') {
  const obj = JSON.parse(texto), hoy = hoyISO();
  if (carpeta === 'inicial') {
    const err = validarArranque(obj); if (err) throw new Error(err);
    if (s.meta.arranque || s.clientes.length || s.historial.length) { s.meta.arranque ||= hoy; return ''; }
    aplicarArranque(s, obj); s.meta.arranque = hoy;
    return `Datos de arranque: ${plural(s.clientes.length, 'cliente', 'clientes')} y ${s.historial.length + s.prospectos.length} personas en tu recorrido`;
  }
  if (carpeta === 'tandas') {
    const err = validarTanda(obj); if (err) throw new Error(err);
    const prep = prepararTanda(s, obj, { archivo });
    const n = aplicarTanda(s, prep);
    if (!prep.tanda) { const c = archivo ? completarTanda(s, obj, archivo) : 0; return c ? `Fichas al día: ${plural(c, 'negocio', 'negocios')}` : ''; }
    return `Llegaron ${plural(n, 'negocio nuevo', 'negocios nuevos')} (${prep.tanda.nombre})${prep.repetidos.length ? `, ${prep.repetidos.length} ya los tenías` : ''}`;
  }
  if (carpeta === 'migraciones') {
    // Datos de una sola vez (por ejemplo migracion51): se guarda la marca y nunca se repiten.
    const err = validarCambios(obj); if (err) throw new Error(err);
    if (!obj.marca || s.meta[obj.marca]) return '';
    const r = aplicarCambios(s, obj, hoy, s.meta.tasa);
    s.meta[obj.marca] = hoy;
    return r.avisos.length ? `Datos al día: ${r.avisos.slice(0, 3).join(' · ')}${r.avisos.length > 3 ? ' y más' : ''}` : (r.errores[0] || '');
  }
  if (carpeta === 'cambios') {
    const err = validarCambios(obj); if (err) throw new Error(err);
    const r = aplicarCambios(s, obj, hoy, s.meta.tasa);
    return r.avisos.length ? `Claude actualizó: ${r.avisos.slice(0, 3).join(' · ')}${r.avisos.length > 3 ? ' y más' : ''}` : (r.errores[0] || '');
  }
  if (Array.isArray(obj.aprendizajes)) s.meta.aprendizajes = obj.aprendizajes;   // se guardan, no se muestran
  return '';
}

// Una sola vez por teléfono: trae las finanzas del respaldo si aquí nunca se tocaron (cambio de teléfono).
async function revisarRespaldo(c, mensajes) {
  if (c.respaldoRevisado || s.meta.finanzas?.editado) return;
  const res = await api('/contents/estado/respaldo.json', { raw: true });
  if (res.ok) { try { if (restaurarFinanzas(s, JSON.parse(await res.text()))) mensajes.push('Finanzas restauradas del respaldo'); } catch {} }
  else if (res.status !== 404) return;
  c.respaldoRevisado = true;
  await guardarConfig(c);
}

async function recibir() {
  const c = config(), mensajes = [];
  c.aplicados ||= {};
  // Una sola vez: si una tanda llegó cuando la app todavía no guardaba la ficha, se vuelve a leer para completarla (no repite a nadie).
  if (!c.fichas) { for (const k of Object.keys(c.aplicados)) if (k >= 'tandas/2026-12-22') delete c.aplicados[k]; c.fichas = hoyISO(); }
  // Una sola vez: una versión anterior pudo leer estos cambios sin conocer «reprogramar» ni «plantilla».
  if (!c.enero) { for (const k of Object.keys(c.aplicados)) if (k >= 'cambios/2026-12-22') delete c.aplicados[k]; c.enero = hoyISO(); }
  await revisarRespaldo(c, mensajes);
  for (const carpeta of ['inicial', 'tandas', 'cambios', 'aprendizajes', 'migraciones']) {
    for (const f of await listar(carpeta)) {
      if (carpeta === 'inicial' && f.name !== 'arranque-v2.json') continue;      // datos-v3.json es de la v1
      if (c.aplicados[f.path] === f.sha) continue;
      const res = await api(`/contents/${f.path}`, { raw: true });
      if (!res.ok) throw new ErrorSync(explicar(res.status));
      let msg = '';
      try { msg = aplicarTexto(carpeta, await res.text(), f.path); }
      catch (e) { msg = `No pude leer ${f.path}: ${e.message}`; }
      c.aplicados[f.path] = f.sha;
      mantener(s, hoyISO());
      await guardarConfig(c);
      if (msg) mensajes.push(msg);
    }
  }
  return mensajes;
}

// ---------- Leer para la analítica (solo lectura) ----------
// Trae tandas/, cambios/ e inicial/datos-v3.json tal como están en el repo, sin aplicarlos ni cambiar nada.
// Cada archivo se guarda en la caché del teléfono por su versión (sha): la segunda vez casi no gasta datos.
export const CACHE_ANALITICA = 'mi-negocio-analitica';
const claveCache = f => `./analitica/${f.path}?sha=${f.sha}`;

export async function leerParaAnalitica({ alAvanzar } = {}) {
  const cache = 'caches' in self ? await caches.open(CACHE_ANALITICA) : null;
  let archivos = null, error = '';
  if (conectado()) {
    try {
      const [tandas, cambios, inicial] = await Promise.all(['tandas', 'cambios', 'inicial'].map(listar));
      archivos = [...tandas, ...cambios, ...inicial.filter(f => f.name === 'datos-v3.json')];
    } catch (e) { error = e.message; }
  } else error = 'Falta conectar con Claude.';

  // Sin conexión: lo que ya estaba guardado.
  if (!archivos) {
    if (!cache) return { tandas: [], cambios: [], v3: null, error, archivos: 0 };
    archivos = (await cache.keys()).map(r => { const u = new URL(r.url); return { path: u.pathname.split('/analitica/')[1], sha: u.searchParams.get('sha'), _req: r }; }).filter(f => f.path);
  }
  const textos = new Map();
  const pendientes = [];
  for (const f of archivos) {
    const guardado = cache && await cache.match(f._req || claveCache(f));
    if (guardado) textos.set(f.path, await guardado.text()); else if (!f._req) pendientes.push(f);
  }
  // De 6 en 6 para no ahogar la conexión del teléfono.
  for (let i = 0; i < pendientes.length; i += 6) {
    await Promise.all(pendientes.slice(i, i + 6).map(async f => {
      try {
        const res = await api(`/contents/${f.path}`, { raw: true });
        if (!res.ok) { error ||= explicar(res.status); return; }
        const texto = await res.text();
        textos.set(f.path, texto);
        await cache?.put(claveCache(f), new Response(texto, { headers: { 'Content-Type': 'application/json' } }));
      } catch (e) { error ||= e.message; }
    }));
    alAvanzar?.(Math.min(i + 6, pendientes.length), pendientes.length);
  }
  // Las versiones viejas de un archivo ya no sirven.
  if (cache && !archivos.some(f => f._req)) {
    const vigentes = new Set(archivos.map(f => new URL(claveCache(f), location.href).href));
    for (const r of await cache.keys()) if (!vigentes.has(r.url)) await cache.delete(r);
  }
  const salida = { tandas: [], cambios: [], v3: null, error, archivos: textos.size };
  for (const [path, texto] of textos) {
    try {
      const obj = JSON.parse(texto);
      if (path.startsWith('tandas/')) salida.tandas.push({ path, obj });
      else if (path.startsWith('cambios/')) salida.cambios.push({ path, obj });
      else if (path.endsWith('datos-v3.json')) salida.v3 = obj;
    } catch {}
  }
  return salida;
}

// ---------- Enviar ----------
async function subir(ruta, texto, mensaje) {
  const cuerpo = { message: mensaje, content: aBase64(texto) };
  for (let intento = 0; intento < 2; intento++) {
    const actual = await api(`/contents/${ruta}`);
    if (actual.ok) cuerpo.sha = (await actual.json()).sha; else if (actual.status !== 404) throw new ErrorSync(explicar(actual.status));
    const res = await api(`/contents/${ruta}`, { metodo: 'PUT', cuerpo });
    if (res.ok) return;
    if (![409, 422].includes(res.status) || intento) throw new ErrorSync(explicar(res.status));
  }
}

let enviando = false;
async function enviar() {
  if (!conectado() || enviando) return false;
  enviando = true;
  const c = config(), hoy = hoyISO();
  try {
    for (const [ruta, obj, msg] of [
      ['estado/estado.json', construirEstado(s, hoy, new Date().toISOString()), 'Estado de Mi Negocio'],
      ['estado/respaldo.json', construirRespaldo(s, hoy), 'Respaldo de Mi Negocio'],
    ]) {
      const h = huella(sinHora(obj));
      if (c.huellas?.[ruta] === h) continue;
      await subir(ruta, JSON.stringify(obj, null, 1), msg);
      (c.huellas ||= {})[ruta] = h;
    }
    c.ultimaOk = Date.now(); c.error = '';
    await guardarConfig(c);
    return true;
  } catch (e) { c.error = e.message; await guardarConfig(c); return false; }
  finally { enviando = false; }
}

// Una sola sincronización a la vez.
let enCurso = null;
export function sincronizar() {
  if (!enCurso) enCurso = (async () => {
    if (!conectado()) return { ok: false, mensajes: [] };
    const c = config();
    try {
      const mensajes = await recibir();
      const ok = await enviar();
      c.ultimaRevision = Date.now(); await guardarConfig(c);
      return { ok, mensajes };
    } catch (e) { c.error = e.message; c.ultimaRevision = Date.now(); await guardarConfig(c); return { ok: false, mensajes: [], error: e.message }; }
  })().finally(() => { enCurso = null; });
  return enCurso;
}

export function haceCuanto(ms) {
  if (!ms) return 'nunca';
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} días`;
}

// Revisa al abrir y al volver a la app; sube los cambios unos segundos después de hacerlos.
export function iniciarSync(alTerminar) {
  let t;
  alCambiar(() => { if (!conectado()) return; clearTimeout(t); t = setTimeout(() => enviar(), ESPERA_MS); });
  const revisar = () => sincronizar().then(r => alTerminar?.(r));
  document.addEventListener('visibilitychange', () => {
    if (!conectado()) return;
    if (document.hidden) { clearTimeout(t); enviar(); } else revisar();
  });
  revisar();
}
