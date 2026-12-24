// Pruebas de la v2 con fechas simuladas: tandas, seguimientos, cierre, cobros y metas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumarDias } from '../js/util.js';
import * as P from '../js/logica/prospectos.js';
import * as C from '../js/logica/cobros.js';
import * as M from '../js/logica/metas.js';
import { aplicarCambios } from '../js/logica/cambios.js';
import { migrarV3 } from '../js/logica/migracion.js';

// Clientes de ejemplo con la misma forma que los reales (los reales viven solo en el repo privado).
const CLIENTES_V2 = [
  { id: 'c1', negocio: 'Cabaña de Ejemplo', contacto: 'Sr. Pedro', telefono: '584120000001', servicio: 'Página web', instalacion: 25, mensual: 15, diaCobro: 14,
    publicada: '2026-10-14', inicioCobro: '2026-11-14', baseMensualidades: 0, alta: '2026-10-09', estado: 'Activo', pagos: [{ id: 'a', fecha: '2026-10-09', monto: 25, concepto: 'Instalación', metodo: '' }] },
  { id: 'c2', negocio: 'Posada de Ejemplo', contacto: 'Sra. María', telefono: '584120000002', servicio: 'Página web', instalacion: 25, mensual: 15, diaCobro: null,
    publicada: null, inicioCobro: null, baseMensualidades: 0, alta: '2026-10-23', estado: 'Activo', pagos: [{ id: 'b', fecha: '2026-10-23', monto: 12.5, concepto: 'Instalación', metodo: 'Pago móvil' }] },
];
import { construirEstado } from '../js/logica/nube.js';

const vacio = () => ({ prospectos: [], historial: [], clientes: [], tandas: [], meta: {} });
const tanda = (fecha, n, desde = 0, nombre = `Tanda ${fecha}`) => ({
  tipo: 'tanda', nombre, fecha,
  prospectos: Array.from({ length: n }, (_, i) => ({ negocio: `Negocio ${desde + i}`, telefono: `58412${String(1000000 + desde + i)}`, linea: i % 3 ? 'Páginas' : 'Afuera', mensaje: 'Hola' })),
});
const llega = (s, t, archivo) => P.aplicarTanda(s, P.prepararTanda(s, t, { archivo }));
const escribirTodo = (s, hoy) => P.tandaDeHoy(s, hoy).forEach(p => P.marcarEscrito(s, p, hoy));
// Simula abrir la app un día: cierre automático, luego hago los seguimientos que tocan.
const abrirDia = (s, hoy, { seguir = true } = {}) => { P.mantener(s, hoy); const l = P.seguimientosDeHoy(s, hoy); if (seguir) l.forEach(x => P.marcarSeguimiento(x.p, hoy)); return l; };

test('3 tandas en días seguidos: cada día solo aparece la suya', () => {
  const s = vacio();
  llega(s, tanda('2026-11-02', 15, 0), 'tandas/2026-11-02-1.json');
  assert.equal(P.tandaDeHoy(s, '2026-11-02').length, 15);
  escribirTodo(s, '2026-11-02');
  llega(s, tanda('2026-11-03', 15, 100), 'tandas/2026-11-03-1.json');
  llega(s, tanda('2026-11-04', 15, 200), 'tandas/2026-11-04-1.json');
  assert.equal(P.tandaDeHoy(s, '2026-11-03').length, 15);
  assert.ok(P.tandaDeHoy(s, '2026-11-03').every(p => p.tanda === 'Tanda 2026-11-03'));
  assert.ok(P.tandaDeHoy(s, '2026-11-04').every(p => p.tanda === 'Tanda 2026-11-04'));
  assert.equal(P.tandaDeHoy(s, '2026-11-05').length, 0, 'una tanda vieja nunca sale en la de hoy');
  assert.deepEqual(s.meta.constancia, ['2026-11-02']);
});

