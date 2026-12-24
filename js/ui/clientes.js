// Clientes y cobros: lista, ficha con sus servicios, cobrar por WhatsApp, anotar pagos, agregar, editar y quitar.
import { s, guardar } from '../datos.js';
import { hoyISO, fechaCorta, montoOK } from '../util.js';
import { normalizarTelefono } from '../telefono.js';
import * as C from '../logica/cobros.js';
import { nuevoCliente, nuevoPago, cambiarEstadoServicio, publicarServicio } from '../logica/cambios.js';
import { linkWhatsApp, dondeEsta, cambiarEtapa } from '../logica/prospectos.js';
import { tasa } from '../tasa.js';
import { leerMonto } from '../monto.js';
import { $, esc, abrirHoja, cerrarHoja, aviso, abrirWhatsApp, iconoCliente } from './comun.js';

const CHIP_ESTADO = { 'Activo': '', 'En proceso': 'amb', 'Propuesto': 'gray', 'Pausado': 'gray' };
const buscar = id => s.clientes.find(x => x.id === id);
function quitarPago(c, id) {
  const sv = C.serviciosDe(c).find(v => v.id === c.pagos.find(p => p.id === id)?.servicio);
  if (sv) C.descontarDeBase(sv, C.pagosServicio(c, sv), [id]);
  c.pagos = c.pagos.filter(p => p.id !== id);
}

// Una fila de «Próximos cobros» (también se usa en Inicio).
export function filaCobro(x, hoy) {
  const q = x.fecha ? C.cuando(x.fecha, hoy) : null;
  const toca = !x.fecha || x.fecha <= hoy;
  return `<div class="item">
    <div class="ic">${iconoCliente(x.c)}</div>
    <div class="grow"><div class="name">${esc(x.c.negocio)}</div><div class="small">${esc(`${x.concepto} · ${x.detalle}`)}</div></div>
    <div style="text-align:right"><div class="amt">${C.usdTxt(C.montoCobro(x, hoy))}</div>
      ${toca ? `<button class="btn wa" data-cobrar="${esc(x.c.id)}" data-sv="${esc(x.sv.id)}" data-tipo="${esc(x.tipo)}">Cobrar</button>${q && q.clase === 'red' ? `<div class="chip red" style="margin-top:4px">${q.texto}</div>` : ''}`
        : `<span class="chip ${q.clase}">${fechaCorta(x.fecha)} · ${q.texto}</span>`}</div>
  </div>`;
}

// El cobro que toca: el del servicio y tipo pedidos; si no, mensualidad vencida, luego instalación, luego la próxima.
function cobroDe(c, { tipo, sv } = {}, hoy) {
  const l = C.proximosCobros([c], hoy).filter(x => !sv || x.sv.id === sv);
  return (tipo && l.find(x => x.tipo === tipo)) || l.find(x => x.tipo === 'mensualidad' && x.fecha <= hoy) || l.find(x => x.tipo === 'instalacion') || l[0];
}

export function cobrar(id, op = {}) {
  const c = buscar(id), hoy = hoyISO();
  if (!c) return;
  if (!c.telefono) { aviso('Falta el WhatsApp del cliente. Agrégalo con Editar.'); return; }
  const x = cobroDe(c, op, hoy);
  if (!x) { aviso('Este cliente no tiene nada por cobrar.'); return; }
  abrirWhatsApp(linkWhatsApp(c.telefono, C.mensajeCobro(x, tasa(), hoy)));
}

export function pintarClientes(el) {
  const hoy = hoyISO(), activos = s.clientes.filter(C.estaActivo);
  const deben = C.porCobrar(s.clientes, hoy), fijo = C.ingresoFijo(s.clientes), activar = C.porActivar(s.clientes);
  el.innerHTML = `
    <h1>Clientes</h1>
    <p class="sub">Quién te paga, cuánto y cuándo toca</p>
    <button class="btn dark full" style="margin-bottom:12px" data-nuevo-cliente>Agregar cliente</button>
    <div class="card glass"><div class="row">
      <div><div class="lbl">Activos</div><div class="big" data-n="${activos.length}">${activos.length}</div></div>
      <div><div class="lbl">Fijo al mes</div><div class="big" data-n="${fijo}" data-fmt="usd">${C.usdTxt(fijo)}</div></div>
      <div><div class="lbl">Deben</div><div class="big" ${deben ? 'style="color:#a8322e"' : ''} data-n="${deben}" data-fmt="usd">${C.usdTxt(deben)}</div></div>
    </div>${activar ? `<p class="small" style="margin-top:8px">Por activar: ${C.usdTxt(activar)} al mes en servicios propuestos o en proceso</p>` : ''}</div>
    ${activos.length ? activos.map(c => tarjeta(c, hoy)).join('') : '<div class="card glass"><p class="vacio">Todavía no tienes clientes. El primero está cerca.</p></div>'}`;
}

