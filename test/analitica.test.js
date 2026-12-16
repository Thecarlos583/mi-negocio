// Pruebas de la analítica con datos de ejemplo (este repo es público: nada real aquí).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/logica/analitica.js';

const tanda = (path, nombre, fecha, prospectos) => ({ path, obj: { tipo: 'tanda', nombre, fecha, prospectos } });
const p = (telefono, negocio, nicho, extra = {}) => ({ telefono, negocio, nicho, linea: 'Páginas', zona: 'Tucacas, Falcón', pais: 'Venezuela', nota: '', mensaje: 'Hola, mire https://chaletrancholuis.com', ...extra });

function escenario() {
  const s = {
    prospectos: [
      { ...p('584120000005', 'Posada Cinco', 'Posadas'), id: 'p5', tanda: 'Tanda 2', tandaFecha: '2026-12-10', etapa: 'Escrito', escrito: '2026-12-10', seguimientos: [] },
      { ...p('584120000006', 'Posada Seis', 'Posadas'), id: 'p6', tanda: 'Tanda 2', tandaFecha: '2026-12-10', etapa: 'Por escribir', escrito: '', seguimientos: [] },
    ],
    historial: [
      { telefono: '584120000001', fecha: '2026-11-01' }, { telefono: '584120000002', fecha: '2026-11-01' },
      { telefono: '584120000003', fecha: '2026-11-02' }, { telefono: '584120000004', fecha: '2026-11-02' },
      { telefono: '584120000009', fecha: '2026-10-01' },
    ],
    clientes: [{ id: 'c1', negocio: 'Posada Uno', telefono: '584120000001' }, { id: 'c2', negocio: 'Ejemplo Sin Teléfono', telefono: '' }],
  };
  const fuentes = {
    tandas: [
      tanda('tandas/2026-11-01-1.json', 'Tanda 1', '2026-11-01', [
        p('0412-000-0001', 'Posada Uno', 'Posadas'), p('584120000002', 'Agencia Dos', 'Agencias de viajes', { nota: '@agenciados · 12 mil seguidores' }),
        p('584120000003', 'Posada Tres', 'Posada', { mensaje: 'Hola', nota: 'Ficha de Google: 4,8 de 5. Antes de enviar, mire su Instagram.' }),
        p('584120000004', 'Posada Cuatro', 'Posadas', { zona: 'Av. Bolívar, Mérida' }),
      ]),
      tanda('tandas/2026-12-10-1.json', 'Tanda 2', '2026-12-10', [p('584120000005', 'Posada Cinco', 'Posadas')]),
    ],
    cambios: [
      { path: 'cambios/2026-11-01-0900.json', obj: { cambios: [{ op: 'mensaje', telefono: '584120000003', mensaje: 'Hola. Aquí puede ver trabajos míos: https://carlosmendozaagentes.netlify.app' }] } },
      { path: 'cambios/2026-11-03-1000.json', obj: { cambios: [
        { op: 'etapa', telefono: '584120000002', etapa: 'Interesado', nota: 'Vista previa enviada' },
        { op: 'etapa', telefono: '584120000004', etapa: 'Perdido', motivoCierre: 'No se envió', nota: 'Sacado sin enviar' },
      ] } },
    ],
    v3: { prospectos: [{ telefono: '584120000009', negocio: 'Spa Viejo', nicho: 'Belleza y estética', linea: 'Asistentes', zona: 'Mérida', etapa: 'Se enfrió' }] },
  };
  return { s, fuentes };
}

test('arma cada envío cruzando historial, tanda, cambios y archivo viejo', () => {
  const { s, fuentes } = escenario();
  const r = A.construirEnvios(s, fuentes);
  // 5 del historial + 1 vivo escrito = 6; uno «no se envió» queda fuera.
  assert.equal(r.envios.length + r.noEnviados.length, 6);
  assert.equal(r.noEnviados.length, 1);
  assert.equal(r.noEnviados[0].negocio, 'Posada Cuatro');
  const de = t => r.envios.find(x => x.telefono === t);
  assert.equal(de('584120000002').nicho, 'Agencias de viajes');
  assert.equal(de('584120000002').interes, true);
  assert.equal(de('584120000002').vista, true);
  assert.equal(de('584120000001').cliente, true);          // cliente por teléfono
  assert.equal(de('584120000009').origen, 'archivo');
  assert.equal(de('584120000009').resp, true);             // «Se enfrió» en el archivo viejo: respondió
  assert.equal(de('584120000005').etapaFinal, 'Esperando respuesta');
  assert.deepEqual(r.clientesFuera.map(c => c.negocio), ['Ejemplo Sin Teléfono']);
});

test('el mensaje corregido antes de enviar cuenta como el enviado', () => {
  const { s, fuentes } = escenario();
  const x = A.construirEnvios(s, fuentes).envios.find(y => y.telefono === '584120000003');
  assert.equal(x.portafolio, 'En el primer mensaje');
  assert.equal(x.fuente, 'Google');                          // «mire su Instagram» es una instrucción, no la fuente
});

