// Analítica: qué nichos, mensajes y tandas responden. Solo lee: no cambia ningún dato del teléfono ni del repo.
import { s } from '../datos.js';
import { hoyISO, fechaCorta, difDias } from '../util.js';
import * as A from '../logica/analitica.js';
import { leerParaAnalitica, conectado } from '../sync.js';
import { esc, abrirHoja, iconoProspecto } from './comun.js';

const ui = { periodo: 't20', agrupar: 'nicho', lugar: 'estado', orden: {}, todas: new Set() };
const OPC_AGRUPAR = { nicho: 'Nicho', familia: 'Familia' }, OPC_LUGAR = { estado: 'Estado', ciudad: 'Ciudad' };
let fuentes = null, leidoEn = 0, cargando = null, avance = '', memo = null, vista = null;
const listas = new Map();
const num = n => n.toLocaleString('es-VE');

// ---------- Datos ----------
function firma() {
  const vivos = s.prospectos.filter(p => p.escrito || p.respondio).map(p => p.etapa[0]).join('');
  return `${s.historial.length}|${s.clientes.length}|${vivos}|${fuentes?.archivos || 0}|${leidoEn}`;
}
function calcular() {
  const f = firma();
  if (memo?.firma !== f) memo = { firma: f, ...A.construirEnvios(s, fuentes || {}) };
  return memo;
}

function cargar() {
  if (cargando || (fuentes && Date.now() - leidoEn < 5 * 60000)) return cargando;
  cargando = leerParaAnalitica({ alAvanzar: (h, t) => { avance = `Leyendo tus tandas del repo privado: ${h} de ${t}`; repintar(); } })
    .then(r => { fuentes = r; leidoEn = Date.now(); })
    .catch(e => { fuentes ||= { tandas: [], cambios: [], v3: null, error: e.message, archivos: 0 }; })
    .finally(() => { cargando = null; avance = ''; repintar(); });
  return cargando;
}
function repintar() {
  if (!vista?.classList.contains('on')) return;
  const y = scrollY;
  pintarAnalitica(vista, { cargar: false });
  vista.querySelectorAll('.card, h1, .sub, .seg').forEach(c => { c.style.animation = 'none'; });
  window.scrollTo({ top: y });
}

// ---------- Piezas ----------
// Cada cifra es un botón que abre la lista de prospectos que la forman.
function cifra(n, titulo, lista, clase = '') {
  const id = 'L' + listas.size;
  listas.set(id, { titulo, lista });
  return `<button type="button" class="cifra ${clase}" data-lista="${id}" aria-label="${esc(`${titulo}: ver ${n}`)}">${num(n)}</button>`;
}
const seg = (clave, opciones, actual) => `<div class="seg" role="group">${Object.entries(opciones).map(([k, t]) =>
  `<button type="button" data-${clave}="${k}" class="${k === actual ? 'on' : ''}" aria-pressed="${k === actual}">${t}</button>`).join('')}</div>`;

// Enviados, respondieron y con interés de una fila (cifra() escapa el título).
const tresCifras = f => [['env', 'enviados'], ['resp', 'respondieron'], ['int', 'con interés']].map(([k, q]) => cifra(f[k].length, f.nombre + ': ' + q, f[k])).join('');

// Tabla ordenable: nombre, enviados, respondieron, con interés y % de respuesta.
function tabla(id, filas, { titulo = 'Grupo', limite = 8, minimo = A.MINIMO } = {}) {
  if (!filas.length) return '<p class="vacio">Sin enviados en este período.</p>';
  const o = ui.orden[id] || { col: 'env', dir: -1 };
  const orden = A.ordenar(filas, o.col, o.dir);
  const ver = ui.todas.has(id) ? orden : orden.slice(0, limite);
  const maxTasa = Math.max(1, ...filas.filter(f => f.env.length >= minimo).map(f => f.tasa));
  const cab = (col, txt) => `<button type="button" data-orden="${id}:${col}" class="${o.col === col ? 'on' : ''}">${txt}${o.col === col ? (o.dir < 0 ? ' ▾' : ' ▴') : ''}</button>`;
  return `<div class="tabla" role="table">
    <div class="t-cab" role="row">${cab('grupo', titulo)}${cab('env', 'Env.')}${cab('resp', 'Resp.')}${cab('int', 'Int.')}${cab('tasa', '%')}</div>
    ${ver.map(f => {
      const pocos = f.env.length < minimo;
      return `<div class="t-fila${pocos ? ' pocos' : ''}" role="row">
        <span class="t-nom">${esc(f.nombre)}<i style="width:${pocos ? 0 : Math.max(f.tasa ? 3 : 0, (f.tasa / maxTasa) * 100)}%"></i></span>
        ${tresCifras(f)}
        <span class="t-pct">${A.pctTxt(f.tasa)}</span></div>`;
    }).join('')}
  </div>
  ${orden.length > limite ? `<button type="button" class="link mas" data-mas="${id}">${ui.todas.has(id) ? 'Ver menos' : `Ver los ${orden.length}`}</button>` : ''}`;
}

