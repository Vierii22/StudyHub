// Topes de IA por mes (ver supabase/topes-ia-2026-11.sql).
// Se activan con IA_TOPES_ACTIVOS=1 en Vercel. Mientras no esté, no se toca nada.
//
// Variables (todas opcionales salvo la de activar):
//   IA_TOPES_ACTIVOS=1        prende los topes
//   IA_PAGA_ACTIVA=1          prende voz y simulacros con IA (para pase/pro). Apagado hasta que se cobre.
//   IA_TOPE_GRATIS_MES=5      usos de Hubby por mes en el plan gratis
//   IA_TOPE_GRATIS_MAZO=1     mazos/PDF con IA por mes en el plan gratis
//   IA_TOPE_PAGO_MES=300      usos por mes y por tipo en pase/pro (para que nadie abuse)
//   IA_TOPE_GLOBAL_MES=0      pedidos de IA por mes para TODA la app (0 = sin tope). Es el tope de gasto.
const TIPOS = ['chat', 'voz', 'simulacro', 'mazo', 'pdf'];
const SOLO_PAGO = new Set(['voz', 'simulacro']);
const num = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };

function reglas(env) {
  return {
    activos: env.IA_TOPES_ACTIVOS === '1',
    pagaActiva: env.IA_PAGA_ACTIVA === '1',
    gratisMes: num(env.IA_TOPE_GRATIS_MES, 5),
    gratisMazo: num(env.IA_TOPE_GRATIS_MAZO, 1),
    pagoMes: num(env.IA_TOPE_PAGO_MES, 300),
    globalMes: num(env.IA_TOPE_GLOBAL_MES, 0),
  };
}

// Decide sin tocar la base: ¿puede este plan usar este tipo? ¿con qué tope?
function decidir(tipo, plan, R) {
  const t = TIPOS.includes(tipo) ? tipo : 'chat';
  const pago = plan === 'pase' || plan === 'pro';
  if (SOLO_PAGO.has(t)) {
    if (!R.pagaActiva) return { ok: false, status: 403, motivo: 'pronto', error: 'Esto llega con FacuDeck Pro. Todavía no está disponible.' };
    if (!pago) return { ok: false, status: 403, motivo: 'pro', error: 'Esto es de FacuDeck Pro o del pase de parcial.' };
  }
  const max = pago ? R.pagoMes : (t === 'mazo' || t === 'pdf' ? R.gratisMazo : R.gratisMes);
  return { ok: true, tipo: t, max };
}

async function rpc(nombre, body, env, fetchFn) {
  const url = env.SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('sin-base');
  const r = await fetchFn(`${url}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error('rpc ' + nombre + ' ' + r.status);
  return r.json();
}

// Devuelve { ok: true, usos, max, plan } o { ok: false, status, motivo, error, ... }.
// Si la base no responde, deja pasar (el límite por minuto de chat.js sigue andando) y lo avisa en el log.
async function chequearTope(userId, tipoPedido, env = process.env, fetchFn = fetch) {
  const R = reglas(env);
  if (!R.activos) return { ok: true, desactivado: true };
  let plan = 'gratis';
  try { plan = (await rpc('plan_vigente', { p_user_id: userId }, env, fetchFn)) || 'gratis'; }
  catch (e) { console.error('topes: no pude leer el plan', e.message); return { ok: true, sinBase: true }; }
  const d = decidir(tipoPedido, plan, R);
  if (!d.ok) return { ...d, plan };
  let r;
  try { r = await rpc('usar_cuota_ia', { p_user_id: userId, p_tipo: d.tipo, p_max: d.max, p_max_global: R.globalMes }, env, fetchFn); }
  catch (e) { console.error('topes: no pude contar el uso', e.message); return { ok: true, sinBase: true }; }
  if (r && r.ok) return { ok: true, usos: r.usos, max: d.max, plan, tipo: d.tipo };
  if (r && r.motivo === 'tope_global') return { ok: false, status: 503, motivo: 'tope_global', plan, error: 'La IA llegó a su límite de este mes. Vuelve el 1°. Todo lo demás de la app sigue andando.' };
  return { ok: false, status: 429, motivo: 'tope_usuario', plan, usos: r && r.usos, max: d.max, error: plan === 'gratis' ? `Usaste tus ${d.max} consultas al asistente de este mes. Se renuevan el 1°, o pasate a Pro.` : 'Llegaste al máximo de este mes.' };
}

module.exports = { chequearTope, decidir, reglas, TIPOS };
