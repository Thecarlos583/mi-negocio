// Analítica de prospección (solo lectura). Funciones puras: no cambian nada del estado.
// El teléfono solo guarda del historial el número y la fecha del primer mensaje, así que cada envío se
// arma cruzando: prospecto vivo > fila de su tanda (repo privado) > archivo viejo (datos-v3) > sin datos.
// Las respuestas salen de la etapa de los vivos, de los cambios que anota Claude y del archivo viejo.
import { normalizarTelefono, normalizarNombre } from '../telefono.js';
import { sumarDias, difDias } from '../util.js';
import { oportunidadDe, calificacionDe, NOMBRE } from './oportunidad.js';

export const MINIMO = 10;                  // enviados mínimos para sacar conclusiones de un grupo
export const INICIO_TANDAS = '2026-10-23'; // tanda 20: lo anterior es el archivo viejo
export const DIAS_ESPERA = 3;              // los enviados de los últimos días todavía pueden responder

const INTERES = ['Interesado', 'Llamada agendada', 'Por pagar', 'Cliente'];
const RESPUESTA = [...INTERES, 'Respondió', 'No por ahora', 'Se enfrió'];
const NO_ENVIADO = /no se envi|sin enviar|no escribirle/i;
const CONTESTO = /respond|contest|dijo|llam[oó]|audio|nota de voz|equivocad|de otra persona|pregunt/i;
const VISTA = /vista previa (enviada|lista)|vio la vista previa|vista previa corregida/i;

