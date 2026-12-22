// Prospectos: tu recorrido, la tanda de hoy, los seguimientos de hoy y los que respondieron.
import { s, guardar } from '../datos.js';
import { hoyISO, fechaCorta, fechaCompleta, difDias } from '../util.js';
import * as P from '../logica/prospectos.js';
import * as O from '../logica/oportunidad.js';
import { aplicarTexto } from '../sync.js';
import { formCliente } from './clientes.js';
import { $, $$, esc, abrirHoja, cerrarHoja, aviso, abrirWhatsApp, iconoProspecto, ordinal, plural } from './comun.js';

const CHIP_ETAPA = { 'Respondió': 'amb', 'Interesado': '', 'Llamada agendada': '', 'Por pagar': 'amb', 'No por ahora': 'gray' };
const CHIP_OPORTUNIDAD = { [O.WEB_NUEVA]: '', [O.REDISENO]: 'amb', [O.WEB_SISTEMA]: 'azul', [O.SISTEMA]: 'azul' };
let filtro = '';   // oportunidad elegida en la tanda de hoy ('' = todas)
const VERBO = { WhatsApp: 'Escribir', Correo: 'Correo', Llamada: 'Llamar' };
const botonContacto = p => VERBO[O.enlaceContacto(p, '').tipo];

// Etiquetas de oportunidad y calificación (también para los de antes, deducidas).
function etiquetas(p) {
  const o = O.oportunidadDe(p), c = O.calificacionDe(p);
  return `${o ? `<span class="chip ${CHIP_OPORTUNIDAD[o]}">${esc(O.NOMBRE[o])}</span>` : ''}${c ? `<span class="chip gray" title="${esc(O.CALIFICACION[c])}">${esc(c)}</span>` : ''}`;
}

// La ficha comercial dentro de la hoja: por qué vale la pena escribirle y qué necesita.
function fichaHtml(p) {
  const ig = O.instagramDe(p), web = O.urlWeb(p.web), correo = O.correoOK(p.correo);
  const dato = (t, v) => (v ? `<div class="dato"><span>${t}</span><p>${esc(v)}</p></div>` : '');
  const enlaces = [web && `<a class="btn light chico" href="${esc(web)}" target="_blank" rel="noopener noreferrer">Ver su página</a>`,
    ig && `<a class="btn light chico" href="https://www.instagram.com/${esc(ig)}/" target="_blank" rel="noopener noreferrer">Instagram</a>`,
    correo && `<a class="btn light chico" href="mailto:${esc(correo)}">Correo</a>`].filter(Boolean).join('');
  const datos = [dato('Problema', p.problema), dato('Su página hoy', p.diagnostico), dato('Qué podría necesitar', p.servicio),
    dato('Sistemas por conversar', (p.sistemas || []).join(' · ')), dato('Contacto', p.contacto), dato('Dirección', p.direccion), dato('Fuente', p.fuente)].join('');
  return `<div class="etiquetas">${etiquetas(p)}${p.categoria ? `<span class="chip gray">${esc(p.categoria)}</span>` : ''}</div>
    ${enlaces ? `<div class="enlaces">${enlaces}</div>` : ''}${datos}
    ${p.nota ? (datos ? `<details class="reservas nota-ficha"><summary>Nota</summary><p>${esc(p.nota)}</p></details>` : dato('Nota', p.nota)) : ''}`;
}
const buscar = id => s.prospectos.find(p => p.id === id);

function cuandoPaso(f, hoy) {
  if (!f) return '';
  const d = difDias(f, hoy);
  return d === 0 ? 'hoy' : d === 1 ? 'mañana' : d > 0 ? fechaCorta(f) : `atrasado desde el ${fechaCorta(f)}`;
}

