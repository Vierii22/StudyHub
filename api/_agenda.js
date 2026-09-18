/* ============================================================
   AGENDA DEL DÍA para los avisos — misma lógica que el calendario
   (src/app/calendario.jsx y store.jsx), portada al servidor.
   Antes los avisos solo leían las tareas generales y los eventos
   cargados a mano: no veían las tareas de adentro de cada materia,
   las clases del horario, los bloques "Estudiar" del planificador ni
   los eventos que se repiten — justo lo más útil para avisar.
   Archivo con "_" adelante: Vercel no lo publica como endpoint.
   Si cambia la lógica de estados de materia o del calendario en el
   cliente, hay que reflejarla acá (tests: scripts/test-agenda.mjs).
   ============================================================ */

/* ── estado de una materia (copia de deriveEstado en store.jsx) ── */
const DEFAULT_EVAL = { parciales: 2, coloquio: false, final: true, aprobaModo: 'ambos', promo: { on: true, mode: 'promedio', threshold: 7 }, promedioOn: true };
const PASSING = 4;
function parcialGrade(g, i) {
  const r = g['p' + i + 'r'], p = g['p' + i];
  const v = (r != null && r !== '') ? r : p;
  return (v != null && v !== '') ? Number(v) : null;
}
function deriveEstado(s) {
  if (s.promoManual) return 'promocionada';
  const ev = s.eval || DEFAULT_EVAL, g = s.grades || {};
  const promo = ev.promo || {};
  const n = ev.parciales || 0;
  const aprobaModo = ev.aprobaModo || 'ambos';
  const vals = Array.from({ length: n }, (_, i) => parcialGrade(g, i + 1)).filter(v => v != null);
  const todos = n > 0 && vals.length === n;
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const anyFail = vals.some(v => v < PASSING);
  const cursadaOK = todos && (aprobaModo === 'promedio' ? avg >= PASSING : vals.every(v => v >= PASSING));
  if (promo.on && promo.mode !== 'manual' && cursadaOK && !anyFail) {
    const thr = promo.threshold ?? 7;
    if (promo.mode === 'parciales' ? vals.every(v => v >= thr) : avg >= thr) return 'promocionada';
  }
  const finalVal = ev.final ? g.final : (ev.coloquio ? g.coloquio : null);
  if (finalVal != null && finalVal !== '') return Number(finalVal) >= PASSING ? 'aprobada' : 'recuperar';
  if (todos) return cursadaOK ? 'regular' : 'recuperar';
  if (anyFail && aprobaModo === 'ambos') return 'recuperar';
  return 'cursando';
}
const materiaTerminada = (s) => ['aprobada', 'promocionada'].includes(deriveEstado(s));

