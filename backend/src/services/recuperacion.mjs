import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { correoRegistro } from './registro.mjs';

export const RECUPERACION = Object.freeze({ segundos: 600, espera: 60, intentos: 5 });
const hex64 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const objeto = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const claves = (value, requeridas, opcionales = []) => objeto(value)
  && requeridas.every(key => Object.hasOwn(value, key))
  && Object.keys(value).every(key => requeridas.includes(key) || opcionales.includes(key));
const hash = value => createHash('sha256').update(value).digest('hex');
function secretoValido(secreto) {
  if (typeof secreto !== 'string' || secreto.length < 32) throw new Error('RECUPERACION_SECRETO_NO_CONFIGURADO');
}
const digest = (secreto, contexto, ...valores) => createHmac('sha256', secreto)
  .update(JSON.stringify([contexto, ...valores])).digest('hex');
const codigoDigest = (secreto, nonce, solicitudHash, codigo) => digest(secreto, 'volunturno-recuperacion-codigo-v1', nonce, solicitudHash, codigo);

export function datosSolicitudRecuperacion(body) {
  if (!claves(body, ['correo'], ['idioma'])) return null;
  const correo = correoRegistro({ correo: body.correo });
  const idioma = Object.hasOwn(body, 'idioma') ? body.idioma : 'es';
  if (!correo || !['es', 'en', 'qu'].includes(idioma)) return null;
  return { correo, idioma };
}

export function datosVerificacionRecuperacion(body) {
  if (!claves(body, ['solicitud', 'codigo']) || !hex64(body.solicitud)
    || typeof body.codigo !== 'string' || !/^[0-9]{6}$/.test(body.codigo)) return null;
  return { solicitud: body.solicitud, codigo: body.codigo };
}

export function passwordRecuperacionValida(password) {
  return typeof password === 'string' && password.length >= 12
    && Buffer.byteLength(password, 'utf8') <= 72
    && /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password)
    && /[0-9]/.test(password) && /[^\p{L}\p{N}\s]/u.test(password);
}

export function datosRestablecimiento(body) {
  if (!claves(body, ['token', 'password']) || !hex64(body.token)) return null;
  if (!passwordRecuperacionValida(body.password)) return null;
  return { token: body.token, password: body.password };
}

async function transaccion(db, accion) {
  const conexion = await db.getConnection();
  try {
    await conexion.beginTransaction();
    const resultado = await accion(conexion);
    await conexion.commit();
    return resultado;
  } catch (error) {
    try { await conexion.rollback(); } catch { /* Conservar el error original. */ }
    throw error;
  } finally { conexion.release(); }
}

const elegible = usuario => usuario && Number(usuario.activo) === 1
  && Number(usuario.correo_verificado) === 1
  && Number.isSafeInteger(Number(usuario.sesion_version)) && Number(usuario.sesion_version) >= 0;

// La cuota se aplica también a correos inexistentes. Guarda un HMAC, no el correo.
// Las tres fechas hacen que el límite sea una hora móvil, incluso entre procesos.
async function reservarSolicitud(conexion, correoHash) {
  await conexion.execute(`/* recuperacion:crear-limite */
    INSERT IGNORE INTO limites_recuperacion (correo_hash) VALUES (?)`, [correoHash]);
  const [[limite]] = await conexion.execute(`/* recuperacion:leer-limite */
    SELECT TIMESTAMPDIFF(SECOND, ultimo_envio, NOW()) AS desde_ultimo,
           TIMESTAMPDIFF(SECOND, antepenultimo_envio, NOW()) AS desde_tercero
    FROM limites_recuperacion WHERE correo_hash = ? FOR UPDATE`, [correoHash]);
  const esperaCorta = limite.desde_ultimo === null ? 0 : Math.max(0, 60 - Number(limite.desde_ultimo));
  const esperaHora = limite.desde_tercero === null ? 0 : Math.max(0, 3600 - Number(limite.desde_tercero));
  const esperar = Math.max(esperaCorta, esperaHora);
  if (esperar > 0) return Math.ceil(esperar);
  await conexion.execute(`/* recuperacion:consumir-limite */
    UPDATE limites_recuperacion
    SET antepenultimo_envio = penultimo_envio, penultimo_envio = ultimo_envio, ultimo_envio = NOW()
    WHERE correo_hash = ?`, [correoHash]);
  return 0;
}

