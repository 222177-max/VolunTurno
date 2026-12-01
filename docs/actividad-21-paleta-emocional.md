# Actividad 21 — Paleta emocional de VolunTurno

## Objetivos
- **Confianza:** identidad verde institucional #103D32, acciones #047857, confirmaciones en verde suave con texto e icono; mensajes que explican el resultado y el siguiente paso.
- **Claridad:** superficies blancas y gris slate, texto oscuro slate, jerarquía por títulos seminegrita/negrita, estados pendientes ámbar y errores rojo con texto. Selección de días con checkbox y borde visible; no depender del color.
- **Calma:** superficies #F1F8F5 y #E7F6EE, espaciado existente y mensajes breves sin alarmismo. Mantener distribución estable, tipografía sans-serif del proyecto y tema oscuro.

## Lineamientos
| Elemento | Duración nominal | Comportamiento |
| --- | --- | --- |
| Botón y navegación | 120 ms | Color, borde y sombra; foco inmediato, sin desplazamiento. |
| Días y opciones SAM | 160 ms | Cambio de superficie y borde; checkbox/radio permanece visible. |
| Estado de turno | 200 ms | Cambio de fondo y borde; texto inmediato. |
| Diálogos SAM, revisión e inasistencia | 200 ms | Entrada de 5 px hacia arriba; cierre nativo inmediato. |
| Confirmación y agradecimiento | 240 ms | Entrada contenida de 5 px hacia arriba; texto siempre visible. |
| Error | 150 ms | Refuerzo del contorno, sin vibración ni parpadeos. |
| Progreso | Inmediato | Texto estable mientras responde la API, sin espera artificial. |

## Auditoría previa (inspección de la base de actividad 20)
- PortalShell tenía transición de color genérica en el contenedor, sin duración común para sus controles.
- Los diálogos se abrían con showModal sin una animación de entrada definida en estas vistas.
- La selección de días activaba/desactivaba horas, pero el contenedor no destacaba el día seleccionado.
- Las etiquetas de estado y avisos de operación se actualizaban al sustituir clases, sin lineamientos específicos de transición.
- SAM ya tenía selección por radio y el proyecto ya respetaba prefers-reduced-motion; se conserva y refuerza.
- No se midió latencia ni se atribuye una causa emocional a las transiciones sin pruebas con usuarios.

## Implementación y comprobación
CSS limitado al PortalShell; no cambia API, MySQL, rutas de coordinación, traducciones ni almacenamiento SAM. El alto contraste y las paletas alternativas conservan prioridad; movimiento reducido elimina las animaciones no esenciales. No se añade una demora a la operación ni se modifica la apertura automática de SAM de la actividad 20.

Verificar: foco Tab, selección de días, revisión y cancelación con Escape, error de horario, confirmación exitosa de turno pendiente, encuesta SAM y persistencia de los seis registros, modo oscuro, alto contraste, paletas alternativas y prefers-reduced-motion. Las duraciones son valores de diseño CSS, no tiempos medidos. Repetir SAM después de los ajustes si se desea comprobar impacto emocional.
