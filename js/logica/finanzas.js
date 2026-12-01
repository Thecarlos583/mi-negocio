// Finanzas personales: cuentas con su moneda y saldo, totales en $ y en Bs. Funciones puras.
// Viven en s.meta.finanzas: nunca van a estado.json; sí al respaldo privado (para restaurarlas en otro teléfono).
import { uid } from '../util.js';

export const MONEDAS = ['USD', 'USDT', 'Bs'];
export const CUENTAS_INICIALES = [['Efectivo', 'USD'], ['Bolívares digital', 'Bs'], ['USDT', 'USDT'], ['Tarjeta OKX', 'USD'], ['Cele', 'Bs']];
export const HISTORIAL_MAX = 8;

const r2 = n => Math.round(n * 100) / 100;
export const nuevaCuenta = (nombre, moneda = 'USD') => ({ id: 'f' + uid(), nombre: String(nombre).trim(), moneda: MONEDAS.includes(moneda) ? moneda : 'USD', saldo: 0, historial: [] });
export const finanzasNuevas = () => ({ cuentas: CUENTAS_INICIALES.map(([n, m]) => nuevaCuenta(n, m)), oculto: false, editado: false });

// USDT cuenta 1:1 con el dólar. Sin tasa, lo que está en otra moneda no se puede pasar (null).
export const enUSD = (c, tasa) => (c.moneda === 'Bs' ? (tasa > 0 ? r2(c.saldo / tasa) : null) : c.saldo);
export const enBs = (c, tasa) => (c.moneda === 'Bs' ? c.saldo : tasa > 0 ? r2(c.saldo * tasa) : null);

export function totales(f, tasa) {
  const l = f?.cuentas || [];
  const falta = !(tasa > 0) && l.some(c => c.moneda === 'Bs') && l.some(c => c.moneda !== 'Bs');
  return {
    usd: r2(l.reduce((t, c) => t + (enUSD(c, tasa) ?? 0), 0)),
    bs: r2(l.reduce((t, c) => t + (enBs(c, tasa) ?? 0), 0)),
    faltaTasa: falta,
  };
}

// Guarda el saldo anterior con la fecha. Varios cambios el mismo día dejan una sola línea (la del saldo con que empezó el día).
export function cambiarSaldo(c, nuevo, fecha) {
  nuevo = r2(+nuevo || 0);
  if (nuevo === c.saldo) return false;
  c.historial ||= [];
  if (c.historial[0]?.fecha !== fecha) c.historial.unshift({ fecha, antes: c.saldo });
  c.historial = c.historial.slice(0, HISTORIAL_MAX);
  c.saldo = nuevo;
  return true;
}