test('tanda repetida y teléfonos repetidos se ignoran', () => {
  const s = vacio();
  assert.equal(llega(s, tanda('2026-11-02', 15), 'tandas/2026-11-02-1.json'), 15);
  assert.equal(llega(s, tanda('2026-11-02', 15), 'tandas/2026-11-02-1.json'), 0, 'mismo archivo');
  assert.equal(llega(s, tanda('2026-11-02', 15), 'tandas/2026-11-02-2.json'), 0, 'mismos teléfonos en otro archivo');
  const conDoble = tanda('2026-11-03', 3, 50); conDoble.prospectos.push({ ...conDoble.prospectos[0] });
  assert.equal(llega(s, conDoble, 'tandas/2026-11-03-1.json'), 3, 'repetido dentro de la misma tanda');
  s.historial.push({ telefono: '584121000900', fecha: '2026-10-01' });
  assert.equal(llega(s, tanda('2026-11-04', 1, 900), 'tandas/2026-11-04-1.json'), 0, 'ya está en el historial');
  assert.equal(new Set(s.prospectos.map(p => p.telefono)).size, s.prospectos.length);
  assert.equal(P.prepararTanda(s, tanda('2026-11-03', 3, 50), {}).nuevos.length, 0, 'pegar la misma tanda');
});

test('seguimientos a los 3 y 7 días, un día sin abrir y sin duplicados; cierre a los 10', () => {
  const s = vacio();
  llega(s, tanda('2026-11-02', 15, 0), 'a'); escribirTodo(s, '2026-11-02');
  llega(s, tanda('2026-11-03', 15, 100), 'b'); escribirTodo(s, '2026-11-03');
  llega(s, tanda('2026-11-04', 15, 200), 'c'); escribirTodo(s, '2026-11-04');
  const vistos = {};
  for (let d = 0; d <= 25; d++) {
    const hoy = sumarDias('2026-11-02', d);
    const sinAbrir = hoy === '2026-11-06';          // el 6 no abrí la app
    if (sinAbrir) continue;
    const l = abrirDia(s, hoy);
    vistos[hoy] = l;
    const ids = l.map(x => x.p.id);
    assert.equal(new Set(ids).size, ids.length, `sin duplicados el ${hoy}`);
  }
  // El 5 tocaba la tanda del 2 (día 3). El 6 no abrí: la del 3 sale el 7, atrasada, junto con la del 4.
  assert.equal(vistos['2026-11-05'].length, 15);
  assert.ok(vistos['2026-11-05'].every(x => x.p.tanda === 'Tanda 2026-11-02' && x.numero === 1));
  const el7 = vistos['2026-11-07'];
  assert.equal(el7.length, 30);
  assert.equal(el7.filter(x => x.atraso === 1).length, 15, 'los del 3 salen marcados como atrasados');
  // 2.º seguimiento: el 9 (tanda del 2), el 10 (del 3) y el 11 (del 4); nunca se repite el 1.º
  assert.ok(vistos['2026-11-09'].every(x => x.numero === 2 && x.p.tanda === 'Tanda 2026-11-02'));
  // Cierre silencioso: a los 10 días con los 2 seguimientos hechos, todos al historial
  assert.equal(s.prospectos.length, 0);
  assert.equal(s.historial.length, 45);
  assert.equal(P.recorrido(s, '2026-11-27').total, 45);
});

test('si nunca hago los seguimientos, igual se cierran a los 21 días (no se acumulan)', () => {
  const s = vacio();
  llega(s, tanda('2026-11-02', 5), 'a'); escribirTodo(s, '2026-11-02');
  for (let d = 1; d <= 22; d++) abrirDia(s, sumarDias('2026-11-02', d), { seguir: false });
  assert.equal(s.prospectos.length, 0);
});