// Las tandas con fecha futura, plegadas por día: se pueden revisar antes de que toque escribirlas.
function programadasHtml(hoy) {
  const dias = P.programadas(s, hoy);
  if (!dias.length) return '';
  return `<div class="card glass">
      <div class="sec"><h3>Programadas</h3><span class="chip gray">${dias.reduce((n, d) => n + d.lista.length, 0)}</span></div>
      ${dias.map(d => `<details class="reservas plegable"><summary>${fechaCompleta(d.fecha)} · ${plural(d.lista.length, 'negocio', 'negocios')}</summary>${d.lista.map(p => `<div class="item" data-estado="${esc(p.id)}">
        <div class="ic">${iconoProspecto(p)}</div><div class="grow"><div class="name">${esc(p.negocio)}</div><div class="small">${esc([p.tanda, p.zona].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</details>`).join('')}
      <p class="note">Cada día salen solas en «Tanda de hoy»</p>
    </div>`;
}
const mensajesHtml = () => (s.meta.plantillas || []).map((m, i) => `<div class="card glass">
      <div class="sec"><h3>Mensaje: ${esc(m.nombre)}</h3><button type="button" class="btn light chico" data-copiar="${i}">Copiar</button></div>
      <details class="reservas plegable"><summary>Ver el texto</summary><p class="small guardado">${esc(m.texto)}</p></details>
    </div>`).join('');

let vista = null;
function repintarProspectos() {
  if (!vista?.classList.contains('on')) return;
  const y = scrollY;
  pintarProspectos(vista);
  vista.querySelectorAll('.card, h1, .sub').forEach(c => { c.style.animation = 'none'; });
  vista.querySelectorAll('[data-h]').forEach(i => { i.style.transition = 'none'; i.style.height = i.dataset.h + '%'; });
  window.scrollTo({ top: y });
}

export function pintarProspectos(el) {
  vista = el;
  const hoy = hoyISO(), r = P.recorrido(s, hoy);
  const tanda = P.tandaDeHoy(s, hoy), reservas = P.reservasDeHoy(s, hoy);
  const tipos = O.contar(tanda);
  if (filtro && !tipos.some(([o]) => o === filtro)) filtro = '';
  const verTanda = filtro ? tanda.filter(p => O.oportunidadDe(p) === filtro) : tanda;
  const segs = P.seguimientosDeHoy(s, hoy), resp = P.respondieron(s);
  const max = Math.max(1, ...r.semanas.map(x => x.total)), min = Math.min(...r.semanas.map(x => x.total));
  const alto = t => 18 + ((t - min) / Math.max(1, max - min)) * 82;

  el.innerHTML = `
    <h1>Prospectos</h1>
    <p class="sub">A quién escribirle hoy y cómo vas</p>

    <div class="card glass hero">
      <div class="lbl">Tu recorrido</div>
      <div class="big" data-n="${r.total}">${r.total}</div>
      <div class="small">personas escritas desde que empezaste</div>
      <div class="semanas" aria-label="Total por semana">${r.semanas.map(x => `<div><i data-h="${alto(x.total)}"></i><small>${fechaCorta(x.desde).split(' ')[0]}</small></div>`).join('')}</div>
      <div class="row" style="margin-top:12px">
        <div><div class="lbl">Esta semana</div><div class="amt" style="text-align:left">+${r.semana}</div></div>
        <div><div class="lbl">Hoy</div><div class="amt" style="text-align:left">${r.hoy.escritos} de ${r.hoy.total}</div></div>
        <div><div class="lbl">Clientes</div><div class="amt" style="text-align:left">${r.clientes}</div></div>
      </div>
      <div class="small" style="margin-top:10px">Cada vez que alguien no responde, se suma aquí solo.</div>
    </div>

    <button type="button" class="card glass ir-analitica" data-ir="analitica">
      <span class="grow"><span class="name">Analítica</span><span class="small">Qué nichos, mensajes y tandas responden</span></span>
      <span class="flecha" aria-hidden="true">›</span>
    </button>

    <div class="card glass">
      <div class="sec"><h3>Tanda de hoy</h3><span class="chip gray">${r.hoy.total ? `${r.hoy.escritos} de ${r.hoy.total} escritos` : 'Sin tanda'}</span></div>
      ${tipos.length > 1 ? `<div class="filtros" role="group" aria-label="Filtrar por oportunidad">${[['', tanda.length], ...tipos].map(([o, n]) =>
        `<button type="button" data-filtro="${esc(o)}" class="${o === filtro ? 'on' : ''}" aria-pressed="${o === filtro}">${esc(O.NOMBRE[o] || 'Todos')} ${n}</button>`).join('')}</div>` : ''}
      ${verTanda.map(p => `<div class="item" data-p="${esc(p.id)}">
        <div class="ic">${iconoProspecto(p)}</div>
        <div class="grow" data-estado="${esc(p.id)}"><div class="name">${esc(p.negocio)}</div><div class="small">${esc([p.categoria || p.nicho || p.linea, p.zona].filter(Boolean).join(' · '))}</div><div class="etiquetas">${etiquetas(p)}</div></div>
        <button class="btn wa" data-escribir="${esc(p.id)}">${botonContacto(p)}</button></div>`).join('')}
      ${!tanda.length ? `<p class="vacio">${r.hoy.total ? '¡Listo! Escribiste toda la tanda de hoy.' : 'Todavía no llega la tanda de hoy. La arma Claude en el chat y aparece aquí sola.'}</p>` : ''}
      ${reservas.length ? `<details class="reservas"><summary>Reservas (${reservas.length})</summary>${reservas.map(p => `<div class="item">
        <div class="ic">${iconoProspecto(p)}</div><div class="grow" data-estado="${esc(p.id)}"><div class="name">${esc(p.negocio)}</div><div class="small">${esc(p.linea)} · reserva</div></div>
        <button class="btn wa" data-escribir="${esc(p.id)}">${botonContacto(p)}</button></div>`).join('')}</details>` : ''}
      ${tanda.length ? '<p class="note">Al tocar Escribir se abre WhatsApp con el mensaje listo. Toca el nombre para ver por qué escribirle</p>' : ''}
    </div>

    ${programadasHtml(hoy)}

    <div class="card glass">
      <div class="sec"><h3>Seguimientos de hoy</h3><span class="chip ${segs.length ? 'red' : 'gray'}">${segs.length}</span></div>
      ${segs.length > 1 ? `<button class="btn light full chico" data-muertos-todos style="margin:-2px 0 6px">✖ Dar por muertos a los ${segs.length}</button>` : ''}
      ${segs.map(x => `<div class="item">
        <div class="ic">${iconoProspecto(x.p)}</div>
        <div class="grow" data-estado="${esc(x.p.id)}"><div class="name">${esc(x.p.negocio)}</div>
          <div class="small">${esc(x.p.tanda || 'Sin tanda')} · ${ordinal(x.numero)} seguimiento${x.atraso ? ` · <b style="color:#a8322e">atrasado ${plural(x.atraso, 'día', 'días')}</b>` : ''}</div></div>
        <button class="btn light chico" data-seguir="${esc(x.p.id)}">Seguimiento</button>
        <button class="btn-x" data-muerto="${esc(x.p.id)}" aria-label="Dar por muerto">✖</button></div>`).join('') || '<p class="vacio">Hoy no toca ningún seguimiento.</p>'}
      <p class="note">Vienen de tandas anteriores. Toca ✖ si ya no vale la pena: pasa al historial y suma a tu recorrido.</p>
    </div>

    <div class="card glass">
      <div class="sec"><h3>Te respondieron</h3><span class="chip ${resp.length ? '' : 'gray'}">${resp.length}</span></div>
      ${resp.map(p => `<div class="item" data-estado="${esc(p.id)}">
        <div class="ic">${iconoProspecto(p)}</div>
        <div class="grow"><div class="name">${esc(p.negocio)}</div>
          <div class="small">${esc(p.proximoPaso || 'Sin próximo paso')}${p.proximaFecha ? ` · <span ${p.proximaFecha < hoy ? 'style="color:#a8322e;font-weight:700"' : ''}>${cuandoPaso(p.proximaFecha, hoy)}</span>` : ''}</div></div>
        <span class="chip ${CHIP_ETAPA[p.etapa] ?? ''}">${esc(p.etapa)}</span>
        <button class="btn-x" data-muerto="${esc(p.id)}" aria-label="Dar por muerto">✖</button></div>`).join('') || '<p class="vacio">Cuando alguien te responda, tócalo en la tanda o en los seguimientos.</p>'}
    </div>
    ${mensajesHtml()}
    <p class="note"><button class="link" data-pegar>Pegar tanda</button></p>`;
}

// ---------- Acciones ----------
// WhatsApp igual que siempre; correo y llamada (hoteles sin celular) los abre el propio teléfono.
function contactar(p, mensaje) {
  const c = O.enlaceContacto(p, mensaje);
  if (c.tipo === 'WhatsApp') abrirWhatsApp(c.url); else location.href = c.url;
}

async function escribir(id) {
  const p = buscar(id), hoy = hoyISO();
  if (!p) return;
  contactar(p, p.mensaje || 'Hola, buenas. Me llamo Carlos.');
  P.marcarEscrito(s, p, hoy);
  if (P.tandaDeHoy(s, hoy).length === 0 && P.avanceDeHoy(s, hoy).total) aviso('¡Tanda de hoy completa! Se pintó tu día en Metas.');
  await guardar();
}

async function seguir(id) {
  const p = buscar(id), hoy = hoyISO();
  if (!p) return;
  const n = (p.seguimientos || []).length + 1;
  contactar(p, P.mensajeSeguimiento(p, n));
  P.marcarSeguimiento(p, hoy);
  await guardar();
}

// ✖: pasa al historial sin preguntar (suma al recorrido y no vuelve a aparecer).
async function darPorMuerto(id) {
  const p = buscar(id);
  if (!p) return;
  P.cambiarEtapa(s, p, 'No respondió', {}, hoyISO());
  aviso(`${p.negocio} pasó al historial`);
  await guardar();
}

function hojaMuertosTodos() {
  const hoy = hoyISO(), lista = P.seguimientosDeHoy(s, hoy).map(x => x.p);
  if (!lista.length) return;
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>Dar por muertos</h3><button class="link" data-cerrar>Cerrar</button></div>
    <p class="small">Los ${lista.length} seguimientos de hoy pasan al historial y no vuelven a aparecer. Suman a tu recorrido.</p>
    <button class="btn dark full" id="m-ok" style="margin-top:10px">Sí, darlos por muertos</button>`);
  $('#m-ok', cuerpo).addEventListener('click', async () => {
    lista.forEach(p => P.cambiarEtapa(s, p, 'No respondió', {}, hoy));
    cerrarHoja(true);
    aviso(`${plural(lista.length, 'prospecto pasó', 'prospectos pasaron')} al historial`);
    await guardar();
  });
}

