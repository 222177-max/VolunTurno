# Actividad 24 — Recuperación guiada (404, 500 y sin red)

## Implementación y alcance
- 404.astro: página de ruta inexistente con robot, orientación y enlaces de retorno. En producción estática el alojamiento debe servir 404.html con estado 404.
- 500.astro: vista de recuperación independiente. En el proyecto estático la ruta /500 es una vista, no una garantía de interceptar excepciones del hosting. Los HTTP 5xx de portalApi muestran un aviso integrado con el código HTTP y reintento seguro de lectura mediante recarga explícita. No se repiten escrituras automáticamente.
- Sin red: navigator.onLine y eventos online/offline; se bloquea PUT offline y se conserva el formulario. Un fallo al contactar la API no se confunde con HTTP 500. El aviso no cubre el formulario.
- Borradores: sessionStorage por id_usuario y pestaña; solo tras autorización y carga de los horarios. Se restaura al recargar una vez recuperada la red. Se elimina tras guardar con éxito, descartar o cerrar sesión. Si el almacenamiento falla se advierte que no debe recargarse. No es un modo PWA ni permite abrir páginas nuevas completamente offline. Si una escritura perdió la respuesta, verificar el estado antes de repetirla.
- Motion Spec: entrada del aviso de 200 ms, curva cubic-bezier(0.16, 1, 0.3, 1), botones de 120 ms, sin movimiento no esencial en alto contraste o prefers-reduced-motion.
- Se corrige el título de carga persistente del detalle de turno. Traducción al quechua parcial/preliminar; las demás claves nuevas se mantienen en español.

## Pruebas para las evidencias
| Caso | Pasos | Resultado esperado |
| --- | --- | --- |
| 404 | Abrir /pagina-inexistente y volver a Mis turnos | Página 404 personalizada y retorno |
| HTTP 500 | En portal, desplegar Herramientas de prueba (solo desarrollo), pulsar Simular HTTP 500; inspeccionar Network | GET /__vt24-test-500?fallo=1 responde HTTP 500 real desde Vite y aparece aviso guiado |
| Recuperación 500 | Pulsar Reintentar | GET de prueba con fallo=0 devuelve 200; aviso de recuperación, sin modificar backend |
| Fallo de servicio | Detener backend y recargar portal con frontend activo; reiniciar backend y reintentar | Aviso de fallo de conexión distinto de 500; recuperación mediante recarga |
| Offline | En Mi disponibilidad seleccionar días y cambiar horas; DevTools > Network > Offline; intentar guardar | Aviso sin red y borrador visible; operación no enviada |
| Recuperación offline | Cambiar a No throttling, volver a cargar si se desea comprobar borrador; revisar y guardar manualmente | Borrador recuperado y confirmación tras respuesta real de backend |
| Regresión | Comprobar alto contraste, modo oscuro, teclado, SAM, idiomas | Funciones anteriores conservadas; registrar incidencias |

La prueba HTTP 500 es de desarrollo y no fuerza errores en producción ni modifica MySQL. La página /500 directa solo demuestra la vista visual; la petición de prueba demuestra la respuesta HTTP. Las evidencias y tiempos efectivos deben verificarse en el navegador del proyecto real.
