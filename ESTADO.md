# ESTADO de mi-negocio
Actualizado: 24-dic-2026 (pagos y montos de Finanzas, build pagos-20261224-0150, caché v2-21).

## Qué es
**Mi Negocio**, el panel personal de Carlos (PWA en el iPhone): clientes, cobros, prospectos, tandas y metas. Publicada en https://thecarlos583.github.io/mi-negocio/ (v2.1, estilo vidrio, pestañas Inicio, Clientes, Prospectos, Metas y Finanzas).

## Cómo está hecho
- HTML, CSS y JS sin build ni librerías. Los datos viven **solo en el teléfono** (IndexedDB).
- El repo es **público y no tiene datos**. Los datos van y vienen por el repo privado `mi-negocio-datos` (buzón), con un token fino de GitHub que solo da acceso a ese repo.
- `js/logica/` tiene funciones puras con pruebas (`npm test`), `js/ui/` una pantalla por pestaña y `js/sync.js` el buzón.

## Cómo se publica
1. `npm test`.
2. Subir `VERSION` en `sw.js` y agregar los archivos nuevos a `ARCHIVOS`.
3. `git push`. Pages publica en 1 o 2 minutos y el teléfono avisa «Hay una versión nueva».

## Terminado
- v2 completa (22-oct al 1-nov): tandas, seguimientos, cobros con mensajes sin rayas largas, metas (camioneta), cambios desde el chat, barra de vidrio.

- v2.1 (1-dic, prompt 51, etiqueta de regreso `antes-51`): clientes con varios servicios (Propuesto, En proceso, Activo, Pausado), ficha con subsección Servicios, pagos por servicio o General (USDT, Binance/OKX, Por confirmar), agregar, editar y quitar clientes (archivados con Restaurar en Ajustes), aviso de teléfono repetido, pestaña Finanzas (cuentas en USD, USDT y Bs, tasa BCV, ojo para ocultar), carpeta `migraciones/` del repo privado con marca de una sola vez. Ingreso fijo y meta suman solo servicios activos. Service worker v2-9 con HTML primero de la red; marca `<meta name="build">`.

- 8-dic (prompt 68): op `quitar` en `cambios/` (saca prospectos sin escribir, sin historial). Build `68-20261208-0203`, caché v2-11.

- 8-dic (prompt 71, seguridad): informe en `docs/seguridad.md`; montos validados (`montoOK`), ids y fechas escapados, CSP por meta, `restaurarRespaldo`, `test/seguridad.test.js`. Etiqueta de regreso `antes-de-71`. Build `71-20261208-2050`, caché v2-12. Falta que Carlos confirme el alcance del token y abra la app publicada para ver que la CSP no estorba.

## Pendientes, en orden de prioridad
1. Dejar cargada la semana completa de tandas (30 por día) en `mi-negocio-datos`.
2. No pedir que se clasifiquen los ~500 prospectos viejos (están muertos). La Analítica los muestra solo en el período «Todo».
3. Fase 2 del prompt 86 (datos que faltan): propuesta abajo, **sin aplicar** hasta que Carlos diga.

## Decisiones importantes
- Nunca repetir un teléfono: cada número existe una sola vez (prospecto, historial o cliente).
- Las pruebas usan datos ficticios. Este repo es público: jamás poner aquí datos reales.

