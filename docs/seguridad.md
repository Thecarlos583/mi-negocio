# Seguridad de Mi Negocio (prompt 71, parte A)

Revisado el 8-dic-2026. Informe sin datos reales de clientes. La Parte C (cuentas) está en `Paginas_webs\herramientas\modulos\documentos\docs\seguridad-cuentas.md`.

## Cómo está armada (por qué casi todo «no aplica»)
App de un solo usuario, sin servidor propio ni cuentas. Los datos viven en el teléfono (IndexedDB). El único canal es el buzón `mi-negocio-datos` (repo **privado**, comprobado con `gh repo view`), al que la app llega con un token fino de GitHub que Carlos escribe una vez en Ajustes. `mi-negocio` (la app, en GitHub Pages) es **público** y no lleva datos: `.gitignore` excluye `*.json` (salvo manifest y package) y `test/datos-reales/`.

## Resultado por punto
| # | Punto | Estado | Detalle |
|---|---|---|---|
| 1 | ID ajeno | No aplica | Un solo usuario y sin servidor: no hay registros de otras personas. El acceso a los datos lo controla GitHub con el token. |
| 2 | Rol por la puerta de atrás | No aplica | No hay roles ni cuentas. |
| 3 | Rutas de administración | No aplica | No hay rutas de servidor. Quien escribe en el buzón necesita el token con permiso de escritura en un solo repo privado. |
| 4 | Claves y secretos | ✔ | gitleaks 8.30.1 sobre todo el historial: 20 commits de `mi-negocio` y 1215 de `mi-negocio-datos`, sin hallazgos. Ningún dato real ha estado nunca en el historial de la app pública (revisados los nombres de archivo de todos los commits). El token vive solo en IndexedDB del teléfono, no se manda a ningún lado salvo `api.github.com`, y el respaldo lo excluye (probado). No se puede leer desde la página publicada porque la página no lo trae. ✘ pendiente de Carlos: confirmar que el token es «fine-grained», solo para `mi-negocio-datos`, con Contenidos lectura y escritura y fecha de vencimiento (no se puede verificar desde aquí sin entrar a su cuenta). |
| 5 | `.env` y configuración | ✔ | La app no usa `.env`. `.gitignore` cubre los datos; prueba automática lo revisa. |
| 6 | Montos manipulados | ✔ (arreglado) | Había huecos: formularios e importaciones (`cambios/`, tandas, arranque) aceptaban montos negativos, NaN o enormes. Ahora `montoOK` (util.js) fuerza número finito, no negativo, tope 1.000 millones y 2 decimales en formularios, pagos importados, instalación, mensual y tasa; el día de cobro se limita a 1-31. Totales, saldos y deudas ya se recalculaban desde los pagos. Finanzas personales permite saldo negativo a propósito (deudas). |
| 7 | Pagos o avisos falsos | No aplica | No hay pagos en línea. Un pago solo entra por el formulario del teléfono o por un archivo en el buzón privado (token). |
| 8 | Fuerza bruta | No aplica | No hay login ni endpoint propio. El límite de intentos contra GitHub lo pone GitHub. |
| 9 | XSS | ✔ (reforzado) | Todo texto escrito se escapa con `esc()` al pintar (clientes, prospectos, cobros, finanzas, archivados, historial). Los avisos usan `textContent`. No hay PDF ni recibos. Se encontraron ids y fechas que iban sin escapar dentro de atributos (`data-...="${id}"`, `value`); ahora van con `esc()`. Prueba automática: las cargas `<script>`, `<img onerror>`, `"><svg onload>` y `' onfocus=` quedan neutralizadas, y una revisión del código falla si aparece un campo de texto sin `esc()` o un id sin escapar. Además hay CSP (punto 14). Límite de lo probado: no se renderizó en un navegador real (ver pendientes). |
| 10 | Subida de archivos | No aplica | La app no sube ni lee archivos del usuario (sin `input[type=file]`). |
| 11 | Inyección | No aplica | No hay base de datos SQL; IndexedDB con objetos y GitHub API con rutas fijas. Ninguna consulta se arma con texto del usuario. |
| 12 | Respaldos | ✔ (arreglado) | `estado/respaldo.json` se sube al buzón privado en cada cambio. Antes solo se restauraban las finanzas. Se agregó `restaurarRespaldo` (clientes, prospectos, historial, tandas y ajustes, sin token, solo sobre una copia vacía). Prueba: respaldo, ida y vuelta por JSON y restauración en una copia, con rechazo si ya hay datos. Falta un botón en Ajustes: por ahora la restauración se hace con Claude. |
| 13 | Registros | Parcial | Un solo usuario y sin servidor. Lo que hay: cada cambio del respaldo queda como commit en `mi-negocio-datos` (quién, cuándo y qué cambió, sin límite de 90 días) y los pagos guardan fecha. Aviso por fallos: no aplica sin login. Lo mínimo razonable ya está cubierto por el historial de git del repo privado. |
| 14 | Cabeceras y noindex | ✔ (lo posible) | GitHub Pages no deja poner cabeceras. Se agregó `<meta>` de Content-Security-Policy (`script-src 'self'`, sin scripts en línea, `connect-src` solo `api.github.com` y `ve.dolarapi.com`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`) y `referrer no-referrer`. `noindex, nofollow` ya estaba. No se pueden poner por meta `frame-ancestors`, HSTS ni `X-Content-Type-Options`. |

## Cambios hechos
`js/util.js` (`montoOK`), `js/logica/cobros.js`, `js/logica/cambios.js`, `js/logica/nube.js` (`restaurarRespaldo`), `js/ui/*.js` (ids y fechas escapados, formularios sin negativos), `index.html` (CSP, referrer, build `71-20261208-2050`), `sw.js` (caché v2-12), `test/seguridad.test.js` y `package.json`.

## Cómo correr las pruebas
`npm test` en la carpeta de la app (23 pruebas, 6 son de seguridad). Para secretos: `gitleaks git .` en cada repo.

## Lo que no se pudo comprobar solo
- Que la CSP no rompa nada en el iPhone: abrir la app publicada, entrar a las 5 pestañas, anotar un pago y tocar Sincronizar.
- Los permisos reales del token de GitHub (solo se ven en la cuenta de Carlos).
