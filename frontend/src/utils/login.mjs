// Contrato de autenticación existente. Nunca guardar credenciales en el navegador.
export function destinoSesion(usuario) {
  if (!usuario || typeof usuario !== 'object' || typeof usuario.requiereCambio !== 'boolean') return null;
  const rutas = {admin:'/admin',coordinador:'/dashboard',voluntario:'/portal',personal:'/portal'};
  if (!Object.hasOwn(rutas, usuario.rol)) return null;
  return usuario.requiereCambio ? '/cambiar-password' : rutas[usuario.rol];
}
export function claveErrorLogin(status) {
  if (status === 400) return 'publicLogin.required';
  if (status === 401 || status === 403) return 'publicLogin.invalid';
  if (status === 429) return 'publicLogin.rate';
  return 'publicLogin.server';
}
export async function iniciarSesion(email, password, solicitar = fetch) {
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) return {clave:'publicLogin.required'};
  try {
    const r = await solicitar('http://localhost:3006/api/auth/login', {
      method:'POST', credentials:'include', cache:'no-store',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({email:email.trim(), password}),
      signal:AbortSignal.timeout(15000)
    });
    if (!r.ok) return {clave:claveErrorLogin(r.status)};
    const d = await r.json();
    const destino = destinoSesion(d?.usuario);
    return destino ? {destino} : {clave:'publicLogin.invalidResponse'};
  } catch (e) {
    return {clave:e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'publicLogin.timeout' : e instanceof SyntaxError ? 'publicLogin.invalidResponse' : 'publicLogin.network'};
  }
}
