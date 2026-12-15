
import test from 'node:test';
import assert from 'node:assert/strict';
import { filtrosPublicos } from '../src/services/paginacion-4d1.mjs';

test('catalogo aplica comparacion Unicode sin distinguir tildes ni mayusculas',()=>{
    for(const buscar of ['reforestacion','Reforestación','REFORESTACIÓN']){
        const f=filtrosPublicos({buscar},()=>true);

        assert.match(
            f.sql,
            /LOCATE\(CONVERT\(\? USING utf8mb4\) COLLATE utf8mb4_unicode_ci/
        );

        assert.equal(
            (f.sql.match(/COLLATE utf8mb4_unicode_ci/g)||[]).length,
            2
        );

        assert.deepEqual(f.params,[buscar]);
    }
});

test('busqueda conserva filtros y orden de parametros',()=>{
    const f=filtrosPublicos({
        buscar:'reforestacion Abancay',
        categoria:'medio_ambiente',
        organizacion:'3'
    },()=>true);

    assert.deepEqual(
        f.params,
        ['medio_ambiente',3,'reforestacion','Abancay']
    );

    assert.equal((f.sql.match(/LOCATE/g)||[]).length,2);
});

test('busqueda sigue usando parametros, no interpolacion',()=>{
    const buscar="' OR 1=1 --";
    const f=filtrosPublicos({buscar},()=>true);

    assert.equal(f.sql.includes('OR 1=1'),false);
    assert.deepEqual(f.params,["'","OR","1=1","--"]);
});