// Barras por día (o semana) con el % que respondió y la recta de tendencia.
function grafica(d) {
  if (d.barras.length < 2) return '<p class="vacio">Hacen falta al menos dos días con envíos para la gráfica.</p>';
  const W = 326, H = 120, n = d.barras.length, paso = W / n, ancho = Math.max(3, Math.min(22, paso - 3));
  const t = d.tendencia;
  const tope = Math.max(5, ...d.barras.map(b => b.tasa), t ? Math.max(t.desde, t.hasta) : 0);
  const y = v => H - (Math.max(0, Math.min(tope, v)) / tope) * (H - 8);
  const cada = Math.ceil(n / 6);
  const barras = d.barras.map((b, i) => {
    const x = i * paso + (paso - ancho) / 2, alto = b.tasa ? Math.max(3, H - y(b.tasa)) : 2;
    const etiqueta = `${d.semanal ? 'Semana del ' : ''}${fechaCorta(b.fecha)}: ${b.resp.length} de ${b.env.length} respondieron`;
    const id = 'L' + listas.size; listas.set(id, { titulo: etiqueta, lista: b.env });
    return `<rect data-lista="${id}" x="${x.toFixed(1)}" y="${(H - alto).toFixed(1)}" width="${ancho.toFixed(1)}" height="${alto.toFixed(1)}" rx="3" class="${b.tasa ? 'b-si' : 'b-no'}"><title>${esc(etiqueta)}</title></rect>`;
  }).join('');
  const linea = t ? `<line x1="${paso / 2}" y1="${y(t.desde).toFixed(1)}" x2="${W - paso / 2}" y2="${y(t.hasta).toFixed(1)}" class="tend"/>` : '';
  const fechas = d.barras.map((b, i) => (i % cada === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= cada / 2)
    ? `<text x="${(i * paso + paso / 2).toFixed(1)}" y="${H + 14}" text-anchor="middle">${fechaCorta(b.fecha)}</text>` : '').join('');
  return `<svg class="grafica" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Porcentaje que respondió por ${d.semanal ? 'semana' : 'día'}">
    <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="eje"/><text x="0" y="9" class="tope">${A.pctTxt(tope)}</text>
    ${barras}${linea}${fechas}</svg>`;
}

function textoTendencia(t) {
  if (!t) return 'Pocos días todavía para ver una tendencia.';
  const dif = t.hasta - t.desde;
  if (Math.abs(dif) < 1) return 'Tendencia: estable.';
  return `Tendencia: ${dif > 0 ? 'sube' : 'baja'}, de ${A.pctTxt(Math.max(0, t.desde))} a ${A.pctTxt(Math.max(0, t.hasta))} de respuesta.`;
}