// ---------- Normalizar ----------
const quitarTildes = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const singular = w => (w.length > 4 && /[lnrdz]es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
export const claveNicho = n => quitarTildes(n).toLowerCase().replace(/[^a-z0-9() ]+/g, ' ').split(/\s+/).filter(Boolean).map(singular).join(' ');

const FAMILIAS = [
  ['Turismo y hospedaje', /vacacional|apartamento vacacional/],
  ['Eventos y fiestas', /evento|boda|fiesta|salon|globo|pinata|manteler|decoracion/],
  ['Turismo y hospedaje', /posada|hotel|caba|glamping|lodge|hato|campament|finca|quinta|casa|piscina|pasad|recreacional|tour|agencia|traslado|nautic|buceo|carro|agroturis|resort|complejo turist|hospedaje|alojamiento/],
  ['Distribuidoras', /distribuid|agropecuar|ferreter|carnicer/],
  ['Reposterías', /reposter|pasteler|panader/],
  ['Inmobiliarias', /inmobili/],
  ['Tecnología', /tecnolog/],
  ['Arquitectura', /arquitect/],
  ['Tiendas', /tienda|ropa|cosmet|optica|comercio/],
  ['Salud y belleza', /veterin|odonto|dental|psic|nutri|fisio|belleza|una|spa|estetica|salud|pilate|tatuaje|barber/],
  ['Restaurantes y comida', /restaur|comida|agua a domicilio/],
  ['Servicios', /foto|taxe|seguro|notari|tramite|mudanza|jardin|pressure|detail|deporte|academia|floriste|taller/],
];
export const familiaDe = nicho => { const k = claveNicho(nicho); return (FAMILIAS.find(([, r]) => r.test(k)) || ['Otros'])[0]; };

// Estados de Venezuela y ciudades o lugares que dicen el estado cuando la zona no lo trae.
const ESTADOS = [
  ['Amazonas', /amazonas|puerto ayacucho/], ['Anzoátegui', /anzoategui|lecheria|puerto la cruz|barcelona|el tigre|guanta|anaco/],
  ['Apure', /apure|san fernando de apure/], ['Aragua', /aragua|maracay|choroni|colonia tovar|puerto colombia|ocumare|la victoria/],
  ['Barinas', /barinas/], ['Bolívar', /bolivar$|ciudad bolivar|puerto ordaz|guayana|canaima|santa elena|gran sabana|upata/],
  ['Carabobo', /carabobo|valencia|puerto cabello|naguanagua|san diego|guacara/], ['Cojedes', /cojedes|san carlos/],
  ['Delta Amacuro', /delta/], ['Falcón', /falcon|coro|tucacas|chichiriviche|morrocoy|punto fijo|adicora|paraguana|curimagua|sanare de falcon/],
  ['Guárico', /guarico|calabozo|san juan de los morros/], ['La Guaira', /la guaira|vargas|caruao|chuspa|macuto|naiguata|galipan|el avila/],
  ['Lara', /lara|barquisimeto|quibor|cabudare|carora|sanare|cubiro|el tocuyo/],
  ['Mérida', /merida|paramo|bailadores|chiguara|tabay|mucuchies|el vigia|jaji|apartaderos|ejido|el valle|vallecito|la culata|pedregosa|santo domingo|mucuruba|la azulita|\bzea\b|\btovar\b|pueblo llano|santa cruz de mora|el empedrado|micarache|mitisus|manzano/],
  ['Miranda', /miranda|los teques|higuerote|rio chico|guatire|chacao|baruta|el hatillo|san antonio de los altos/],
  ['Monagas', /monagas|maturin|caripe/], ['Nueva Esparta', /margarita|nueva esparta|coche|porlamar|pampatar|el yaque|juan griego/],
  ['Portuguesa', /portuguesa|araure|acarigua|guanare/], ['Sucre', /sucre|mochima|cumana|carupano|rio caribe|santa fe/],
  ['Táchira', /tachira|san cristobal|rubio|la grita/], ['Trujillo', /trujillo|bocono|valera/], ['Yaracuy', /yaracuy|san felipe|chivacoa/],
  ['Zulia', /zulia|maracaibo|cabimas|ciudad ojeda|san francisco/], ['Caracas', /caracas|distrito capital/], ['Los Roques', /los roques/],
  ['Los Llanos', /los llanos/],
];
const DIRECCION = /^(av\.?|avenida|calle|cerca|sector|urb\.?|carrera|cc|centro comercial|local|km|via|vía)\b/i;
// Estado (o país, si es de afuera) y ciudad, a partir de «Ciudad, Estado» o «Ciudad (Estado)».
export function zonaDe(zona, pais) {
  if (pais && !/venezuela/i.test(pais)) return { estado: pais, ciudad: String(zona || '').split(',')[0].trim() || pais };
  const z = String(zona || '').trim();
  if (!z || /confirmar/i.test(z) || /^venezuela$/i.test(z)) return { estado: 'Sin zona', ciudad: 'Sin zona' };
  const partes = z.split(/[,()]/).map(x => x.trim()).filter(Boolean);
  // El estado: se busca de la última parte hacia la primera.
  let estado = '';
  for (const parte of [...partes].reverse()) {
    if (DIRECCION.test(parte)) continue;
    const k = quitarTildes(parte).toLowerCase();
    const e = ESTADOS.find(([, r]) => r.test(k));
    if (e) { estado = e[0]; break; }
  }
  const ciudad = partes.find(x => !DIRECCION.test(x) && !ESTADOS.some(([n]) => quitarTildes(n).toLowerCase() === quitarTildes(x).toLowerCase())) || estado;
  return { estado: estado || 'Estado sin anotar', ciudad: ciudad || estado || 'Sin zona' };
}

// Versión del primer mensaje, mirando el texto enviado (la app no guarda la versión).
const PORTAFOLIO = /carlosmendozaagentes\.netlify\.app|thecarlos583\.github\.io\/?(?![\w/-])|trabajos m[ií]os/i;
const EJEMPLOS = [[/chaletrancholuis/i, 'Chalet Rancho Luis'], [/youtravel/i, 'YouTravel'], [/mansion-la-faraona/i, 'La Faraona'],
  [/cotomaya/i, 'Cotomaya'], [/golondrinas/i, 'Golondrinas'], [/demo-tiendas/i, 'Demo de tiendas'], [/modelo-spa/i, 'Modelo de spa']];
export function versionMensaje(mensaje, nota = '') {
  if (!mensaje) return { portafolio: 'Sin texto guardado', ejemplo: 'Sin texto guardado' };
  const enMensaje = PORTAFOLIO.test(mensaje);
  const aparte = !enMensaje && /mensaje 2/i.test(nota) && PORTAFOLIO.test(nota);
  const ej = EJEMPLOS.filter(([r]) => r.test(mensaje)).map(([, n]) => n);
  if (/cupo-[\w-]*\.web\.app/i.test(mensaje)) ej.push('calendario');
  return {
    portafolio: enMensaje ? 'En el primer mensaje' : aparte ? 'Aparte, en un 2.º mensaje' : 'Sin portafolio',
    ejemplo: ej.length ? ej.join(' + ') : enMensaje ? 'Solo el portafolio' : 'Sin enlace',
  };
}

// Fuente del número según la nota: Instagram o Google (si la nota lo dice).
export function fuenteDe(nota) {
  const t = String(nota || '');
  if (!t) return 'Sin dato';
  const limpio = t.replace(/(mir[ae]|revis[ae]r?|revisa|busque|ver|chequee?)\s+(bien\s+)?(su|el|la)\s+(instagram|perfil|nombre en google|google|ficha)[^.]*/gi, '');
  if (/(tel[eé]fono|celular|n[uú]mero)[^.]{0,40}(ficha|google)/i.test(limpio)) return 'Google';
  if (/seguidores|^@[\w.]{3,}|\bbio\b/i.test(limpio)) return 'Instagram';
  if (/ficha de google|google maps|\d[.,]\d de 5|rese[ñn]as|\bgoogle\b/i.test(limpio)) return 'Google';
  if (/instagram|@[\w.]{3,}/i.test(limpio)) return 'Instagram';
  return 'Sin dato';
}

const fuenteCorta = f => (/instagram/i.test(f || '') ? 'Instagram' : /google|maps/i.test(f || '') ? 'Google' : f ? 'Otra' : '');

// ---------- Armar los envíos ----------
const fechaArchivo = path => (String(path).split('/').pop().match(/^\d{4}-\d{2}-\d{2}/) || [''])[0];

// fuentes: { tandas: [{ path, obj }], cambios: [{ path, obj }], v3: obj|null }
export function construirEnvios(s, fuentes = {}) {
  const tandas = [...(fuentes.tandas || [])].sort((a, b) => a.path.localeCompare(b.path));
  const cambios = [...(fuentes.cambios || [])].sort((a, b) => a.path.localeCompare(b.path));
  const deTanda = new Map();
  for (const { path, obj } of tandas) {
    for (const [i, x] of (obj?.prospectos || []).entries()) {
      const t = normalizarTelefono(x.telefono);
      if (t && !deTanda.has(t)) deTanda.set(t, { ...x, tanda: obj.nombre || `Tanda del ${obj.fecha}`, tandaFecha: obj.fecha, orden: i, _archivo: path });
    }
  }
  const viejo = new Map();
  for (const x of fuentes.v3?.prospectos || []) { const t = normalizarTelefono(x.telefono); if (t) viejo.set(t, x); }

  // Lo que anotó Claude por teléfono: etapas (con su fecha) y mensajes corregidos antes de enviar.
  const notas = new Map(), mensajes = new Map();
  for (const { path, obj } of cambios) {
    const f = fechaArchivo(path);
    for (const x of obj?.cambios || []) {
      const t = normalizarTelefono(x.telefono);
      if (!t) continue;
      if (x.op === 'etapa') (notas.get(t) || notas.set(t, []).get(t)).push({ ...x, fecha: f });
      if (x.op === 'mensaje' && x.mensaje) (mensajes.get(t) || mensajes.set(t, []).get(t)).push({ fecha: f, mensaje: String(x.mensaje) });
    }
  }

  const vivos = new Map(s.prospectos.map(p => [p.telefono, p]));
  const enviados = [
    ...s.historial.map(h => ({ telefono: h.telefono, fecha: h.fecha })),
    ...s.prospectos.filter(p => p.escrito).map(p => ({ telefono: p.telefono, fecha: p.escrito })),
  ];
  const vistos = new Set(), lista = [], noEnviados = [];
  for (const e of enviados) {
    if (!e.telefono || vistos.has(e.telefono)) continue;
    vistos.add(e.telefono);
    const vivo = vivos.get(e.telefono), fila = deTanda.get(e.telefono), v3 = viejo.get(e.telefono);
    const base = vivo || fila || v3 || null;
    const etapas = notas.get(e.telefono) || [];
    const envio = ficha(e, base, { vivo, fila, v3, etapas, mensajes: mensajes.get(e.telefono) || [] });
    if (envio.noEnviado) noEnviados.push(envio); else lista.push(envio);
  }
  marcarClientes(lista, s.clientes);
  return { envios: lista, noEnviados, clientesFuera: clientesSinEnvio(lista, s.clientes) };
}

function ficha(e, base, { vivo, fila, v3, etapas, mensajes }) {
  const b = base || {};
  const origen = vivo ? 'vivo' : fila ? 'tanda' : v3 ? 'archivo' : 'sin datos';
  // Mensaje enviado: el del vivo ya viene corregido; al de la tanda se le aplican las correcciones hechas antes de enviarlo.
  let mensaje = vivo ? vivo.mensaje : fila ? fila.mensaje : v3?.mensajeInicial || '';
  if (!vivo && fila) for (const m of mensajes) if (m.fecha <= e.fecha) mensaje = m.mensaje;
  const textoEtapas = etapas.map(x => `${x.motivoCierre || ''} ${x.nota || ''} ${x.proximoPaso || ''}`).join(' ');
  const noEnviado = etapas.length > 0 && etapas.every(x => x.etapa === 'Perdido' && NO_ENVIADO.test(`${x.motivoCierre || ''} ${x.nota || ''}`));

  const nombres = new Set(etapas.map(x => x.etapa));
  for (const x of etapas) if (x.etapa === 'Perdido' && !NO_ENVIADO.test(`${x.motivoCierre || ''} ${x.nota || ''}`) && CONTESTO.test(`${x.motivoCierre || ''} ${x.nota || ''}`)) nombres.add('Perdido con respuesta');
  if (vivo && vivo.etapa !== 'Escrito' && vivo.etapa !== 'Por escribir') nombres.add(vivo.etapa);
  if (vivo?.respondio) nombres.add('Respondió');
  if (!vivo && !fila && v3 && v3.etapa) nombres.add(v3.etapa === 'Perdido' && !CONTESTO.test(`${v3.motivoCierre || ''} ${v3.nota || ''}`) ? 'Perdido' : v3.etapa === 'Perdido' ? 'Perdido con respuesta' : v3.etapa);
  if (v3?.respondioEl) nombres.add('Respondió');

  const interes = INTERES.some(x => nombres.has(x));
  const resp = interes || RESPUESTA.some(x => nombres.has(x)) || nombres.has('Perdido con respuesta');
  const zona = zonaDe(b.zona, b.pais);
  const v = versionMensaje(mensaje, b.nota || '');
  const fechaResp = etapas.filter(x => x.etapa !== 'No respondió' && x.etapa !== 'Perdido').map(x => x.fecha).sort()[0] || vivo?.respondio || v3?.respondioEl || '';
  return {
    telefono: e.telefono, enviado: e.fecha, origen, noEnviado,
    negocio: b.negocio || '', nicho: b.nicho || '', familia: b.nicho ? familiaDe(b.nicho) : 'Sin datos',
    linea: b.linea || '', estado: base ? zona.estado : 'Sin datos', ciudad: base ? zona.ciudad : 'Sin datos', zona: b.zona || '',
    tanda: vivo?.tanda || fila?.tanda || v3?.tanda || '', tandaFecha: vivo?.tandaFecha || fila?.tandaFecha || '',
    portafolio: v.portafolio, ejemplo: v.ejemplo, fuente: base ? fuenteCorta(b.fuente) || fuenteDe(b.nota) : 'Sin datos',
    oportunidad: base ? NOMBRE[oportunidadDe(b)] || 'Sin dato' : 'Sin datos', calificacion: base ? calificacionDe(b) || 'Sin calificar' : 'Sin datos',
    resp, interes, vista: VISTA.test(textoEtapas), cliente: nombres.has('Cliente'), fechaResp,
    etapaFinal: etapaTexto(nombres, vivo), vivo: !!vivo,
    otrosNombres: [...new Set(etapas.map(x => x.negocio).filter(Boolean))],
  };
}

const ORDEN_ETAPA = ['Cliente', 'Por pagar', 'Llamada agendada', 'Interesado', 'Respondió', 'No por ahora', 'Se enfrió', 'Perdido con respuesta'];
function etapaTexto(nombres, vivo) {
  const e = ORDEN_ETAPA.find(x => nombres.has(x));
  if (e) return e === 'Perdido con respuesta' ? 'Dijo que no' : e;
  return vivo ? 'Esperando respuesta' : 'Sin respuesta';
}

// Clientes: por teléfono; si el cliente no tiene teléfono, por el nombre del negocio.
function marcarClientes(lista, clientes) {
  const porTel = new Map(lista.map(x => [x.telefono, x]));
  for (const c of clientes) {
    let x = c.telefono && porTel.get(c.telefono);
    if (!x) {
      const n = normalizarNombre(c.negocio);
      const parecido = nombre => { const m = normalizarNombre(nombre); return m && (m === n || m.includes(n) || (m.length >= 8 && n.includes(m))); };
      if (n.length >= 6) x = lista.find(y => [y.negocio, ...(y.otrosNombres || [])].some(parecido));
    }
    if (x) { x.cliente = true; x.resp = true; x.interes = true; x.vista = true; x.etapaFinal = 'Cliente'; x.clienteNombre = c.negocio; }
  }
}
function clientesSinEnvio(lista, clientes) {
  const dentro = new Set(lista.filter(x => x.cliente).map(x => x.clienteNombre));
  return clientes.filter(c => !dentro.has(c.negocio)).map(c => ({ negocio: c.negocio, nicho: '', linea: c.linea || '', zona: c.zona || '', etapaFinal: 'Cliente', origen: 'cliente', enviado: '', telefono: c.telefono || '' }));
}

// ---------- Período ----------
export const PERIODOS = { d30: 'Últimos 30 días', t20: 'Desde la tanda 20', todo: 'Todo' };
export function filtrar(envios, periodo, hoy) {
  if (periodo === 'd30') { const desde = sumarDias(hoy, -29); return envios.filter(x => x.enviado >= desde); }
  if (periodo === 't20') return envios.filter(x => x.enviado >= INICIO_TANDAS);
  return envios;
}

// ---------- Cálculos ----------
export const pct = (a, b) => (b ? (a / b) * 100 : 0);

export function embudo(envios) {
  const pasos = [
    ['Enviados', envios], ['Respondieron', envios.filter(x => x.resp)], ['Con interés', envios.filter(x => x.interes)],
    ['Vista previa enviada', envios.filter(x => x.vista)], ['Clientes', envios.filter(x => x.cliente)],
  ];
  return pasos.map(([nombre, lista], i) => ({ nombre, lista, n: lista.length, pctTotal: pct(lista.length, envios.length), pctAnterior: i ? pct(lista.length, pasos[i - 1][1].length) : 100 }));
}

// Agrupa por un campo (o función). Devuelve filas con las listas para poder tocarlas.
export function agrupar(envios, campo) {
  const f = typeof campo === 'function' ? campo : x => x[campo];
  const grupos = new Map();
  for (const x of envios) {
    const k = f(x) || 'Sin dato';
    const g = grupos.get(k) || grupos.set(k, { nombre: k, env: [], resp: [], int: [] }).get(k);
    g.env.push(x); if (x.resp) g.resp.push(x); if (x.interes) g.int.push(x);
  }
  return [...grupos.values()].map(g => ({ nombre: g.nombre, env: g.env, resp: g.resp, int: g.int, tasa: pct(g.resp.length, g.env.length) }));
}

// Por nicho: junta «Posada» y «Posadas» y muestra el nombre que más se usó.
export function porNicho(envios) {
  const filas = agrupar(envios.filter(x => x.nicho), x => claveNicho(x.nicho));
  for (const f of filas) {
    const cuenta = {};
    f.env.forEach(x => { cuenta[x.nicho] = (cuenta[x.nicho] || 0) + 1; });
    f.nombre = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][0];
  }
  return filas;
}