export async function solicitarRecuperacion(db, datos, secreto) {
  secretoValido(secreto);
  const solicitud = randomBytes(32).toString('hex');
  const solicitudHash = hash(solicitud);
  const codigo = String(randomInt(0, 1000000)).padStart(6, '0');
  const nonce = randomBytes(32).toString('hex');
  const correoHash = digest(secreto, 'volunturno-recuperacion-correo-v1', datos.correo);
  return transaccion(db, async conexion => {
    const esperar = await reservarSolicitud(conexion, correoHash);
    if (esperar) return { limitado: true, reintentar_en: esperar };
    const [[usuario]] = await conexion.execute(`/* recuperacion:usuario-correo */
      SELECT id_usuario, activo, correo_verificado, sesion_version
      FROM usuarios WHERE correo = ? FOR UPDATE`, [datos.correo]);
    // Mismo cuerpo público y solicitud aleatoria si no se puede recuperar la cuenta.
    if (!elegible(usuario)) return { solicitud, envio: null };
    await conexion.execute(`/* recuperacion:consumir-codigos */
      UPDATE codigos_recuperacion SET usado_en = NOW(), autorizacion_hash = NULL,
        autorizacion_vence_en = NULL WHERE id_usuario = ? AND usado_en IS NULL`, [usuario.id_usuario]);
    await conexion.execute(`/* recuperacion:crear-codigo */
      INSERT INTO codigos_recuperacion
        (id_usuario, solicitud_hash, codigo_hash, nonce, sesion_version, vence_en)
      VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
    [usuario.id_usuario, solicitudHash, codigoDigest(secreto, nonce, solicitudHash, codigo), nonce, usuario.sesion_version]);
    return { solicitud, envio: { correo: datos.correo, codigo, idioma: datos.idioma } };
  });
}

export async function verificarRecuperacion(db, datos, secreto) {
  secretoValido(secreto);
  const solicitudHash = hash(datos.solicitud);
  const [[referencia]] = await db.execute(`/* recuperacion:referencia-solicitud */
    SELECT id_usuario FROM codigos_recuperacion WHERE solicitud_hash = ?`, [solicitudHash]);
  if (!referencia) return null;
  return transaccion(db, async conexion => {
    // El orden usuario → código coincide con emisión, cambio y restablecimiento.
    const [[usuario]] = await conexion.execute(`/* recuperacion:usuario-id */
      SELECT id_usuario, activo, correo_verificado, sesion_version FROM usuarios
      WHERE id_usuario = ? FOR UPDATE`, [referencia.id_usuario]);
    const [[registro]] = await conexion.execute(`/* recuperacion:leer-codigo */
      SELECT id_codigo, codigo_hash, nonce, intentos, sesion_version,
        usado_en, verificado_en, (vence_en > NOW()) AS vigente
      FROM codigos_recuperacion WHERE solicitud_hash = ? AND id_usuario = ? FOR UPDATE`,
    [solicitudHash, referencia.id_usuario]);
    if (!elegible(usuario) || !registro || registro.usado_en || registro.verificado_en
      || !Number(registro.vigente) || Number(registro.intentos) >= RECUPERACION.intentos
      || Number(registro.sesion_version) !== Number(usuario.sesion_version)) return null;
    const esperado = codigoDigest(secreto, registro.nonce, solicitudHash, datos.codigo);
    const valido = hex64(registro.codigo_hash)
      && timingSafeEqual(Buffer.from(registro.codigo_hash, 'hex'), Buffer.from(esperado, 'hex'));
    if (!valido) {
      await conexion.execute(`/* recuperacion:fallar-intento */
        UPDATE codigos_recuperacion SET intentos = intentos + 1 WHERE id_codigo = ?`, [registro.id_codigo]);
      // No lanzar aquí: devolver null permite COMMIT del contador de intentos.
      return null;
    }
    const token = randomBytes(32).toString('hex');
    await conexion.execute(`/* recuperacion:autorizar */
      UPDATE codigos_recuperacion SET verificado_en = NOW(), autorizacion_hash = ?,
        autorizacion_vence_en = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE id_codigo = ?`,
    [hash(token), registro.id_codigo]);
    return token;
  });
}

export async function restablecerPassword(db, datos, hashear) {
  const tokenHash = hash(datos.token);
  const [[referencia]] = await db.execute(`/* recuperacion:referencia-token */
    SELECT id_usuario FROM codigos_recuperacion WHERE autorizacion_hash = ?
      AND usado_en IS NULL AND autorizacion_vence_en > NOW()`, [tokenHash]);
  if (!referencia) return false;
  // bcrypt fuera del bloqueo. La autorización y versión se comprueban otra vez dentro.
  const passwordHash = await hashear(datos.password);
  return transaccion(db, async conexion => {
    const [[usuario]] = await conexion.execute(`/* recuperacion:usuario-id */
      SELECT id_usuario, activo, correo_verificado, sesion_version FROM usuarios
      WHERE id_usuario = ? FOR UPDATE`, [referencia.id_usuario]);
    const [[registro]] = await conexion.execute(`/* recuperacion:leer-autorizacion */
      SELECT id_codigo, sesion_version, usado_en, verificado_en,
        (autorizacion_vence_en > NOW()) AS vigente FROM codigos_recuperacion
      WHERE autorizacion_hash = ? AND id_usuario = ? FOR UPDATE`, [tokenHash, referencia.id_usuario]);
    if (!elegible(usuario) || !registro || registro.usado_en || !registro.verificado_en
      || !Number(registro.vigente) || Number(registro.sesion_version) !== Number(usuario.sesion_version)) return false;
    const [resultado] = await conexion.execute(`/* recuperacion:cambiar-password */
      UPDATE usuarios SET password_hash = ?, requiere_cambio_password = 0,
        sesion_version = sesion_version + 1 WHERE id_usuario = ? AND sesion_version = ?`,
    [passwordHash, usuario.id_usuario, usuario.sesion_version]);
    if (resultado.affectedRows !== 1) throw new Error('RECUPERACION_CAMBIO_NO_APLICADO');
    await conexion.execute(`/* recuperacion:consumir-codigos */
      UPDATE codigos_recuperacion SET usado_en = NOW(), autorizacion_hash = NULL,
        autorizacion_vence_en = NULL WHERE id_usuario = ? AND usado_en IS NULL`, [usuario.id_usuario]);
    await conexion.execute(`/* recuperacion:consumir-tokens-anteriores */
      UPDATE tokens_cuenta SET usado_en = NOW()
      WHERE id_usuario = ? AND tipo = 'recuperar' AND usado_en IS NULL`, [usuario.id_usuario]);
    return true;
  });
}