function tarjeta(c, hoy) {
  const chip = C.chipCliente(c, hoy), l = C.vistas(c);
  const hayCobro = C.proximosCobros([c], hoy).length > 0;
  return `<div class="card glass" data-cliente="${esc(c.id)}">
    <div style="display:flex;justify-content:space-between;align-items:start;gap:8px">
      <div style="min-width:0"><div class="tag">${l.length > 1 ? `${l.length} servicios` : esc(l[0]?.servicio || 'Sin servicios')}</div><div class="name" style="font-size:16px">${esc(c.negocio)}</div>
        <div class="small">${esc([c.contacto, c.zona].filter(Boolean).join(' · '))}</div></div>
      <span class="chip ${chip.clase}">${chip.texto}</span>
    </div>
    <div class="row" style="margin-top:12px">
      <div><div class="lbl">Pagado</div><div class="amt" style="text-align:left">${C.usdTxt(C.pagadoCliente(c))}</div></div>
      <div><div class="lbl">Debe</div><div class="amt" style="text-align:left">${C.usdTxt(C.debeCliente(c, hoy))}</div></div>
      <div><div class="lbl">Mensual</div><div class="amt" style="text-align:left">${C.usdTxt(C.mensualCliente(c))}</div></div>
    </div>
    <div class="servs">${l.map(x => lineaServicio(x, hoy)).join('')}</div>
    <div class="row" style="margin-top:12px;gap:8px">
      ${hayCobro ? `<button class="btn wa" style="padding:11px" data-cobrar="${esc(c.id)}">Cobrar por WhatsApp</button>` : ''}
      <button class="btn light" data-pago="${esc(c.id)}">Anotar pago</button>
    </div>
  </div>`;
}

// Una línea por servicio en la tarjeta: nombre, estado y lo que suma al mes.
function lineaServicio(x, hoy) {
  const prox = C.proximaMensualidad(x);
  const extra = x.estado === 'Activo' ? (prox ? `próximo cobro ${fechaCorta(prox)}` : x.mensual > 0 ? (C.esPagina(x) ? 'sin publicar' : 'sin entregar') : '')
    : C.POR_ACTIVAR.includes(x.estado) && x.mensual > 0 ? 'por activar' : '';
  return `<div class="serv-linea"><span class="grow">${esc(x.servicio)}</span><span class="small">${x.mensual > 0 ? C.usdTxt(x.mensual) + '/mes' : ''}${extra ? ' · ' + extra : ''}</span>
    <span class="chip ${CHIP_ESTADO[x.estado] ?? 'gray'}">${esc(x.estado)}</span></div>`;
}

