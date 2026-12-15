/* ============================================================
   ANOTAR SIN IA — entiende una frase suelta con reglas.
   Port de `parseNota` del prototipo (diseno/Pantalla Inicio.dc.html).
   Saca: tipo (parcial, entrega, estudiar…), materia (por el nombre de
   las materias del alumno), día/fecha, hora o franja, duración, urgencia
   y el título limpio. NO gasta IA: la IA queda para hablar con Hubby.
   Puro (sin React ni Store): se prueba en Node con `npm run test-anotar`.
   ============================================================ */

export const TIPOS = {
  parcial: { l: "Parcial", kind: "parcial", cal: true }, final: { l: "Final", kind: "parcial", cal: true }, recu: { l: "Recuperatorio", kind: "parcial", cal: true },
  coloquio: { l: "Coloquio", kind: "parcial", cal: true }, entrega: { l: "Entrega", kind: "entrega", cal: false }, resumen: { l: "Resumen", kind: "estudio", cal: false },
  estudio: { l: "Estudiar", kind: "estudio", cal: false }, clase: { l: "Clase", kind: "clase", cal: true }, consulta: { l: "Consulta", kind: "clase", cal: true },
  personal: { l: "Personal", kind: "evento", cal: false }, tarea: { l: "Tarea", kind: "evento", cal: false },
};
const TIPO_RE = [
  ["recu", /\brecu(peratorio)?\b/], ["parcial", /\bparcial(ito)?\b|\bexamen\b|\bprueba\b|\bevaluacion\b/], ["final", /\bfinal\b|\bmesa\b/], ["coloquio", /\bcoloquio\b|\boral\b/],
  ["entrega", /\btp\b|\btps\b|trabajo practico|\bentrega(r)?\b|\bmonografia\b|\binforme\b|\bpresentar\b|\bsubir\b/],
  ["resumen", /\bresumen(es)?\b|\bresumir\b|\bsintesis\b|\bcuadro sinoptico\b|\bmapa conceptual\b/],
  ["estudio", /\bestudiar\b|\brepasar\b|\brepaso\b|\bleer\b|\bpracticar\b|\bejercicios?\b|\bguia\b|\bflashcards?\b|\bsimulacro\b/],
  ["consulta", /\bconsulta\b|\bclase de consulta\b/], ["clase", /\bclase\b|\bteorico\b|\bpractico\b(?! de)|\blaboratorio\b|\blabo\b/],
  ["personal", /\bcomprar\b|\bllamar\b|\bpagar\b|\bturno\b|\bmedico\b|\bdentista\b|\bgym\b|\bgimnasio\b|\bcumple\b|\bmandar\b/],
];
const DSEM = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DCOR = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], MCOR = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const STOP = new Set(["para", "de", "del", "la", "el", "los", "las", "y", "en", "con", "a", "un", "una", "al", "i", "ii", "iii", "iv"]);

/* sinTilde conserva el largo del texto (solo letras precompuestas) para poder marcar cortes del título sobre el original */
const sinTilde = (x) => x.normalize("NFD").replace(/[̀-ͯ]/g, "");
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/* materia por el nombre que el alumno le puso: coincide si aparece el nombre entero o una palabra característica (≥4 letras) */
function buscarMateria(t0, materias) {
  let mejor = null, mejorPuntos = 0;
  for (const m of materias || []) {
    const nombre = sinTilde(String(m.name || "").toLowerCase());
    if (!nombre) continue;
    let puntos = 0;
    if (t0.includes(nombre)) puntos = 100;
    else {
      const palabras = nombre.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
      for (const w of palabras) if (new RegExp(`\\b${w}`).test(t0)) puntos = Math.max(puntos, 10 + w.length);
    }
    if (puntos > mejorPuntos) { mejorPuntos = puntos; mejor = m; }
  }
  return mejor;
}