// col: grupo (el nombre), env, resp, int o tasa. dir: 1 de menor a mayor (o A-Z), -1 de mayor a menor.
export function ordenar(filas, col = 'env', dir = -1) {
  const v = f => (col === 'grupo' ? f.nombre : col === 'tasa' ? f.tasa : f[col].length);
  return [...filas].sort((a, b) => {
    // Por %: primero los que tienen datos suficientes (1 de 1 no es un 100% que sirva).
    if (col === 'tasa') { const k = (b.env.length >= MINIMO) - (a.env.length >= MINIMO); if (k) return k; }
    const x = v(a), y = v(b);
    const c = (typeof x === 'string' ? x.localeCompare(y, 'es') : x - y) * dir;
    return c || b.env.length - a.env.length || a.nombre.localeCompare(b.nombre, 'es');
  });
}

// Por día de envío (o por semana si el período es largo), con la tasa de respuesta y su tendencia.
export function porDia(envios, { maxBarras = 40 } = {}) {
  if (!envios.length) return { barras: [], tendencia: null, semanal: false };
  const dias = [...new Set(envios.map(x => x.enviado))].sort();
  const semanal = difDias(dias[dias.length - 1], dias[0]) > maxBarras;
  const clave = x => (semanal ? lunes(x.enviado) : x.enviado);
  const barras = agrupar(envios, clave).sort((a, b) => a.nombre.localeCompare(b.nombre)).map(f => ({ ...f, fecha: f.nombre }));
  return { barras, tendencia: tendencia(barras), semanal };
}
const lunes = f => { const d = new Date(f + 'T12:00:00'); return sumarDias(f, -((d.getDay() + 6) % 7)); };

