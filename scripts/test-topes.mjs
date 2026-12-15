// Prueba de los topes de IA (api/_topes.js + api/chat.js) sin base ni Gemini reales.
// Uso: npm run test-topes
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chequearTope, decidir, reglas } = require('../api/_topes.js');

let fallas = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) fallas++; };

// Base falsa: guarda usos en memoria, igual que la función SQL.
function baseFalsa(planes = {}) {
  const usos = {}; let global = 0;
  return {
    usos, get global() { return global; },
    fetch: async (url, opt) => {
      const b = JSON.parse(opt.body);
      if (url.endsWith('/plan_vigente')) return { ok: true, json: async () => planes[b.p_user_id] || 'gratis' };
      if (url.endsWith('/usar_cuota_ia')) {
        if (b.p_max_global > 0 && global >= b.p_max_global) return { ok: true, json: async () => ({ ok: false, motivo: 'tope_global', usos: null }) };
        const k = b.p_user_id + '|' + b.p_tipo, u = usos[k] || 0;
        if (b.p_max >= 0 && u >= b.p_max) return { ok: true, json: async () => ({ ok: false, motivo: 'tope_usuario', usos: u }) };
        usos[k] = u + 1; global++;
        return { ok: true, json: async () => ({ ok: true, motivo: null, usos: u + 1 }) };
      }
      return { ok: false, status: 404 };
    }
  };
}
const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k', IA_TOPES_ACTIVOS: '1' };

// 1. apagado = no toca nada
{ const db = baseFalsa(); const r = await chequearTope('u1', 'chat', { ...ENV, IA_TOPES_ACTIVOS: '' }, db.fetch); ok(r.ok && r.desactivado && db.global === 0, 'sin IA_TOPES_ACTIVOS no cuenta nada'); }

// 2. gratis: 5 de Hubby y el 6° se corta
{ const db = baseFalsa(); const rs = []; for (let i = 0; i < 6; i++) rs.push(await chequearTope('u1', 'chat', ENV, db.fetch));
  ok(rs.slice(0, 5).every(r => r.ok), 'gratis: los primeros 5 pasan');
  ok(!rs[5].ok && rs[5].status === 429 && rs[5].motivo === 'tope_usuario' && /5 consultas/.test(rs[5].error), 'gratis: el 6° se corta con mensaje claro'); }

// 3. tipo desconocido o sin tipo = chat (clientes viejos)
{ const db = baseFalsa(); await chequearTope('u2', undefined, ENV, db.fetch); await chequearTope('u2', 'cualquiera', ENV, db.fetch); ok(db.usos['u2|chat'] === 2, 'sin tipo o tipo raro cuenta como chat'); }

// 4. voz y simulacro: apagados hasta cobrar, y después solo pago
{ const db = baseFalsa({ pro1: 'pro' });
  const a = await chequearTope('u3', 'voz', ENV, db.fetch); ok(!a.ok && a.motivo === 'pronto' && a.status === 403, 'voz apagada mientras IA_PAGA_ACTIVA no está');
  const b = await chequearTope('u3', 'simulacro', { ...ENV, IA_PAGA_ACTIVA: '1' }, db.fetch); ok(!b.ok && b.motivo === 'pro', 'simulacro: gratis no puede aunque esté activo');
  const c = await chequearTope('pro1', 'simulacro', { ...ENV, IA_PAGA_ACTIVA: '1' }, db.fetch); ok(c.ok && c.max === 300, 'simulacro: pro puede, con tope de 300'); }

// 5. mazo gratis: 1 por mes
{ const db = baseFalsa(); const a = await chequearTope('u4', 'mazo', ENV, db.fetch), b = await chequearTope('u4', 'mazo', ENV, db.fetch); ok(a.ok && !b.ok, 'gratis: 1 mazo con IA por mes'); }

// 6. pase de parcial cuenta como pago
{ const db = baseFalsa({ p1: 'pase' }); let n = 0; for (let i = 0; i < 20; i++) if ((await chequearTope('p1', 'chat', ENV, db.fetch)).ok) n++; ok(n === 20, 'pase: 20 seguidos pasan'); }

// 7. tope global = tope de gasto
{ const db = baseFalsa(); const E = { ...ENV, IA_TOPE_GLOBAL_MES: '3' }; const rs = []; for (const u of ['a', 'b', 'c', 'd']) rs.push(await chequearTope(u, 'chat', E, db.fetch));
  ok(rs.slice(0, 3).every(r => r.ok) && !rs[3].ok && rs[3].status === 503 && rs[3].motivo === 'tope_global', 'tope global: el 4° pedido del mes se corta para todos'); }

// 8. base caída = deja pasar (el límite por minuto sigue)
{ const r = await chequearTope('u5', 'chat', ENV, async () => { throw new Error('caída'); }); ok(r.ok && r.sinBase, 'si la base no responde, deja pasar y lo anota'); }

// 9. variables
{ const R = reglas({ IA_TOPE_GRATIS_MES: '10' }); ok(R.gratisMes === 10 && R.pagoMes === 300 && !R.activos, 'las variables se leen bien'); ok(decidir('chat', 'gratis', R).max === 10, 'decidir usa el tope configurado'); }

// 10. chat.js entero con Gemini falso
{
  const db = baseFalsa();
  process.env.SUPABASE_URL = ENV.SUPABASE_URL; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.VITE_SUPABASE_KEY = 'anon';
  process.env.IA_TOPES_ACTIVOS = '1'; process.env.IA_TOPE_GRATIS_MES = '1'; process.env.GEMINI_API_KEY = 'g';
  global.fetch = async (url, opt) => {
    if (url.includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'uX' }) };
    if (url.includes('check_ai_rate_limit')) return { ok: true, json: async () => true };
    if (url.includes('registro') || url.includes('security') || url.includes('/rest/v1/') && !url.includes('/rpc/')) return { ok: true, json: async () => ({}) };
    if (url.includes('/rpc/')) return db.fetch(url, opt);
    if (url.includes('generativelanguage')) return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'hola' }] } }] }) };
    return { ok: true, json: async () => ({}) };
  };
  const handler = require('../api/chat.js');
  const call = async () => { let st = 200, body; const res = { setHeader() {}, status(s) { st = s; return this; }, json(b) { body = b; return this; }, end() { return this; } };
    await handler({ method: 'POST', headers: { origin: 'http://localhost:5173', authorization: 'Bearer t' }, body: { messages: [{ role: 'user', content: 'hola' }], tipo: 'chat' } }, res); return { st, body }; };
  const a = await call(), b = await call();
  ok(a.st === 200 && a.body.text === 'hola' && a.body.cupo && a.body.cupo.usos === 1, 'chat.js: el 1° responde y dice cuántos usos van');
  ok(b.st === 429 && b.body.motivo === 'tope_usuario', 'chat.js: el 2° (tope 1) devuelve 429 con motivo');
}

console.log(fallas ? `\n${fallas} prueba(s) fallaron` : '\nTodo bien');
process.exit(fallas ? 1 : 0);