test('respondieron, cliente y perdido', () => {
  const s = vacio();
  llega(s, tanda('2026-11-02', 3), 'a'); escribirTodo(s, '2026-11-02');
  const [a, b, c] = s.prospectos;
  P.cambiarEtapa(s, a, 'Interesado', { paso: 'Mandar demo', fecha: '2026-11-05' }, '2026-11-03');
  assert.deepEqual(P.respondieron(s).map(p => p.id), [a.id]);
  assert.equal(P.seguimientosDeHoy(s, '2026-11-05').some(x => x.p === a), false, 'quien respondió no recibe seguimientos');
  assert.equal(P.cambiarEtapa(s, b, 'Perdido', {}, '2026-11-03'), true);
  assert.equal(P.cambiarEtapa(s, c, 'Cliente', {}, '2026-11-03'), true);
  assert.equal(s.prospectos.length, 1);
  assert.equal(s.historial.length, 2);
});

test('cobros: una cobra el 14, la otra al aprobar y luego 30 días después de publicada', () => {
  const [chalet, posada] = structuredClone(CLIENTES_V2);
  assert.equal(C.proximaMensualidad(chalet), '2026-11-14');
  assert.deepEqual(C.cuando('2026-11-14', '2026-10-29'), { texto: 'en 16 días', clase: 'gray' });
  assert.equal(C.debe(chalet, '2026-11-14'), 15);
  assert.equal(C.cuando('2026-11-14', '2026-11-17').texto, 'vencido hace 3 días');
  chalet.pagos.push({ fecha: '2026-11-15', monto: 15, concepto: 'Mensualidad', metodo: 'Zelle' });
  assert.equal(C.proximaMensualidad(chalet), '2026-12-14');
  assert.equal(C.debe(chalet, '2026-11-20'), 0);
  assert.equal(C.saldoInstalacion(posada), 12.5);
  assert.equal(C.proximaMensualidad(posada), null);
  const dos = structuredClone(CLIENTES_V2); C.migrarClientes(dos);
  assert.equal(C.proximosCobros(dos, '2026-10-29')[0].c.negocio, 'Posada de Ejemplo');
  C.marcarPublicada(posada, '2026-11-10');
  assert.equal(posada.inicioCobro, '2026-12-10');
  assert.equal(posada.diaCobro, 10);
  assert.equal(C.vencimiento(posada, 1), '2027-01-10');
  assert.equal(C.primerCobro('2026-01-31', 31), '2026-02-28');
});

test('números de octubre: fijo $30, cobrado $37,50, por cobrar $12,50; meta y mensaje', () => {
  const cl = structuredClone(CLIENTES_V2);
  C.migrarClientes(cl);
  assert.equal(C.ingresoFijo(cl), 15, 'la posada sin publicar queda en proceso: no suma');
  assert.equal(C.porActivar(cl), 15);
  C.serviciosDe(cl[1])[0].estado = 'Activo';
  assert.equal(C.ingresoFijo(cl), 30);
  assert.equal(C.cobradoEnMes(cl, '2026-10'), 37.5);
  assert.equal(C.porCobrar(cl, '2026-10-29'), 12.5);
  assert.equal(C.ingresoFijoEnMes(cl, '2026-09'), 0);
  const m = M.metaActiva(cl);
  assert.equal(m.objetivo, 100); assert.equal(m.pct, 30); assert.equal(m.clientesFaltan, 4);
  assert.equal(M.escalonPorCelebrar(cl, 0), null);
  const cobro = C.proximosCobros(cl, '2026-11-14').find(x => x.tipo === 'mensualidad');
  const txt = C.mensajeCobro(cobro, { fecha: '2026-11-14', usd: 300 }, '2026-11-14', 9);
  assert.equal(txt, 'Buenos días, Sr. Pedro. Le escribo por la mensualidad de noviembre de su página, $15 (Bs 4.500,00 a la tasa de hoy). ¿Le parece si lo coordinamos?');
  assert.ok(!/[—–]/.test(txt));
});

