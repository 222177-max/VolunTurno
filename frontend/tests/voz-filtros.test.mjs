import test from 'node:test';import assert from 'node:assert/strict';import {filtroVoz as f} from '../src/utils/voz-filtros.mjs';
test('organizacion conserva nombre',()=>assert.deepEqual(f('Busca la organización Guardianes del Agua','admin').fields,{'organizaciones-buscar':'Guardianes del Agua'}));
test('usuarios y coordinadores',()=>{assert.equal(f('Muéstrame los usuarios activos','admin').fields['usuarios-estado-filtro'],'activo');assert.equal(f('Filtra los coordinadores','admin').fields['usuarios-grupo'],'coordinador');});
test('turnos publicados',()=>assert.equal(f('Muéstrame los turnos publicados','coordinador').fields['tg-estado'],'publicado'));
test('eventos y cupos',()=>assert.deepEqual(f('Busca eventos de reforestación con cupos disponibles','voluntario').fields,{'vt-busqueda':'reforestación','vt-cupos':true}));
test('roles y entradas privadas',()=>{assert.equal(f('Busca usuarios activos','voluntario').error,true);assert.equal(f('Busca usuarios a@b.com','admin').error,true);assert.equal(f('Abrir usuarios','admin'),null);});