// ---------- Pantalla ----------
export function pintarAnalitica(el, { cargar: debeCargar = true } = {}) {
  vista = el;
  if (debeCargar) cargar();
  listas.clear();
  const hoy = hoyISO(), sinFuentes = !fuentes;
  const head = `
    <button type="button" class="link volver" data-ir="prospectos">‹ Prospectos</button>
    <h1>Analítica</h1>
    <p class="sub">Qué nichos, mensajes y tandas responden. Solo lee tus datos, no cambia nada.</p>`;

  // Primera vez: hasta que lleguen las tandas, los números del historial no tienen nicho ni zona.
  if (sinFuentes && conectado()) {
    el.innerHTML = `${head}<div class="card glass"><p class="vacio">${esc(avance || 'Leyendo tus tandas del repo privado…')}</p>
      <p class="note">La primera vez tarda un poco; después se guardan en el teléfono.</p></div>`;
    return;
  }
  const r = calcular();
  const envios = A.filtrar(r.envios, ui.periodo, hoy);
  const nPer = A.PERIODOS[ui.periodo];
  const pasos = A.embudo(envios);
  const nichos = A.porNicho(envios);
  const filasNicho = ui.agrupar === 'familia' ? A.agrupar(envios.filter(x => x.nicho), 'familia') : nichos;
  const qh = A.queHacer(nichos);
  const ultima = A.ultimaRespuesta(r.envios);
  const recientes = A.recientes(envios, hoy);
  const dias = A.porDia(envios);
  const tandas = A.porTanda(envios);
  const sinDatos = envios.filter(x => x.origen === 'sin datos');
  const sinNicho = envios.filter(x => !x.nicho);
  const fuera = A.filtrar(r.noEnviados, ui.periodo, hoy);
  const tablaNicho = tabla('agrupar-' + ui.agrupar, filasNicho, { titulo: OPC_AGRUPAR[ui.agrupar], limite: 10 });
  const tablaLugar = tabla('lugar-' + ui.lugar, A.agrupar(envios, ui.lugar), { titulo: OPC_LUGAR[ui.lugar], limite: 8 });

  const soloTelefono = 'El historial solo guarda teléfono y fecha, así que nicho, zona y mensaje salen solo de los prospectos vivos.';
  const estadoDatos = fuentes?.archivos
    ? `Con ${fuentes.tandas.length} tandas y ${fuentes.cambios.length} archivos de cambios del repo privado${!fuentes.error ? '.' : conectado() ? ', los guardados en el teléfono (sin internet).' : ', los guardados en el teléfono. Conecta con Claude en Ajustes para traer lo nuevo.'}`
    : conectado() && fuentes?.error ? `<b style="color:#a8322e">${esc(fuentes.error)}</b> ${soloTelefono}`
    : `Sin conexión con Claude. ${soloTelefono} Conecta en Ajustes para ver todo.`;

  el.innerHTML = `${head}
    ${seg('periodo', A.PERIODOS, ui.periodo)}
    <p class="estado-datos">${estadoDatos}${cargando ? ' Actualizando…' : ''}</p>

    <div class="card glass">
      <div class="sec"><h3>Embudo</h3><span class="chip gray">${esc(nPer)}</span></div>
      ${envios.length ? pasos.map((p, i) => `<div class="paso">
        <div class="paso-fila"><span>${esc(p.nombre)}</span>${cifra(p.n, p.nombre, p.lista, 'grande')}</div>
        <div class="bar"><b data-w="${p.n ? Math.max(1.5, p.pctTotal) : 0}" style="width:${p.n ? Math.max(1.5, p.pctTotal) : 0}%"></b></div>
        <div class="small">${i ? `${A.pctTxt(p.pctTotal)} de los enviados · ${A.pctTxt(p.pctAnterior)} del paso anterior` : `${num(recientes.length)} de los últimos ${A.DIAS_ESPERA} días todavía pueden responder`}</div></div>`).join('')
        : '<p class="vacio">Sin enviados en este período.</p>'}
      <p class="note">Vista previa: sale de las notas del chat (la app no la guarda aparte) y cuenta a los clientes.</p>
    </div>

    <div class="card glass">
      <div class="sec"><h3>Qué hacer hoy</h3><span class="chip gray">nichos con ${A.MINIMO} o más</span></div>
      <ol class="frases">${qh.frases.map(f => `<li>${f.grupo ? `<button type="button" class="frase" data-lista="${(() => { const id = 'L' + listas.size; listas.set(id, { titulo: f.grupo.nombre, lista: f.grupo.env }); return id; })()}">${esc(f.texto)}</button>` : esc(f.texto)}</li>`).join('')}</ol>
      ${ultima && difDias(hoy, ultima) > 7 ? `<p class="aviso-datos">Ojo: la última respuesta anotada es del ${fechaCorta(ultima)}. Si alguien respondió después y no lo marcaste en la app ni se lo contaste a Claude, aquí no aparece.</p>` : ''}
      ${qh.pocos.length ? `<p class="note">Con menos de ${A.MINIMO} enviados: ${cifra(qh.pocos.length, 'Nichos con pocos datos', qh.pocos.flatMap(f => f.env))} nichos (${num(qh.pocos.reduce((a, f) => a + f.env.length, 0))} enviados). Pocos datos todavía.</p>` : ''}
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por nicho</h3>${seg('agrupar', OPC_AGRUPAR, ui.agrupar)}</div>
      ${tablaNicho}
      <p class="note">Toque un título para ordenar. En gris: menos de ${A.MINIMO} enviados, pocos datos todavía.${sinNicho.length ? ` Sin nicho: ${cifra(sinNicho.length, 'Enviados sin nicho', sinNicho)}.` : ''}</p>
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por oportunidad</h3></div>
      ${tabla('oportunidad', A.agrupar(envios, 'oportunidad'), { titulo: 'Oportunidad', limite: 6 })}
      <div class="lbl" style="margin-top:14px">Según la calificación que le pusimos</div>
      ${tabla('calificacion', A.agrupar(envios, 'calificacion'), { titulo: 'Calificación', limite: 5 })}
      <p class="note">Los de antes del 22 dic no traían este dato: la oportunidad se deduce de su línea (Páginas, Sistemas, Afuera o «mejora»).</p>
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por línea</h3></div>
      ${tabla('linea', A.agrupar(envios, x => x.linea || (x.origen === 'sin datos' ? 'Sin datos' : 'Sin línea')), { titulo: 'Línea', limite: 6 })}
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por zona</h3>${seg('lugar', OPC_LUGAR, ui.lugar)}</div>
      ${tablaLugar}
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por tanda y por día</h3></div>
      <div class="lbl">% que respondió por ${dias.semanal ? 'semana' : 'día'} de envío</div>
      ${grafica(dias)}
      <p class="small">${textoTendencia(dias.tendencia)} La línea punteada es la tendencia; toque una barra para ver quiénes son.</p>
      <div class="lbl" style="margin-top:14px">Tandas, de la más nueva a la más vieja</div>
      ${tablaTandas(tandas)}
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por texto del mensaje</h3></div>
      <div class="lbl">Portafolio</div>
      ${tabla('portafolio', A.agrupar(envios, 'portafolio'), { titulo: 'Versión', limite: 5 })}
      <div class="lbl" style="margin-top:14px">Trabajo que se muestra en el mensaje</div>
      ${tabla('ejemplo', A.agrupar(envios, 'ejemplo'), { titulo: 'Enlace', limite: 6 })}
      <p class="note">La app no guarda la versión del mensaje: se detecta en el texto enviado. Portafolio es el enlace carlosmendozaagentes.netlify.app; desde el 16 dic va en el primer mensaje. «Aparte» sale de la nota que pedía mandarlo en un 2.º mensaje.</p>
    </div>

    <div class="card glass">
      <div class="sec"><h3>Por fuente</h3></div>
      ${tabla('fuente', A.agrupar(envios, 'fuente'), { titulo: 'Fuente', limite: 4 })}
      <p class="note">Sale de la nota de cada prospecto: ficha de Google o perfil de Instagram. «Sin dato»: la nota no lo dice.</p>
    </div>

    <details class="card glass origen">
      <summary>De dónde salen los números</summary>
      <p class="small">Enviados: tu historial y los vivos marcados como escritos (${cifra(envios.length, 'Enviados', envios)} en este período). Nicho, zona y mensaje: la tanda de cada uno en el repo privado o, si es de antes de la tanda 20, el archivo viejo.</p>
      <p class="small">Respuestas: lo que marcas en la app mientras el prospecto sigue vivo y lo que le cuentas a Claude. Al cerrar un prospecto, el teléfono solo guarda el número y la fecha.</p>
      ${fuera.length ? `<p class="small">Fuera de la cuenta: ${cifra(fuera.length, 'Marcados como enviados que no se enviaron', fuera)} que la app marcó como enviados pero, según las notas, nunca se les escribió.</p>` : ''}
      ${sinDatos.length ? `<p class="small">Sin datos: ${cifra(sinDatos.length, 'Enviados sin datos', sinDatos)} enviados de los que solo queda el teléfono y la fecha.</p>` : ''}
      ${r.clientesFuera.length ? `<p class="small">Clientes que no aparecen entre los enviados: ${esc(r.clientesFuera.map(c => c.negocio).join(', '))}.</p>` : ''}
    </details>`;
}