test('racha y calendario de constancia', () => {
  assert.equal(M.racha(['2026-10-27', '2026-10-28', '2026-10-29'], '2026-10-29'), 3);
  assert.equal(M.racha(['2026-10-27', '2026-10-28'], '2026-10-29'), 2, 'hoy todavía no cuenta');
  assert.equal(M.racha(['2026-10-26'], '2026-10-29'), 0);
  const cal = M.calendarioMes(['2026-10-05'], '2026-10-29');
  assert.equal(cal.dias.length, 31); assert.equal(cal.hueco, 3); assert.ok(cal.dias[4].lleno);
});

test('cambios desde el chat: pago, etapa, revivir del historial y cerrar tanda', () => {
  const s = vacio(); s.clientes = structuredClone(CLIENTES_V2);
  llega(s, tanda('2026-11-02', 3), 'a'); escribirTodo(s, '2026-11-02');
  s.historial.push({ telefono: '584149999999', fecha: '2026-10-01' });
  const r = aplicarCambios(s, { cambios: [
    { op: 'pago', cliente: 'Sra. María', fecha: '2026-11-03', monto: 12.5, concepto: 'Resto de instalación', metodo: 'Zelle' },
    { op: 'etapa', telefono: '0412 100 0000', etapa: 'Interesado', proximoPaso: 'Llamar', proximaFecha: '2026-11-05' },
    { op: 'etapa', telefono: '0414 999 9999', negocio: 'Viejo', etapa: 'Respondió' },
    { op: 'cerrar_tanda', tanda: 'Tanda 2026-11-02' },
    { op: 'nada' },
  ] }, '2026-11-03', { usd: 300 });
  assert.equal(C.debeCliente(s.clientes[1], '2026-11-03'), 0);
  assert.equal(r.errores.length, 1);
  assert.deepEqual(s.prospectos.map(p => p.negocio).sort(), ['Negocio 0', 'Viejo']);
  assert.equal(s.historial.some(h => h.telefono === '584149999999'), false);
});

test('quitar saca solo a los que no están escritos, sin historial', () => {
  const s = { prospectos: [
    { id: 'a', telefono: '584121112233', negocio: 'Nuevo', etapa: 'Por escribir', escrito: '' },
    { id: 'b', telefono: '584121114455', negocio: 'Escrito', etapa: 'Escrito', escrito: '2026-12-07', seguimientos: [] },
  ], historial: [], clientes: [], meta: {} };
  const r = aplicarCambios(s, { cambios: [
    { op: 'quitar', telefono: '0412 111 2233' }, { op: 'quitar', telefono: '0412 111 4455' }, { op: 'quitar', telefono: '0412 000 0000' },
  ] }, '2026-12-08', null);
  assert.deepEqual(s.prospectos.map(p => p.negocio), ['Escrito']);
  assert.equal(s.historial.length, 0);
  assert.equal(r.avisos.length, 1);
  assert.equal(r.errores.length, 2);
});

test('migración de los datos viejos y estado para Claude', () => {
  const v3 = { generado: '2026-10-23', ajustes: { tasaBCV: { fecha: '2026-10-22', usd: 884.7 } }, tandas: [], prospectos: [
    { negocio: 'Alberto', telefono: '17864453327', etapa: 'Respondió', primerContacto: '2026-10-23', proximaFecha: '2026-11-20', proximoPaso: 'Volver a escribir' },
    { negocio: 'Viejo', telefono: '584121111111', etapa: 'No respondió', primerContacto: '2026-10-05' },
    { negocio: 'Reciente', telefono: '584122222222', etapa: 'Contactado', primerContacto: '2026-10-23' },
    { negocio: 'Frío', telefono: '584123333333', etapa: 'Contactado', primerContacto: '2026-10-10' },
    { negocio: 'Cabaña', telefono: '584120000001', etapa: 'Cliente', primerContacto: '2026-10-01' },
  ] };
  const r = migrarV3(v3, '2026-10-29', CLIENTES_V2);
  assert.deepEqual(r.prospectos.map(p => p.negocio), ['Alberto', 'Reciente']);
  assert.equal(r.prospectos[0].proximaFecha, '2026-11-20');
  assert.equal(r.historial.length, 3);
  const s = { ...vacio(), ...r, meta: {} };
  const e = construirEstado(s, '2026-10-29', 'x');
  assert.equal(e.telefonos.length, 6);
  assert.equal(e.recorrido.total, 5);
  assert.equal(e.respondieron[0], 'Alberto');
  // El 26 tocaba el 1.er seguimiento de «Reciente»: sale atrasado
  assert.equal(P.seguimientosDeHoy(s, '2026-10-29')[0].atraso, 3);
});

