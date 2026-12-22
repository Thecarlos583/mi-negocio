// Cambios que deja Claude en cambios/*.json (formato del LEEME del repo privado). Funciones puras sobre el estado.
import { normalizarTelefono, normalizarNombre } from '../telefono.js';
import { cambiarEtapa, RESPONDIERON, SERVICIO_DE_LINEA, dondeEsta } from './prospectos.js';
import { completar } from './oportunidad.js';
import * as C from './cobros.js';
import { uid, montoOK } from '../util.js';

export function validarCambios(obj) {
  if (!obj || !Array.isArray(obj.cambios)) return 'El archivo no trae la lista «cambios».';
  return '';
}

const buscarProspecto = (s, x) => {
  const t = normalizarTelefono(x.telefono), n = normalizarNombre(x.negocio);
  return s.prospectos.find(p => (t && p.telefono === t) || (!t && n && normalizarNombre(p.negocio) === n));
};
export const buscarCliente = (s, nombre) => {
  const n = normalizarNombre(nombre);
  return n ? s.clientes.find(c => [c.negocio, c.contacto].some(v => normalizarNombre(v) === n)) || s.clientes.find(c => normalizarNombre(c.negocio).includes(n)) : null;
};

// «Instalación (50%)» se guarda como Instalación y conserva su texto para mostrarlo.
const MAPA_CONCEPTO = c => (/instalaci/i.test(c || '') ? 'Instalación' : 'Mensualidad');
export function nuevoPago(d, tasa) {
  const concepto = MAPA_CONCEPTO(d.concepto), p = { id: uid(), fecha: d.fecha, monto: montoOK(d.monto), concepto, metodo: d.metodo || '', tasa: montoOK(d.tasa) || tasa?.usd || null };
  if (d.servicio) p.servicio = d.servicio;
  if (d.concepto && d.concepto !== concepto) p.etiqueta = String(d.concepto);
  return p;
}

// datos: negocio, contacto, telefono, zona, linea, alta y los servicios (lista) o los campos de uno solo (servicio, instalacion, mensual, diaCobro, estado).
export function nuevoCliente(datos) {
  const lista = Array.isArray(datos.servicios) ? datos.servicios
    : [{ nombre: datos.servicio || SERVICIO_DE_LINEA[datos.linea] || 'Página web', instalacion: datos.instalacion, mensual: datos.mensual, diaCobro: datos.diaCobro, estado: datos.estadoServicio || 'En proceso', nota: datos.nota }];
  return {
    id: 'c' + uid(), negocio: datos.negocio || '', contacto: datos.contacto || datos.contactoNombre || '', telefono: normalizarTelefono(datos.telefono),
    zona: datos.zona || '', linea: datos.linea || '', alta: datos.alta || '', estado: 'Activo', pagos: [], url: datos.url || '',
    servicios: lista.map(v => C.nuevoServicio({ ...v, nombre: v.nombre || v.servicio, hoy: datos.alta })),
  };
}

// Servicio de un cambio: el que nombra; si no nombra ninguno, el que tiene esa deuda (o el único).
const servicioDe = (c, x, concepto, hoy) => (x.servicio ? C.buscarServicio(c, x.servicio) : C.servicioPorDefecto(c, concepto, hoy));
// Para publicada y fecha_cobro sin servicio: el primero que cobra mensualidad (o la página).
const servicioQueCobra = (c, x) => (x.servicio ? C.buscarServicio(c, x.servicio)
  : C.serviciosDe(c).find(v => v.estado !== 'Propuesto' && !v.publicada) || C.serviciosDe(c).find(v => v.mensual > 0) || C.serviciosDe(c)[0]);

