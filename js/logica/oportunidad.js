// Ficha comercial de un prospecto: qué oportunidad es, qué tan buena y por qué. Funciones puras.
// Todos estos campos son opcionales: un prospecto de antes no los trae y sigue funcionando igual.
export const WEB_NUEVA = 'WEB NUEVA', REDISENO = 'REDISEÑO WEB', WEB_SISTEMA = 'WEB + SISTEMA', SISTEMA = 'SISTEMA';
export const OPORTUNIDADES = [WEB_NUEVA, REDISENO, WEB_SISTEMA, SISTEMA];
export const NOMBRE = { [WEB_NUEVA]: 'Web nueva', [REDISENO]: 'Rediseño web', [WEB_SISTEMA]: 'Web + sistema', [SISTEMA]: 'Sistema' };
export const CALIFICACION = { A: 'oportunidad evidente', B: 'interesante, algo por confirmar', C: 'sin oportunidad clara' };
const TEXTOS = ['categoria', 'direccion', 'contacto', 'diagnostico', 'problema', 'servicio', 'fuente'];
export const CAMPOS = [...TEXTOS, 'web', 'instagram', 'correo', 'oportunidad', 'calificacion', 'sistemas'];

const texto = (v, max = 600) => String(v ?? '').trim().slice(0, max);
export const usuarioIG = v => (texto(v).replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').match(/^[\w.]{2,30}/) || [''])[0];
// Solo http o https: nada de javascript: ni data: en un enlace de la app.
export function urlWeb(v) {
  const t = texto(v, 300);
  if (!t) return '';
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : ''; } catch { return ''; }
}
export const correoOK = v => (/^[^\s@<>"'?&]+@[^\s@<>"'?&]+\.[a-z]{2,}$/i.test(texto(v)) ? texto(v) : '');

// Saca de un prospecto de tanda (o de un cambio) solo los campos de la ficha que traen algo válido.
export function fichaDe(x = {}) {
  const f = {};
  for (const k of TEXTOS) if (texto(x[k])) f[k] = texto(x[k]);
  const o = texto(x.oportunidad).toUpperCase().replace('REDISENO', 'REDISEÑO').replace(/\s*\+\s*/, ' + ');
  if (OPORTUNIDADES.includes(o)) f.oportunidad = o;
  const c = texto(x.calificacion).toUpperCase();
  if (CALIFICACION[c]) f.calificacion = c;
  if (urlWeb(x.web)) f.web = urlWeb(x.web);
  if (usuarioIG(x.instagram)) f.instagram = usuarioIG(x.instagram);
  if (correoOK(x.correo)) f.correo = correoOK(x.correo);
  if (Array.isArray(x.sistemas)) { const l = x.sistemas.map(v => texto(v, 80)).filter(Boolean).slice(0, 8); if (l.length) f.sistemas = l; }
  return f;
}

// Completa una ficha que ya existe: llena lo vacío y, solo si se pide, cambia lo que ya tenía.
// Nunca toca el teléfono, la etapa, los seguimientos ni las fechas. Devuelve los campos que cambiaron.
export function completar(p, x, { reemplazar = false } = {}) {
  const f = fichaDe(x), hechos = [];
  for (const [k, v] of Object.entries(f)) {
    const tiene = Array.isArray(p[k]) ? p[k].length : p[k];
    if ((tiene && !reemplazar) || JSON.stringify(p[k]) === JSON.stringify(v)) continue;
    p[k] = v; hechos.push(k);
  }
  return hechos;
}

// Oportunidad de cualquier prospecto. A los de antes, que no la traen, se les deduce de la línea y el nicho (sin guardarla).
export function oportunidadDe(p) {
  if (p.oportunidad) return p.oportunidad;
  if (p.linea === 'Sistemas') return SISTEMA;
  if (p.linea === 'Afuera' || /\(mejora\)/i.test(p.nicho || '')) return REDISENO;
  return p.linea === 'Páginas' ? WEB_NUEVA : '';
}
// Los de antes llevan la calificación y el Instagram escritos dentro de la nota.
export const calificacionDe = p => p.calificacion || (String(p.nota || '').match(/Clasificación ([ABC])\b/) || [])[1] || '';
export const instagramDe = p => p.instagram || (String(p.nota || '').match(/instagram\.com\/([\w.]{2,30})/i) || String(p.nota || '').match(/^@([\w.]{2,30})/) || [])[1] || '';

// Cómo se le escribe: WhatsApp (siempre fue así), Correo o Llamada para hoteles que solo publican correo o teléfono fijo.
export function enlaceContacto(p, mensaje) {
  if (p.canal === 'Correo' && correoOK(p.correo)) {
    return { tipo: 'Correo', url: `mailto:${encodeURIComponent(p.correo).replace('%40', '@')}?subject=${encodeURIComponent('Página web de ' + p.negocio)}&body=${encodeURIComponent(mensaje)}` };
  }
  if (p.canal === 'Llamada') return { tipo: 'Llamada', url: `tel:+${p.telefono}` };
  return { tipo: 'WhatsApp', url: `https://wa.me/${p.telefono}?text=${encodeURIComponent(mensaje)}` };
}

// Cuántos hay de cada oportunidad en una lista, en el orden de siempre y sin los que están en cero.
export const contar = lista => OPORTUNIDADES.map(o => [o, lista.filter(p => oportunidadDe(p) === o).length]).filter(([, n]) => n);