function tablaTandas(filas) {
  if (!filas.length) return '<p class="vacio">Sin tandas en este período.</p>';
  const ver = ui.todas.has('tandas') ? filas : filas.slice(0, 8);
  return `<div class="tabla" role="table">
    <div class="t-cab"><span>Tanda</span><span>Env.</span><span>Resp.</span><span>Int.</span><span>%</span></div>
    ${ver.map(f => `<div class="t-fila${f.env.length < A.MINIMO ? ' pocos' : ''}"><span class="t-nom">${esc(f.nombre)}<small>${fechaCorta(f.fecha)}</small></span>
      ${tresCifras(f)}
      <span class="t-pct">${A.pctTxt(f.tasa)}</span></div>`).join('')}
  </div>
  ${filas.length > 8 ? `<button type="button" class="link mas" data-mas="tandas">${ui.todas.has('tandas') ? 'Ver menos' : `Ver las ${filas.length}`}</button>` : ''}`;
}

// ---------- Lista de prospectos de una cifra ----------
const ORDEN_LISTA = ['Cliente', 'Por pagar', 'Llamada agendada', 'Interesado', 'Respondió', 'No por ahora', 'Se enfrió', 'Dijo que no', 'Esperando respuesta', 'Sin respuesta'];
const CHIP = { 'Cliente': '', 'Por pagar': 'amb', 'Llamada agendada': '', 'Interesado': '', 'Respondió': 'amb', 'No por ahora': 'gray', 'Se enfrió': 'gray', 'Dijo que no': 'red', 'Esperando respuesta': 'gray', 'Sin respuesta': 'gray' };
const telTxt = t => (t ? '+' + t.replace(/^(\d{2})(\d{3})(\d{3})(\d+)$/, '$1 $2 $3 $4') : '');