## Archivos de referencia
`LEEME.md`. Prompts en `agencia-carlos\claude\`: `prompt_app_mi_negocio.md`, `prompt_mi_negocio_v2.md`, `prompt_modulo_10_panel.md` y `prompt_modulo_sincronizacion.md`.

## 15-dic (prompt 78)
- Publicada la versión `mi-negocio-v2-15`, build `78-20261215-0523` (curl verificado). Sin cambios de código; solo subida de versión. Datos del martes en el repo privado.

## 16-dic (prompt 86): Analítica de prospección, fase 1
- Etiqueta de regreso `antes-86`. Build `86-20261216-1218`, caché `mi-negocio-v2-16` (curl verificado en el enlace real).
- Pantalla nueva **Analítica** (solo lectura): se entra desde la tarjeta «Analítica» en Prospectos o desde Ajustes. La pestaña Prospectos queda iluminada; deslizar a la derecha vuelve.
- Bloques: embudo (enviados, respondieron, con interés, vista previa, clientes), qué hacer hoy (solo nichos con 10 o más enviados), por nicho o familia (ordenable), por línea, por zona (estado o ciudad), por tanda y por día con tendencia, por texto del mensaje (portafolio y trabajo que se muestra) y por fuente. Períodos: últimos 30 días, desde la tanda 20 (por defecto) y todo. Cada cifra abre la lista de prospectos.
- Cómo calcula: el historial del teléfono solo guarda teléfono y fecha, así que la pantalla lee (sin aplicar nada) `tandas/`, `cambios/` e `inicial/datos-v3.json` del repo privado y los guarda en la caché `mi-negocio-analitica` por sha. Lógica pura en `js/logica/analitica.js` con pruebas en `test/analitica.test.js` (31/31). Prueba con datos reales en `test/datos-reales/analitica-real.mjs` (ignorada por git).
- Verificado con el respaldo real: 1.291 del historial + 48 vivos escritos = 1.339 = 1.325 enviados + 14 que la app marcó como enviados pero, según las notas, nunca se enviaron (salen aparte en «De dónde salen los números»).
- Hallazgo: la última respuesta anotada es del 6-nov. La pantalla lo avisa.
- Capturas a 390 px en `shots/a86-*.png` (ignoradas por git).

### Fase 2 (propuesta, sin aplicar)
1. Al cerrar un prospecto (`aHistorial`), guardar también `tandaId`, `nicho`, `linea`, `zona`, `etapa` final y `respondio` en la fila del historial. Campos opcionales: lo viejo sigue igual. Así las respuestas marcadas en la app no se pierden al cerrar.
2. Guardar la hora del envío (`escritoHora`) en `marcarEscrito`.
3. Etapa «Vista previa enviada» en la hoja de estado y en la op `etapa` de `cambios/`, con su fecha.
4. Copiar `fuente` y `version` (del mensaje) de cada prospecto de la tanda en `prepararTanda`; hoy los descarta. Claude los pone al armar la tanda.

## 21-dic (prompt 96)
- Etiqueta de regreso `antes-96`. Build `96-20261221-2359`, caché `mi-negocio-v2-18`.
- Único cambio de código: en `tandas/` del repo privado solo se aplican y se leen los `AAAA-MM-DD-N.json` (`js/sync.js`, `listar`), porque ahí también vive `revisados-96.json`. 31/31 pruebas.
- Verificado a 390 px con la app publicada (Chrome sin ventana, fecha simulada 22-dic): «Tanda de hoy» con 15, botón de WhatsApp con el texto correcto en 3.

## 22-dic: oportunidades (web nueva, rediseño, web + sistema, sistema)
- Etiqueta de regreso `antes-hoteles`. Build `hoteles-20261222-0016`, caché `mi-negocio-v2-19`. Pruebas 38/38.
- `js/logica/oportunidad.js` (nuevo, puro): ficha comercial opcional de cada prospecto. Los de antes no se tocan: su oportunidad, calificación e Instagram se deducen al mostrarlos.
- Prospectos: etiquetas y filtro por oportunidad en «Tanda de hoy»; al tocar el nombre se ve la ficha (problema, su página hoy, qué necesita, contacto, enlaces y la nota, que antes no se veía). Botón Correo o Llamar si el hotel no tiene celular.
- Analítica: tarjeta «Por oportunidad» y por calificación. Con lo ya enviado desde la tanda 20: web nueva 25 de 690 (3,6%), rediseño 1 de 102 (1%).
- Op `datos` en `cambios/` y completar fichas al releer una tanda: solo llenan lo vacío, no duplican ni cambian etapas.
- Una sola vez, la app vuelve a leer las tandas desde el 22-12 por si llegaron con la versión vieja.

## 22-dic (cierre del prompt 96: tandas de enero)
- Etiqueta de regreso `antes-96-enero`. Build `96-20261222-1747`, caché `mi-negocio-v2-20`.
- Ops nuevas en `cambios/`: `reprogramar` (`tanda`, `fecha`: mueve solo lo que no se ha escrito) y `plantilla` (`nombre`, `texto`: mensaje guardado para copiar).
- Prospectos muestra «Programadas» (tandas con fecha futura, plegadas por día) y los mensajes guardados con botón Copiar.
- La versión nueva vuelve a leer una vez los `cambios/` desde el 22-12, por si la anterior los leyó sin conocer esas ops.

## 24-dic: anotar pagos y montos en bolívares
- Etiqueta de regreso `antes-pagos`. Build `pagos-20261224-0150`, caché `mi-negocio-v2-21`. Pruebas 43/43.
- Ficha del cliente: instalación y mensualidad van separadas, cada una con lo pagado y lo que falta. «Cambiar precios» edita el servicio.
- «Anotar pago»: se elige Instalación o Mensualidad con dos botones, el precio se corrige ahí mismo y una barra muestra cómo queda antes de guardar. Un pago puede cubrir varios meses (`meses` en el pago; los de antes cuentan uno).
- Aviso con arreglo de un toque para pagos anotados como mensualidad que parecen de la instalación, o repetidos (`pagosPorRevisar`). Nada se cambia sin que Carlos toque.
- `js/monto.js` (nuevo): puntos de miles automáticos al escribir el saldo y lectura única de montos. Antes `140.000` se guardaba como 140.
