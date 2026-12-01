# Actividad 23 — Microinteracciones y micro-copywriting

## Microinteracciones
| Acción | Respuesta | Motion Spec |
|---|---|---|
| Marcar o desmarcar días | Contador n de 7 actualizado inmediatamente y superficie diferenciada | 160 ms; cubic-bezier(0.4,0,0.2,1) |
| Revisar horario inválido | Borde del campo, mensaje localizado, aria-invalid/aria-describedby y foco al primer error. Al corregirlo aparece texto de horario válido. | 150 ms; cubic-bezier(0.4,0,0.2,1) |
| Confirmar participación | Botón deshabilitado con texto de envío; al finalizar se restaura el texto y se muestra el resultado de la API existente | 120 ms botones, 200 ms estado, 240 ms éxito; curvas de la actividad 22 |

## Registro de excepciones (ES)
| Ubicación | Antes | Después |
|---|---|---|
| Mi disponibilidad | La hora final debe ser posterior a la inicial. | La hora final debe ser posterior a la inicial. Corrige el campo Hasta para registrar un horario válido. |
| Carga de Mis turnos/disponibilidad/notificaciones | No se pudo conectar al servidor. Revisa el backend. (o mensaje de API) | No pudimos cargar la información. Revisa tu conexión y vuelve a cargar esta página para continuar. |
| Detalle sin ID válido | No se encontró el identificador del turno. | No encontramos el turno solicitado. Vuelve a Mis turnos y selecciona un turno de la lista. |
| Mis turnos / disponibilidad vacía | No hay horarios registrados. | Aún no tienes horarios registrados. Edita tu disponibilidad para ayudar a planificar tus turnos. |
| Mis notificaciones | No tienes notificaciones. | Por ahora no tienes notificaciones. Aquí aparecerán tus próximos avisos; vuelve a consultar cuando lo necesites. |
| Mi disponibilidad / varios intervalos | Hay varios intervalos en un mismo día. Para proteger tus horarios, esta edición queda bloqueada hasta habilitar un editor de múltiples intervalos. | Hay varios horarios registrados en un mismo día. Para no perderlos, esta edición está bloqueada. Pide ayuda a tu coordinador. |
| Mi organización / fallo de carga | No se pudo consultar tu organización. Revisa la conexión con el servidor. | No pudimos cargar tu organización. Revisa tu conexión y vuelve a cargar la página para consultar sus datos. |

Otros casos: horario inicial/final vacío, revisión sin días, fallo de consulta de turno y resultado incierto al marcar un aviso como leído.

## Verificación
Probar selección y deselección, intervalos incorrectos, campos vacíos y corrección, confirmar turno pendiente, URL /detalle-mi-turno sin ID, carga con red fuera de línea (volver a conectar), estados vacíos en cuentas de prueba y accesibilidad. No generar datos inválidos en producción. Las traducciones al quechua son preliminares; revisar con un hablante competente. No se modifican API, MySQL ni almacenamiento SAM. La ausencia de datos no es un error; se presenta como estado vacío. La guía exige demostración real, no solo capturas del código. Registrar resultados y evidencias reales antes de cerrar.
