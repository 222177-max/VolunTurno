# Actividad 22 — Motion Spec de VolunTurno

Objetivos de la paleta emocional anterior: confianza, claridad y calma. Alcance: portal del voluntario.

## Ficha técnica

Curvas: **E** = cubic-bezier(0.16, 1, 0.3, 1), entrada ágil y desaceleración; **S** = cubic-bezier(0.4, 0, 1, 1), salida que acelera; **C** = cubic-bezier(0.4, 0, 0.2, 1), cambio de estado suave sin rebote.

| Componente | Entrada / salida | Curva | Física / dirección / propiedad | Objetivo |
| --- | --- | --- | --- | --- |
| Botones y navegación | 120 / 120 ms | C / C | Fondo, borde, sombra; sin desplazamiento ni escala. | Claridad |
| Menú preferencias | 180 / 120 ms | E / S | Entra desde 6 px arriba, opacidad .75 a 1; sale hacia arriba, opacidad a 0. | Calma |
| Modal revisión / inasistencia | 200 / 150 ms | E / S | Entra desde 5 px abajo, opacidad .75 a 1; sale hacia abajo, opacidad a 0; fondo se desvanece. | Confianza |
| Modal SAM | 200 / 150 ms | E / S | Misma física de los diálogos; mantiene selección y foco nativo. | Calma |
| Días y opciones SAM | 160 / 160 ms | C / C | Fondo y borde, casilla/radio siempre visible. | Claridad |
| Estado del turno | 200 / 200 ms | C / C | Fondo y borde; texto actualizado inmediatamente. | Confianza |
| Mensaje de éxito | 240 ms / inmediato | E | Entrada de 5 px abajo; texto visible, sin salida decorativa. | Confianza |
| Error | 150 ms / inmediato | C | Contorno de 1 a 2 px, sin sacudidas. | Claridad |

## Auditoría de la actividad 21 (inspección de código)

1. Los diálogos utilizaban animación de entrada vt21-enter, pero close() y Escape cerraban sin salida. Ajuste: transiciones discretas de display/overlay, opacidad y desplazamiento con curva de salida, sin retrasar el cierre lógico.
2. PreferenciasUsuario alternaba hidden sin regla propia de entrada/salida. Ajuste: movimiento de 6 px y opacidad con duraciones 180/120 ms, inert al cerrar en el portal.
3. Una sola curva ease-out se aplicaba a estados y entradas. Ajuste: separar curvas E, S y C en motion-spec.css.
4. Incidencia de alto contraste observada en la actividad 21: texto oscuro sobre fondo verde oscuro en días seleccionados. Ajuste: fondo blanco, texto oscuro, doble contorno y checkbox/radio. Comprobar con tema oscuro y paletas alternativas simultáneas.

## Accesibilidad y compatibilidad

- prefers-reduced-motion y alto contraste suprimen animaciones y transiciones no esenciales, incluso el fondo del diálogo.
- El cierre nativo mantiene Escape, foco y validaciones existentes. Al guardar disponibilidad, se omite la salida si se encadena la evaluación SAM, para evitar diálogos superpuestos; el cierre es inmediato incluso si SAM está desactivado.
- Navegadores sin soporte de transiciones discretas: entrada con keyframes, salida inmediata. No hay espera artificial ni bloqueo por temporizador.
- El archivo CSS se importa únicamente en PortalShell. No se altera backend, MySQL, traducciones ni registros SAM.

## Verificación manual pendiente en la aplicación real

- Abrir/cerrar preferencias con botón, clic fuera y Escape. Confirmar retorno de foco con Escape y ausencia de controles enfocables al cerrar.
- Abrir/cancelar revisión de horarios y SAM; comprobar salida. Guardar horarios válidos y verificar apertura SAM sin superposición. Evitar registrar otra respuesta de prueba con P01/P02/P03.
- Comprobar estado de turno, error de horario y selección de días.
- Comprobar alto contraste con modo oscuro y paleta alternativa activos; verificar texto, casillas y selección SAM.
- Emular prefers-reduced-motion en DevTools y revisar estilos computados. Grabar pantalla para documentar movimiento. Las duraciones son nominales CSS, no mediciones de latencia ni evidencia de mejora emocional.
