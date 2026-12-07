export const versionDisponibilidadValida = v => typeof v==='string' && /^[a-f0-9]{64}$/.test(v);
// Nunca simula progreso del backend: solo indica tiempo de espera de la petición.
export function esperaProlongada(avisar, programar=setTimeout, cancelar=clearTimeout) {
  let activa=true;
  const timer=programar(()=>{if(activa)avisar();},3000);
  return ()=>{activa=false;cancelar(timer);};
}
export function confirmacionGuardado(r) { return r?.guardado===true && versionDisponibilidadValida(r.version) && r.mensaje==='Disponibilidad guardada. Los turnos confirmados permanecen vigentes.'; }
