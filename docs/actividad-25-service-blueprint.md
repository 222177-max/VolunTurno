# Actividad 25 — Service Blueprint y auditoría UI–API–SO

Flujo principal: consultar, editar, revisar y guardar disponibilidad del voluntario. Base: actividad 24 (commit 3916f4d). El diagrama representa el flujo real; el resultado de cada prueba debe obtenerse en ejecución.

## Service Blueprint end-to-end

```mermaid
flowchart TB
 subgraph U[Acciones del usuario]
 direction LR
 U1[Entrar a disponibilidad] --> U2[Elegir días y horas] --> U3[Revisar] --> U4[Guardar] --> U5[Consultar resultado]
 end
 subgraph F[Frontstage — Astro y navegador]
 direction LR
 F1[Carga y controles bloqueados] --> F2[Contador y validación] --> F3[Modal de revisión] --> F4[Guardando y bloqueo] --> F5[Confirmación o recuperación]
 end
 subgraph B[Backstage — Express]
 direction LR
 B1[GET autenticado] --> B2[PUT autenticado] --> B3[Validar] --> B4[Transacción] --> B5[JSON después del COMMIT]
 end
 subgraph S[Soporte — SO y MySQL]
 direction LR
 S1[Socket TCP y SELECT] --> S2[Pool de conexiones] --> S3[Bloqueo FOR UPDATE] --> S4[DELETE e INSERT] --> S5[COMMIT o ROLLBACK y liberar]
 end
 U1 --> F1
 U2 --> F2
 U3 --> F3
 U4 --> F4
 F1 --> B1
 B1 --> S1
 S1 --> F2
 F4 --> B2
 B4 --> S2
 S5 --> B5
 B5 --> F5
 F5 --> U5
 F2 -. Borrador sessionStorage .-> F3
 F5 -. Si resultado incierto: GET explícito .-> B1
```

Línea de interacción: usuario / UI. Línea de visibilidad: UI / API. Línea de interacción interna: API / soporte. El SO gestiona planificación de procesos, memoria, sockets TCP y E/S; el navegador ejecuta JavaScript y almacena el borrador por pestaña. Node/Express atiende peticiones asíncronas; mysql2 utiliza un pool. No se afirma que cada petición tenga un hilo dedicado ni se miden recursos del SO sin evidencia. COMMIT confirma la transacción según la configuración del servidor, no una medición de escritura física en disco.

| Paso | Usuario | Frontstage Astro | Backstage Express | Soporte SO/MySQL |
| --- | --- | --- | --- | --- |
| 1 | Abre disponibilidad | Verifica sesión, muestra carga y bloquea edición | GET /api/voluntario/disponibilidad | Socket, pool, SELECT por usuario |
| 2 | Selecciona días y horas | Contador, validación y borrador | Sin petición por cada cambio | Memoria y sessionStorage del navegador |
| 3 | Revisa | Resumen de horarios; validación | Sin escritura | Modal y memoria del navegador |
| 4 | Guarda | Mensaje de espera, botón bloqueado y aria-busy | PUT /api/voluntario/disponibilidad, valida rangos | Conexión mysql2, transacción y FOR UPDATE |
| 5 | Espera | Aviso adicional si supera 3 s; sin porcentaje ficticio | DELETE de filas del usuario, INSERT de horarios | E/S, bloqueos y ejecución SQL |
| 6 | Consulta resultado | Éxito tras guardado:true; elimina borrador; SAM si activo | COMMIT, JSON 200; o ROLLBACK y 500 | Liberar conexión; persistencia transaccional |
| 7 | Si no se confirma, comprueba | Conserva borrador, bloquea reenvío y ofrece lectura | GET sin caché; comparar horarios | SELECT; no se repite PUT automáticamente |

## Auditoría de sincronía

| Desfase (revisión de código de actividad 24) | Corrección aplicada | Evidencia por obtener |
| --- | --- | --- |
| GET inicial bloquea campos pero contador puede mostrar cero antes de que lleguen datos; no indica consulta específica. | Estado de sesión/carga, contador oculto hasta respuesta, aviso tras 3 s y reintento de lectura. | Network con GET pendiente y pantalla después de 200. |
| PUT ya bloqueaba botones y Escape; la etiqueta del botón no cambiaba y el mensaje no diferenciaba una espera prolongada. | Texto Guardando, aria-busy y mensaje de espera adicional; conservar bloqueo anterior. | PUT pendiente y confirmación después de la respuesta. |
| Ante pérdida de respuesta, el código advertía consultar el estado pero habilitaba inmediatamente el guardado. | Exigir GET explícito en la misma vista; comparar horarios, conservar borrador si difieren y exigir revisión manual. | Fallo de respuesta, botón de verificación y resultado. |
| db.getConnection estaba fuera de try en PUT; fallo de pool no usaba la respuesta JSON de recuperación de la ruta. | Capturar adquisición, rollback protegido, liberar o descartar conexión; respuesta 500 controlada. | Prueba aislada con pool rechazado; prueba real solo en entorno de desarrollo. |

## Pruebas reproducibles
1. Con backend y frontend activos, Network > No throttling: GET 200, cambiar horarios, PUT 200, respuesta guardado:true, mensaje final; recargar y verificar que los horarios coincidan.
2. Network > perfil lento (o personalizado con latencia suficiente): abrir disponibilidad y guardar. Capturar estados de carga, botones bloqueados y solicitud pendiente; esperar respuesta. No insertar esperas artificiales en producción.
3. Con formulario cargado, usar Network request blocking para bloquear la URL de disponibilidad durante el PUT. Comprobar aviso y bloqueo de reenvío; desbloquear y pulsar Comprobar horarios en el servidor. Un bloqueo antes del envío no demuestra un COMMIT perdido ni un error 500. Si difieren, cerrar, revisar y decidir guardar manualmente. Una lectura posterior es una instantánea, no una garantía de que no existan peticiones previas aún en curso ni ediciones concurrentes. No se ofrece idempotencia distribuida.
4. Opcional: iniciar backend con set VT25_TRACE=1 en CMD. Registra fase y milisegundos totales de PUT sin identificadores ni horarios. En MySQL Workbench, consultar disponibilidades de la cuenta de prueba (solo SELECT) y comparar con GET y UI.
5. Regresión: alto contraste, modo oscuro, idiomas, SAM, offline y borrador. Quechua parcial con textos en español donde falta traducción validada. Verificar compilación y pruebas en el entorno real.

El bloqueo de reenvío incierto se aplica a la vista abierta; no es una garantía persistente entre pestañas o después de recargar. El almacenamiento de borradores sigue siendo el de actividad 24. Los mensajes de espera describen peticiones pendientes, no fases internas conocidas por la UI. No se altera el esquema de MySQL.
