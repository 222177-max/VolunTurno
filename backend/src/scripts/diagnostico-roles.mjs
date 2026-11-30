// Lectura segura: NO cambia usuarios, tablas ni contraseñas.
import 'dotenv/config';
import db from '../config/db.mjs';

try {
  const [columna] = await db.execute("SHOW COLUMNS FROM usuarios LIKE 'rol'");
  const [roles] = await db.execute('SELECT rol, COUNT(*) AS total FROM usuarios GROUP BY rol');
  const [tablas] = await db.execute(`
    SELECT table_name AS nombre
    FROM information_schema.tables
    WHERE table_schema = DATABASE()
      AND table_name IN ('organizaciones', 'miembros_organizacion',
                         'solicitudes_organizacion', 'schema_migrations')
    ORDER BY table_name
  `);
  console.log('===== DIAGNÓSTICO VOLUNTURNO =====');
  console.log('Tipos de rol:', columna[0]?.Type || 'NO ENCONTRADO');
  console.log('Cantidad de cuentas por rol:');
  console.table(roles);
  console.log('Tablas de organizaciones/migración disponibles:');
  console.table(tablas);
  if (tablas.some(t => t.nombre === 'schema_migrations')) {
    const [historial] = await db.execute(
      "SELECT nombre, aplicada_en FROM schema_migrations ORDER BY nombre"
    );
    console.log('Historial de migraciones:');
    console.table(historial);
  }
  console.log('Diagnóstico terminado. No se modificó ningún dato.');
} catch (error) {
  console.error('No se pudo completar el diagnóstico:', error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