// Recta de mínimos cuadrados sobre la tasa de cada barra, pesada por los enviados (una barra de 2 pesa poco).
export function tendencia(barras) {
  if (barras.length < 3) return null;
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  barras.forEach((b, i) => { const w = b.env.length, y = b.tasa; sw += w; sx += w * i; sy += w * y; sxx += w * i * i; sxy += w * i * y; });
  const den = sw * sxx - sx * sx;
  if (!den) return null;
  const m = (sw * sxy - sx * sy) / den, c = (sy - m * sx) / sw;
  return { m, c, desde: c, hasta: c + m * (barras.length - 1) };
}

export function porTanda(envios) {
  return agrupar(envios.filter(x => x.tanda), 'tanda')
    .map(f => ({ ...f, fecha: f.env.map(x => x.tandaFecha || x.enviado).sort()[0] }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.nombre.localeCompare(a.nombre, 'es', { numeric: true }));
}

// Tres frases cortas. Solo opina de grupos con MINIMO enviados o más.
export function queHacer(filas, { minimo = MINIMO, que = 'nicho' } = {}) {
  const fuertes = filas.filter(f => f.env.length >= minimo);
  const pocos = filas.filter(f => f.env.length < minimo);
  if (!fuertes.length) return { frases: [{ texto: `Pocos datos todavía: ningún ${que} llega a ${minimo} enviados en este período.`, grupo: null }], pocos };
  const orden = ordenar(fuertes, 'tasa', -1);
  // El peor: la tasa más baja y, entre iguales, el que tiene más enviados (más evidencia).
  const minimaTasa = orden[orden.length - 1].tasa;
  const mejor = orden[0], peor = ordenar(orden.filter(f => f.tasa === minimaTasa), 'env', -1)[0];
  const segundo = orden.length > 2 && orden[1].resp.length && orden[1] !== peor ? orden[1] : null;
  const t = f => `${f.resp.length} de ${f.env.length} respondieron (${pctTxt(f.tasa)})`;
  const frases = [], decir = (texto, grupo) => frases.push({ texto, grupo });
  if (mejor.resp.length) decir(`Lo que mejor responde: ${mejor.nombre}, ${t(mejor)}.`, mejor);
  else decir(`Ningún ${que} con ${minimo} o más enviados ha respondido todavía.`, null);
  if (segundo && mejor.resp.length) decir(`Le sigue ${segundo.nombre}: ${t(segundo)}.`, segundo);
  if (peor !== mejor || !mejor.resp.length) decir(peor.resp.length ? `Lo que menos responde: ${peor.nombre}, ${t(peor)}.` : `${peor.nombre} no responde: 0 de ${peor.env.length}. Pruebe otro mensaje o deje ese ${que}.`, peor);
  if (frases.length < 3 && pocos.length) decir(`${pocos.length} ${pocos.length === 1 ? `${que} tiene` : `${que}s tienen`} menos de ${minimo} enviados: pocos datos todavía.`, null);
  return { frases: frases.slice(0, 3), pocos };
}

// Fecha de la última respuesta anotada (para avisar si hace mucho que no se anota ninguna).
export const ultimaRespuesta = envios => envios.map(x => x.fechaResp).filter(Boolean).sort().pop() || '';

export const pctTxt = p => `${p > 0 && p < 10 ? p.toLocaleString('es-VE', { maximumFractionDigits: 1 }) : Math.round(p)}%`;

// Recientes que todavía pueden responder (no se cuentan como fracaso en la lectura).
export const recientes = (envios, hoy) => envios.filter(x => difDias(hoy, x.enviado) < DIAS_ESPERA);
