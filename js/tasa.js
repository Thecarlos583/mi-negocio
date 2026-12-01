// Tasa BCV del día (ve.dolarapi.com, pública, sin clave ni VPN). Sin internet se usa la última guardada.
// Nunca bloquea: si falla, devuelve la que había. También se puede escribir a mano.
import { s, guardar } from './datos.js';
import { hoyISO } from './util.js';

const FUENTE = 'https://ve.dolarapi.com/v1/dolares/oficial';

// forzar: buscarla aunque ya se haya actualizado hoy (botón «Actualizar tasa»). Devuelve { ok, tasa }.
export async function actualizarTasa({ forzar = false } = {}) {
  if (!forzar && s.meta.tasa?.fecha === hoyISO()) return { ok: true, tasa: s.meta.tasa };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(FUENTE, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    const usd = Number(j.promedio ?? j.venta ?? j.precio);
    if (!(usd > 0)) throw new Error('sin tasa');
    s.meta.tasa = { fecha: hoyISO(), usd: Math.round(usd * 10000) / 10000, fuente: 'BCV' };
    await guardar({ avisar: false });
    return { ok: true, tasa: s.meta.tasa };
  } catch { return { ok: false, tasa: s.meta.tasa || null }; }
  finally { clearTimeout(t); }
}

export async function fijarTasaManual(usd) {
  if (!(usd > 0)) return null;
  s.meta.tasa = { fecha: hoyISO(), usd: Math.round(usd * 10000) / 10000, fuente: 'a mano' };
  await guardar({ avisar: false });
  return s.meta.tasa;
}

export const tasa = () => s.meta.tasa || null;
