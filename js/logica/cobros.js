// Clientes, servicios y cobros. Funciones puras. Las fechas van como AAAA-MM-DD.
// Un cliente tiene varios servicios (c.servicios). Cada pago va a un servicio (p.servicio = id) o a «General» (sin servicio).
// Las funciones de cobro trabajan sobre una «vista» de un servicio: { instalacion, mensual, diaCobro, inicioCobro, ..., pagos }.
import { sumarDias, difDias, aFecha, iso, MESES_LARGOS, uid, montoOK } from '../util.js';
import { normalizarNombre } from '../telefono.js';

export const SERVICIOS = ['Página web', 'Sistema de control', 'Panel del dueño', 'Asistente de WhatsApp', 'Sistema de membresía', 'Novedades', 'Panel administrativo', 'Suscripción por correo'];
export const ESTADOS = ['Propuesto', 'En proceso', 'Activo', 'Pausado'];
export const POR_ACTIVAR = ['Propuesto', 'En proceso'];
export const FORMAS_PAGO = ['Pago móvil', 'Zelle', 'Efectivo $', 'Efectivo Bs', 'USDT', 'Binance/OKX', 'Por confirmar'];
export const DIAS_PRIMER_COBRO = 30;    // la mensualidad empieza 30 días después de publicada o entregada
export const esPagina = x => x.servicio === 'Página web' || x.nombre === 'Página web';
export const palabraEntrega = x => (esPagina(x) ? 'Publicada' : 'Entregado');
const QUE = { 'Página web': 'su página', 'Sistema de control': 'su sistema', 'Panel del dueño': 'su panel', 'Asistente de WhatsApp': 'su asistente' };

// Quitar un cliente lo archiva: sale de la lista, de los totales y de los cobros; sus pagos se guardan.
export const estaActivo = c => c.estado !== 'Retirado';
export function archivarCliente(c, hoy) { c.estado = 'Retirado'; c.retirado = hoy; }
export function restaurarCliente(c) { c.estado = 'Activo'; c.retirado = null; }

const r2 = n => Math.round(n * 100) / 100;
const suma = l => r2(l.reduce((t, x) => t + (+x.monto || 0), 0));

// ---------- Servicios ----------
export function nuevoServicio(d = {}) {
  const estado = ESTADOS.includes(d.estado) ? d.estado : 'En proceso';
  return {
    id: 's' + uid(), nombre: String(d.nombre || d.servicio || 'Página web').trim(), estado,
    instalacion: montoOK(d.instalacion), mensual: montoOK(d.mensual), diaCobro: Math.min(31, Math.max(0, parseInt(d.diaCobro, 10) || 0)) || null,
    publicada: d.publicada || null, inicioCobro: d.inicioCobro || null, baseMensualidades: +d.baseMensualidades || 0,
    desde: d.desde || (estado === 'Activo' ? d.publicada || d.hoy || null : null), nota: d.nota || '',
  };
}
export const serviciosDe = c => c.servicios || [];
export const pagosServicio = (c, sv) => (c.pagos || []).filter(p => p.servicio === sv.id);
export function pagosGenerales(c) { const ids = new Set(serviciosDe(c).map(v => v.id)); return (c.pagos || []).filter(p => !ids.has(p.servicio)); }
export const vista = (c, sv) => ({ ...sv, servicio: sv.nombre, pagos: pagosServicio(c, sv), negocio: c.negocio, contacto: c.contacto, telefono: c.telefono, c, sv });
export const vistas = c => serviciosDe(c).map(sv => vista(c, sv));
export function buscarServicio(c, nombre) {
  const n = normalizarNombre(nombre);
  if (!n) return null;
  return serviciosDe(c).find(v => v.id === nombre || normalizarNombre(v.nombre) === n) || serviciosDe(c).find(v => normalizarNombre(v.nombre).includes(n)) || null;
}

// Migración (una sola vez por cliente): los campos sueltos de antes pasan a ser su primer servicio, con todos sus pagos.
const VIEJOS = ['servicio', 'instalacion', 'mensual', 'diaCobro', 'publicada', 'inicioCobro', 'baseMensualidades'];
export function migrarServicios(c) {
  if (Array.isArray(c.servicios)) return false;
  const sv = nuevoServicio({ nombre: c.servicio || 'Página web', instalacion: c.instalacion, mensual: c.mensual, diaCobro: c.diaCobro, publicada: c.publicada,
    inicioCobro: c.inicioCobro, baseMensualidades: c.baseMensualidades, estado: c.publicada ? 'Activo' : 'En proceso', desde: c.publicada || null });
  c.servicios = [sv];
  (c.pagos ||= []).forEach(p => { if (!p.servicio) p.servicio = sv.id; });
  VIEJOS.forEach(k => delete c[k]);
  return true;
}
export const migrarClientes = clientes => clientes.reduce((n, c) => n + (migrarServicios(c) ? 1 : 0), 0);

