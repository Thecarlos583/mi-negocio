// Montos escritos a mano en formato venezolano: punto de miles y coma decimal. Funciones puras y el campo que se formatea solo.
const miles = d => (d.replace(/^0+(?=\d)/, '') || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// «140.283,05», «140.000», «140283», «140283.5» y «1,234.50» se entienden todos. Un solo separador con 3 cifras detrás es de miles.
export function leerMonto(v) {
  let t = String(v ?? '').replace(/[^\d.,-]/g, '');
  const signo = t.startsWith('-') ? -1 : 1;
  t = t.replace(/-/g, '');
  if (!/\d/.test(t)) return 0;
  const seps = t.match(/[.,]/g) || [], corte = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  const distintos = new Set(seps).size > 1, tras = t.length - corte - 1, antes = t.slice(0, Math.max(0, corte));
  const esDecimal = seps.length > 0 && (distintos ? seps.filter(x => x === t[corte]).length === 1 : seps.length === 1 && !(tras === 3 && /^[1-9]\d{0,2}$/.test(antes)));
  const n = esDecimal ? parseFloat(`${antes.replace(/\D/g, '') || 0}.${t.slice(corte + 1) || 0}`) : parseFloat(t.replace(/\D/g, ''));
  return Number.isFinite(n) ? signo * n : 0;
}

// La tasa puede traer 3 o 4 decimales: «930,003» es decimal y «1.030» son mil treinta.
export function leerTasa(v) {
  const t = String(v ?? '').trim();
  if (/^\d+,\d+$/.test(t)) return parseFloat(t.replace(',', '.'));
  if (/^\d{2,}\.\d+$/.test(t)) return parseFloat(t);
  return leerMonto(t);
}

export const escribirMonto = n => {
  if (!n) return '';
  const [e, d] = Math.abs(n).toFixed(2).split('.');
  return (n < 0 ? '-' : '') + miles(e) + (d === '00' ? '' : ',' + d);
};

// Un paso de escritura. `suelto`: hay un separador puesto a mano que todavía puede ser de miles o decimal.
export function alEscribir(texto, tecla, suelto) {
  const signo = texto.trim().startsWith('-') ? '-' : '';
  let t = texto.replace(/[^\d.,]/g, '');
  if (tecla === '.' || tecla === ',') {
    const corte = t.lastIndexOf(tecla);
    const e = t.slice(0, corte).replace(/\D/g, ''), d = t.slice(corte + 1).replace(/\D/g, '').slice(0, 2);
    return { texto: `${signo}${miles(e)},${d}`, suelto: tecla === '.' || e.length <= 3 };
  }
  const coma = t.indexOf(',');
  if (coma < 0) { const d = t.replace(/\D/g, ''); return { texto: signo + (d ? miles(d) : ''), suelto: false }; }
  const e = t.slice(0, coma).replace(/\D/g, ''), d = t.slice(coma + 1).replace(/\D/g, '');
  if (suelto && d.length >= 3) return { texto: signo + miles(e + d), suelto: false };   // «140.» seguido de «283»: era de miles
  return { texto: `${signo}${miles(e)},${d.slice(0, 2)}`, suelto };
}

// Pone los puntos solo mientras escribes, sin mover el cursor de sitio.
export function campoMonto(el, alCambiar = () => {}) {
  let suelto = false;
  el.addEventListener('input', e => {
    const pegado = e.inputType === 'insertFromPaste' || (e.data || '').length > 1;
    const derecha = el.value.slice(el.selectionStart ?? el.value.length).replace(/[^\d,]/g, '').length;
    const r = pegado ? { texto: escribirMonto(leerMonto(el.value)), suelto: false } : alEscribir(el.value, e.data, suelto);
    suelto = r.suelto; el.value = r.texto;
    let i = el.value.length;
    for (let k = pegado ? 0 : derecha; k > 0 && i > 0; i--) if (/[\d,]/.test(el.value[i - 1])) k--;
    el.setSelectionRange(i, i);
    alCambiar();
  });
}
