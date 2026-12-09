// Pruebas de seguridad (prompt 71): montos, XSS, secretos, respaldo y cabeceras. Solo datos ficticios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { esc, montoOK } from '../js/util.js';
import * as C from '../js/logica/cobros.js';
import { aplicarCambios, nuevoPago } from '../js/logica/cambios.js';
import { construirRespaldo, restaurarRespaldo } from '../js/logica/nube.js';

const PAYLOADS = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '"><svg onload=alert(1)>', "' onfocus='alert(1)"];
const vacio = () => ({ prospectos: [], historial: [], clientes: [], tandas: [], meta: {} });
const archivosJs = dir => readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? archivosJs(`${dir}/${d.name}`) : d.name.endsWith('.js') ? [`${dir}/${d.name}`] : []);

test('montos: nada negativo, NaN ni infinito entra por formularios o importaciones', () => {
  for (const malo of [-5, '-5', NaN, 'abc', Infinity, null, undefined, 1e20]) {
    const v = montoOK(malo);
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1e9, String(malo));
  }
  assert.equal(montoOK('12.345'), 12.35);
  assert.equal(nuevoPago({ monto: -50, concepto: 'Mensualidad' }, null).monto, 0);
  const sv = C.nuevoServicio({ instalacion: -10, mensual: 'x', diaCobro: 99 });
  assert.deepEqual([sv.instalacion, sv.mensual, sv.diaCobro], [0, 0, 31]);
});

test('importar un pago negativo por cambios/ no baja lo pagado', () => {
  const s = vacio();
  s.clientes = [{ id: 'c1', negocio: 'Ejemplo', contacto: 'Ana', telefono: '584120000001', estado: 'Activo', pagos: [], servicios: [C.nuevoServicio({ nombre: 'Página web', instalacion: 50, mensual: 15, estado: 'Activo', publicada: '2026-11-01' })] }];
  aplicarCambios(s, { cambios: [{ op: 'pago', cliente: 'Ejemplo', monto: -999, fecha: '2026-12-01', concepto: 'Instalación' }] }, '2026-12-02', null);
  assert.ok(C.pagadoCliente(s.clientes[0]) >= 0);
});

test('XSS: esc neutraliza cada carga y la interfaz no deja texto escrito sin escapar', () => {
  for (const p of PAYLOADS) { const e = esc(p); assert.ok(!/[<>"']/.test(e), p); }
  const CAMPOS = /\$\{[^}]*\b(negocio|contacto|nota|zona|nicho|nombre|metodo|url|mensaje|etapa|proximoPaso|etiqueta|usuario)\b[^}]*\}/;
  const sueltos = [];
  for (const f of archivosJs('js/ui')) readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    if (CAMPOS.test(l) && !/esc\(/.test(l) && !/aviso\(|iconoProspecto|`<option|opciones\(|class="note"|ETAPAS_HOJA/.test(l)) sueltos.push(`${f}:${i + 1}`);
  });
  assert.deepEqual(sueltos, []);
  const ids = [];
  for (const f of archivosJs('js/ui')) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (/="\$\{[\w.?]+\.id\}"/.test(l)) ids.push(`${f}:${i + 1}`); });
  assert.deepEqual(ids, [], 'ids dentro de atributos deben ir con esc()');
});

test('el token y las llaves no están en el repo ni en el código que llega al navegador', () => {
  const archivos = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(f => /\.(js|html|json|md|css)$/.test(f));
  const patron = /(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY)/;
  for (const f of archivos) assert.ok(!patron.test(readFileSync(f, 'utf8')), f);
  const ignorado = readFileSync('.gitignore', 'utf8');
  for (const x of ['*.json', 'test/datos-reales/']) assert.ok(ignorado.includes(x));
});

test('respaldo: se guarda sin el token y se restaura en una copia vacía', () => {
  const s = vacio();
  s.clientes = [{ id: 'c1', negocio: 'Ejemplo', contacto: 'Ana', telefono: '584120000001', estado: 'Activo', pagos: [], servicios: [C.nuevoServicio({ nombre: 'Página web', instalacion: 50 })] }];
  s.prospectos = [{ id: 'p1', negocio: 'Otro', telefono: '584120000002' }];
  s.meta = { sync: { token: 'TOKEN-DE-PRUEBA', usuario: 'x' }, finanzas: { editado: true, cuentas: [] }, tasa: { usd: 100 } };
  const texto = JSON.stringify(construirRespaldo(s, '2026-12-08'));
  assert.ok(!texto.includes('TOKEN-DE-PRUEBA'));
  const copia = vacio();
  assert.equal(restaurarRespaldo(copia, JSON.parse(texto)), '');
  assert.equal(copia.clientes.length, 1); assert.equal(copia.prospectos.length, 1);
  assert.equal(copia.meta.tasa.usd, 100);
  assert.notEqual(restaurarRespaldo(copia, JSON.parse(texto)), '', 'no pisa datos existentes');
  assert.notEqual(restaurarRespaldo(vacio(), { tipo: 'otro' }), '');
});

test('cabeceras posibles en GitHub Pages: CSP y noindex por meta', () => {
  const h = readFileSync('index.html', 'utf8');
  assert.match(h, /name="robots" content="noindex/);
  const csp = h.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
  for (const d of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'"]) assert.ok(csp.includes(d), d);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(h), 'sin scripts en línea');
});