// ---------- Ficha del cliente ----------
export function ficha(id) {
  const c = buscar(id), hoy = hoyISO();
  if (!c) return;
  const l = C.vistas(c), activar = C.porActivarCliente(c);
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${esc(c.negocio)}</h3><button class="link" data-cerrar>Cerrar</button></div>
    <p class="small">${esc([c.contacto, c.telefono ? '+' + c.telefono : 'sin teléfono', c.zona].filter(Boolean).join(' · '))}</p>
    <div class="row resumen">
      <div><div class="lbl">Pagado</div><div class="amt">${C.usdTxt(C.pagadoCliente(c))}</div></div>
      <div><div class="lbl">Debe</div><div class="amt" ${C.debeCliente(c, hoy) ? 'style="color:#a8322e"' : ''}>${C.usdTxt(C.debeCliente(c, hoy))}</div></div>
      <div><div class="lbl">Mensual</div><div class="amt">${C.usdTxt(C.mensualCliente(c))}</div></div>
    </div>
    ${activar ? `<p class="small">Por activar: ${C.usdTxt(activar)} al mes</p>` : ''}
    <div class="sec" style="margin-top:18px"><h3>Servicios</h3><button class="link" data-servicio-nuevo>Agregar servicio</button></div>
    ${l.length ? l.map(x => bloqueServicio(c, x, hoy)).join('') : '<p class="vacio">Sin servicios todavía.</p>'}
    ${listaPagos(c)}
    <div class="row" style="margin-top:18px;gap:8px"><button class="btn dark" data-editar-cliente>Editar</button><button class="btn light" data-quitar>Quitar</button></div>
    <div id="f-quitar"></div>`);
  cuerpo.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-servicio-nuevo]')) return formServicio(c);
    const ed = t.closest('[data-editar-servicio]'); if (ed) return formServicio(c, C.serviciosDe(c).find(v => v.id === ed.dataset.editarServicio));
    const pg = t.closest('[data-pago-sv]'); if (pg) return formPago(c.id, { sv: pg.dataset.pagoSv });
    const ep = t.closest('[data-editar-pago]'); if (ep) return formPago(c.id, { pago: ep.dataset.editarPago });
    const mv = t.closest('[data-mover-pagos]');
    if (mv) {
      const x = l.find(v => v.id === mv.dataset.moverPagos);
      const mover = C.pagosPorRevisar(x).mover;
      C.descontarDeBase(x.sv, x.pagos, mover.map(p => p.id));
      mover.forEach(p => { p.concepto = 'Instalación'; delete p.etiqueta; delete p.meses; });
      await guardar(); aviso('Listo, la instalación quedó al día'); return ficha(c.id);
    }
    const bien = t.closest('[data-pagos-bien]');
    if (bien) { const ids = bien.dataset.pagosBien.split(','); c.pagos.forEach(p => { if (ids.includes(p.id)) p.revisado = true; }); await guardar(); return ficha(c.id); }
    const qp = t.closest('[data-quitar-pago]');
    if (qp) { quitarPago(c, qp.dataset.quitarPago); await guardar(); aviso('Pago borrado'); return ficha(c.id); }
    if (t.closest('[data-editar-cliente]')) return formCliente(c);
    if (t.closest('[data-quitar]')) {
      $('#f-quitar', cuerpo).innerHTML = `<div class="nota-caja"><p class="small"><b>¿Quitar a ${esc(c.negocio)}?</b> Sale de la lista, de los totales y de los cobros. Sus pagos se guardan y lo puedes restaurar desde Ajustes.</p>
        <div class="row" style="margin-top:8px;gap:8px"><button class="btn dark" type="button" data-quitar-si>Sí, quitar</button><button class="btn light" type="button" data-quitar-no>Cancelar</button></div></div>`;
      return;
    }
    if (t.closest('[data-quitar-no]')) { $('#f-quitar', cuerpo).innerHTML = ''; return; }
    if (t.closest('[data-quitar-si]')) {
      C.archivarCliente(c, hoyISO());
      cerrarHoja(true); aviso(`${c.negocio} quedó archivado`); await guardar();
    }
  });
}

function bloqueServicio(c, x, hoy) {
  const pagadoI = C.pagadoInstalacion(x), falta = C.faltaInstalacion(x), total = +x.instalacion || 0;
  const pct = total ? Math.min(100, (pagadoI / total) * 100) : 0;
  const vencidas = C.mensualidadesVencidas(x, hoy).length, prox = C.proximaMensualidad(x);
  const recibido = C.pagosDe(x, 'Mensualidad').reduce((n, p) => n + (+p.monto || 0), 0);
  const estadoMes = vencidas ? `<span class="falta">Debe ${vencidas === 1 ? '1 mes' : vencidas + ' meses'}: ${C.usdTxt(vencidas * x.mensual)}</span>`
    : prox ? `<span class="lista">Próximo cobro ${fechaCorta(prox)}</span>`
    : x.estado === 'Activo' ? `<button class="link" type="button" data-editar-servicio="${esc(x.id)}">Poner fecha de cobro</button>` : `<span>${esc(x.estado)}: no se cobra todavía</span>`;
  return `<div class="serv">
    <div style="display:flex;justify-content:space-between;align-items:start;gap:8px">
      <div class="name">${esc(x.servicio)}</div><span class="chip ${CHIP_ESTADO[x.estado] ?? 'gray'}">${esc(x.estado)}</span></div>
    <div class="parte"><div class="parte-top"><span class="lbl">Instalación</span><span class="amt">${total ? `${C.usdTxt(pagadoI)} de ${C.usdTxt(total)}` : pagadoI ? `${C.usdTxt(pagadoI)} pagados` : 'Sin precio'}</span></div>
      ${total ? `<div class="bar" aria-hidden="true"><b style="width:${pct}%"></b></div>
      <div class="small">${falta ? `<span class="${x.estado === 'Propuesto' ? '' : 'falta'}">Falta ${C.usdTxt(falta)}</span>` : '<span class="lista">Pagada completa</span>'}<span>${Math.round(pct)}%</span></div>` : ''}</div>
    <div class="parte"><div class="parte-top"><span class="lbl">Mensualidad</span><span class="amt">${x.mensual > 0 ? `${C.usdTxt(x.mensual)} al mes` : 'No tiene'}</span></div>
      ${x.mensual > 0 || recibido ? `<div class="small"><span>Recibido ${C.usdTxt(recibido)}</span>${x.mensual > 0 ? estadoMes : ''}</div>` : ''}</div>
    ${porRevisar(x)}
    ${x.publicada || x.nota ? `<p class="small" style="margin-top:8px">${esc([x.publicada ? `${C.palabraEntrega(x)} el ${fechaCorta(x.publicada)}` : '', x.nota].filter(Boolean).join(' · '))}</p>` : ''}
    <div class="row" style="margin-top:12px;gap:8px">
      <button class="btn dark chico" data-pago-sv="${esc(x.id)}">Anotar pago</button>
      <button class="btn light chico" data-editar-servicio="${esc(x.id)}">Cambiar precios</button>
      ${C.proximosCobros([c], hoy).some(y => y.sv.id === x.id) && c.telefono ? `<button class="btn wa" data-cobrar="${esc(c.id)}" data-sv="${esc(x.id)}">Cobrar</button>` : ''}
    </div>
  </div>`;
}

// Aviso con arreglo de un toque: pagos que quedaron como mensualidad y parecen de la instalación, o anotados dos veces.
function porRevisar(x) {
  const { mover, repetidos } = C.pagosPorRevisar(x), suma = mover.reduce((n, p) => n + p.monto, 0);
  return (mover.length ? `<div class="nota-caja"><p class="small">${mover.length === 1 ? `Hay un pago de <b>${C.usdTxt(suma)}</b> anotado como mensualidad.` : `Hay ${mover.length} pagos (<b>${mover.map(p => C.usdTxt(p.monto)).join(' + ')}</b>) anotados como mensualidad.`} ¿Eran de la instalación?</p>
      <button class="btn dark full" type="button" data-mover-pagos="${esc(x.id)}">Sí, pasar ${C.usdTxt(suma)} a la instalación</button>
      <button class="btn light full" type="button" data-pagos-bien="${esc(mover.map(p => p.id).join(','))}">No, eran mensualidades</button></div>` : '')
    + repetidos.map(p => `<div class="nota-caja"><p class="small">El pago de <b>${C.usdTxt(p.monto)}</b>${p.fecha ? ` del ${fechaCorta(p.fecha)}` : ''} es igual al precio completo de la instalación. ¿Lo anotaste dos veces?</p>
      <button class="btn dark full" type="button" data-quitar-pago="${esc(p.id)}">Sí, borrar ese pago de ${C.usdTxt(p.monto)}</button>
      <button class="btn light full" type="button" data-pagos-bien="${esc(p.id)}">No, está bien</button></div>`).join('');
}

function listaPagos(c) {
  const pagos = (c.pagos || []).slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (!pagos.length) return '';
  const nombre = id => C.serviciosDe(c).find(v => v.id === id)?.nombre || 'General';
  return `<div class="sec" style="margin-top:18px"><h3>Pagos</h3></div>${pagos.map(p => `<div class="item">
    <div class="grow"><div class="name">${C.usdTxt(p.monto)} · ${esc(p.etiqueta || p.concepto)}</div><div class="small">${esc([p.fecha ? fechaCorta(p.fecha) : 'sin fecha', p.metodo, nombre(p.servicio)].filter(Boolean).join(' · '))}</div></div>
    <button class="link" type="button" data-editar-pago="${esc(p.id)}">Editar</button></div>`).join('')}`;
}

// ---------- Formularios ----------
const opciones = (lista, actual) => lista.map(o => `<option${o === actual ? ' selected' : ''}>${esc(o)}</option>`).join('');
const num = v => (v === '' || v == null ? '' : String(v).replace('.', ','));
const leerNumSuelto = v => montoOK(leerMonto(v));
const leerDia = v => Math.min(31, Math.max(0, parseInt(v, 10) || 0)) || null;
const listaServicios = `<datalist id="dl-servicios">${C.SERVICIOS.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;

// Cliente nuevo (con su primer servicio) o editar sus datos. datos: lo que viene de «Es cliente». alGuardar(c) se llama al crear.
export function formCliente(c = null, { datos = {}, alGuardar } = {}) {
  const nuevo = !c, v = c || { ...datos };
  const servicio0 = datos.servicio || 'Página web';
  const sug = nuevo ? C.precioSugerido(servicio0, v.linea, s.clientes) : {};
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${nuevo ? 'Nuevo cliente' : 'Editar · ' + esc(c.negocio)}</h3><button class="link" data-cerrar>Cerrar</button></div>
    <form id="f-cliente">
      <label class="f">Negocio<input name="negocio" required value="${esc(v.negocio || '')}" placeholder="Posada Los Pinos"></label>
      <div class="row"><label class="f">Contacto<input name="contacto" value="${esc(v.contacto || '')}" placeholder="Sr. Pedro"></label>
        <label class="f">Zona<input name="zona" value="${esc(v.zona || '')}" placeholder="Mérida"></label></div>
      <label class="f">Teléfono (opcional)<input name="telefono" inputmode="tel" value="${esc(v.telefono ? '+' + normalizarTelefono(v.telefono) : '')}" placeholder="0414 000 0000"></label>
      ${nuevo ? `<div class="sec" style="margin-top:14px"><h3>Primer servicio</h3></div>
        <div class="row"><label class="f">Servicio<input name="servicio" list="dl-servicios" value="${esc(servicio0)}" required></label>
          <label class="f">Estado<select name="estado">${opciones(C.ESTADOS, 'En proceso')}</select></label></div>
        <div class="row"><label class="f">Instalación $<input name="instalacion" inputmode="decimal" value="${num(sug.instalacion)}" placeholder="60"></label>
          <label class="f">Mensual $<input name="mensual" inputmode="decimal" value="${num(sug.mensual)}" placeholder="20"></label></div>
        <div class="row"><label class="f">Ya pagó $<input name="pagado" inputmode="decimal" placeholder="0"></label>
          <label class="f">Cobra el día<input name="diaCobro" inputmode="numeric" placeholder="Al publicar"></label></div>
        <div class="row"><label class="f">Fecha del pago<input name="fechaPago" type="date" value="${hoyISO()}"></label>
          <label class="f">Cómo pagó<select name="metodo">${opciones(C.FORMAS_PAGO)}</select></label></div>
        <p class="small">Los demás servicios se agregan en la ficha del cliente.</p>${listaServicios}` : ''}
      <div id="f-tel-aviso"></div>
      <button class="btn dark full" style="margin-top:8px" type="submit">Guardar cliente</button>
    </form>`);
  const f = $('#f-cliente', cuerpo);
  let pasarAcliente = null;          // teléfono que ya estaba en prospectos o historial y aceptaste pasar a cliente
  const telDatos = normalizarTelefono(datos.telefono);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f)), hoy = hoyISO();
    const tel = normalizarTelefono(d.telefono);
    const ya = tel && !(alGuardar && tel === telDatos) ? dondeEsta(s, tel, c?.id) : null;
    if (ya?.donde === 'cliente') { aviso(`Ese número ya es de ${ya.c.negocio}${C.estaActivo(ya.c) ? '' : ' (archivado)'}`); return; }
    if (ya && !(c && c.telefono === tel) && pasarAcliente !== tel) {
      $('#f-tel-aviso', cuerpo).innerHTML = `<div class="nota-caja"><p class="small">Ese número ya está en ${ya.donde === 'prospecto' ? `tus prospectos (${esc(ya.p.negocio)}, ${esc(ya.p.etapa)})` : 'tu historial de prospectos'}. Si guardas, pasa a ser cliente y sale de prospectos.</p>
        <button class="btn dark full" type="submit" style="margin-top:8px">Sí, pasarlo a cliente</button></div>`;
      pasarAcliente = tel;
      return;
    }
    if (ya?.donde === 'prospecto') cambiarEtapa(s, ya.p, 'Cliente', {}, hoy);
    const base = { negocio: d.negocio.trim(), contacto: d.contacto.trim(), zona: d.zona.trim(), telefono: tel };
    if (nuevo) {
      const x = nuevoCliente({ ...base, linea: v.linea, alta: d.fechaPago || hoy, servicios: [{ nombre: d.servicio.trim() || 'Página web', estado: d.estado,
        instalacion: leerNumSuelto(d.instalacion), mensual: leerNumSuelto(d.mensual), diaCobro: leerDia(d.diaCobro) }] });
      const pagado = leerNumSuelto(d.pagado);
      if (pagado > 0) x.pagos.push(nuevoPago({ fecha: d.fechaPago || hoy, monto: pagado, concepto: 'Instalación', metodo: d.metodo, servicio: x.servicios[0].id }, tasa()));
      s.clientes.push(x);
      alGuardar?.(x);
      aviso(`${x.negocio} quedó en tus clientes`);
      await guardar();
      ficha(x.id);
      return;
    }
    Object.assign(c, base);
    aviso('Cliente guardado');
    await guardar();
    ficha(c.id);
  });
}

// Agregar o editar un servicio del cliente.
function formServicio(c, sv = null) {
  const nuevo = !sv, v = sv || { nombre: '', estado: 'Propuesto' };
  const pagos = sv ? C.pagosServicio(c, sv) : [];
  const proximo = sv ? C.proximaMensualidad({ ...C.vista(c, sv), estado: 'Activo' }) || '' : '';
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${nuevo ? 'Nuevo servicio' : esc(sv.nombre)} · ${esc(c.negocio)}</h3><button class="link" data-volver>Volver</button></div>
    <form id="f-serv">
      <div class="row"><label class="f">Servicio<input name="nombre" list="dl-servicios" required value="${esc(v.nombre)}" placeholder="Página web"></label>
        <label class="f">Estado<select name="estado">${opciones(C.ESTADOS, v.estado)}</select></label></div>
      <div class="row"><label class="f">Instalación $<input name="instalacion" inputmode="decimal" value="${num(v.instalacion)}" placeholder="60"></label>
        <label class="f">Mensual $<input name="mensual" inputmode="decimal" value="${num(v.mensual)}" placeholder="0"></label></div>
      <div class="row"><label class="f">Próximo cobro<input name="proximo" type="date" value="${esc(proximo)}"></label>
        <label class="f">${C.palabraEntrega(v)} el<input name="publicada" type="date" value="${esc(v.publicada || '')}"></label></div>
      <label class="f">Nota<input name="nota" value="${esc(v.nota || '')}" placeholder="$60 para empezar"></label>
      <p class="small">Solo los servicios activos suman al ingreso fijo. Al poner la fecha de ${C.esPagina(v) ? 'publicada' : 'entrega'}, la mensualidad empieza 30 días después, o el día que pongas en «Próximo cobro».</p>
      ${listaServicios}
      <button class="btn dark full" style="margin-top:8px" type="submit">Guardar servicio</button>
      ${!nuevo && !pagos.length ? '<button class="btn light full" style="margin-top:8px" type="button" data-borrar-serv>Quitar este servicio</button>' : ''}
    </form>`);
  cuerpo.addEventListener('click', async e => {
    if (e.target.closest('[data-volver]')) { ficha(c.id); return; }
    if (e.target.closest('[data-borrar-serv]')) {
      c.servicios = c.servicios.filter(x => x !== sv);
      aviso('Servicio quitado'); await guardar(); ficha(c.id);
    }
  });
  $('#f-serv', cuerpo).addEventListener('submit', async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target)), hoy = hoyISO();
    const datos = { nombre: d.nombre.trim(), instalacion: leerNumSuelto(d.instalacion), mensual: leerNumSuelto(d.mensual), nota: d.nota.trim() };
    if (nuevo) {
      const x = C.nuevoServicio({ ...datos, estado: d.estado, hoy });
      c.servicios.push(x);
      if (d.publicada) publicarServicio(c, x, d.publicada);
      if (d.proximo) C.fijarProximoCobro(x, d.proximo, []);
    } else {
      Object.assign(sv, datos);
      cambiarEstadoServicio(sv, d.estado, hoy);
      const pubCambio = (d.publicada || null) !== sv.publicada;
      if (pubCambio && d.publicada && !C.pagosDe({ pagos }, 'Mensualidad').length) publicarServicio(c, sv, d.publicada);
      else if (pubCambio) sv.publicada = d.publicada || null;
      // «Próximo cobro» manda si lo cambiaste; vacío deja el servicio sin cobro programado.
      if (d.proximo && d.proximo !== proximo) C.fijarProximoCobro(sv, d.proximo, pagos);
      else if (!d.proximo && proximo) { sv.inicioCobro = null; sv.diaCobro = null; }
    }
    aviso('Servicio guardado');
    await guardar();
    ficha(c.id);
  });
}

