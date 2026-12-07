import test from 'node:test';
import assert from 'node:assert/strict';
import { resolverApi } from '../src/utils/api-base.mjs';
test('producción usa mismo origen y desarrollo conserva puerto',()=>{assert.equal(resolverApi(undefined,true),'');assert.equal(resolverApi(undefined,false),'http://localhost:3006');assert.equal(resolverApi('/',false),'');});
test('origen explícito validado',()=>{assert.equal(resolverApi('https://demo.example/'),'https://demo.example');for(const valor of ['ftp://example.com','https://user:pass@example.com','https://example.com/api','https://example.com/?q=1'])assert.throws(()=>resolverApi(valor));});
import { localizarAviso } from '../src/utils/notificaciones-ui.mjs';
test('aviso localizado sin modificar título del evento ni original',()=>{const aviso={titulo:'Nueva asignación de equipo',mensaje:'Tu equipo recibió el turno «Limpieza». Confirma tu participación en Mis turnos.'};assert.equal(localizarAviso(aviso,'en').mensaje,'Your team was assigned to “Limpieza”. Confirm your participation in My shifts.');assert.equal(localizarAviso(aviso,'es'),aviso);assert.equal(localizarAviso(aviso,'qu'),aviso);assert.equal(aviso.titulo,'Nueva asignación de equipo');});
test('notificación desconocida preserva texto de usuario',()=>{const aviso={titulo:'Mensaje personal',mensaje:'Hola mundo'};assert.deepEqual(localizarAviso(aviso,'en'),aviso);});
