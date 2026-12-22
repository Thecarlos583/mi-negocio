// Oportunidades, calificación y ficha comercial. Datos ficticios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/logica/prospectos.js';
import * as O from '../js/logica/oportunidad.js';
import * as A from '../js/logica/analitica.js';
import { aplicarCambios } from '../js/logica/cambios.js';
import { construirEstado } from '../js/logica/nube.js';

const HOY = '2026-12-23';
const vacio = () => ({ prospectos: [], historial: [], clientes: [], tandas: [], meta: {} });
const HOTEL = { negocio: 'Hotel de Ejemplo', telefono: '584120000009', linea: 'Páginas', nicho: 'Hoteles', zona: 'Valencia, Carabobo', mensaje: 'Hola',
  categoria: 'Hotel mediano', oportunidad: 'REDISEÑO WEB', calificacion: 'A', web: 'hoteldeejemplo.com', instagram: '@hoteldeejemplo', correo: 'ventas@hoteldeejemplo.com',
  contacto: 'Gerencia de ventas', diagnostico: 'No se adapta al celular', problema: 'El formulario de reservas da error', servicio: 'Página nueva', sistemas: ['Solicitudes de reserva'], fuente: 'Google Maps' };
const VIEJO = { negocio: 'Posada de Antes', telefono: '584120000001', linea: 'Páginas', nicho: 'Posadas', zona: 'Mérida', nota: '@posadadeantes · https://instagram.com/posadadeantes · sin página. Clasificación B. Por qué: x' };
const tanda = prospectos => ({ tipo: 'tanda', nombre: 'Tanda 200', fecha: HOY, prospectos });
const llega = (s, t, archivo = 'tandas/2026-12-23-1.json') => P.aplicarTanda(s, P.prepararTanda(s, t, { archivo }));

test('un prospecto de antes entra exactamente igual y su oportunidad se deduce sin guardarla', () => {
  const s = vacio(); llega(s, tanda([VIEJO]));
  const p = s.prospectos[0];
  for (const k of O.CAMPOS) assert.ok(!(k in p), k);
  assert.equal(O.oportunidadDe(p), 'WEB NUEVA');
  assert.equal(O.calificacionDe(p), 'B');
  assert.equal(O.instagramDe(p), 'posadadeantes');
  assert.equal(O.oportunidadDe({ linea: 'Sistemas' }), 'SISTEMA');
  assert.equal(O.oportunidadDe({ linea: 'Afuera' }), 'REDISEÑO WEB');
  assert.equal(O.oportunidadDe({ linea: 'Páginas', nicho: 'Hoteles (mejora)' }), 'REDISEÑO WEB');
});

test('la ficha del hotel llega completa, sale en la tanda de hoy y en el estado que lee Claude', () => {
  const s = vacio(); llega(s, tanda([VIEJO, HOTEL]));
  const p = P.tandaDeHoy(s, HOY)[1];
  for (const k of O.CAMPOS.filter(k => k !== 'direccion')) assert.ok(p[k], k);
  assert.equal(p.web, 'https://hoteldeejemplo.com/');
  assert.equal(p.instagram, 'hoteldeejemplo');
  assert.deepEqual(O.contar(s.prospectos), [['WEB NUEVA', 1], ['REDISEÑO WEB', 1]]);
  P.marcarEscrito(s, p, HOY);
  const v = construirEstado(s, HOY, 'x').vivos[0];
  assert.equal(v.oportunidad, 'REDISEÑO WEB'); assert.equal(v.problema, HOTEL.problema);
});

test('datos dañinos o inventados no pasan: enlaces, correo, usuario, oportunidad y calificación', () => {
  const f = O.fichaDe({ web: 'javascript:alert(1)', correo: 'a@b.com?bcc=x@y.com', instagram: '"><img>', oportunidad: 'OTRA', calificacion: 'Z', sistemas: 'x' });
  assert.deepEqual(f, {});
  assert.equal(O.urlWeb('data:text/html,x'), '');
  assert.equal(O.fichaDe({ oportunidad: 'web+sistema' }).oportunidad, 'WEB + SISTEMA');
});