export function parseNota(raw, { hoy = new Date(), materias = [] } = {}) {
  raw = String(raw || "");
  const H = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const masDias = (n) => { const d = new Date(H); d.setDate(d.getDate() + n); return d; };
  const t0 = sinTilde(raw.toLowerCase());
  const STUDY = /\b(estudiar|repasar|repaso|leer|practicar|preparar|hacer ejercicios|resumir|resumen)\b/;
  let tipo = "tarea"; for (const [k, re] of TIPO_RE) if (re.test(t0)) { tipo = k; break; }
  /* "estudiar para el parcial" / "resumen para el final" es algo para HACER, no el examen en sí */
  if (["parcial", "final", "recu", "coloquio", "clase", "consulta"].includes(tipo) && STUDY.test(t0)) tipo = /\bresumen|\bresumir\b/.test(t0) ? "resumen" : "estudio";
  const mat = buscarMateria(t0, materias);

  /* franja del día primero, así "mañana a la mañana" se entiende bien */
  const fr = t0.match(/\b(?:a|por|de) la (manana|tarde|noche)\b|\besta (manana|tarde|noche)\b/), franja = fr ? (fr[1] || fr[2]) : null;
  const t = t0.replace(/\b(?:a|por|de) la (?:manana|tarde|noche)\b/g, " ").replace(/\besta (?:manana|tarde|noche)\b/g, " hoy ");
  let dia, d = null;
  if (/\bhoy\b/.test(t)) dia = "hoy";
  else if (/\bpasado manana\b/.test(t)) d = masDias(2);
  else if (/\bmanana\b/.test(t)) dia = "man";
  else if (/\bsin (fecha|dia)\b|\balgun dia\b/.test(t)) dia = null;
  const enN = t.match(/\ben (\d+|un|una|dos|tres|cuatro|cinco) (dias?|semanas?)\b/);
  if (enN) { const nn = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 }[enN[1]] || +enN[1]; d = masDias(nn * (enN[2][0] === "s" ? 7 : 1)); }
  if (/\b(la )?semana que viene\b|\bproxima semana\b/.test(t)) d = masDias(((8 - H.getDay()) % 7) || 7);
  const ds = t.match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
  if (ds && !d && dia === undefined) { let n = (DSEM.indexOf(ds[1]) - H.getDay() + 7) % 7 || 7; if (/\b(proximo|que viene)\b/.test(t) && n < 7) n += 7; d = masDias(n); }
  const dm = t.match(/\b(\d{1,2})\s*(?:\/|-|de)\s*(\d{1,2}|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/);
  if (dm) {
    const mo = isNaN(+dm[2]) ? MESES.indexOf(dm[2]) : +dm[2] - 1;
    if (mo >= 0 && mo <= 11 && +dm[1] >= 1 && +dm[1] <= 31) { d = new Date(H.getFullYear(), mo, +dm[1]); if (d < H) d.setFullYear(d.getFullYear() + 1); }
  } else {
    const el = t.match(/\b(?:el|del|para el) (\d{1,2})\b(?!\s*(?:hs|hrs|h\b|[:.]\d))/);
    if (el && +el[1] >= 1 && +el[1] <= 31) { d = new Date(H.getFullYear(), H.getMonth(), +el[1]); if (d < H) d = new Date(H.getFullYear(), H.getMonth() + 1, +el[1]); }
  }
  let fecha = null;
  if (d) { const n = Math.round((d - H) / 864e5); dia = n === 0 ? "hoy" : n === 1 ? "man" : "fecha"; fecha = iso(d); }
  else if (dia === "hoy") fecha = iso(H);
  else if (dia === "man") fecha = iso(masDias(1));
  const fechaL = fecha ? (dia === "hoy" ? "Hoy" : dia === "man" ? "Mañana" : (() => { const x = new Date(fecha + "T12:00:00"); return `${DCOR[x.getDay()]} ${x.getDate()} ${MCOR[x.getMonth()]}`; })()) : "Sin día";

  let hora = null;
  const hm = t0.match(/\b(?:a las|desde las|tipo) (\d{1,2})(?:[:.](\d{2}))?|\b(\d{1,2})[:.](\d{2})\b|\b(\d{1,2})\s*(?:hs|hrs)\b/);
  if (hm) { let h = +(hm[1] || hm[3] || hm[5]); const m = hm[2] || hm[4] || "00"; if ((franja === "tarde" || franja === "noche") && h < 12) h += 12; if (h <= 23) hora = String(h).padStart(2, "0") + ":" + m; }
  let dur = null; const du = t0.match(/(?<!a las )\b(\d+(?:[.,]\d)?)\s*(h|horas?|min|minutos?)\b/) || (/\bmedia hora\b/.test(t0) ? [0, "0.5", "h"] : null);
  if (du) { const v = parseFloat(String(du[1]).replace(",", ".")); dur = /^m/.test(du[2]) ? v / 60 : v; }
  const prio = /\burgente\b|\bimportante\b|\bsi o si\b|\bcuanto antes\b/.test(t0);

  /* título: saco fechas, horas, duraciones y muletillas; lo marco en t0 y lo corto del texto original */
  const CUT = [
    /\b(?:para |el |este |esta |la |del |de |hasta |el proximo |este proximo )?(?:hoy|pasado manana|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?: que viene| proximo)?\b/g,
    /\b(?:para )?(?:la )?semana que viene\b|\b(?:para )?la proxima semana\b/g,
    /\b(?:para |el |del )?\d{1,2}\s*(?:\/|-|de)\s*(?:\d{1,2}|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/g,
    /\b(?:para el|el|del) \d{1,2}\b(?!\s*(?:hs|hrs|[:.]\d))/g,
    /\b(?:a las|desde las|tipo) \d{1,2}(?:[:.]\d{2})?\s*(?:hs|hrs|h)?\b/g, /\b\d{1,2}[:.]\d{2}\b/g, /\b\d{1,2}\s*(?:hs|hrs)\b/g,
    /\b(?:a|por|de) la (?:manana|tarde|noche)\b|\besta (?:manana|tarde|noche)\b/g,
    /\ben (?:\d+|un|una|dos|tres|cuatro|cinco) (?:dias?|semanas?)\b/g,
    /\b\d+(?:[.,]\d)?\s*(?:h|horas?|min|minutos?)\b|\bmedia hora\b/g,
    /\b(?:urgente|importante|si o si|cuanto antes)\b/g,
    /^\s*(?:tengo que |tengo |hay que |acordarme de |acordate de |recordar |recordame )/g,
  ];
  const kill = new Array(t0.length).fill(false);
  if (t0.length === raw.length) { for (const re of CUT) { let m; re.lastIndex = 0; while ((m = re.exec(t0))) { for (let k = m.index; k < m.index + m[0].length; k++) kill[k] = true; if (!m[0].length) re.lastIndex++; } } }
  let title = raw.split("").filter((_, k) => !kill[k]).join("").replace(/\s+/g, " ").trim();
  for (let k = 0; k < 4; k++) title = title.replace(/^(?:para|el|la|los|las|de|del|a|al|en|y)\s+/i, "").replace(/\s+(?:para|el|la|los|las|de|del|a|al|en|y|con)$/i, "").trim();
  title = title ? title[0].toUpperCase() + title.slice(1) : raw.trim();
  return { tipo, tipoL: TIPOS[tipo].l, mat: mat ? mat.name : null, matId: mat ? mat.id : null, dia, fecha, fechaL, hora, franja, dur, prio, title };
}

/* ¿parece una pregunta o un pedido para Hubby (no una nota para guardar)? → que lo conteste la IA */
export function esPregunta(raw) {
  const t = sinTilde(String(raw || "").toLowerCase()).trim();
  return /\?\s*$/.test(t) || /^(cuando|cuanto|cuantos|cuantas|que|como|donde|quien|cual|cuales|por que|puedo|puedes|podes|ayudame|ayuda|armame|organizame|ordename|ordena|decime|explicame|explica|dame|mostrame|cuantas)\b/.test(t);
}

/* resultado del parser → acción que entiende chatActions.applyAction (add_task / add_event) */
export function aAccion(p) {
  const T = TIPOS[p.tipo];
  const subject = p.mat || undefined;
  if (T.cal && p.fecha) {
    return { type: "add_event", title: p.title, date: p.fecha, time: p.hora || "", kind: T.kind, subject };
  }
  return { type: "add_task", t: p.title, due: p.fecha || "", prio: p.prio ? "alta" : "media", subject };
}
