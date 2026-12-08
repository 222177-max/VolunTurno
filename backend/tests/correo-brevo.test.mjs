import test from 'node:test';
import assert from 'node:assert/strict';
import { opcionesBrevo, enviarBrevo } from '../src/services/correo-brevo.mjs';
import { configuracionRegistro } from '../src/services/registro.mjs';
const env={NODE_ENV:'production',FRONTEND_URL:'https://vt.example.test',REGISTRO_CORREO_MODO:'brevo',BREVO_API_KEY:'fake-test-key-123456789',BREVO_FROM_EMAIL:'sender@example.test'};
const m={to:'ana@example.test',subject:'VolunTurno | Codigo',html:'<p>012345</p>'};
test('Brevo exige configuracion valida y origen HTTPS correcto',()=>{
  assert.deepEqual(configuracionRegistro(env,'1.2.3.4',env.FRONTEND_URL),{modo:'brevo',base:env.FRONTEND_URL});
  assert.equal(configuracionRegistro(env,'1.2.3.4','https://otro.test'),null);
  assert.equal(configuracionRegistro({...env,FRONTEND_URL:'http://vt.example.test'},'1.2.3.4','http://vt.example.test'),null);
  for(const cambio of [{BREVO_API_KEY:''},{BREVO_API_KEY:'test\ninvalid-key-123456789'},{BREVO_FROM_EMAIL:'x@test.test\nBcc:y@test.test'}]){
    assert.throws(()=>opcionesBrevo({...env,...cambio}));
    assert.equal(configuracionRegistro({...env,...cambio},'1.2.3.4',env.FRONTEND_URL),null);
  }
});
test('Brevo usa HTTPS fijo, secreto en cabecera y no sigue redirecciones',async()=>{
  const r=await enviarBrevo(m,env,async(url,req)=>{
    assert.equal(url,'https://api.brevo.com/v3/smtp/email'); assert.equal(req.method,'POST'); assert.equal(req.redirect,'error'); assert.ok(req.signal instanceof AbortSignal);
    assert.equal(req.headers['api-key'],env.BREVO_API_KEY); assert.ok(!req.body.includes(env.BREVO_API_KEY));
    assert.deepEqual(JSON.parse(req.body),{sender:{name:'VolunTurno',email:env.BREVO_FROM_EMAIL},to:[{email:m.to}],subject:m.subject,htmlContent:m.html});
    return new Response(JSON.stringify({messageId:'test-id'}),{status:201});
  }); assert.deepEqual(r,{modo:'brevo',aceptado:true});
});
test('Brevo rechaza respuesta HTTP y no expone cuerpo privado ni reintenta',async()=>{
  for(const status of [200,400,401,403,429,500]){
    let llamadas=0; await assert.rejects(enviarBrevo(m,env,async()=>{llamadas++;return new Response('private-body',{status});}),{message:'CORREO_BREVO_ENVIO_NO_CONFIRMADO'}); assert.equal(llamadas,1);
  }
});
test('Brevo no declara aceptacion sin identificador o ante error de red',async()=>{
  for(const fn of [async()=>new Response('{}',{status:201}),async()=>new Response('bad json',{status:201}),async()=>{throw Error('private error');}]) await assert.rejects(enviarBrevo(m,env,fn),{message:'CORREO_BREVO_ENVIO_NO_CONFIRMADO'});
});
test('Brevo no envia destinatario, asunto o adjunto invalido',async()=>{
  for(const datos of [{to:'x@a.test\nBcc:y@b.test'},{subject:'a\nb'},{attachments:[]},{html:''}]) await assert.rejects(enviarBrevo({...m,...datos},env,async()=>assert.fail('No debe enviar')),{message:'CORREO_BREVO_DATOS_INVALIDOS'});
});

test('integracion correo de cuentas usa plantilla real y no abre SMTP en modo Brevo',async()=>{
  const { enviarCorreoCuenta }=await import('../src/services/correo-cuentas.mjs');
  for(const datos of [{tipo:'registro-codigo',correo:m.to,codigo:'012345'},{tipo:'recuperacion',correo:m.to,codigo:'012345'},{tipo:'registro-enlace',correo:m.to,enlace:`https://vt.example.test/activar-cuenta#token=${'a'.repeat(64)}`}]) {
    const resultado=await enviarCorreoCuenta(datos,{modo:'brevo',base:env.FRONTEND_URL},{env,crearTransporte:()=>assert.fail('SMTP no permitido'),leerLogo:()=>assert.fail('No CID'),solicitar:async(_url,req)=>{const cuerpo=JSON.parse(req.body);assert.equal(cuerpo.to[0].email,m.to);assert.ok(cuerpo.htmlContent.includes(datos.codigo||datos.enlace));return new Response(JSON.stringify({messageId:'test-id'}),{status:201});}});
    assert.deepEqual(resultado,{modo:'brevo',aceptado:true});
  }
});