test('cambios desde el chat: marcar escrito con fecha pasada sin contar respuesta', () => {
  const s = vacio();
  llega(s, tanda('2026-11-01', 2), 'a');
  const r = aplicarCambios(s, { cambios: [
    { op: 'escrito', telefono: '584121000000', fecha: '2026-10-31' },
    { op: 'escrito', telefono: '584121000000', fecha: '2026-11-01' },
  ] }, '2026-11-01', { usd: 300 });
  const p = s.prospectos.find(p => p.telefono === '584121000000');
  assert.equal(p.escrito, '2026-10-31');
  assert.equal(p.etapa, 'Escrito');
  assert.equal(p.respondio, undefined);
  assert.equal(r.errores.length, 0);
});

// ---------- Prompt 51: servicios por cliente, archivar y ops nuevas (datos de ejemplo) ----------
const LEGADO = [
  { id: 'g', negocio: 'Posada Ejemplo Uno', contacto: 'Sr. Uno', telefono: '584120000011', servicio: 'Página web', instalacion: 60, mensual: 20, diaCobro: 26,
    publicada: '2026-11-26', inicioCobro: '2026-12-26', baseMensualidades: 0, alta: '2026-11-03', estado: 'Activo',
    pagos: [{ id: 'g1', fecha: '2026-11-02', monto: 30, concepto: 'Instalación' }, { id: 'g2', fecha: '2026-11-26', monto: 30, concepto: 'Instalación' }] },
  { id: 'q', negocio: 'Quinta Ejemplo', contacto: 'Sr. Dos', telefono: '584120000012', servicio: 'Página web', instalacion: 60, mensual: 20, diaCobro: null,
    publicada: null, inicioCobro: null, baseMensualidades: 0, alta: '2026-11-11', estado: 'Activo', pagos: [{ id: 'q1', fecha: '2026-11-11', monto: 30, concepto: 'Instalación' }] },
  { id: 'r', negocio: 'Chalet Ejemplo', contacto: 'Sr. Tres', telefono: '584120000013', servicio: 'Página web', instalacion: 25, mensual: 15, diaCobro: 14,
    publicada: '2026-10-14', inicioCobro: '2026-11-14', baseMensualidades: 0, alta: '2026-10-09', estado: 'Activo',
    pagos: [{ id: 'r1', fecha: '2026-10-09', monto: 25, concepto: 'Instalación' }, { id: 'r2', fecha: '2026-12-01', monto: 15, concepto: 'Mensualidad' }] },
];

test('migración a servicios: un servicio con los datos de hoy, sin perder pagos ni deudas', () => {
  const antes = structuredClone(LEGADO), cl = structuredClone(LEGADO), hoy = '2026-12-01';
  const deudas = antes.map(c => C.debe(c, hoy));
  assert.equal(C.migrarClientes(cl), 3);
  assert.equal(C.migrarClientes(cl), 0, 'no se repite');
  cl.forEach((c, i) => {
    assert.equal(c.servicios.length, 1);
    assert.equal(c.pagos.length, antes[i].pagos.length);
    assert.ok(c.pagos.every(p => p.servicio === c.servicios[0].id));
    assert.equal(C.debeCliente(c, hoy), deudas[i]);
    assert.equal(c.servicio, undefined, 'los campos sueltos de antes ya no están');
  });
  assert.deepEqual(cl.map(c => c.servicios[0].estado), ['Activo', 'En proceso', 'Activo']);
  assert.equal(C.debeCliente(cl[1], hoy), 30, 'la quinta sigue debiendo $30');
  assert.equal(C.proximaMensualidad(C.vistas(cl[0])[0]), '2026-12-26');
});