// ---------- Cobro de un servicio (sobre su vista) ----------
const cobraInstalacion = x => x.estado !== 'Propuesto';
const cobraMensual = x => !x.estado || x.estado === 'Activo';
export const pagosDe = (x, concepto) => (x.pagos || []).filter(p => p.concepto === concepto);
export const pagadoInstalacion = x => suma(pagosDe(x, 'Instalación'));
export const saldoInstalacion = x => (cobraInstalacion(x) ? r2(Math.max(0, (+x.instalacion || 0) - pagadoInstalacion(x))) : 0);
// Lo que falta de la instalación en cualquier estado (un servicio Propuesto también tiene un precio por cubrir).
export const faltaInstalacion = x => r2(Math.max(0, (+x.instalacion || 0) - pagadoInstalacion(x)));
// Un pago de mensualidad puede cubrir varios meses (p.meses). Los pagos de antes no lo traen: cuentan como uno.
export const mesesPagados = x => pagosDe(x, 'Mensualidad').reduce((t, p) => t + (p.meses || 1), 0);
export function mesesDe(monto, mensual) { const n = mensual > 0 ? r2(monto / mensual) : 1; return Number.isInteger(n) && n >= 1 ? n : 1; }

// Cómo queda el servicio si se anota este pago. x: la vista; el pago que se está editando se pasa en `sin` para no contarlo dos veces.
export function previaPago(x, { concepto, monto, instalacion, sin }) {
  const v = { ...x, pagos: (x.pagos || []).filter(p => p !== sin) };
  if (instalacion != null) v.instalacion = instalacion;
  if (concepto !== 'Instalación') return { meses: mesesDe(monto, v.mensual), exacto: v.mensual > 0 && Number.isInteger(r2(monto / v.mensual)) && monto > 0 };
  const total = +v.instalacion || 0, antes = pagadoInstalacion(v), lleva = r2(antes + (+monto || 0));
  return { total, antes, lleva, falta: r2(Math.max(0, total - lleva)), sobra: r2(Math.max(0, lleva - total)), pct: total ? Math.min(100, (lleva / total) * 100) : 0 };
}

// Pagos anotados como mensualidad que parecen de la instalación: más altos que un mes y caben en lo que falta.
export function pagosPorRevisar(x) {
  let falta = faltaInstalacion(x);
  const altos = pagosDe(x, 'Mensualidad').filter(p => +p.monto > (+x.mensual || 0) && !p.revisado).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || a.monto - b.monto);
  const mover = altos.filter(p => { if (p.monto > falta) return false; falta = r2(falta - p.monto); return true; });
  // Igual al precio completo cuando ya está cubierto con otros pagos: casi siempre es la suma anotada otra vez.
  const repetidos = falta > 0 || !(x.instalacion > 0) ? [] : altos.filter(p => !mover.includes(p) && +p.monto === +x.instalacion);
  return { mover, repetidos };
}
// Antes de borrar pagos o pasarlos a instalación: si ya estaban contados al fijar la fecha de cobro, se descuentan para que el próximo pago sí la mueva.
export function descontarDeBase(sv, pagos, ids) {
  const base = sv.baseMensualidades || 0;
  let van = 0, quitar = 0;
  for (const p of pagosDe({ pagos }, 'Mensualidad')) {
    const n = p.meses || 1;
    van += n;
    if (van <= base && ids.includes(p.id)) quitar += n;
  }
  sv.baseMensualidades = base - quitar;
}
export const pagadoServicio = x => suma(x.pagos || []);

// Día del mes con tope en el último día (el 31 en febrero es el 28).
export function fechaConDia(anio, mes, dia) {
  const ultimo = new Date(anio, mes + 1, 0).getDate();
  return iso(new Date(anio, mes, Math.min(dia, ultimo)));
}
export function sumarMeses(f, n, dia) {
  const d = aFecha(f);
  return fechaConDia(d.getFullYear(), d.getMonth() + n, dia || d.getDate());
}

// Al publicar: el primer cobro es la primera fecha con su día de cobro, a partir de 28 días después.
export function primerCobro(publicada, diaCobro) {
  if (!diaCobro) return sumarDias(publicada, DIAS_PRIMER_COBRO);
  const desde = sumarDias(publicada, 28), d = aFecha(desde);
  let f = fechaConDia(d.getFullYear(), d.getMonth(), diaCobro);
  if (f < desde) f = fechaConDia(d.getFullYear(), d.getMonth() + 1, diaCobro);
  return f;
}

