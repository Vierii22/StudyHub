/* ============================================================
   INICIO — la cuenta del día, sin React ni Store (se prueba en Node:
   `npm run test-inicio`). Recibe los eventos del día (eventosDelDia),
   las tareas (getAllTasks) y la hora actual en decimal (8.5 = 8:30).
   ============================================================ */

export const LEGACY_HORA = { m: 9, t: 15, n: 20 };

/* "18:30" → 18.5 · número → número · "m/t/n" viejos → hora fija · nada → null */
export const aHora = (v) => {
  if (typeof v === "number") return v;
  if (v && LEGACY_HORA[v] != null) return LEGACY_HORA[v];
  const m = /^(\d{1,2})(?::(\d{2}))?/.exec(v || "");
  if (!m) return null;
  const h = Number(m[1]) + Number(m[2] || 0) / 60;
  return h >= 0 && h < 24 ? h : null;
};

export const hhmm = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

export const duracionTxt = (horas) => {
  const min = Math.round(horas * 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${r}` : `${h} h`;
};

/* PLANIFICAR: los libres del día entero (00 a 24) entre lo que ya tiene hora.
   ocupado = [{ s, e }] en horas. Si es hoy, `ahora` = la hora actual: lo de
   antes queda "pasado" y el libre que está corriendo arranca ahora.
   Devuelve [{ s, e, pasado }], solo los de 15 min o más. */
export const huecosDelDia = (ocupado, ahora = null) => {
  const iv = (ocupado || []).filter((o) => o && o.s != null)
    .map((o) => [Math.max(0, o.s), Math.min(24, Math.max(o.e ?? o.s, o.s))])
    .filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0]);
  const juntos = [];
  for (const [s, e] of iv) { const u = juntos[juntos.length - 1]; if (u && s <= u[1]) u[1] = Math.max(u[1], e); else juntos.push([s, e]); }
  const libres = []; let t = 0;
  for (const [s, e] of juntos) { if (s - t >= 0.25) libres.push([t, s]); t = Math.max(t, e); }
  if (24 - t >= 0.25) libres.push([t, 24]);
  const out = [];
  for (const [s, e] of libres) {
    if (ahora == null || s >= ahora) out.push({ s, e, pasado: false });
    else if (e <= ahora) out.push({ s, e, pasado: true });
    else {
      if (ahora - s >= 0.25) out.push({ s, e: ahora, pasado: true });
      if (e - ahora >= 0.25) out.push({ s: ahora, e, pasado: false });
    }
  }
  return out;
};

export const CATEGORIAS = { clase: "Clase", estudio: "Estudio", tarea: "Tarea", entrega: "Entrega", parcial: "Parcial", personal: "Personal" };

const categoria = (e) => {
  if (e.kind === "clase" || e.classSubjectId) return "clase";
  if (e.kind === "estudio" || e.studyPlanSubjectId) return "estudio";
  if (e.kind === "parcial") return "parcial";
  if (e.kind === "entrega") return "entrega";
  return "personal";
};

const DURA = { clase: 2, estudio: 1, parcial: 2, entrega: 0.25, personal: 1, tarea: 0.5 };

/* Lo que tiene hora hoy, ordenado, más lo que dura todo el día */
export function armarDia({ eventos = [], tareas = [], iso }) {
  const conHora = [], todoElDia = [];
  for (const e of eventos) {
    const cat = categoria(e);
    const s = aHora(e.time);
    const base = { id: e.id, titulo: e.title || "Sin título", cat, sub: e.desc || "", color: e.color || null, subjectId: e.subjectId || e.classSubjectId || e.studyPlanSubjectId || null };
    if (s == null) { todoElDia.push({ ...base, esTarea: false }); continue; }
    const fin = aHora(e.timeTo);
    conHora.push({ ...base, s, e: fin != null && fin > s ? fin : Math.min(24, s + DURA[cat]), esTarea: false });
  }
  for (const t of tareas) {
    if (t.dueDate !== iso) continue;
    const s = aHora(t.franja);
    if (s == null) continue;
    const dur = Number(t.dur) > 0 ? Number(t.dur) : DURA.tarea;
    conHora.push({ id: t.id, titulo: t.t, cat: "tarea", sub: "", color: null, subjectId: t.subject || null, s, e: Math.min(24, s + dur), esTarea: true, hecha: !!t.done });
  }
  conHora.sort((a, b) => a.s - b.s || a.e - b.e);
  return { conHora, todoElDia };
}

/* Tarjetas del día con los huecos libres (de 45 min o más, entre lo que hay) */
export function conHuecos(conHora, ahora, { desde = 8, hasta = 22, minimo = 0.75 } = {}) {
  if (!conHora.length) return [];
  const out = [];
  let libreDesde = Math.min(conHora[0].s, Math.max(desde, Math.min(ahora, conHora[0].s)));
  for (const it of conHora) {
    if (it.s - libreDesde >= minimo) out.push({ id: `libre-${libreDesde}`, libre: true, s: libreDesde, e: it.s });
    out.push(it);
    libreDesde = Math.max(libreDesde, it.e);
  }
  if (hasta - libreDesde >= minimo) out.push({ id: `libre-${libreDesde}`, libre: true, s: libreDesde, e: hasta });
  return out;
}

/* lo que está pasando ahora (si hay varias cosas a la vez, la que termina antes) y lo que sigue */
export function ahoraYSigue(conHora, ahora) {
  const enCurso = conHora.filter((it) => it.s <= ahora && ahora < it.e && !it.hecha).sort((a, b) => a.e - b.e)[0] || null;
  const sigue = conHora.find((it) => it.s > ahora && !it.hecha) || null;
  return { enCurso, sigue };
}

/* tareas pendientes que no tienen hora: las de hoy, las atrasadas y las sin día */
export function sinHora(tareas, iso) {
  return tareas.filter((t) => !t.done && aHora(t.franja) == null && (!t.dueDate || t.dueDate <= iso))
    .concat(tareas.filter((t) => !t.done && aHora(t.franja) != null && !t.dueDate));
}

const lista = (partes) => partes.length < 2 ? partes.join("") : partes.slice(0, -1).join(", ") + " y " + partes[partes.length - 1];
const franjaTxt = (h) => h >= 20 ? "a la noche" : `a las ${hhmm(h).replace(":00", "")}`;

/* La frase de arriba: "Hoy tenés 3 clases, entregás el TP 2 a las 18 y 2 tareas." */
export function resumenDia({ conHora, todoElDia, pendientesHoy, hayMaterias }) {
  if (!hayMaterias && !conHora.length && !todoElDia.length && !pendientesHoy) return "Cargá tus materias y te armo el día: clases, parciales y qué estudiar.";
  const partes = [];
  const todo = [...conHora, ...todoElDia];
  for (const p of todo.filter((x) => x.cat === "parcial").slice(0, 2)) partes.push(`rendís ${p.titulo}${p.s != null ? " " + franjaTxt(p.s) : ""}`);
  const clases = conHora.filter((x) => x.cat === "clase").length;
  if (clases) partes.push(clases === 1 ? "1 clase" : `${clases} clases`);
  for (const p of todo.filter((x) => x.cat === "entrega").slice(0, 2)) partes.push(`entregás ${p.titulo.replace(/^entrega(r)?\s+(de(l)?\s+)?/i, "") || p.titulo}${p.s != null ? " " + franjaTxt(p.s) : ""}`);
  if (pendientesHoy) partes.push(pendientesHoy === 1 ? "1 tarea" : `${pendientesHoy} tareas`);
  if (!partes.length) {
    const otros = todo.length;
    return otros ? `Hoy tenés ${otros === 1 ? "1 cosa" : otros + " cosas"} en la agenda.` : "Hoy tenés el día libre. Buen momento para adelantar algo.";
  }
  /* "rendís…" y "entregás…" ya traen su verbo; las cantidades necesitan "tenés" adelante */
  const i = partes.findIndex((p) => /^\d/.test(p));
  if (i >= 0) partes[i] = "tenés " + partes[i];
  return "Hoy " + lista(partes) + ".";
}

const restarDia = (iso, n) => {
  const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* Racha: días seguidos con al menos una tarea terminada (termina hoy o ayer) */
export function racha(tareas, hoyIso) {
  const dias = new Set(tareas.filter((t) => t.done && t.completedAt).map((t) => t.completedAt));
  let i = dias.has(hoyIso) ? 0 : 1, n = 0;
  while (dias.has(restarDia(hoyIso, i))) { n++; i++; }
  return n;
}

/* Aviso de racha: si hoy ya sumaste un día, y si eso es un récord
   (más largo que cualquier racha anterior de 2 días o más). */
export function avisoRacha(tareas, hoyIso) {
  const dias = new Set(tareas.filter((t) => t.done && t.completedAt).map((t) => t.completedAt));
  const n = racha(tareas, hoyIso);
  if (!dias.has(hoyIso) || n < 2) return null;
  const inicio = restarDia(hoyIso, n - 1);
  let mejor = 0;
  for (const d of dias) {
    if (d >= inicio || dias.has(restarDia(d, 1))) continue; /* solo arranques de rachas viejas */
    let largo = 1;
    while (dias.has(restarDia(d, -largo)) && restarDia(d, -largo) < inicio) largo++;
    mejor = Math.max(mejor, largo);
  }
  return { dias: n, record: mejor >= 2 && n > mejor };
}

/* Agenda: lo que se pisa va lado a lado. Devuelve cada cosa con `col` y `cols`. */
export function columnas(items) {
  const orden = [...items].sort((a, b) => a.s - b.s || b.e - a.e);
  const out = [];
  let grupo = [], fines = [], hasta = -1;
  const cerrar = () => { for (const g of grupo) out.push({ ...g, cols: fines.length }); grupo = []; fines = []; };
  for (const it of orden) {
    if (it.s >= hasta) cerrar();
    let col = fines.findIndex((f) => f <= it.s);
    if (col < 0) col = fines.length;
    fines[col] = it.e;
    grupo.push({ ...it, col });
    hasta = Math.max(hasta, it.e);
  }
  cerrar();
  return out;
}
