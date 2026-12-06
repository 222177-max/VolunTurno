// Comandos publicos locales: no consumen Gemini ni ejecutan URLs arbitrarias.
const comandos = [
  ['/#inicio',['inicio','home','qallariy']],
  ['/actividades-publicas#eventos',['actividades','eventos','activities','events','ruwanakuna']],
  ['/actividades-publicas#organizaciones-publicas',['organizaciones','organizations','huñunakuna']],
  ['/#como-funciona',['como funciona','how it works','imayna llamkan']],
  ['/registro',['crear cuenta','registro','registrarme','registrarse','sign up','create account','qillqakuy']],
  ['/login',['iniciar sesion','entrar','login','sign in','yaykuy']]
];
export function destinoPublico(texto){
  if(typeof texto!=='string'||texto.length>600)return null;
  const n=texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[¿?¡!.,]+/g,'').trim().replace(/^(?:quiero\s+(?:ver\s+)?|ver |ir a |abrir |show |open |go to )/,'').replace(/^(?:las |los |el |la |the )/,'');
  return comandos.find(([,alias])=>alias.some(a=>a.normalize('NFD').replace(/[\u0300-\u036f]/g,'')===n))?.[0]??null;
}
