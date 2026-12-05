import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { validarMetadatos, procesarFoto, MAX_FOTO, relojPeru, parametrosPublicos, FILTRO_PUBLICO } from '../src/services/eventos.mjs';
const foto = {mime:'image/jpeg',base64:'AAAA'};
const publico={descripcion_publica:'Jornada de limpieza del río.',categoria:'medio_ambiente',visibilidad:'publico',destacado:true,foto};
test('turnos anteriores conservan el contrato privado',()=>assert.deepEqual(validarMetadatos({}),{descripcion_publica:null,categoria:null,visibilidad:'privado',destacado:false,foto:null}));
test('público completo y destacado',()=>assert.deepEqual(validarMetadatos(publico),publico));
for(const [nombre,cambio,codigo] of [
 ['visibilidad desconocida',{visibilidad:'todos'},'metadatos'],['destacado privado',{visibilidad:'privado'},'metadatos'],['destacado no booleano',{destacado:'true'},'metadatos'],['categoría desconocida',{categoria:'otra'},'metadatos'],['descripción no textual',{descripcion_publica:123},'metadatos'],['descripción extensa',{descripcion_publica:'a'.repeat(1001)},'metadatos'],['descripción corta',{descripcion_publica:'hola'},'publico'],['sin foto',{foto:null},'publico'],['sin categoría',{categoria:null},'publico']]) {
 test(nombre,()=>assert.throws(()=>validarMetadatos({...publico,...cambio}),{codigo}));
}
test('foto opcional privada',async()=>assert.equal(await procesarFoto(null),null));
for(const [nombre,entrada] of [['SVG',{mime:'image/svg+xml',base64:'AAAA'}],['base64 inválido',{mime:'image/jpeg',base64:'!!!!'}],['archivo falso',foto],['límite de bytes',{mime:'image/png',base64:Buffer.alloc(MAX_FOTO+1).toString('base64')}],['tipo incorrecto',[]]]) test(nombre,async()=>assert.rejects(procesarFoto(entrada),{codigo:'foto'}));
for(const format of ['jpeg','png','webp']) test('decodifica y convierte '+format+' a JPEG',async()=>{
 const bytes=await sharp({create:{width:1600,height:1000,channels:3,background:'#047857'}}).toFormat(format).withMetadata().toBuffer();
 const resultado=await procesarFoto({mime:'image/'+format,base64:bytes.toString('base64')});
 const meta=await sharp(resultado).metadata();assert.equal(meta.format,'jpeg');assert.ok(meta.width<=1440&&meta.height<=900);assert.equal(meta.exif,undefined);
});
test('rechaza MIME falsificado',async()=>{const bytes=await sharp({create:{width:5,height:5,channels:3,background:'red'}}).png().toBuffer();await assert.rejects(procesarFoto({mime:'image/jpeg',base64:bytes.toString('base64')}),{codigo:'foto'});});
test('rechaza más de 20 megapíxeles',async()=>{const bytes=await sharp({create:{width:5000,height:4100,channels:3,background:'red'}}).jpeg().toBuffer();await assert.rejects(procesarFoto({mime:'image/jpeg',base64:bytes.toString('base64')}),{codigo:'foto'});});
test('fecha y hora de Perú al cambiar de día UTC',()=>{const fecha=new Date('2026-12-05T02:00:00Z');assert.deepEqual(relojPeru(fecha),['2026-12-04','21:00:00']);assert.deepEqual(parametrosPublicos(fecha),['2026-12-04','2026-12-04','21:00:00']);});
test('filtro compartido exige publicación, visibilidad, organización activa y fecha futura',()=>{for(const parte of ["t.estado = 'publicado'","t.visibilidad = 'publico'",'o.activo = 1','t.fecha > ?','t.hora_inicio >= ?','t.foto_evento IS NOT NULL'])assert.ok(FILTRO_PUBLICO.includes(parte));});
