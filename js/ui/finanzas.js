// Finanzas: todo tu dinero en un solo lugar. Cuentas con su moneda, totales en $ y Bs, tasa BCV y ojo para ocultar montos.
import { s, guardar } from '../datos.js';
import { hoyISO, fechaCorta } from '../util.js';
import * as F from '../logica/finanzas.js';
import { porCobrar, usdTxt, bsTxt } from '../logica/cobros.js';
import { actualizarTasa, fijarTasaManual, tasa } from '../tasa.js';
import { leerMonto, leerTasa, escribirMonto, campoMonto } from '../monto.js';
import { $, esc, abrirHoja, cerrarHoja, aviso } from './comun.js';

const fin = () => (s.meta.finanzas ||= F.finanzasNuevas());
const OCULTO = '••••';
const usdtTxt = n => (+n).toLocaleString('es-VE', { minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' USDT';
const monto = (n, moneda) => (fin().oculto ? OCULTO : moneda === 'Bs' ? bsTxt(n) : moneda === 'USDT' ? usdtTxt(n) : usdTxt(n));
const tasaTxt = n => (+n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const OJO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const OJO_NO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

export function pintarFinanzas(el) {
  const f = fin(), t = tasa(), tot = F.totales(f, t?.usd), oc = f.oculto, hoy = hoyISO();
  const cobrar = porCobrar(s.clientes, hoy);
  el.innerHTML = `
    <div class="titulo-fila"><h1>Finanzas</h1>
      <button class="btn-ojo glass" type="button" data-ojo aria-pressed="${oc}" aria-label="${oc ? 'Mostrar montos' : 'Ocultar montos'}">${oc ? OJO_NO : OJO}</button></div>
    <p class="sub">Todo tu dinero en un solo lugar</p>
    <div class="card glass hero">
      <div class="lbl">Total en dólares</div>
      <div class="big">${oc ? OCULTO : usdTxt(tot.usd)}</div>
      <div class="lbl" style="margin-top:12px">Total en bolívares</div>
      <div class="big" style="font-size:24px">${oc ? OCULTO : t?.usd ? bsTxt(tot.bs) : 'Falta la tasa'}</div>
      <div class="small" style="margin-top:6px">${t?.usd ? `A la tasa de Bs ${tasaTxt(t.usd)} por dólar` : 'Escribe la tasa abajo para sumar todo'}${tot.faltaTasa ? ' · las cuentas en otra moneda no se suman' : ''}</div>
    </div>
    <div class="card glass">
      <div class="sec"><h3>Cuentas</h3><button class="link" data-cuenta-nueva>Agregar cuenta</button></div>
      ${f.cuentas.length ? f.cuentas.map(c => filaCuenta(c, t?.usd)).join('') : '<p class="vacio">Sin cuentas. Agrega la primera.</p>'}
      <p class="note">Toca una cuenta para cambiar su saldo</p>
    </div>
    <div class="card glass">
      <div class="sec"><h3>Tasa de cambio</h3><span class="chip gray">${t?.fecha ? `${fechaCorta(t.fecha)}${t.fuente === 'a mano' ? ' · a mano' : ' · BCV'}` : 'sin tasa'}</span></div>
      <form id="f-tasa" class="tasa-fila">
        <label class="f" style="flex:1">Bs por dólar (BCV)<input name="tasa" inputmode="decimal" value="${t?.usd ? tasaTxt(t.usd) : ''}" placeholder="930,00"></label>
        <button class="btn light" type="submit">Guardar</button>
      </form>
      <button class="btn dark full" type="button" data-tasa-red style="margin-top:6px">Actualizar tasa</button>
      <p class="note">Si no hay internet se usa la última tasa guardada</p>
    </div>
    <div class="card glass">
      <div class="lbl">Por cobrar de clientes</div>
      <div class="big" style="font-size:24px">${oc ? OCULTO : usdTxt(cobrar)}</div>
      <div class="small">Lo que deben tus clientes activos. No entra en el total.</div>
    </div>`;
  $('#f-tasa', el).addEventListener('submit', async e => {
    e.preventDefault();
    const v = leerTasa(new FormData(e.target).get('tasa'));
    if (!(v > 0)) { aviso('Escribe la tasa, por ejemplo 930,50'); return; }
    await fijarTasaManual(v); aviso('Tasa guardada'); pintarFinanzas(el);
  });
}

function filaCuenta(c, t) {
  const otra = c.moneda === 'Bs' ? F.enUSD(c, t) : F.enBs(c, t);
  const eq = otra == null ? 'sin tasa' : fin().oculto ? OCULTO : `≈ ${c.moneda === 'Bs' ? usdTxt(otra) : bsTxt(otra)}`;
  return `<div class="item" data-cuenta="${esc(c.id)}">
    <div class="grow"><div class="name">${esc(c.nombre)}</div><div class="small">${esc(c.moneda)} · ${eq}</div></div>
    <div class="amt">${monto(c.saldo, c.moneda)}</div>
  </div>`;
}

// Cambiar saldo (con un toque), renombrar, cambiar la moneda o quitar.
function hojaCuenta(c) {
  const nueva = !c, v = c || { nombre: '', moneda: 'USD', saldo: 0, historial: [] };
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${nueva ? 'Nueva cuenta' : esc(c.nombre)}</h3><button class="link" data-cerrar>Cerrar</button></div>
    <form id="f-cuenta">
      <label class="f">Saldo<input name="saldo" inputmode="decimal" class="saldo-grande" value="${escribirMonto(v.saldo)}" placeholder="0" autocomplete="off" aria-describedby="lectura"></label>
      <p class="small" id="lectura" aria-live="polite" style="margin:-2px 0 8px"></p>
      <div class="row"><label class="f">Nombre<input name="nombre" required value="${esc(v.nombre)}" placeholder="Banco, billetera…"></label>
        <label class="f">Moneda<select name="moneda">${F.MONEDAS.map(m => `<option${m === v.moneda ? ' selected' : ''}>${m}</option>`).join('')}</select></label></div>
      <button class="btn dark full" style="margin-top:8px" type="submit">Guardar</button>
      ${(v.historial || []).length ? `<div class="sec" style="margin-top:18px"><h3>Cambios recientes</h3></div>
        ${v.historial.map(h => `<div class="item"><div class="grow small">${fechaCorta(h.fecha)}</div><div class="small">antes ${monto(h.antes, v.moneda)}</div></div>`).join('')}` : ''}
      ${!nueva ? '<div id="f-quitar-cuenta" style="margin-top:14px"><button class="btn light full" type="button" data-quitar-cuenta>Quitar cuenta</button></div>' : ''}
    </form>`);
  const f = $('#f-cuenta', cuerpo);
  // Lo que se va a guardar, dicho completo y con su equivalente, para verlo antes de tocar Guardar.
  const lectura = () => {
    const c0 = { saldo: leerMonto(f.saldo.value), moneda: f.moneda.value }, t = tasa()?.usd;
    const otra = c0.moneda === 'Bs' ? F.enUSD(c0, t) : F.enBs(c0, t);
    $('#lectura', cuerpo).textContent = `Se guarda ${c0.moneda === 'Bs' ? bsTxt(c0.saldo) : c0.moneda === 'USDT' ? usdtTxt(c0.saldo) : usdTxt(c0.saldo)}${otra == null ? '' : ` · ≈ ${c0.moneda === 'Bs' ? usdTxt(otra) : bsTxt(otra)}`}`;
  };
  campoMonto(f.saldo, lectura); f.moneda.addEventListener('change', lectura); lectura();
  if (!nueva) setTimeout(() => { f.saldo.focus(); f.saldo.select(); }, 380);
  cuerpo.addEventListener('click', async e => {
    if (e.target.closest('[data-quitar-cuenta]')) {
      $('#f-quitar-cuenta', cuerpo).innerHTML = `<div class="nota-caja"><p class="small"><b>¿Quitar ${esc(c.nombre)}?</b> Su saldo deja de sumar en el total.</p>
        <button class="btn dark full" type="button" data-quitar-si style="margin-top:8px">Sí, quitar</button></div>`;
    } else if (e.target.closest('[data-quitar-si]')) {
      fin().cuentas = fin().cuentas.filter(x => x !== c); fin().editado = true;
      cerrarHoja(true); aviso('Cuenta quitada'); await guardar();
    }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const cuenta = c || F.nuevaCuenta(d.nombre, d.moneda);
    if (nueva) fin().cuentas.push(cuenta);
    cuenta.nombre = d.nombre.trim() || cuenta.nombre;
    cuenta.moneda = F.MONEDAS.includes(d.moneda) ? d.moneda : cuenta.moneda;
    F.cambiarSaldo(cuenta, leerMonto(d.saldo), hoyISO());
    fin().editado = true;
    cerrarHoja(true); aviso(nueva ? 'Cuenta agregada' : 'Guardado');
    await guardar();
  });
}

document.addEventListener('click', async e => {
  const t = e.target;
  if (!t.closest('#v-finanzas')) return;
  if (t.closest('[data-ojo]')) { fin().oculto = !fin().oculto; await guardar(); return; }
  if (t.closest('[data-cuenta-nueva]')) { hojaCuenta(null); return; }
  const c = t.closest('[data-cuenta]'); if (c) { hojaCuenta(fin().cuentas.find(x => x.id === c.dataset.cuenta)); return; }
  const b = t.closest('[data-tasa-red]');
  if (b) {
    b.disabled = true; b.textContent = 'Buscando la tasa…';
    const r = await actualizarTasa({ forzar: true });
    aviso(r.ok ? `Tasa del día: Bs ${tasaTxt(r.tasa.usd)}` : 'No pude traer la tasa. Uso la última guardada; puedes escribirla a mano.');
    pintarFinanzas($('#v-finanzas'));
  }
});
