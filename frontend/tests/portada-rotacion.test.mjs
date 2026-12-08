import test from 'node:test';
import assert from 'node:assert/strict';
import { paginaCircular, permiteRotacion, ROTACION_MS } from '../src/utils/portada-destacados.mjs';
test('portada rota cada cinco segundos y vuelve al inicio',()=>{
 assert.equal(ROTACION_MS,5000);assert.equal(paginaCircular(25,25,1),1);assert.equal(paginaCircular(1,25,-1),25);assert.equal(paginaCircular(1,25,1),2);assert.equal(paginaCircular(1,1,1),1);
});
test('portada solo rota si hay paginas, esta visible y no hay interaccion',()=>{
 const base={estado:'success',paginas:25,pausado:false,encima:false,foco:false,visible:true,documentoVisible:true};
 assert.equal(permiteRotacion(base),true);
 for(const cambio of [{estado:'loading'},{estado:'error'},{paginas:1},{pausado:true},{encima:true},{foco:true},{visible:false},{documentoVisible:false}])assert.equal(permiteRotacion({...base,...cambio}),false);
});
