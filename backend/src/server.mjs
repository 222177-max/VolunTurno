import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { servirComprimidos } from './services/estaticos.mjs';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import db from './config/db.mjs';
import { cancelarTurnosSinCobertura } from './services/ciclo-turnos.mjs';
import { origenFrontend, protegerApi, errorApi } from './services/seguridad-http.mjs';

import authRouter from './routes/auth.mjs';
import turnosRouter from './routes/turnos.mjs';
import personalRouter from './routes/personal.mjs';
import asignacionesRouter from './routes/asignaciones.mjs';
import voluntarioRouter from './routes/voluntario.mjs';
import adminRouter from './routes/admin.mjs';
import dashboardRouter from './routes/dashboard.mjs';
import equiposRouter from './routes/equipos.mjs';
import asistenciaRouter from './routes/asistencia.mjs';
import reemplazosRouter from './routes/reemplazos.mjs';
import organizacionRouter from './routes/organizacion.mjs';
import iaRouter from './routes/ia.mjs';
import solicitudesRouter from './routes/solicitudes.mjs';
import participacionRouter from './routes/participacion.mjs';
import reemplazoParesRouter from './routes/reemplazo-pares.mjs';
import evaluacionIHCRouter from './routes/evaluacion-ihc.mjs';

const app = express();
const PORT = Number(process.env.PORT) || 3006;

// ========================================
// CONFIGURACIÓN DE SEGURIDAD
// ========================================

// Comprobar que exista la clave de sesión
if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32
) {
  console.error('ERROR: Configura JWT_SECRET en .env');
  process.exit(1);
}

// Permitir comunicación con Astro y rechazar escrituras de orígenes no autorizados.
const frontend = origenFrontend(process.env.FRONTEND_URL);
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS) {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1 || hops > 3) throw new Error('TRUST_PROXY_HOPS inválido');
  app.set('trust proxy', hops);
}
if (process.env.NODE_ENV === 'production' && !frontend.startsWith('https://')) throw new Error('FRONTEND_URL debe usar HTTPS en producción');
app.get('/healthz', async (_req,res)=>{
  res.set('Cache-Control','no-store');
  try { await db.query('SELECT 1'); res.json({estado:'ok'}); }
  catch { res.status(503).json({estado:'error'}); }
});
app.use('/api', protegerApi(frontend));
app.use(cors({
  origin: frontend,
  credentials: true
}));

// Leer JSON enviado por el frontend
const leerJSON = express.json({ limit: '100kb' });
app.use((req,res,next)=>{
  // Solo crear turno admite un cuerpo mayor, después de autenticar en su ruta.
  if(req.method==='POST' && /^\/api\/turnos\/?$/i.test(req.path)) return next();
  return leerJSON(req,res,next);
});

// Leer cookies de sesión
app.use(cookieParser());

// ========================================
// RUTAS DEL SISTEMA VOLUNTURNO
// ========================================

// 1. AUTENTICACIÓN DE USUARIOS
app.use('/api/auth', authRouter);

// 2. GESTIÓN DE TURNOS
app.use('/api/turnos', turnosRouter);

// 3. GESTIÓN DE PERSONAL
// Funcionalidades del coordinador
app.use('/api/personal', personalRouter);

// 4. GESTIÓN DE ASIGNACIONES
// Asignación de voluntarios a turnos
app.use('/api/asignaciones', asignacionesRouter);

// 5. PORTAL DEL VOLUNTARIO
// Turnos, disponibilidad, perfil y notificaciones
app.use('/api/voluntario', voluntarioRouter);

app.use('/api/admin', adminRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/equipos', equiposRouter);
app.use('/api/asistencia', asistenciaRouter);
app.use('/api/reemplazos', reemplazosRouter);
app.use('/api/organizacion', organizacionRouter);
app.use('/api/ia', iaRouter);
app.use('/api/solicitudes', solicitudesRouter);
app.use('/api/ihc', evaluacionIHCRouter);
app.use('/api/participacion', participacionRouter);
app.use('/api/reemplazos-pares', reemplazoParesRouter);

// ========================================
// RUTA TÉCNICA DE ESTADO DE VOLUNTURNO
// ========================================

app.get('/api/volunturno/estado', async (req, res) => {
  try {
    const [usuarios] = await db.execute(
      'SELECT COUNT(*) AS total FROM usuarios'
    );

    const [turnos] = await db.execute(
      'SELECT COUNT(*) AS total FROM turnos'
    );

    return res.json({
      estado: 'ok',
      proyecto: 'VolunTurno',
      backend: 'Node.js + Express',
      baseDeDatos: 'MySQL conectado correctamente',
      usuariosRegistrados: usuarios[0].total,
      turnosRegistrados: turnos[0].total
    });

  } catch (error) {
    console.error('Error MySQL:', error.message);

    return res.status(503).json({
      estado: 'error',
      mensaje: 'No se pudo consultar MySQL.'
    });
  }
});

app.use('/api', errorApi);
app.use('/api', (_req,res)=>res.status(404).json({estado:'error',mensaje:'Ruta no encontrada.'}));

// Un único servicio público: HTML estático de Astro + API en el mismo dominio.
if (process.env.SERVE_FRONTEND === '1') {
  const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
  if (!existsSync(join(dist,'index.html'))) throw new Error('Compila primero frontend (npm run build).');
  app.use(servirComprimidos(dist));
  app.use(express.static(dist, {extensions:['html'], setHeaders(res,path){
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options','DENY');
    if (path.includes(`${process.platform==='win32'?'\\':'/'}_astro`)) res.setHeader('Cache-Control','public, max-age=31536000, immutable');
    else if (path.endsWith('.html') || path.endsWith('sw.js') || path.endsWith('.webmanifest')) res.setHeader('Cache-Control','no-cache');
    else res.setHeader('Cache-Control','public, max-age=3600');
  }}));
  app.use((_req,res)=>res.status(404).sendFile(join(dist,'404.html')));
}

// ========================================
// INICIAR BACKEND
// ========================================

async function iniciarServidor() {
  try {
    // Verificar conexión con MySQL
    await db.query('SELECT 1');

    app.listen(PORT, '0.0.0.0', () => {
      let revisandoCiclo=false;
      const revisarCiclo=async()=>{if(revisandoCiclo)return;revisandoCiclo=true;try{await cancelarTurnosSinCobertura(db);}catch(e){console.error('Revisión de turnos:',e.code||e.name);}finally{revisandoCiclo=false;}};
      void revisarCiclo();
      setInterval(revisarCiclo,60000).unref();
      console.log('================================');
      console.log('       VOLUNTURNO BACKEND');
      console.log('================================');
      console.log('MySQL conectado correctamente');
      console.log(`API: http://localhost:${PORT}`);
      console.log(
        `Estado: http://localhost:${PORT}/api/volunturno/estado`
      );
      console.log('Autenticación: configurada');
      console.log('Turnos: configurados');
      console.log('Personal (voluntarios): configurado');
      console.log('Asignaciones: configuradas');
      console.log('Portal del voluntario: configurado');
      console.log('================================');
    });

  } catch (error) {
    console.error('Error de conexión:', error.message);
    process.exit(1);
  }
}

iniciarServidor();