// sv: el servicio (o una vista); pagos: los pagos de ese servicio.
export function marcarPublicada(sv, fecha, pagos = sv.pagos) {
  sv.publicada = fecha;
  sv.inicioCobro = primerCobro(fecha, sv.diaCobro);
  if (!sv.diaCobro) sv.diaCobro = aFecha(sv.inicioCobro).getDate();
  sv.baseMensualidades = mesesPagados({ pagos });
}

// Fija el próximo cobro a mano: esa fecha pasa a ser la siguiente mensualidad.
export function fijarProximoCobro(sv, fecha, pagos = sv.pagos) {
  sv.inicioCobro = fecha; sv.diaCobro = aFecha(fecha).getDate();
  sv.baseMensualidades = mesesPagados({ pagos });
}

export function vencimiento(x, k) { return x.inicioCobro ? sumarMeses(x.inicioCobro, k, x.diaCobro) : null; }
const pagadas = x => mesesPagados(x) - (x.baseMensualidades || 0);
export const proximaMensualidad = x => (cobraMensual(x) && x.mensual > 0 && x.inicioCobro ? vencimiento(x, Math.max(0, pagadas(x))) : null);

export function mensualidadesVencidas(x, hoy) {
  if (!cobraMensual(x) || !(x.mensual > 0) || !x.inicioCobro) return [];
  const l = [];
  for (let k = Math.max(0, pagadas(x)); l.length < 24; k++) { const f = vencimiento(x, k); if (f > hoy) break; l.push(f); }
  return l;
}

// Lo que debe de un servicio (instalación pendiente + mensualidades vencidas).
export const debe = (x, hoy) => r2(saldoInstalacion(x) + mensualidadesVencidas(x, hoy).length * (+x.mensual || 0));

// ---------- Cliente completo ----------
export const debeCliente = (c, hoy) => r2(Math.max(0, vistas(c).reduce((t, x) => t + debe(x, hoy), 0) - suma(pagosGenerales(c))));
export const pagadoCliente = c => suma(c.pagos || []);
const mensualEn = (c, estados) => r2(serviciosDe(c).filter(v => estados.includes(v.estado)).reduce((t, v) => t + (+v.mensual || 0), 0));
export const mensualCliente = c => mensualEn(c, ['Activo']);
export const porActivarCliente = c => mensualEn(c, POR_ACTIVAR);

// El servicio al que va un pago si no se dice: si solo hay uno, ese; si no, el que tiene esa deuda.
export function servicioPorDefecto(c, concepto, hoy) {
  const l = vistas(c);
  if (l.length === 1) return l[0].sv;
  const x = concepto === 'Instalación' ? l.find(x => saldoInstalacion(x) > 0)
    : l.filter(x => proximaMensualidad(x)).sort((a, b) => proximaMensualidad(a).localeCompare(proximaMensualidad(b)))[0];
  return x?.sv || null;
}

// «en 16 días», «hoy», «vencido hace 3 días».
export function cuando(fecha, hoy) {
  const d = difDias(fecha, hoy);
  if (d === 0) return { texto: 'hoy', clase: 'amb' };
  if (d === 1) return { texto: 'mañana', clase: 'gray' };
  if (d > 0) return { texto: `en ${d} días`, clase: 'gray' };
  return { texto: `vencido hace ${-d} ${d === -1 ? 'día' : 'días'}`, clase: 'red' };
}

// Lo que hay que cobrar, de todos los clientes activos: vencidos, luego los que esperan aprobación, luego por fecha.
export function proximosCobros(clientes, hoy) {
  const l = [];
  for (const c of clientes) {
    if (!estaActivo(c)) continue;
    const varios = serviciosDe(c).length > 1;
    for (const x of vistas(c)) {
      const de = varios ? ` · ${x.servicio}` : '';
      const saldo = saldoInstalacion(x);
      if (saldo > 0) l.push({ c, x, sv: x.sv, tipo: 'instalacion', monto: saldo, fecha: null,
        concepto: (pagadoInstalacion(x) > 0 ? '2.ª parte de la instalación' : 'Instalación') + de,
        detalle: x.publicada ? 'pendiente' : `al aprobar ${esPagina(x) ? 'la página' : 'el trabajo'}` });
      const f = proximaMensualidad(x);
      if (f) l.push({ c, x, sv: x.sv, tipo: 'mensualidad', monto: +x.mensual, fecha: f, concepto: 'Mensualidad' + de, detalle: `se cobra cada ${x.diaCobro}` });
    }
  }
  const orden = x => (x.fecha && x.fecha <= hoy ? '0' + x.fecha : x.fecha ? '2' + x.fecha : '1');
  return l.sort((a, b) => orden(a).localeCompare(orden(b)));
}
// Monto de una fila de cobro: si la mensualidad ya venció, todas las vencidas de ese servicio.
export const montoCobro = (x, hoy) => (x.tipo === 'mensualidad' && x.fecha && x.fecha <= hoy ? r2(debe(x.x, hoy) - saldoInstalacion(x.x)) : x.monto);