function hojaEstado(id) {
  const p = buscar(id);
  if (!p) return;
  let elegido = P.RESPONDIERON.includes(p.etapa) ? p.etapa : '';
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${esc(p.negocio)}</h3><button class="link" data-cerrar>Cerrar</button></div>
    <div class="small" style="margin:-4px 0 10px">${esc([p.tanda, p.zona, p.escrito ? `escrito el ${fechaCorta(p.escrito)}` : 'sin escribir'].filter(Boolean).join(' · '))}.</div>
    ${fichaHtml(p)}
    <div class="lbl" style="margin:14px 0 8px">¿En qué quedó?</div>
    <div class="opts">${P.ETAPAS_HOJA.map(([e, t]) => `<button type="button" data-etapa="${e}" class="${e === elegido ? 'on' : ''}">${t}</button>`).join('')}</div>
    <label class="f">Próximo paso<input id="h-paso" value="${esc(p.proximoPaso || '')}" placeholder="Mandarle la demostración"></label>
    <label class="f">Fecha<input id="h-fecha" type="date" value="${esc(p.proximaFecha || '')}"></label>
    <button class="btn dark full" id="h-guardar" style="margin-top:6px">Guardar</button>
    ${p.telefono && O.enlaceContacto(p, '').tipo === 'WhatsApp' ? `<button class="btn light full" id="h-wa" style="margin-top:8px">Abrir WhatsApp</button>` : ''}`);
  cuerpo.addEventListener('click', async e => {
    const b = e.target.closest('[data-etapa]');
    if (b) { elegido = b.dataset.etapa; $$('[data-etapa]', cuerpo).forEach(x => x.classList.toggle('on', x === b)); return; }
    if (e.target.closest('#h-wa')) { abrirWhatsApp(`https://wa.me/${p.telefono}`); return; }
    if (!e.target.closest('#h-guardar')) return;
    const paso = $('#h-paso', cuerpo).value.trim(), fecha = $('#h-fecha', cuerpo).value, hoy = hoyISO();
    if (!elegido) {
      if (P.RESPONDIERON.includes(p.etapa)) { p.proximoPaso = paso; p.proximaFecha = fecha; cerrarHoja(true); await guardar(); }
      else aviso('Elige en qué quedó');
      return;
    }
    cerrarHoja(true);
    if (elegido === 'Cliente') {
      formCliente(null, { datos: { negocio: p.negocio, telefono: p.telefono, contacto: p.contacto || '', zona: p.zona, linea: p.linea, servicio: P.SERVICIO_DE_LINEA[p.linea] || 'Página web' },
        alGuardar: () => P.cambiarEtapa(s, p, 'Cliente', {}, hoy) });
      return;
    }
    const salio = P.cambiarEtapa(s, p, elegido, { paso, fecha }, hoy);
    aviso(salio ? `${p.negocio} pasó al historial` : `${p.negocio}: ${elegido}`);
    await guardar();
  });
}

