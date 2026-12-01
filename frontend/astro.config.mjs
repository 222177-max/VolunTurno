// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  vite: {
    plugins: [tailwindcss(), {
      name: 'volunturno-actividad24-prueba', apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url || '/', 'http://localhost');
          if (url.pathname !== '/__vt24-test-500' || req.method !== 'GET') return next();
          res.statusCode = url.searchParams.get('fallo') === '1' ? 500 : 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ prueba: true, ok: res.statusCode === 200 }));
        });
      }
    }]
  }
});