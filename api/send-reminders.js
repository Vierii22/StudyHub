// Avisos por notificación push. DOS momentos del día (ver vercel.json):
//   ?tipo=manana (8 h AR) -> tu día: horarios, lo que falta ubicar, parciales/TPs
//   ?tipo=noche  (21 h AR) -> qué tenés mañana, o que no cargaste nada
// El contenido lo arma api/_agenda.js con la MISMA lógica que el calendario
// (tareas de cada materia, clases del horario, bloques de estudio, eventos
// que se repiten). Tocar el aviso lleva a "Planear mañana"/"Tu día".
// Vercel Cron agrega solo el header Authorization: Bearer <CRON_SECRET>.
const { createClient } = require('@supabase/supabase-js');
const webpush = require('web-push');
const crypto = require('crypto');
const { armarAviso } = require('./_agenda');
const { registrar, podar } = require('./_seguridad');

/* Compara sin filtrar información por el tiempo que tarda. Con === se
   puede adivinar el secreto carácter por carácter midiendo la demora. */
function secretoValido(recibido, esperado) {
  if (!esperado || !recibido) return false;
  const a = Buffer.from(String(recibido));
  const b = Buffer.from(String(esperado));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/* fecha de hoy en Argentina (UTC-3, sin horario de verano) */
const hoyAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

module.exports = async function handler(req, res) {
  let stage = 'auth';
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!secretoValido(token, process.env.CRON_SECRET)) {
      await registrar(req, 'cron_sin_secreto', { conToken: !!token });
      return res.status(401).json({ error: 'unauthorized' });
    }

    stage = 'env-check';
    const VAPID_PUBLIC_KEY  = process.env.VAPID_PUBLIC_KEY;
    const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('send-reminders: faltan variables de entorno (VAPID o Supabase)');
      return res.status(500).json({ error: 'Configuración incompleta' });
    }

    stage = 'vapid-setup';
    webpush.setVapidDetails('mailto:soporte@studyhub.app', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

    const tipo = req.query?.tipo === 'noche' ? 'noche' : 'manana';
    const hoy = hoyAR();

    stage = 'fetch-subscriptions';
    const { data: subs, error: subsErr } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth_key');
    if (subsErr) throw subsErr;

    const byUser = {};
    for (const s of subs || []) (byUser[s.user_id] = byUser[s.user_id] || []).push(s);

    /* modo prueba: ?test=1&user=<uuid> — manda SOLO a ese usuario (antes le
       pegaba a todos: si el CRON_SECRET se filtraba, era spam masivo).
       Con &tipo=noche|manana además arma el aviso real de ese usuario. */
    const isTest = req.query?.test === '1' || req.query?.test === 'true';
    const testUser = req.query?.user || '';
    if (isTest && !/^[0-9a-f-]{36}$/i.test(testUser)) {
      return res.status(400).json({ error: 'En modo prueba hace falta ?user=<uuid> — no se manda a todos.' });
    }
    if (isTest) {
      for (const uid of Object.keys(byUser)) if (uid !== testUser) delete byUser[uid];
    }
    const avisoReal = !isTest || !!req.query?.tipo;

    let enviados = 0, fallidos = 0, sinNada = 0;
    const detalle = [];

    stage = 'loop-usuarios';
    for (const userId of Object.keys(byUser)) {
      try {
        let payload;
        if (!avisoReal) {
          payload = JSON.stringify({ title: '🔔 StudyHub', body: 'Notificación de prueba — si ves esto, ¡funciona! 🎉', url: '/?section=dashboard' });
        } else {
          const { data: filas } = await supabase
            .from('app_data').select('key, value')
            .eq('user_id', userId).in('key', ['sh_tasks', 'sh_calendar', 'sh_subjects']);
          const dom = Object.fromEntries((filas || []).map(f => [f.key, f.value || {}]));
          const aviso = armarAviso(tipo, { tasksDom: dom.sh_tasks, calendarDom: dom.sh_calendar, subjectsDom: dom.sh_subjects }, hoy);
          if (!aviso) { sinNada++; continue; }
          payload = JSON.stringify({ ...aviso, tag: `studyhub-${tipo}` });
        }

        for (const sub of byUser[userId]) {
          try {
            await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_key } }, payload);
            enviados++;
          } catch (err) {
            fallidos++;
            detalle.push({ subId: sub.id, code: err.statusCode || err.code || null });
            /* suscripción vencida/inválida → la limpiamos */
            if (err.statusCode === 404 || err.statusCode === 410) {
              await supabase.from('push_subscriptions').delete().eq('id', sub.id);
            }
          }
        }
      } catch (e) {
        detalle.push({ userId, error: 'no se pudo armar el aviso' });
        console.error('reminder error for', userId, e);
      }
    }

    await podar(); /* registro de seguridad: borra lo de más de 30 días */
    res.json({ ok: true, tipo, enviados, fallidos, sinNada, usuarios: Object.keys(byUser).length, detalle });
  } catch (e) {
    /* el detalle queda en el log de Vercel; hacia afuera, nada interno */
    console.error('send-reminders error at stage', stage, ':', e);
    res.status(500).json({ error: 'Error interno' });
  }
};
