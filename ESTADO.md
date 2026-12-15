# ESTADO de mi-negocio
Actualizado: 9-dic-2026 (marca 72-20261209-1200: solo subida de versión; tandas en el repo privado).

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
2. No mostrar «lo que funciona y lo que no» ni pedir que se clasifiquen los ~500 prospectos viejos (están muertos).

## Decisiones importantes
- Nunca repetir un teléfono: cada número existe una sola vez (prospecto, historial o cliente).
- Las pruebas usan datos ficticios. Este repo es público: jamás poner aquí datos reales.

## Archivos de referencia
`LEEME.md`. Prompts en `agencia-carlos\claude\`: `prompt_app_mi_negocio.md`, `prompt_mi_negocio_v2.md`, `prompt_modulo_10_panel.md` y `prompt_modulo_sincronizacion.md`.

## 15-dic (prompt 78)
- Publicada la versión `mi-negocio-v2-15`, build `78-20261215-0523` (curl verificado). Sin cambios de código; solo subida de versión. Datos del martes en el repo privado.