test('ingreso fijo: solo servicios activos de clientes no archivados ($20 + $20 = $40)', () => {
  const s = vacio(); s.clientes = structuredClone(LEGADO); C.migrarClientes(s.clientes);
  const r = aplicarCambios(s, { cambios: [
    { op: 'cliente_quitar', cliente: 'Chalet Ejemplo' },
    { op: 'cliente_nuevo', negocio: 'Tienda Ejemplo', contactoNombre: 'Sra. Cuatro', servicios: [{ servicio: 'Página web', instalacion: 250, mensual: 20, diaCobro: 27, estado: 'Activo' }] },
  ] }, '2026-12-01', null);
  assert.deepEqual(r.errores, []);
  assert.equal(C.ingresoFijo(s.clientes), 40);
  assert.equal(C.porActivar(s.clientes), 20, 'la quinta en proceso se ve como por activar');
  assert.equal(M.metaActiva(s.clientes).ingreso, 40);
  assert.ok(!C.proximosCobros(s.clientes, '2026-12-01').some(x => x.c.negocio === 'Chalet Ejemplo'), 'archivado no sale en cobros');
  assert.equal(C.cobradoEnMes(s.clientes, '2026-12'), 15, 'sus pagos se guardan');
  const e = construirEstado(s, '2026-12-01', 'x');
  assert.equal(e.clientes.length, 3);
  assert.deepEqual(e.archivados.map(a => a.negocio), ['Chalet Ejemplo']);
  assert.ok(e.telefonos.includes('584120000013'), 'el teléfono archivado no se repite en tandas');
  assert.equal(e.numeros.ingresoFijo, 40);
  assert.ok(Array.isArray(e.clientes[0].servicios));
  C.restaurarCliente(s.clientes.find(c => c.negocio === 'Chalet Ejemplo'));
  assert.equal(C.ingresoFijo(s.clientes), 55);
});

test('cliente con varios servicios: estados, pago a un servicio, General y ops del chat', () => {
  const s = vacio(), hoy = '2026-12-01';
  const r = aplicarCambios(s, { cambios: [
    { op: 'cliente_nuevo', negocio: 'Agencia Ejemplo', contactoNombre: 'Sra. Cinco', servicio: 'Página web', instalacion: 60, mensual: 20, estadoServicio: 'En proceso' },
    { op: 'servicio_nuevo', cliente: 'Agencia Ejemplo', servicio: 'Novedades', instalacion: 25, mensual: 5, estado: 'Propuesto' },
    { op: 'servicio_nuevo', cliente: 'Agencia Ejemplo', servicio: 'Panel administrativo', instalacion: 150, mensual: 15, estado: 'Propuesto', nota: 'Cotizaciones y vouchers' },
    { op: 'pago', cliente: 'Agencia Ejemplo', servicio: 'Página web', fecha: hoy, monto: 30, concepto: 'Instalación (50%)', metodo: 'Por confirmar' },
    { op: 'servicio_nuevo', cliente: 'Agencia Ejemplo', servicio: 'Novedades', instalacion: 25, mensual: 5, estado: 'Propuesto' },
    { op: 'cliente_nuevo', negocio: 'Agencia Ejemplo', servicio: 'Página web' },
  ] }, hoy, null);
  assert.equal(r.errores.length, 2, 'servicio y cliente repetidos no se duplican');
  const c = s.clientes[0], [web, nov] = C.vistas(c);
  assert.equal(c.servicios.length, 3);
  assert.equal(c.pagos[0].servicio, web.id);
  assert.equal(c.pagos[0].concepto, 'Instalación');
  assert.equal(c.pagos[0].etiqueta, 'Instalación (50%)');
  assert.equal(c.pagos[0].metodo, 'Por confirmar');
  assert.equal(C.debeCliente(c, hoy), 30, 'solo debe el resto de la página; lo propuesto no se debe');
  assert.equal(C.mensualCliente(c), 0);
  assert.equal(C.porActivarCliente(c), 40);
  assert.equal(C.proximosCobros(s.clientes, hoy).length, 1);
  assert.equal(C.debe(nov, hoy), 0);
  // pago sin servicio: va al que tiene esa deuda
  aplicarCambios(s, { cambios: [{ op: 'pago', cliente: 'Sra. Cinco', monto: 30, concepto: 'Instalación', metodo: 'Zelle' }] }, hoy, null);
  assert.equal(c.pagos[1].servicio, web.id);
  assert.equal(C.debeCliente(c, hoy), 0);
  // publicar la página: queda activa y la mensualidad arranca
  aplicarCambios(s, { cambios: [{ op: 'publicada', cliente: 'Agencia Ejemplo', servicio: 'Página web', fecha: '2026-12-10' }, { op: 'servicio_estado', cliente: 'Agencia Ejemplo', servicio: 'Novedades', estado: 'Activo' }] }, hoy, null);
  assert.equal(c.servicios[0].estado, 'Activo');
  assert.equal(C.mensualCliente(c), 25);
  assert.equal(C.ingresoFijo(s.clientes), 25);
  // pago General: rebaja lo que debe el cliente
  c.pagos.push({ id: 'x', fecha: hoy, monto: 10, concepto: 'Mensualidad' });
  c.servicios[1].publicada = '2026-11-01'; c.servicios[1].inicioCobro = '2026-12-01'; c.servicios[1].diaCobro = 1;
  assert.equal(C.debeCliente(c, hoy), 25 + 5 - 10, 'novedades debe $25 de instalación y $5 de diciembre, menos $10 general');
});