test('embudo, períodos y grupos cuadran', () => {
  const { s, fuentes } = escenario();
  const { envios } = A.construirEnvios(s, fuentes);
  const e = A.embudo(envios);
  assert.deepEqual(e.map(x => x.n), [5, 3, 2, 2, 1]);
  assert.equal(A.filtrar(envios, 't20', '2026-12-16').length, 4);   // el del archivo viejo queda fuera
  assert.equal(A.filtrar(envios, 'd30', '2026-12-16').length, 1);
  for (const c of ['linea', 'estado', 'portafolio', 'fuente', 'familia']) assert.equal(A.agrupar(envios, c).reduce((a, f) => a + f.env.length, 0), envios.length);
  const nichos = A.porNicho(envios);
  assert.equal(nichos.find(f => f.nombre === 'Posadas').env.length, 3);   // «Posada» y «Posadas» juntos
});

test('qué hacer: con menos de 10 enviados no saca conclusiones', () => {
  const { s, fuentes } = escenario();
  const q = A.queHacer(A.porNicho(A.construirEnvios(s, fuentes).envios));
  assert.equal(q.frases.length, 1);
  assert.match(q.frases[0].texto, /Pocos datos todavía/);
});

test('qué hacer: mejor y peor entre los que tienen 10 o más', () => {
  const g = (nombre, env, resp) => ({ nombre, env: Array(env).fill({}), resp: Array(resp).fill({}), int: [], tasa: A.pct(resp, env) });
  const q = A.queHacer([g('Posadas', 40, 4), g('Agencias', 30, 0), g('Tours', 12, 1), g('Arquitectura', 5, 2)]);
  assert.match(q.frases[0].texto, /^Lo que mejor responde: Posadas, 4 de 40/);
  assert.match(q.frases[1].texto, /^Le sigue Tours/);
  assert.match(q.frases[2].texto, /^Agencias no responde: 0 de 30/);
  assert.equal(q.pocos.length, 1);
});

test('zonas, versiones, fuentes y orden', () => {
  assert.deepEqual(A.zonaDe('Av. Bolívar, Mérida'), { estado: 'Mérida', ciudad: 'Mérida' });
  assert.equal(A.zonaDe('Puerto Colombia, Choroní (Aragua)').estado, 'Aragua');
  assert.equal(A.zonaDe('Houston, TX', 'Estados Unidos').estado, 'Estados Unidos');
  assert.equal(A.zonaDe('').estado, 'Sin zona');
  assert.equal(A.versionMensaje('').portafolio, 'Sin texto guardado');
  assert.deepEqual(A.versionMensaje('Mire https://youtravelagenciadeviajes.com'), { portafolio: 'Sin portafolio', ejemplo: 'YouTravel' });
  assert.equal(A.versionMensaje('https://thecarlos583.github.io/Paginas_webs/mansion-la-faraona/ y https://cupo-df6f8.web.app/r/x').ejemplo, 'La Faraona + calendario');
  assert.equal(A.versionMensaje('Hola', 'Después mande aparte el mensaje 2: https://carlosmendozaagentes.netlify.app').portafolio, 'Aparte, en un 2.º mensaje');
  assert.equal(A.fuenteDe('@posada · 8 mil seguidores en Instagram'), 'Instagram');
  assert.equal(A.fuenteDe('Teléfono 0414 de la ficha de Google'), 'Google');
  assert.equal(A.fuenteDe('Familiar, la atienden los dueños.'), 'Sin dato');
  assert.equal(A.familiaDe('Tiendas de tecnología'), 'Tecnología');
  assert.equal(A.familiaDe('Casas vacacionales'), 'Turismo y hospedaje');
  const f = (nombre, env, resp) => ({ nombre, env: Array(env), resp: Array(resp), int: [], tasa: A.pct(resp, env) });
  assert.deepEqual(A.ordenar([f('a', 10, 1), f('b', 20, 1), f('c', 5, 3)], 'tasa', -1).map(x => x.nombre), ['a', 'b', 'c']);
  assert.deepEqual(A.ordenar([f('b', 1, 0), f('a', 2, 0)], 'grupo', 1).map(x => x.nombre), ['a', 'b']);
});

test('rápido con 2.000 enviados', () => {
  const s = { prospectos: [], historial: [], clientes: [] }, filas = [];
  for (let i = 0; i < 2000; i++) {
    const t = '58412' + String(1000000 + i);
    s.historial.push({ telefono: t, fecha: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}` });
    filas.push(p(t, 'Negocio ' + i, ['Posadas', 'Tours', 'Agencias'][i % 3]));
  }
  const t0 = performance.now();
  const { envios } = A.construirEnvios(s, { tandas: [tanda('tandas/2026-11-01-1.json', 'Tanda 1', '2026-11-01', filas)] });
  A.embudo(envios); A.porNicho(envios); A.porDia(envios); A.porTanda(envios); A.agrupar(envios, 'estado');
  assert.equal(envios.length, 2000);
  assert.ok(performance.now() - t0 < 500, 'tardó demasiado');
});

test('qué hacer: si nadie respondió, nombra al que más enviados tiene sin respuesta', () => {
  const g = (nombre, env) => ({ nombre, env: Array(env).fill({}), resp: [], int: [], tasa: 0 });
  const q = A.queHacer([g('Agencias', 51), g('Veterinarias', 46), g('Hoteles', 3)]);
  assert.match(q.frases[0].texto, /^Ningún nicho/);
  assert.match(q.frases[1].texto, /^Agencias no responde: 0 de 51/);
  assert.match(q.frases[2].texto, /pocos datos todavía/);
});
