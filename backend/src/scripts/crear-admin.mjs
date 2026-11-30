// Uso: desde backend ejecutar: node src/scripts/crear-admin.mjs
// Se ejecuta SOLO localmente. No se registra como ruta HTTP.
import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from '../config/db.mjs';

const rl = readline.createInterface({ input: stdin, output: stdout });

try {
  const [admins] = await db.execute(
    "SELECT COUNT(*) AS total FROM usuarios WHERE rol = 'admin'"
  );
  if (Number(admins[0].total) > 0) {
    console.log('Ya existe un administrador. No se creó otra cuenta.');
  } else {
    const nombre = (await rl.question('Nombre del administrador: ')).trim();
    const apellido = (await rl.question('Apellido del administrador: ')).trim();
    const correo = (await rl.question('Correo del administrador: ')).trim().toLowerCase();

    if (!nombre || nombre.length > 100 || !apellido || apellido.length > 100) {
      throw new Error('Nombre y apellido son obligatorios (máximo 100 caracteres).');
    }
    if (correo.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      throw new Error('El correo no es válido.');
    }
    const [existentes] = await db.execute('SELECT id_usuario FROM usuarios WHERE correo = ? LIMIT 1', [correo]);
    if (existentes.length) {
      throw new Error('El correo ya está registrado. Usa un correo distinto: no cambiaremos roles existentes.');
    }

    const claveTemporal = 'Tmp-' + randomBytes(18).toString('base64url') + 'Aa1!';
    const hash = await bcrypt.hash(claveTemporal, 12);
    const [r] = await db.execute(
      `INSERT INTO usuarios
        (nombre, apellido, correo, password_hash, rol, activo, requiere_cambio_password)
       VALUES (?, ?, ?, ?, 'admin', 1, 1)`,
      [nombre, apellido, correo, hash]
    );
    console.log('\nAdministrador creado (ID: ' + r.insertId + ')');
    console.log('Correo: ' + correo);
    console.log('Contraseña temporal (guardar en privado): ' + claveTemporal);
    console.log('El usuario debe cambiar la contraseña al iniciar sesión.');
  }
} catch (error) {
  console.error('ERROR:', error.message);
  process.exitCode = 1;
} finally {
  rl.close();
  await db.end();
}
