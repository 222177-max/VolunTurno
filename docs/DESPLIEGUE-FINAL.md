# VolunTurno — entrega consolidada y despliegue

Base: Proyecto(6).zip (hasta 4F.3b.4). No repetir los parches previos. Se mantienen Astro, lockfiles y las migraciones anteriores. La nueva migración 013 registra el origen de una asignación grupal. El estado individual se conserva aunque alguien abandone su equipo.

## 1. Validar en Windows

Respaldar MySQL y el directorio de trabajo; cerrar los servidores. Desde la raíz:

```cmd
git -c core.whitespace=cr-at-eol apply --check --ignore-space-change "%USERPROFILE%\Downloads\volunturno-parche-final-despliegue.patch"
git -c core.whitespace=cr-at-eol apply --ignore-space-change "%USERPROFILE%\Downloads\volunturno-parche-final-despliegue.patch"
git diff --check
cd backend
npm run db:prepare
npm test
```

No volver a ejecutar los comandos de aplicación si ya se aplicó el parche. Si las migraciones detectan un checksum distinto o falta un historial, detenerse y revisar; no usar baseline ni borrar tablas a ciegas. Se necesitan las credenciales de migración ya configuradas, separadas de las de ejecución. En otra terminal:

```cmd
cd frontend
npm test
npm run build
```

Requiere Node compatible con el engines del proyecto (Node 24 recomendado). Si la instalación no es válida para el sistema operativo, ejecutar `npm ci --include=optional` en cada carpeta, sin actualizar dependencias ni lockfiles. Para desarrollo iniciar `npm start` en backend y `npm run dev` en frontend. Para probar la entrega del mismo origen, detener ambos, compilar de nuevo y ejecutar:

```cmd
cd frontend
set "PUBLIC_API_URL=/"
npm run build
set "PUBLIC_API_URL="
cd ..\backend
set "SERVE_FRONTEND=1"
set "FRONTEND_URL=http://localhost:3006"
set "NODE_ENV=development"
npm start
```

Abrir http://localhost:3006 y http://localhost:3006/healthz (estado ok). Al terminar, Ctrl+C y limpiar las variables de esa terminal (`set "SERVE_FRONTEND="`, `set "FRONTEND_URL="`, `set "NODE_ENV="`). El preview de Astro solo no incluye el backend. Si se usa un .env en frontend con una URL local, el valor explícito `/` lo reemplaza durante el build.

## 2. Antes de publicar

- Revisar `git status`, `git diff`, archivos nuevos y que `.env`, dumps, ZIP, claves y datos de personas reales no estén versionados. No hacer `git add .` indiscriminadamente. Rotar credenciales compartidas anteriormente (JWT, SMTP, OAuth, Gemini y MySQL según corresponda). Guardar la nueva configuración solo como variables privadas.
- Probar los tres roles con datos ficticios: autenticación y sesión, favoritos, evento público propio/externo/sin afiliación, solicitud y aprobación, cupos, choque de horarios, asistencia de invitados, inicio/cancelación/reprogramación, reemplazo aceptado/rechazado, equipo con miembros disponibles y equipo con un miembro no disponible (ninguna asignación parcial), salida de equipo preservando turno. Comprobar que coordinadores no pueden administrar otra organización.
- Verificar OAuth desde catálogo, confirmación/recuperación de correo, asistente de voz y PWA. Las plantillas de avisos principales se localizan en inglés; los textos de usuario y notificaciones históricas desconocidas no se traducen automáticamente; quedan pendientes traducciones auténticas al quechua.
- Ejecutar Lighthouse en producción, no con el servidor Astro dev. Probar móvil y escritorio, sin extensiones, 3 corridas por pantalla, conservar la mediana. Objetivo >=90 en rendimiento, accesibilidad, buenas prácticas y SEO donde corresponda. Páginas privadas no necesitan indexación. Registrar LCP, CLS, TBT, contraste, teclado y foco. Revisar 360/390/768/1366px. Si el objetivo no se cumple, corregir la causa medida, no ocultar controles ni datos para aumentar el puntaje.

