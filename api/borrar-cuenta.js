// Borrar mi cuenta: archivos subidos, datos de la app y el usuario de Supabase.
// Solo borra a quien está logueado (el id sale del token, nunca del pedido)
// y exige la palabra BORRAR. No se puede deshacer.
// Prueba sin base real: `npm run test-borrar`.
const { registrar } = require('./_seguridad');

const ALLOWED_ORIGINS = [
  'https://studyhub.com.ar',
  'https://www.studyhub.com.ar',
  'https://study-hub-theta-one.vercel.app',
  'http://localhost:5173',
  'http://localhost:4173',
];
const BUCKET = 'materiales';

/* Valida el token contra Supabase. Devuelve el user id o null. */
async function getUserId(token, env, f) {
  if (!env.SUPABASE_URL || !env.VITE_SUPABASE_KEY || !token) return null;
  try {
    const r = await f(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.VITE_SUPABASE_KEY, Authorization: `Bearer ${token}` } });
    if (!r.ok) return null;
    return (await r.json())?.id || null;
  } catch { return null; }
}

const admin = (env) => ({ apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' });

/* todos los archivos de la carpeta del usuario, entrando en las subcarpetas */
async function listarArchivos(prefijo, env, f, nivel = 0) {
  const out = [];
  for (let offset = 0; offset < 10000; offset += 100) {
    const r = await f(`${env.SUPABASE_URL}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST', headers: admin(env), body: JSON.stringify({ prefix: prefijo, limit: 100, offset }),
    });
    if (!r.ok) throw new Error('listar archivos ' + r.status);
    const items = await r.json();
    for (const it of items) {
      const ruta = `${prefijo}/${it.name}`;
      if (it.id) out.push(ruta);
      else if (nivel < 4) out.push(...await listarArchivos(ruta, env, f, nivel + 1)); /* sin id = carpeta */
    }
    if (items.length < 100) break;
  }
  return out;
}

/* Borra todo lo de UN usuario. Si algo falla se corta antes de borrar el
   usuario, así puede volver a entrar y reintentar. */
async function borrarTodo(userId, env, f = fetch) {
  if (!/^[0-9a-zA-Z-]{8,64}$/.test(userId || '')) throw new Error('id inválido');
  const archivos = await listarArchivos(userId, env, f);
  for (let i = 0; i < archivos.length; i += 100) {
    const r = await f(`${env.SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE', headers: admin(env), body: JSON.stringify({ prefixes: archivos.slice(i, i + 100) }),
    });
    if (!r.ok) throw new Error('borrar archivos ' + r.status);
  }
  for (const tabla of ['app_data', 'push_subscriptions']) {
    const r = await f(`${env.SUPABASE_URL}/rest/v1/${tabla}?user_id=eq.${userId}`, { method: 'DELETE', headers: admin(env) });
    if (!r.ok) throw new Error(`borrar ${tabla} ${r.status}`);
  }
  /* el resto (usos de IA, suscripción) cae en cascada al borrar el usuario */
  const r = await f(`${env.SUPABASE_URL}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: admin(env) });
  if (!r.ok) throw new Error('borrar usuario ' + r.status);
  return { archivos: archivos.length };
}

async function atender(req, res, env = process.env, f = fetch, anotar = registrar) {
  const origin = req.headers.origin || '';
  const allowed = ALLOWED_ORIGINS.includes(origin);
  res.setHeader('Access-Control-Allow-Origin', allowed ? origin : 'null');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Vary', 'Origin');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    await anotar(req, 'metodo_no_permitido', {});
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (origin && !allowed) {
    await anotar(req, 'origen_no_autorizado', { origen: origin.slice(0, 120) });
    return res.status(403).json({ error: 'Origen no autorizado' });
  }
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const userId = await getUserId(token, env, f);
  if (!userId) {
    await anotar(req, 'sin_sesion', { conToken: !!token });
    return res.status(401).json({ error: 'Volvé a iniciar sesión para borrar tu cuenta.' });
  }
  if (req.body?.confirmar !== 'BORRAR') return res.status(400).json({ error: 'Falta confirmar.' });
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return res.status(500).json({ error: 'El borrado no está configurado en el servidor.' });

  try {
    const r = await borrarTodo(userId, env, f);
    await anotar(req, 'cuenta_borrada', { archivos: r.archivos });
    return res.status(200).json({ ok: true });
  } catch (e) {
    await anotar(req, 'error_borrar_cuenta', { usuario: userId, paso: String(e.message).slice(0, 80) });
    return res.status(500).json({ error: 'No pudimos borrar todo. Probá de nuevo en unos minutos.' });
  }
}

module.exports = (req, res) => atender(req, res);
module.exports.atender = atender;
module.exports.borrarTodo = borrarTodo;