test('un teléfono existe una sola vez: dónde está', () => {
  const s = vacio(); s.clientes = structuredClone(LEGADO); C.migrarClientes(s.clientes);
  llega(s, tanda('2026-12-01', 2), 'a');
  s.historial.push({ telefono: '584149999999', fecha: '2026-10-01' });
  assert.equal(P.dondeEsta(s, '0412 000 0011').donde, 'cliente');
  assert.equal(P.dondeEsta(s, '0412 000 0011', 'g'), null, 'el propio cliente no cuenta');
  assert.equal(P.dondeEsta(s, '584121000000').donde, 'prospecto');
  assert.equal(P.dondeEsta(s, '04149999999').donde, 'historial');
  assert.equal(P.dondeEsta(s, ''), null);
});

test('finanzas: totales en $ y Bs, USDT 1:1, historial corto; solo en el respaldo', async () => {
  const F = await import('../js/logica/finanzas.js');
  const { construirRespaldo, restaurarFinanzas } = await import('../js/logica/nube.js');
  const f = F.finanzasNuevas();
  assert.deepEqual(f.cuentas.map(c => c.moneda), ['USD', 'Bs', 'USDT', 'USD', 'Bs']);
  const [efectivo, bs, usdt] = f.cuentas;
  F.cambiarSaldo(efectivo, 100, '2026-12-01'); F.cambiarSaldo(efectivo, 120, '2026-12-01'); F.cambiarSaldo(efectivo, 90, '2026-12-02');
  assert.deepEqual(efectivo.historial, [{ fecha: '2026-12-02', antes: 120 }, { fecha: '2026-12-01', antes: 0 }], 'un cambio por día');
  assert.equal(F.cambiarSaldo(efectivo, 90, '2026-12-03'), false);
  F.cambiarSaldo(bs, 9300, '2026-12-01'); F.cambiarSaldo(usdt, 50, '2026-12-01');
  assert.deepEqual(F.totales(f, 930), { usd: 150, bs: 139500, faltaTasa: false });
  assert.equal(F.totales(f, null).faltaTasa, true);
  assert.equal(F.totales(f, null).usd, 140);
  const s = { ...vacio(), meta: { finanzas: { ...f, editado: true }, sync: { token: 'x' } } };
  const r = construirRespaldo(s, '2026-12-01');
  assert.equal(r.finanzas.cuentas.length, 5);
  assert.equal(r.meta.sync, undefined); assert.equal(r.meta.finanzas, undefined);
  assert.ok(!JSON.stringify(construirEstado(s, '2026-12-01', 'x')).includes('Tarjeta OKX'), 'estado.json sin finanzas');
  const nuevo = { ...vacio(), meta: { finanzas: F.finanzasNuevas() } };
  assert.equal(restaurarFinanzas(nuevo, r), true);
  assert.equal(nuevo.meta.finanzas.cuentas[0].saldo, 90);
  assert.equal(restaurarFinanzas(nuevo, r), false, 'ya restauradas: no se repite');
  nuevo.meta.finanzas.cuentas[0].saldo = 1;
  assert.equal(restaurarFinanzas(nuevo, { finanzas: { editado: true, cuentas: [] } }), false, 'lo editado aquí nunca se pisa');
});

