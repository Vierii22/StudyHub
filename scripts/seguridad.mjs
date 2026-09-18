/* ============================================================
   npm run seguridad [días]  — quién intentó entrar donde no debe.
   Lee security_events (lo escribe api/_seguridad.js) con la clave
   service_role de .env.admin.local. No es parte de la app.
   Además resume lo que hace Supabase por su cuenta (usuarios nuevos,
   sin confirmar) — los logins fallidos se ven en el panel de Supabase:
   Logs -> Auth.
   ============================================================ */
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const env = Object.fromEntries(fs.readFileSync('.env.admin.local', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const dias = Number(process.argv[2]) || 7;
const desde = new Date(Date.now() - dias * 864e5).toISOString();

const NOMBRE = {
  sin_sesion: 'IA sin sesión o con token falso',
  limite_ia: 'IA: superó el límite de pedidos',
  pedido_gigante: 'IA: pedido gigante',
  origen_no_autorizado: 'IA: llamada desde otro sitio',
  metodo_no_permitido: 'IA: método raro (GET, PUT…)',
  cron_sin_secreto: 'Avisos: intento sin la clave del cron',
};

const { data: ev, error } = await admin.from('security_events').select('*').gte('created_at', desde).order('created_at', { ascending: false }).limit(5000);
console.log(`\n  STUDYHUB · SEGURIDAD — últimos ${dias} días`);
console.log('  ' + '─'.repeat(70));
if (error) {
  console.log(`  No se pudo leer el registro (${error.code || error.message}).`);
  console.log('  ¿Corriste supabase/seguridad-2026-09.sql? Crea la tabla security_events.');
} else if (!ev.length) {
  console.log('  Sin eventos: nadie intentó nada raro. 👌');
} else {
  const porTipo = {}, porIp = {};
  for (const e of ev) {
    porTipo[e.tipo] = (porTipo[e.tipo] || 0) + 1;
    const k = `${e.ip || '?'} (${e.pais || '?'})`;
    porIp[k] = (porIp[k] || 0) + 1;
  }
  console.log(`  ${ev.length} evento(s)\n`);
  console.log('  Por tipo:');
  for (const [t, n] of Object.entries(porTipo).sort((a, b) => b[1] - a[1])) console.log(`    ${String(n).padStart(5)}  ${NOMBRE[t] || t}`);
  console.log('\n  IPs que más intentaron (si una repite mucho, es un ataque):');
  for (const [ip, n] of Object.entries(porIp).sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`    ${String(n).padStart(5)}  ${ip}`);
  console.log('\n  Últimos 10:');
  for (const e of ev.slice(0, 10)) console.log(`    ${e.created_at.slice(0, 16).replace('T', ' ')}  ${(NOMBRE[e.tipo] || e.tipo).padEnd(38)} ${e.ip || ''} ${e.pais || ''}`);
}

const { data: us } = await admin.auth.admin.listUsers({ perPage: 1000 });
const nuevos = us.users.filter((u) => u.created_at >= desde);
const sinConfirmar = us.users.filter((u) => !u.email_confirmed_at);
console.log('\n  Cuentas:');
console.log(`    ${nuevos.length} nueva(s) en ${dias} días · ${sinConfirmar.length} sin confirmar el mail · ${us.users.length} en total`);
console.log('\n  Logins fallidos (fuerza bruta): Supabase -> Logs -> Auth.\n');
