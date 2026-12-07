import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';

// Token de la instantánea, no contiene el identificador ni los horarios en claro.
export const versionValida = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export function versionHorarios(horarios) {
  const filas = horarios.map(h => [Number(h.dia_semana), h.hora_inicio, h.hora_fin]);
  filas.sort((a,b) => a[0]-b[0] || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]));
  return createHash('sha256').update(JSON.stringify(filas)).digest('hex');
}
export function trazaDisponibilidad(activa = process.env.VT25_TRACE === '1', emitir = console.info) {
  const inicio = performance.now();
  return fase => {
    if (activa) { try { emitir('[VT25_TRACE] disponibilidad', fase, `${Math.round(performance.now()-inicio)} ms`); } catch {} }
  };
}
// Todas las escrituras de disponibilidad pasan por el bloqueo de la misma fila de usuario.
export async function guardarDisponibilidad(db, usuario, horarios, version, traza = () => {}) {
  if (!versionValida(version)) throw new TypeError('Version de disponibilidad invalida');
  let conexion, abierta = false, descartar = false;
  try {
    conexion = await db.getConnection();
    await conexion.beginTransaction(); abierta = true;
    const [usuarios] = await conexion.execute('SELECT id_usuario FROM usuarios WHERE id_usuario = ? FOR UPDATE', [usuario]);
    if (usuarios.length !== 1) throw new Error('Usuario no disponible');
    traza('bloqueo');
    const [actuales] = await conexion.execute(`SELECT dia_semana, TIME_FORMAT(hora_inicio, '%H:%i') AS hora_inicio, TIME_FORMAT(hora_fin, '%H:%i') AS hora_fin FROM disponibilidades WHERE id_usuario = ? ORDER BY dia_semana, hora_inicio`, [usuario]);
    if (versionHorarios(actuales) !== version) {
      await conexion.rollback(); abierta = false;
      traza('conflicto');
      return { conflicto: true };
    }
    const nuevaVersion = versionHorarios(horarios);
    if (nuevaVersion !== version) {
      await conexion.execute('DELETE FROM disponibilidades WHERE id_usuario = ?', [usuario]);
      for (const h of horarios) await conexion.execute('INSERT INTO disponibilidades (id_usuario, dia_semana, hora_inicio, hora_fin) VALUES (?, ?, ?, ?)', [usuario,h.dia_semana,h.hora_inicio,h.hora_fin]);
    }
    await conexion.commit(); abierta = false;
    traza('commit');
    return { conflicto:false, version:nuevaVersion };
  } catch (error) {
    if (abierta) {
      try { await conexion.rollback(); traza('rollback'); }
      catch { descartar = true; traza('rollback_fallido'); }
    }
    throw error;
  } finally {
    if (conexion) { if (descartar) conexion.destroy(); else conexion.release(); }
  }
}