## 3. Railway: un servicio web + MySQL

Usar el repositorio con raíz en VolunTurno y el Dockerfile de este parche. Si el repositorio incluye una carpeta padre, configurar la raíz de servicio de acuerdo a ello. Añadir MySQL, generar dominio del servicio web, y establecer las variables de servicio:

| Variable | Valor |
|---|---|
| NODE_ENV | production |
| SERVE_FRONTEND | 1 |
| FRONTEND_URL | https:// + dominio público real (sin barra final) |
| TRUST_PROXY_HOPS | 1 si el proxy de Railway es el único proxy confiable; verificar antes de usar |
| DB_HOST | referencia a MYSQLHOST del servicio MySQL |
| DB_PORT | referencia a MYSQLPORT |
| DB_NAME | referencia a MYSQLDATABASE |
| DB_USER / DB_PASSWORD | cuenta de ejecución limitada a operaciones necesarias |
| DB_MIGRATION_USER / DB_MIGRATION_PASSWORD | cuenta con privilegios de migración, controlada |
| JWT_SECRET | secreto aleatorio nuevo (mínimo 32 caracteres) |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | credenciales nuevas o revisadas |
| GOOGLE_REDIRECT_URI | https://DOMINIO/api/auth/google/callback |
| GEMINI_API_KEY / GEMINI_MODEL | clave privada y modelo habilitado en tu cuenta |
| REGISTRO_CORREO_MODO | smtp |
| SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM | proveedor de correo y credenciales privadas |

Railway puede asignar PORT automáticamente: no fijar un puerto distinto. El preDeployCommand de railway.toml ejecuta `npm run db:prepare`; si falla, revisar el log antes de publicar. `/healthz` verifica conexión con la base. La configuración actual sirve frontend estático y API desde el mismo origen HTTPS. No hace falta otro servicio frontend. Añadir el origen HTTPS y callback exacto en Google Cloud; configurar usuarios de prueba si la app OAuth sigue en testing. Verificar SMTP con el alojamiento: Railway restringe SMTP según plan; si no está permitido, elegir un plan/proveedor compatible o integrar un proveedor de correo por HTTPS (no incorporado en este parche). No simular entregas como si fueran reales.

Documentación oficial: https://docs.railway.com/guides/mysql ; https://docs.railway.com/guides/dockerfiles ; https://docs.railway.com/guides/pre-deploy-command ; https://docs.railway.com/guides/email .

Crear administrador inicial desde una terminal autorizada en el servicio con `node src/scripts/crear-admin.mjs`, cambiar la contraseña temporal inmediatamente y no compartir una cuenta privilegiada permanente. Para pruebas usar datos sintéticos; no importar el respaldo completo de la base personal. El seed actual exige base local, por diseño. Si se necesita cargar todas las imágenes y datos demo, generar una base ficticia independiente local con el esquema actualizado, comprobar que no contiene usuarios reales, exportar solo los datos sintéticos y cargar en una base aislada de auditoría. Revisar claves foráneas e IDs antes de importar; no mezclar con datos de producción. Utilizar cuentas de prueba de mínimo privilegio y contraseñas únicas.

## 4. Límites de esta entrega

Pruebas unitarias ejecutadas en la copia: 340 frontend aprobadas; 257 backend aprobadas y un archivo de tests bloqueado por Sharp nativo Linux ausente. La instalación del ZIP es Windows; el build Astro está bloqueado aquí por Rollup nativo Linux ausente. No se ha ejecutado MySQL, Docker, Lighthouse ni el despliegue remoto en esta sesión. No se garantiza el objetivo de 90 sin medición real. El gzip precompila JS/CSS y los assets con hash tienen cache inmutable; la API de sesión no se almacena en caché. La asignación de equipo es atómica, envía avisos individuales y requiere confirmación de cada voluntario. La salida de equipo no revoca las asignaciones. La revisión final con datos reales de prueba es obligatoria antes de publicar.