function hojaPegar() {
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>Pegar tanda</h3><button class="link" data-cerrar>Cerrar</button></div>
    <p class="small">Solo por si un día la tanda no llega sola. Pega aquí el texto que te pase Claude.</p>
    <label class="f"><textarea id="t-pegar" placeholder='{"tipo":"tanda", ...}'></textarea></label>
    <button class="btn dark full" id="t-ok">Agregar tanda</button>`);
  $('#t-ok', cuerpo).addEventListener('click', async () => {
    const txt = $('#t-pegar', cuerpo).value.trim();
    try {
      const msg = aplicarTexto('tandas', txt);
      cerrarHoja(true);
      aviso(msg || 'Esa tanda ya estaba');
      await guardar();
    } catch (e) { aviso(e instanceof SyntaxError ? 'El texto no está completo. Cópialo de nuevo.' : e.message); }
  });
}

document.addEventListener('click', e => {
  const t = e.target;
  const fi = t.closest('[data-filtro]'); if (fi) { filtro = fi.dataset.filtro; repintarProspectos(); return; }
  const w = t.closest('[data-escribir]'); if (w) { escribir(w.dataset.escribir); return; }
  const sg = t.closest('[data-seguir]'); if (sg) { seguir(sg.dataset.seguir); return; }
  const mu = t.closest('[data-muerto]'); if (mu) { darPorMuerto(mu.dataset.muerto); return; }
  if (t.closest('[data-muertos-todos]')) { hojaMuertosTodos(); return; }
  if (t.closest('[data-pegar]')) { hojaPegar(); return; }
  const co = t.closest('[data-copiar]');
  if (co) {
    const texto = s.meta.plantillas?.[+co.dataset.copiar]?.texto || '';
    navigator.clipboard.writeText(texto).then(() => aviso('Mensaje copiado'), () => aviso('No pude copiar. Abra «Ver el texto» y cópielo'));
    return;
  }
  const est = t.closest('[data-estado]'); if (est) hojaEstado(est.dataset.estado);
});