/* ── fechas ── */
const DIA_A_DOW = { lun: 1, mar: 2, 'mié': 3, mie: 3, jue: 4, vie: 5, 'sáb': 6, sab: 6, dom: 0 };
const LEGACY_HORA = { m: 9, t: 15, n: 20 };
const horaDe = (franja) => typeof franja === 'number' ? franja : (LEGACY_HORA[franja] ?? null);
const hhmm = (h) => `${String(h).padStart(2, '0')}:00`;
const dowDe = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();
function sumarDias(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const diasEntre = (desde, hasta) => Math.round((new Date(hasta + 'T12:00:00Z') - new Date(desde + 'T12:00:00Z')) / 864e5);

/* ── todas las tareas: generales + "Qué tengo que hacer" de cada materia (getAllTasks) ── */
function todasLasTareas(tasksDom, subjectsDom) {
  const globales = (tasksDom && tasksDom.tasks) || [];
  const ids = new Set(globales.map(t => t.id));
  const out = globales.map(t => ({ ...t }));
  for (const s of (subjectsDom && subjectsDom.subjects) || []) {
    for (const t of (s.lists && s.lists.tareas) || []) {
      if (t && t.id && t.t && !ids.has(t.id)) out.push({ ...t, subject: s.id });
    }
  }
  return out;
}

/* ── lo que hay un día puntual (fijo: clases, eventos, parciales; y tareas/estudio con hora) ── */
function agendaDelDia(iso, { tasksDom, calendarDom, subjectsDom }) {
  const subjects = (subjectsDom && subjectsDom.subjects) || [];
  const nombre = (id) => (subjects.find(s => s.id === id) || {}).name || '';
  const items = [];

  for (const e of (calendarDom && calendarDom.events) || []) {
    if (e && e.date === iso) items.push({ tipo: e.kind || 'evento', titulo: e.title || '', hora: e.time || '', importante: !!e.important });
  }
  for (const rec of (calendarDom && calendarDom.recurringEvents) || []) {
    if (!rec || !rec.from || !rec.until || iso < rec.from || iso > rec.until) continue;
    if ((rec.dows || []).includes(dowDe(iso))) items.push({ tipo: rec.kind || 'evento', titulo: rec.title || '', hora: rec.time || '', importante: !!rec.important });
  }
  for (const s of subjects) {
    if (materiaTerminada(s)) continue;
    for (const r of s.schedule || []) {
      if (r && DIA_A_DOW[r.day] === dowDe(iso)) items.push({ tipo: 'clase', titulo: `Clase de ${s.name}`, hora: r.from || '' });
    }
    for (const p of s.studyPlan || []) {
      if (!p || p.date !== iso) continue;
      const tema = ((s.lists && s.lists.temas) || []).find(t => t.id === p.temaId);
      const h = horaDe(p.franja);
      if (tema) items.push({ tipo: 'estudio', titulo: `Estudiar ${tema.t}`, hora: h != null ? hhmm(h) : '' });
    }
  }
  const tareas = todasLasTareas(tasksDom, subjectsDom).filter(t => !t.done && t.dueDate === iso);
  for (const t of tareas) {
    const h = horaDe(t.franja);
    items.push({ tipo: 'tarea', titulo: t.t, hora: h != null ? hhmm(h) : '', materia: nombre(t.subject) });
  }
  items.sort((a, b) => (a.hora || '99') < (b.hora || '99') ? -1 : (a.hora || '99') > (b.hora || '99') ? 1 : 0);
  return items;
}

/* ── parciales y entregas que se vienen (eventos + fechas de cada materia, sin duplicar) ── */
function proximasFechas(hoy, dias, { calendarDom, subjectsDom }) {
  const hasta = sumarDias(hoy, dias);
  const out = [];
  const vistos = new Set();
  const esFecha = (kind, titulo) => kind === 'parcial' || kind === 'entrega' || /parcial|final|examen|recuperatorio|\btp\b|entrega|coloquio/i.test(titulo || '');
  for (const e of (calendarDom && calendarDom.events) || []) {
    if (!e || !e.date || e.date < hoy || e.date > hasta) continue;
    if (!esFecha(e.kind, e.title) && !e.important) continue;
    vistos.add(e.id);
    out.push({ titulo: e.title, fecha: e.date, dias: diasEntre(hoy, e.date) });
  }
  for (const s of (subjectsDom && subjectsDom.subjects) || []) {
    for (const lista of ['fechas', 'tps']) {
      for (const f of (s.lists && s.lists[lista]) || []) {
        if (!f || !f.date || f.date < hoy || f.date > hasta || (f.eventId && vistos.has(f.eventId))) continue;
        const titulo = /\b(de|del)\b/i.test(f.t || '') || (f.t || '').toLowerCase().includes((s.name || '').toLowerCase()) ? f.t : `${f.t} de ${s.name}`;
        out.push({ titulo, fecha: f.date, dias: diasEntre(hoy, f.date) });
      }
    }
  }
  return out.sort((a, b) => a.dias - b.dias);
}

const cuando = (dias) => dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : `en ${dias} días`;
const linea = (it) => `${it.hora ? it.hora + ' ' : '· '}${it.titulo}`;
const NL = String.fromCharCode(10);
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

/* ── Qué decirle a cada usuario. Devuelve {title, body, url} o null. ──
   noche (21 h): qué tenés mañana, o que no cargaste nada → a planear mañana.
   mañana (8 h): tu día con horarios, lo que falta ubicar, parciales/TPs que
   se vienen, y te lleva a acomodar la mañana. */
function armarAviso(tipo, datos, hoy) {
  const manana = sumarDias(hoy, 1);
  const tareas = todasLasTareas(datos.tasksDom, datos.subjectsDom).filter(t => !t.done);
  const proximas = proximasFechas(hoy, 7, datos);

  if (tipo === 'noche') {
    const agenda = agendaDelDia(manana, datos);
    const sinHora = agenda.filter(it => it.tipo === 'tarea' && !it.hora);
    const deHoy = tareas.filter(t => t.dueDate === hoy);
    if (!agenda.length) {
      const lineas = ['No tenés nada cargado para mañana.'];
      if (deHoy.length === 1) lineas.push('Te quedó 1 cosa de hoy: ¿la pasás a mañana?');
      else if (deHoy.length) lineas.push(`Te quedaron ${deHoy.length} cosas de hoy: ¿las pasás a mañana?`);
      const prox = proximas.find(p => p.dias >= 1);
      if (prox) lineas.push(`${prox.titulo} ${cuando(prox.dias)}.`);
      lineas.push('Tocá y armá tu día en un minuto.');
      return { title: '🌙 ¿Qué hacés mañana?', body: lineas.join(NL), url: '/?section=manana' };
    }
    const lineas = agenda.slice(0, 4).map(linea);
    if (agenda.length > 4) lineas.push(`y ${plural(agenda.length - 4, 'cosa', 'cosas')} más`);
    if (sinHora.length) lineas.push(sinHora.length === 1 ? '1 tarea sin hora: tocá y ubicala.' : `${sinHora.length} tareas sin hora: tocá y ubicalas.`);
    return { title: `🌙 Mañana: ${plural(agenda.length, 'cosa', 'cosas')}`, body: lineas.join(NL), url: '/?section=manana' };
  }

  /* mañana temprano */
  const agenda = agendaDelDia(hoy, datos);
  const conHora = agenda.filter(it => it.hora);
  const sinHora = agenda.filter(it => it.tipo === 'tarea' && !it.hora);
  const sueltas = tareas.filter(t => !t.dueDate);
  const lineas = conHora.slice(0, 3).map(linea);
  if (sinHora.length) lineas.push(sinHora.length === 1 ? '1 tarea de hoy sin horario: ponela en tu mañana.' : `${sinHora.length} tareas de hoy sin horario: ponelas en tu mañana.`);
  else if (!conHora.length && sueltas.length) lineas.push(`Tenés ${plural(sueltas.length, 'tarea pendiente', 'tareas pendientes')}: elegí cuáles hacés esta mañana.`);
  const prox = proximas[0];
  if (prox) lineas.push(`📌 ${prox.titulo} ${cuando(prox.dias)}.`);
  if (!lineas.length) lineas.push('¿Qué vas a hacer esta mañana? Armá tu día en un minuto.');
  const title = conHora.length ? `☀️ Tu día: ${plural(agenda.length, 'cosa', 'cosas')}` : '☀️ Buen día';
  return { title, body: lineas.slice(0, 5).join(NL), url: '/?section=manana&dia=hoy' };
}

module.exports = { armarAviso, agendaDelDia, proximasFechas, todasLasTareas, sumarDias, deriveEstado };