const activos = clientes => clientes.filter(estaActivo);
export const porCobrar = (clientes, hoy) => r2(activos(clientes).reduce((t, c) => t + debeCliente(c, hoy), 0));
export const ingresoFijo = clientes => r2(activos(clientes).reduce((t, c) => t + mensualCliente(c), 0));
export const porActivar = clientes => r2(activos(clientes).reduce((t, c) => t + porActivarCliente(c), 0));
export const todosLosPagos = clientes => clientes.flatMap(c => c.pagos || []);
export const cobradoEnMes = (clientes, mes) => suma(todosLosPagos(clientes).filter(p => (p.fecha || '').startsWith(mes)));
export const ganadoTotal = clientes => suma(todosLosPagos(clientes));
export const altaDe = c => c.alta || (c.pagos || []).map(p => p.fecha).filter(Boolean).sort()[0] || '';
// Ingreso fijo al cierre de un mes: servicios activos desde antes de esa fecha, de clientes que no se habían ido.
export function ingresoFijoEnMes(clientes, mes) {
  const fin = sumarDias(sumarMeses(mes + '-01', 1, 1), -1);
  return r2(clientes.filter(c => altaDe(c) && altaDe(c) <= fin && (!c.retirado || c.retirado > fin))
    .reduce((t, c) => t + serviciosDe(c).filter(v => v.estado === 'Activo' && (v.desde || altaDe(c)) <= fin).reduce((u, v) => u + (+v.mensual || 0), 0), 0));
}

export function chipCliente(c, hoy) {
  const d = debeCliente(c, hoy), l = serviciosDe(c);
  if (d > 0) return { texto: `Debe ${usdTxt(d)}`, clase: vistas(c).some(x => mensualidadesVencidas(x, hoy).length) ? 'red' : 'amb' };
  const sinPublicar = l.find(v => v.estado === 'Activo' && !v.inicioCobro && v.mensual > 0);
  if (sinPublicar) return { texto: esPagina(sinPublicar) ? 'Sin publicar' : 'Sin entregar', clase: 'gray' };
  if (!l.some(v => v.estado === 'Activo')) return { texto: ['En proceso', 'Pausado', 'Propuesto'].find(e => l.some(v => v.estado === e)) || 'Sin servicios', clase: 'gray' };
  return { texto: 'Al día', clase: '' };
}

// ---------- Mensaje de cobro ----------
export const saludo = (hora = new Date().getHours()) => (hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches');
export const usdTxt = n => '$' + (+n).toLocaleString('es-VE', { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const bsTxt = n => 'Bs ' + (+n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function mensajeCobro(cobro, tasa, hoy, hora) {
  const { c, x } = cobro, que = QUE[x.servicio] || `su ${x.servicio.toLowerCase()}`;
  const monto = montoCobro(cobro, hoy);
  const motivo = cobro.tipo === 'mensualidad'
    ? `la mensualidad de ${MESES_LARGOS[aFecha(cobro.fecha).getMonth()]} de ${que}`
    : `la ${cobro.concepto.split(' · ')[0].toLowerCase()} de ${que}`;
  const enBs = tasa?.usd ? ` (${bsTxt(monto * tasa.usd)} a la tasa ${tasa.fecha === hoy ? 'de hoy' : 'del ' + tasa.fecha.split('-').reverse().slice(0, 2).join('/')})` : '';
  return `${saludo(hora)}, ${c.contacto || c.negocio}. Le escribo por ${motivo}, ${usdTxt(monto)}${enBs}. ¿Le parece si lo coordinamos?`;
}

// Precios de la escalera (CLAUDE.md), para rellenar el formulario de un servicio nuevo.
const ESCALERA = {
  'Página web': [[3, 25, 15], [6, 60, 20], [Infinity, 120, 25]],
  'Sistema de control': [[3, 50, 15], [6, 80, 20], [Infinity, 120, 25]],
  'Panel del dueño': [[3, 85, 30], [6, 135, 35], [Infinity, 205, 45]],
};
export function precioSugerido(servicio, linea, clientes) {
  if (linea === 'Afuera') return { instalacion: 199, mensual: 30 };
  const n = clientes.flatMap(serviciosDe).filter(v => v.nombre === servicio).length + 1;
  const t = (ESCALERA[servicio] || []).find(([hasta]) => n <= hasta);
  return t ? { instalacion: t[1], mensual: t[2] } : { instalacion: '', mensual: '' };
}
