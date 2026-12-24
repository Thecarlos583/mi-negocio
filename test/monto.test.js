import test from 'node:test';
import assert from 'node:assert/strict';
import { leerMonto, leerTasa, escribirMonto, alEscribir } from '../js/monto.js';

const teclear = s => { let texto = '', suelto = false; for (const k of s) ({ texto, suelto } = alEscribir(texto + k, k, suelto)); return texto; };

test('montos: se leen con puntos de miles, coma decimal o sin nada', () => {
  for (const [t, n] of [['140.000', 140000], ['140.283,05', 140283.05], ['140.283,0', 140283], ['140283', 140283], ['140283,5', 140283.5], ['140283.5', 140283.5],
    ['1.250.300', 1250300], ['1.250.300,75', 1250300.75], ['1,234.50', 1234.5], ['12,5', 12.5], ['12.5', 12.5], ['0.500', 0.5], ['1.500', 1500], ['Bs 2.000,10', 2000.1], ['-50,5', -50.5], ['', 0], ['abc', 0]]) assert.equal(leerMonto(t), n, t);
  for (const n of [140283.05, 5, 1250300.7, 999, 0.5]) assert.equal(leerMonto(escribirMonto(n)), n);
  assert.deepEqual([leerTasa('930,003'), leerTasa('930.0032'), leerTasa('1.030'), leerTasa('1.030,5'), leerTasa('948,96')], [930.003, 930.0032, 1030, 1030.5, 948.96]);
});

test('montos: al escribir tecla por tecla queda lo que se quiso poner', () => {
  for (const [s, r] of [['140283', '140.283'], ['140.283,05', '140.283,05'], ['140.283,0', '140.283,0'], ['140.000', '140.000'], ['140000', '140.000'], ['1.250.300,75', '1.250.300,75'],
    ['140283.05', '140.283,05'], ['12,50', '12,50'], ['12.5', '12,5'], ['140283,059', '140.283,05'], ['0,5', '0,5'], ['140,000', '140.000']]) assert.equal(teclear(s), r, s);
  assert.equal(alEscribir('1.40', null, false).texto, '140', 'al borrar, los puntos se acomodan');
});
