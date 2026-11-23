// Actividad 18: aviso sonoro OPCIONAL para errores de formularios.
// Nunca se dispara al escribir ni en bucles de validación por cada tecla.
let contexto: AudioContext | null = null;
export function avisarError() {
  try {
    if (localStorage.getItem('volunturno-alerta-errores') !== 'true') return;
    if (!('AudioContext' in window)) return;
    contexto ??= new AudioContext();
    if (contexto.state === 'suspended') void contexto.resume().catch(() => {});
    const inicio = contexto.currentTime + 0.02;
    // Dos tonos suaves y breves: aviso, no alarma molesta.
    for (const [indice, frecuencia] of [440, 349.23].entries()) {
      const desde = inicio + indice * 0.16;
      const hasta = desde + 0.13;
      const oscilador = contexto.createOscillator();
      const volumen = contexto.createGain();
      oscilador.type = 'sine';
      oscilador.frequency.setValueAtTime(frecuencia, desde);
      volumen.gain.setValueAtTime(0.0001, desde);
      volumen.gain.linearRampToValueAtTime(0.045, desde + 0.012);
      volumen.gain.exponentialRampToValueAtTime(0.0001, hasta);
      oscilador.connect(volumen);
      volumen.connect(contexto.destination);
      oscilador.start(desde);
      oscilador.stop(hasta);
    }
  } catch { /* El error visual sigue accesible cuando el audio está bloqueado. */ }
}