// Anotar un pago (op.sv: servicio elegido) o editarlo (op.pago: id del pago).
export function formPago(id, op = {}) {
  const c = buscar(id), hoy = hoyISO();
  if (!c) return;
  const p = op.pago ? c.pagos.find(x => x.id === op.pago) : null;
  const vistaDe = svId => { const sv = C.serviciosDe(c).find(v => v.id === svId); return sv ? C.vista(c, sv) : null; };
  const falta = x => C.previaPago(x, { concepto: 'Instalación', monto: 0, sin: p }).falta;
  const conceptoDe = x => (C.mensualidadesVencidas(x, hoy).length || !falta(x) ? 'Mensualidad' : 'Instalación');
  let concepto = p?.concepto, svId = p ? p.servicio || '' : op.sv;
  if (!p) {
    if (!svId) {
      const l = C.vistas(c);
      svId = (l.find(x => C.mensualidadesVencidas(x, hoy).length) || l.find(x => C.saldoInstalacion(x) > 0) || l.find(x => x.estado === 'Activo') || l[0])?.id || '';
    }
    const x0 = vistaDe(svId);
    concepto = x0 ? conceptoDe(x0) : 'Instalación';
  }
  const opcionesServicio = [...C.serviciosDe(c).map(v => `<option value="${esc(v.id)}"${v.id === svId ? ' selected' : ''}>${esc(v.nombre)}</option>`),
    `<option value=""${!vistaDe(svId) ? ' selected' : ''}>General</option>`].join('');
  const metodos = p?.metodo && !C.FORMAS_PAGO.includes(p.metodo) ? [...C.FORMAS_PAGO, p.metodo] : C.FORMAS_PAGO;
  const cuerpo = abrirHoja(`
    <div class="sec"><h3>${p ? 'Editar pago' : 'Anotar pago'} · ${esc(c.negocio)}</h3><button class="link" data-volver>Volver</button></div>
    <form id="f-pago">
      <label class="f">Servicio<select name="servicio">${opcionesServicio}</select></label>
      <div class="f" id="que-paga">¿Qué te pagaron?<div class="seg" role="group" aria-labelledby="que-paga">
        ${['Instalación', 'Mensualidad'].map(k => `<button type="button" data-concepto="${k}">${k}</button>`).join('')}</div></div>
      <div class="row"><label class="f" id="caja-precio"><span id="lbl-precio"></span><input name="precio" inputmode="decimal" placeholder="0"></label>
        <label class="f">Te pagaron $<input name="monto" inputmode="decimal" required value="${num(p?.monto)}" placeholder="0"></label></div>
      <div class="rapidos" id="rapidos"></div>
      <div class="nota-caja previa" id="previa" aria-live="polite"></div>
      <div class="row"><label class="f">Fecha<input name="fecha" type="date" value="${esc(p?.fecha || hoy)}"></label>
        <label class="f">Cómo pagó<select name="metodo">${opciones(metodos, p?.metodo || 'Pago móvil')}</select></label></div>
      <button class="btn dark full" style="margin-top:8px;min-height:48px" type="submit">Guardar pago</button>
      ${p ? '<button class="btn light full" style="margin-top:8px;min-height:44px" type="button" data-borrar-pago>Borrar este pago</button>' : ''}
    </form>`);
  const f = $('#f-pago', cuerpo), previa = $('#previa', cuerpo), rapidos = $('#rapidos', cuerpo);
  const esInst = () => concepto === 'Instalación';

  // Precio acordado del servicio elegido: se puede corregir aquí mismo y queda guardado en el servicio.
  const ponerPrecio = () => {
    const x = vistaDe(f.servicio.value);
    $('#caja-precio', cuerpo).hidden = !x;
    $('#lbl-precio', cuerpo).textContent = esInst() ? 'Precio total $' : 'Precio al mes $';
    if (x) f.precio.value = num((esInst() ? x.instalacion : x.mensual) || '');
    cuerpo.querySelectorAll('[data-concepto]').forEach(b => { const si = b.dataset.concepto === concepto; b.classList.toggle('on', si); b.setAttribute('aria-pressed', si); });
  };
  const calcular = () => {
    const x = vistaDe(f.servicio.value), precio = leerNumSuelto(f.precio.value), monto = leerNumSuelto(f.monto.value);
    previa.hidden = !x;
    if (!x) { rapidos.innerHTML = ''; previa.innerHTML = ''; return; }
    if (esInst()) {
      const r = C.previaPago(x, { concepto, monto, instalacion: precio, sin: p }), resta = Math.max(0, r.total - r.antes), mitad = r.total / 2;
      const l = [mitad > 0 && mitad < resta ? ['La mitad', mitad] : null, resta > 0 ? [r.antes ? 'Lo que falta' : 'Completa', resta] : null].filter(Boolean);
      rapidos.innerHTML = l.map(([n, m]) => `<button type="button" data-monto="${m}">${n} · ${C.usdTxt(m)}</button>`).join('');
      previa.innerHTML = r.total ? `<div class="parte-top"><span class="lbl">Con este pago</span><span class="amt">${C.usdTxt(r.lleva)} de ${C.usdTxt(r.total)}</span></div>
        <div class="bar" aria-hidden="true"><b style="width:${r.pct}%"></b></div>
        <p class="small">${r.sobra ? `<span class="falta">Se pasa ${C.usdTxt(r.sobra)} del precio.</span> Revisa el monto o el precio total.` : r.falta ? `Te quedan debiendo <b>${C.usdTxt(r.falta)}</b>` : '<span class="lista">Queda pagada completa</span>'}</p>`
        : '<p class="small">Escribe el precio total y te calculo cuánto falta.</p>';
    } else {
      const r = C.previaPago({ ...x, mensual: precio }, { concepto, monto, sin: p });
      rapidos.innerHTML = precio > 0 ? [1, 2, 3].map(n => `<button type="button" data-monto="${n * precio}">${n === 1 ? '1 mes' : n + ' meses'} · ${C.usdTxt(n * precio)}</button>`).join('') : '';
      previa.innerHTML = `<p class="small">${!precio ? 'Escribe el precio al mes y te calculo cuántos meses cubre.' : !monto ? 'Escribe cuánto te pagaron.'
        : r.exacto ? `Cubre <b>${r.meses === 1 ? '1 mes' : r.meses + ' meses'}</b> de ${C.usdTxt(precio)}` : `<span class="falta">No da meses exactos de ${C.usdTxt(precio)}.</span> Se cuenta como 1 mes. Si era de la instalación, cámbialo arriba.`}</p>`;
    }
  };
  ponerPrecio(); calcular();
  f.addEventListener('input', e => { if (e.target === f.precio || e.target === f.monto) calcular(); });
  f.servicio.addEventListener('change', () => {
    const x = vistaDe(f.servicio.value);
    if (!p && x) concepto = conceptoDe(x);
    ponerPrecio(); calcular();
  });
  cuerpo.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-volver]')) { ficha(c.id); return; }
    const k = t.closest('[data-concepto]'); if (k) { concepto = k.dataset.concepto; ponerPrecio(); calcular(); return; }
    const m = t.closest('[data-monto]'); if (m) { f.monto.value = num(m.dataset.monto); calcular(); return; }
    const b = t.closest('[data-borrar-pago]');
    if (b) {
      if (!b.dataset.seguro) { b.dataset.seguro = '1'; b.textContent = `¿Borrar ${C.usdTxt(p.monto)}? Toca otra vez`; return; }
      quitarPago(c, p.id);
      await guardar(); aviso('Pago borrado'); ficha(c.id);
    }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const boton = $('[type=submit]', f);
    if (boton.disabled) return;
    const d = Object.fromEntries(new FormData(f)), m = leerNumSuelto(d.monto), precio = leerNumSuelto(d.precio);
    if (!(m > 0)) { aviso('Escribe cuánto te pagaron'); f.monto.focus(); return; }
    boton.disabled = true;
    const sv = C.serviciosDe(c).find(v => v.id === d.servicio);
    if (sv && precio > 0) sv[esInst() ? 'instalacion' : 'mensual'] = precio;
    const pago = p || nuevoPago({ fecha: d.fecha || hoy, monto: m, concepto, metodo: d.metodo, servicio: d.servicio || undefined }, tasa());
    if (p) {
      const antes = C.serviciosDe(c).find(v => v.id === p.servicio);
      if (antes && (concepto !== p.concepto || antes !== sv)) C.descontarDeBase(antes, C.pagosServicio(c, antes), [p.id]);
      Object.assign(p, { monto: m, fecha: d.fecha || hoy, metodo: d.metodo });
      if (concepto !== p.concepto) { p.concepto = concepto; delete p.etiqueta; }
      if (d.servicio) p.servicio = d.servicio; else delete p.servicio;
    } else c.pagos.push(pago);
    delete pago.meses; delete pago.revisado;
    if (!esInst() && sv) { const n = C.mesesDe(m, sv.mensual); if (n > 1) pago.meses = n; }
    // Si ya pagó algo, dejó de ser una propuesta.
    const paso = sv?.estado === 'Propuesto';
    if (paso) cambiarEstadoServicio(sv, 'En proceso', hoy);
    await guardar();
    aviso(paso ? `Pago guardado. ${sv.nombre} pasó a En proceso` : `Pago de ${C.usdTxt(m)} guardado`);
    ficha(c.id);
  });
}

// Toques en cualquier parte de la app.
document.addEventListener('click', e => {
  const t = e.target;
  const cob = t.closest('[data-cobrar]'); if (cob) { cobrar(cob.dataset.cobrar, { tipo: cob.dataset.tipo, sv: cob.dataset.sv }); return; }
  const pag = t.closest('[data-pago]'); if (pag) { formPago(pag.dataset.pago); return; }
  if (t.closest('[data-nuevo-cliente]')) { formCliente(); return; }
  const tar = t.closest('[data-cliente]'); if (tar && !t.closest('button')) ficha(tar.dataset.cliente);
});