export function aplicarCambios(s, obj, hoy, tasa) {
  const avisos = [], errores = [];
  C.migrarClientes(s.clientes);
  for (const x of obj.cambios) {
    try {
      if (x.op === 'etapa') {
        let p = buscarProspecto(s, x);
        const t = normalizarTelefono(x.telefono);
        if (!p && t && RESPONDIERON.includes(x.etapa) && s.historial.some(h => h.telefono === t)) {
          // alguien del historial respondió: vuelve a la lista con lo que trae el cambio
          const h = s.historial.find(h => h.telefono === t);
          s.historial = s.historial.filter(y => y !== h);
          p = { id: 'p' + t, telefono: t, negocio: x.negocio || t, linea: x.linea || '', nicho: '', zona: '', nota: '', mensaje: '', tanda: x.tanda || 'Historial',
            tandaId: '', tandaFecha: '', etapa: 'Escrito', escrito: h.fecha, seguimientos: [], proximoPaso: '', proximaFecha: '' };
          s.prospectos.push(p);
        }
        if (!p) { errores.push(`No encontré a ${x.negocio || x.telefono}`); continue; }
        if (x.nota) p.nota = x.nota;
        if (x.contactoNombre) p.contacto = x.contactoNombre;
        cambiarEtapa(s, p, x.etapa, { paso: x.proximoPaso || '', fecha: x.proximaFecha || '' }, hoy);
        avisos.push(`${p.negocio}: ${x.etapa}`);
      } else if (x.op === 'pago') {
        const c = buscarCliente(s, x.cliente);
        if (!c) { errores.push(`No encontré al cliente ${x.cliente}`); continue; }
        const concepto = MAPA_CONCEPTO(x.concepto), sv = servicioDe(c, x, concepto, hoy);
        if (x.servicio && !sv) errores.push(`${c.negocio} no tiene el servicio ${x.servicio}: el pago quedó en General`);
        c.pagos.push(nuevoPago({ ...x, fecha: x.fecha || hoy, servicio: sv?.id }, tasa));
        avisos.push(`${c.contacto || c.negocio} pagó ${C.usdTxt(+x.monto || 0)}`);
      } else if (x.op === 'cliente_nuevo') {
        const t = normalizarTelefono(x.telefono);
        const ya = t ? dondeEsta(s, t) : null;
        if (ya?.donde === 'cliente' || (!t && buscarClienteExacto(s, x.negocio))) { errores.push(`${x.negocio} ya es cliente`); continue; }
        const c = nuevoCliente({ ...x, alta: x.alta || hoy });
        s.clientes.push(c);
        const p = buscarProspecto(s, x);
        if (p) cambiarEtapa(s, p, 'Cliente', {}, hoy);
        else if (t && !s.historial.some(h => h.telefono === t)) s.historial.push({ telefono: t, fecha: hoy });
        avisos.push(`${c.negocio} es cliente`);
      } else if (x.op === 'cliente_quitar') {
        const c = buscarCliente(s, x.cliente);
        if (!c) { errores.push(`No encontré al cliente ${x.cliente}`); continue; }
        if (C.estaActivo(c)) C.archivarCliente(c, x.fecha || hoy);
        avisos.push(`${c.negocio} quedó archivado`);
      } else if (x.op === 'cliente_datos') {
        const c = buscarCliente(s, x.cliente);
        if (!c) { errores.push(`No encontré al cliente ${x.cliente}`); continue; }
        const t = normalizarTelefono(x.telefono);
        if (t && dondeEsta(s, t, c.id)?.donde === 'cliente') { errores.push(`Ese teléfono ya es de otro cliente`); continue; }
        if (t) c.telefono = t;
        for (const k of ['negocio', 'contacto', 'zona', 'url']) if (x[k]) c[k] = String(x[k]);
        avisos.push(`${c.negocio}: datos al día`);
      } else if (x.op === 'servicio_nuevo') {
        const c = buscarCliente(s, x.cliente);
        if (!c) { errores.push(`No encontré al cliente ${x.cliente}`); continue; }
        if (C.serviciosDe(c).some(v => normalizarNombre(v.nombre) === normalizarNombre(x.servicio))) { errores.push(`${c.negocio} ya tiene ${x.servicio}`); continue; }
        c.servicios.push(C.nuevoServicio({ ...x, nombre: x.servicio, hoy }));
        avisos.push(`${c.negocio}: ${x.servicio} nuevo`);
      } else if (x.op === 'servicio_estado') {
        const c = buscarCliente(s, x.cliente), sv = c && C.buscarServicio(c, x.servicio);
        if (!sv || !C.ESTADOS.includes(x.estado)) { errores.push(`No encontré ${x.servicio} de ${x.cliente}`); continue; }
        cambiarEstadoServicio(sv, x.estado, x.fecha || hoy);
        avisos.push(`${c.negocio}: ${sv.nombre} ${x.estado.toLowerCase()}`);
      } else if (x.op === 'fecha_cobro') {
        const c = buscarCliente(s, x.cliente), sv = c && servicioQueCobra(c, x);
        if (!sv || !x.fechaProximoCobro) { errores.push(`No encontré al cliente ${x.cliente}`); continue; }
        C.fijarProximoCobro(sv, x.fechaProximoCobro, C.pagosServicio(c, sv));
        avisos.push(`${c.negocio}: próximo cobro ${x.fechaProximoCobro.split('-').reverse().join('/')}`);
      } else if (x.op === 'publicada') {
        const c = buscarCliente(s, x.cliente), sv = c && servicioQueCobra(c, x);
        if (!sv) { errores.push(`No encontré al cliente ${x.cliente}`); continue; }
        publicarServicio(c, sv, x.fecha || hoy);
        avisos.push(`${c.negocio} quedó publicada`);
      } else if (x.op === 'mensaje') {
        // Cambia el mensaje listo de un prospecto que todavía no se ha escrito.
        const p = buscarProspecto(s, x);
        if (!p) { errores.push(`No encontré a ${x.negocio || x.telefono}`); continue; }
        if (p.escrito) continue;
        p.mensaje = String(x.mensaje || p.mensaje);
        avisos.push(`Mensaje nuevo: ${p.negocio}`);
      } else if (x.op === 'datos') {
        // Completa la ficha de un prospecto que ya existe (web, Instagram, diagnóstico...) sin crear otro ni tocar su estado.
        const p = buscarProspecto(s, x), t = normalizarTelefono(x.telefono);
        if (!p && t && s.historial.some(h => h.telefono === t)) continue;   // ya cerrado: el dato queda en el repo
        if (!p) { errores.push(`No encontré a ${x.negocio || x.telefono}`); continue; }
        if (completar(p, x, { reemplazar: x.reemplazar === true }).length) avisos.push(`${p.negocio}: ficha al día`);
      } else if (x.op === 'escrito') {
        // Marca como escrito a alguien al que ya se le escribió (por ejemplo, ayer) sin contarlo como respuesta.
        const p = buscarProspecto(s, x);
        if (!p) { errores.push(`No encontré a ${x.negocio || x.telefono}`); continue; }
        if (p.escrito) continue;
        p.escrito = x.fecha || hoy; p.etapa = 'Escrito'; p.seguimientos = [];
        avisos.push(`Escrito: ${p.negocio}`);
      } else if (x.op === 'quitar') {
        // Saca un prospecto al que todavía no se le escribió, sin pasarlo al historial ni contarlo como enviado.
        const p = buscarProspecto(s, x);
        if (!p) { errores.push(`No encontré a ${x.negocio || x.telefono}`); continue; }
        if (p.escrito) { errores.push(`${p.negocio} ya está escrito: no lo quito`); continue; }
        s.prospectos = s.prospectos.filter(y => y !== p);
        avisos.push(`${p.negocio}: fuera de la tanda`);
      } else if (x.op === 'reprogramar') {
        // Mueve una tanda ya cargada a otra fecha. Solo lo que no se ha escrito: lo demás queda como está.
        const t = s.tandas.find(y => y.nombre === x.tanda);
        if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(x.fecha || '')) { errores.push(`No pude mover ${x.tanda || 'la tanda'}`); continue; }
        const lista = s.prospectos.filter(p => p.tandaId === t.id && !p.escrito && p.etapa === 'Por escribir' && p.tandaFecha !== x.fecha);
        t.fecha = x.fecha;
        if (!lista.length) continue;
        lista.forEach(p => { p.tandaFecha = x.fecha; });
        avisos.push(`${t.nombre}: ${lista.length} para el ${x.fecha.split('-').reverse().slice(0, 2).join('/')}`);
      } else if (x.op === 'plantilla') {
        // Un mensaje guardado para copiar (por ejemplo, el de rediseño web). El mismo nombre lo reemplaza.
        const nombre = String(x.nombre || '').trim(), texto = String(x.texto || '').trim();
        if (!nombre || !texto) { errores.push('El mensaje guardado llegó sin nombre o sin texto'); continue; }
        s.meta.plantillas = [...(s.meta.plantillas || []).filter(m => m.nombre !== nombre), { nombre, texto }];
        avisos.push(`Mensaje guardado: ${nombre}`);
      } else if (x.op === 'cerrar_tanda') {
        const lista = s.prospectos.filter(p => p.tanda === x.tanda && p.etapa === 'Escrito');
        lista.forEach(p => cambiarEtapa(s, p, 'No respondió', {}, hoy));
        avisos.push(`${x.tanda} cerrada (${lista.length})`);
      } else errores.push(`No conozco la operación «${x.op}»`);
    } catch (e) { errores.push(e.message); }
  }
  return { avisos, errores };
}

const buscarClienteExacto = (s, negocio) => { const n = normalizarNombre(negocio); return n && s.clientes.find(c => normalizarNombre(c.negocio) === n); };

// Activo desde hoy si no lo estaba; los demás estados no tocan las fechas de cobro.
export function cambiarEstadoServicio(sv, estado, hoy) {
  if (estado === 'Activo' && sv.estado !== 'Activo' && !sv.desde) sv.desde = hoy;
  sv.estado = estado;
}

// Publicar (o entregar) un servicio: arranca la mensualidad 30 días después y queda activo.
export function publicarServicio(c, sv, fecha) {
  C.marcarPublicada(sv, fecha, C.pagosServicio(c, sv));
  if (C.POR_ACTIVAR.includes(sv.estado)) { sv.estado = 'Activo'; sv.desde = fecha; }
}
