// Prueba de "Borrar mi cuenta" (api/borrar-cuenta.js) sin base real.
// Uso: npm run test-borrar
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { atender } = require('../api/borrar-cuenta.js');

let fallas = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) fallas++; };

const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'srv', VITE_SUPABASE_KEY: 'anon' };
const YO = 'aaaaaaaa-1111-2222-3333-444444444444';

function falsa({ romper } = {}) {
  const llamadas = [];
  const f = async (url, opt = {}) => {
    llamadas.push(`${opt.method || 'GET'} ${url.replace(ENV.SUPABASE_URL, '')}`);
    if (romper && url.includes(romper)) return { ok: false, status: 500 };
    if (url.endsWith('/auth/v1/user')) return opt.headers.Authorization === 'Bearer bueno' ? { ok: true, json: async () => ({ id: YO }) } : { ok: false };
    if (url.includes('/object/list/')) {
      const { prefix } = JSON.parse(opt.body);
      return { ok: true, json: async () => prefix === YO ? [{ name: 'a.pdf', id: '1' }, { name: 'voz', id: null }] : [{ name: 'nota.webm', id: '2' }] };
    }
    return { ok: true, json: async () => ({}) };
  };
  return { f, llamadas };
}

async function pedir({ method = 'POST', token = 'bueno', body = { confirmar: 'BORRAR' }, origin = 'https://studyhub.com.ar', romper, env = ENV } = {}) {
  const db = falsa({ romper });
  const res = { code: 0, data: null, setHeader() {}, status(c) { this.code = c; return this; }, json(d) { this.data = d; return this; }, end() { return this; } };
  await atender({ method, body, url: '/api/borrar-cuenta', headers: { origin, authorization: token ? 'Bearer ' + token : '' } }, res, env, db.f, async () => {});
  const borrados = db.llamadas.filter((l) => l.startsWith('DELETE'));
  return { res, borrados, llamadas: db.llamadas };
}

let r = await pedir();
ok(r.res.code === 200 && r.res.data.ok, 'con sesión y BORRAR, borra');
ok(r.borrados.length === 4, 'archivos, datos, avisos y usuario');
ok(r.borrados.at(-1) === `DELETE /auth/v1/admin/users/${YO}`, 'el usuario se borra al final');
ok(r.borrados.some((l) => l.includes(`app_data?user_id=eq.${YO}`)), 'los datos se filtran por su id');

r = await pedir({ token: '' });
ok(r.res.code === 401 && r.borrados.length === 0, 'sin sesión no borra nada');
r = await pedir({ token: 'trucho' });
ok(r.res.code === 401 && r.borrados.length === 0, 'con token falso no borra nada');
r = await pedir({ body: { confirmar: 'borrar', userId: 'otro' } });
ok(r.res.code === 400 && r.borrados.length === 0, 'sin la palabra exacta no borra nada');
r = await pedir({ body: { confirmar: 'BORRAR', userId: 'bbbbbbbb-otro' } });
ok(r.borrados.every((l) => !l.includes('bbbbbbbb')), 'ignora un id mandado en el pedido');
r = await pedir({ origin: 'https://malo.example' });
ok(r.res.code === 403 && r.borrados.length === 0, 'otro origen no puede');
r = await pedir({ method: 'GET' });
ok(r.res.code === 405 && r.borrados.length === 0, 'solo POST');
r = await pedir({ romper: '/rest/v1/app_data' });
ok(r.res.code === 500 && !r.borrados.some((l) => l.includes('/auth/v1/admin/')), 'si fallan los datos, el usuario NO se borra (puede reintentar)');
r = await pedir({ env: { ...ENV, SUPABASE_SERVICE_ROLE_KEY: '' } });
ok(r.res.code === 500 && r.borrados.length === 0, 'sin clave de servidor no hace nada');

console.log(fallas ? `\n${fallas} fallas` : '\nBorrar cuenta: todo OK');
process.exit(fallas ? 1 : 0);
