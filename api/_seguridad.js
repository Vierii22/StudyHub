/* ============================================================
   REGISTRO DE SEGURIDAD — quién intenta entrar donde no debe.
   Cada intento sin permiso, límite superado o pedido anormal queda
   en el log de Vercel y en la tabla security_events (la lee solo el
   backend con service_role: supabase/seguridad-2026-09.sql). Se
   consulta con `npm run seguridad`. Nunca guarda contraseñas, tokens
   ni el contenido de los mensajes. Se borra solo a los 30 días (el
   cron de send-reminders limpia). Archivo con "_": no es un endpoint.
   ============================================================ */

const ipDe = (req) =>
  String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || String(req.headers['x-real-ip'] || '');

/* Freno: la misma IP disparando el mismo evento más de 5 veces por minuto
   no llena la base (quedaría al atacante usar el registro para inflarla);
   el exceso solo va al log de Vercel. Es por instancia: aproximado a propósito. */
const recientes = new Map();
function frenado(clave) {
  const ahora = Date.now();
  const lista = (recientes.get(clave) || []).filter((t) => ahora - t < 60000);
  lista.push(ahora);
  recientes.set(clave, lista);
  if (recientes.size > 2000) recientes.clear();
  return lista.length > 5;
}

async function registrar(req, tipo, detalle = {}) {
  const evento = {
    tipo,
    ruta: String(req.url || '').split('?')[0].slice(0, 120),
    metodo: String(req.method || '').slice(0, 10),
    ip: ipDe(req).slice(0, 64),
    pais: req.headers['x-vercel-ip-country'] || null,
    agente: String(req.headers['user-agent'] || '').slice(0, 200),
    detalle,
  };
  console.warn('[seguridad]', JSON.stringify(evento));
  if (frenado(evento.ip + '|' + tipo)) return;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/rest/v1/security_events`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(evento),
      signal: AbortSignal.timeout(1500),
    });
  } catch { /* si la tabla no existe o la base no responde, queda al menos el log de Vercel */ }
}

/* retención: borra lo de más de 30 días (lo llama el cron) */
async function podar() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  const limite = new Date(Date.now() - 30 * 864e5).toISOString();
  try {
    await fetch(`${url}/rest/v1/security_events?created_at=lt.${encodeURIComponent(limite)}`, {
      method: 'DELETE',
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'return=minimal' },
      signal: AbortSignal.timeout(3000),
    });
  } catch {}
}

module.exports = { registrar, podar, ipDe };