test('pagos: precio, lo que falta, varios meses y pagos anotados en el concepto equivocado', () => {
  const c = { pagos: [
    { id: '1', fecha: '2026-03-05', monto: 40, concepto: 'Mensualidad', servicio: 'p' }, { id: '2', fecha: '2026-03-20', monto: 40, concepto: 'Mensualidad', servicio: 'p' },
    { id: '3', fecha: '2026-03-20', monto: 80, concepto: 'Mensualidad', servicio: 'p' }],
    servicios: [{ id: 'p', nombre: 'Servicio de ejemplo', estado: 'Propuesto', instalacion: 80, mensual: 10, baseMensualidades: 0 }] };
  let x = C.vista(c, c.servicios[0]);
  assert.equal(C.faltaInstalacion(x), 80, 'un servicio propuesto también dice cuánto falta');
  let r = C.pagosPorRevisar(x);
  assert.deepEqual([r.mover.map(p => p.id), r.repetidos.map(p => p.id)], [['1', '2'], ['3']]);
  r.mover.forEach(p => { p.concepto = 'Instalación'; });
  c.pagos.pop();
  x = C.vista(c, c.servicios[0]); r = C.pagosPorRevisar(x);
  assert.deepEqual([C.faltaInstalacion(x), r.mover.length, r.repetidos.length], [0, 0, 0]);
  const a = C.previaPago({ instalacion: 60, pagos: [] }, { concepto: 'Instalación', monto: 30 });
  assert.deepEqual([a.lleva, a.falta, a.pct, a.sobra], [30, 30, 50, 0]);
  assert.equal(C.previaPago({ instalacion: 60, pagos: [] }, { concepto: 'Instalación', monto: 100, instalacion: 80 }).sobra, 20);
  assert.deepEqual([C.mesesDe(60, 20), C.mesesDe(50, 20), C.mesesDe(20, 20)], [3, 1, 1]);
  const m = { estado: 'Activo', mensual: 20, inicioCobro: '2027-01-10', diaCobro: 10, baseMensualidades: 0, pagos: [{ monto: 60, concepto: 'Mensualidad', meses: 3 }] };
  assert.equal(C.proximaMensualidad(m), '2027-04-10', 'tres meses por adelantado corren tres meses el cobro');
  assert.equal(C.proximaMensualidad({ ...m, pagos: [{ monto: 60, concepto: 'Mensualidad' }] }), '2027-02-10', 'los pagos de antes siguen contando uno');
  const sv = { baseMensualidades: 2 }, pagos = [{ id: 'a', concepto: 'Mensualidad' }, { id: 'b', concepto: 'Mensualidad' }, { id: 'c', concepto: 'Mensualidad' }];
  C.descontarDeBase(sv, pagos, ['a', 'c']);
  assert.equal(sv.baseMensualidades, 1, 'solo se descuenta el que ya estaba contado');
});