test('volver a leer una tanda ya cargada solo completa lo que falta: ni duplica ni pisa', () => {
  const s = vacio(); const { oportunidad, web, problema, ...pelado } = HOTEL;
  llega(s, tanda([VIEJO, { ...pelado, diagnostico: 'El mío' }]));
  P.marcarEscrito(s, s.prospectos[1], HOY); s.prospectos[1].etapa = 'Interesado';
  const obj = tanda([VIEJO, HOTEL, { negocio: 'Nuevo', telefono: '584120000077' }]);
  assert.equal(P.prepararTanda(s, obj, { archivo: 'tandas/2026-12-23-1.json' }).tanda, null);
  assert.equal(P.completarTanda(s, obj, 'tandas/2026-12-23-1.json'), 1);
  const p = s.prospectos[1];
  assert.equal(s.prospectos.length, 2); assert.equal(p.oportunidad, 'REDISEÑO WEB'); assert.equal(p.diagnostico, 'El mío');
  assert.equal(p.etapa, 'Interesado'); assert.equal(p.escrito, HOY);
  assert.equal(P.completarTanda(s, obj, 'tandas/2026-12-23-1.json'), 0);
});

test('op datos: completa al que existe sin crear otro; al cerrado no lo revive', () => {
  const s = vacio(); llega(s, tanda([VIEJO]));
  s.historial.push({ telefono: '584120000055', fecha: '2026-11-01' });
  const r = aplicarCambios(s, { cambios: [
    { op: 'datos', telefono: '0412-0000001', web: 'posadadeantes.com', oportunidad: 'REDISEÑO WEB' },
    { op: 'datos', telefono: '584120000055', web: 'cerrado.com' },
    { op: 'datos', telefono: '584129999999', negocio: 'Nadie' }] }, HOY);
  assert.equal(s.prospectos.length, 1); assert.equal(s.historial.length, 1);
  assert.equal(s.prospectos[0].web, 'https://posadadeantes.com/'); assert.equal(s.prospectos[0].etapa, 'Por escribir'); assert.equal(s.prospectos[0].nota, VIEJO.nota);
  assert.deepEqual(r.errores, ['No encontré a Nadie']);
});

test('contacto: WhatsApp igual que siempre; correo y llamada solo si el canal lo pide', () => {
  assert.equal(O.enlaceContacto(VIEJO, 'Hola, buenas').url, P.linkWhatsApp(VIEJO.telefono, 'Hola, buenas'));
  assert.match(O.enlaceContacto({ ...HOTEL, canal: 'Correo' }, 'Hola & más').url, /^mailto:ventas@hoteldeejemplo\.com\?subject=.*&body=Hola%20%26%20m/);
  assert.equal(O.enlaceContacto({ telefono: '582410000000', canal: 'Llamada' }, '').url, 'tel:+582410000000');
  assert.equal(O.enlaceContacto({ telefono: '584120000001', canal: 'Correo' }, 'x').tipo, 'WhatsApp');
});

test('analítica por oportunidad y calificación, con los nuevos y los de antes', () => {
  const s = vacio(); llega(s, tanda([VIEJO, HOTEL])); s.prospectos.forEach(p => P.marcarEscrito(s, p, HOY));
  const { envios } = A.construirEnvios(s, {});
  assert.deepEqual(A.agrupar(envios, 'oportunidad').map(f => [f.nombre, f.env.length]), [['Web nueva', 1], ['Rediseño web', 1]]);
  assert.deepEqual(envios.map(x => x.calificacion), ['B', 'A']);
  assert.equal(envios[1].fuente, 'Google');
  assert.equal(A.familiaDe('Resorts y complejos'), 'Turismo y hospedaje');
});

test('reprogramar mueve solo lo que no se ha escrito y no toca a nadie más', () => {
  const s = vacio(); llega(s, tanda([VIEJO, HOTEL]));
  P.marcarEscrito(s, s.prospectos[0], HOY);
  const r = aplicarCambios(s, { cambios: [{ op: 'reprogramar', tanda: 'Tanda 200', fecha: '2027-01-11' }] }, HOY);
  assert.deepEqual(r.errores, []);
  assert.deepEqual(s.prospectos.map(p => [p.etapa, p.tandaFecha]), [['Escrito', HOY], ['Por escribir', '2027-01-11']]);
  assert.equal(P.tandaDeHoy(s, HOY).length, 0);
  assert.equal(P.tandaDeHoy(s, '2027-01-11').length, 1);
  assert.deepEqual(P.programadas(s, HOY).map(d => [d.fecha, d.lista.length]), [['2027-01-11', 1]]);
  assert.equal(P.programadas(s, '2027-01-11').length, 0);
});

test('un mensaje guardado se reemplaza por nombre y no se duplica', () => {
  const s = vacio(), op = texto => ({ cambios: [{ op: 'plantilla', nombre: 'Rediseño web', texto }] });
  aplicarCambios(s, op('uno'), HOY); aplicarCambios(s, op('dos'), HOY);
  assert.deepEqual(s.meta.plantillas, [{ nombre: 'Rediseño web', texto: 'dos' }]);
});