function hojaLista(id) {
  const d = listas.get(id);
  if (!d) return;
  const lista = [...d.lista].sort((a, b) => ORDEN_LISTA.indexOf(a.etapaFinal) - ORDEN_LISTA.indexOf(b.etapaFinal) || (b.enviado || '').localeCompare(a.enviado || ''));
  let mostrados = 0;
  const fila = x => `<div class="item">
    <div class="ic">${iconoProspecto(x)}</div>
    <div class="grow"><div class="name">${esc(x.negocio || telTxt(x.telefono) || 'Sin nombre')}</div>
      <div class="small">${esc([x.nicho, x.ciudad && x.ciudad !== 'Sin datos' ? x.ciudad : '', x.enviado ? `enviado el ${fechaCorta(x.enviado)}` : '', x.tanda].filter(Boolean).join(' · ') || 'Solo queda el teléfono y la fecha')}</div></div>
    <span class="chip ${CHIP[x.etapaFinal] ?? 'gray'}">${esc(x.etapaFinal)}</span></div>`;
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${esc(d.titulo)}</h3><button class="link" data-cerrar>Cerrar</button></div>
    <p class="small" style="margin:-4px 0 6px">${lista.length === 1 ? '1 prospecto' : `${num(lista.length)} prospectos`}${lista.some(x => x.resp) ? ' · los que respondieron van primero' : ''}</p>
    <div class="l-items"></div>
    <button class="btn light full" type="button" data-mas-lista hidden style="margin-top:10px">Ver más</button>
    ${lista.length ? '' : '<p class="vacio">Nadie en esta cifra.</p>'}`);
  const caja = cuerpo.querySelector('.l-items'), mas = cuerpo.querySelector('[data-mas-lista]');
  const mostrar = () => {
    const tanda = lista.slice(mostrados, mostrados + 100);
    caja.insertAdjacentHTML('beforeend', tanda.map(fila).join(''));
    mostrados += tanda.length;
    mas.hidden = mostrados >= lista.length;
    mas.textContent = `Ver ${Math.min(100, lista.length - mostrados)} más`;
  };
  mas.addEventListener('click', mostrar);
  mostrar();
}

// ---------- Toques ----------
document.addEventListener('click', e => {
  const t = e.target;
  if (!t.closest?.('#v-analitica')) return;
  const l = t.closest('[data-lista]'); if (l) { hojaLista(l.dataset.lista); return; }
  const p = t.closest('[data-periodo]'); if (p) { ui.periodo = p.dataset.periodo; repintar(); return; }
  const n = t.closest('[data-agrupar]'); if (n) { ui.agrupar = n.dataset.agrupar; repintar(); return; }
  const z = t.closest('[data-lugar]'); if (z) { ui.lugar = z.dataset.lugar; repintar(); return; }
  const o = t.closest('[data-orden]');
  if (o) {
    const [id, col] = o.dataset.orden.split(':'), act = ui.orden[id] || { col: 'env', dir: -1 };
    ui.orden[id] = { col, dir: act.col === col ? -act.dir : col === 'grupo' ? 1 : -1 };
    repintar(); return;
  }
  const m = t.closest('[data-mas]');
  if (m) { const id = m.dataset.mas; ui.todas.has(id) ? ui.todas.delete(id) : ui.todas.add(id); repintar(); }
});
