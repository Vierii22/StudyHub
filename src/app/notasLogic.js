/* ── esquema de evaluación / notas del cuatrimestre ──────── */
/* aprobaModo: "ambos" = cada parcial ≥ 4 por separado · "promedio" = el promedio de los parciales ≥ 4 (se puede compensar) */
const DEFAULT_EVAL = { parciales: 2, coloquio: false, final: true, aprobaModo: "ambos", promo: { on: true, mode: "promedio", threshold: 7 }, promedioOn: true };
const PASSING = 4; /* nota mínima para aprobar (escala 1-10) */

/* nota efectiva de un parcial: si tiene recuperatorio cargado (clave "pNr"), ese reemplaza al original */
function parcialGrade(g, i) {
  const r = g["p" + i + "r"], p = g["p" + i];
  const v = (r != null && r !== "") ? r : p;
  return (v != null && v !== "") ? Number(v) : null;
}

/* nota promedio de lo cargado (parciales con recuperatorio + coloquio + final configurados) */
function subjectPromedio(s) {
  const ev = s.eval || DEFAULT_EVAL, g = s.grades || {};
  const parc = Array.from({ length: ev.parciales || 0 }, (_, i) => parcialGrade(g, i + 1)).filter(v => v != null);
  const extra = [...(ev.coloquio ? [g.coloquio] : []), ...(ev.final ? [g.final] : [])].filter(v => v != null && v !== "").map(Number);
  const vals = [...parc, ...extra];
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

/* estado derivado de la materia: cursando | regular | recuperar | aprobada | promocionada */
function deriveEstado(s) {
  if (s.promoManual) return "promocionada";
  const ev = s.eval || DEFAULT_EVAL, g = s.grades || {};
  const promo = ev.promo || {};
  const n = ev.parciales || 0;
  const aprobaModo = ev.aprobaModo || "ambos";
  const parcialVals = Array.from({ length: n }, (_, i) => parcialGrade(g, i + 1)).filter(v => v != null);
  const allParciales = n > 0 && parcialVals.length === n;
  const avg = parcialVals.length ? parcialVals.reduce((a, b) => a + b, 0) / parcialVals.length : null;
  const anyFail = parcialVals.some(v => v < PASSING);
  /* ¿aprobó la cursada (regularizó)? según modo: los 2 sí o sí, o promediando */
  const cursadaOK = allParciales && (aprobaModo === "promedio" ? avg >= PASSING : parcialVals.every(v => v >= PASSING));

  /* Promocionar exige no tener ningún parcial desaprobado (vale la nota del
     recuperatorio si lo rindió). Antes, "promediando", un 10-10-1 daba
     promedio 7 y cargar ese 1 disparaba el festejo de "¡Promocionada!". */
  if (promo.on && promo.mode !== "manual" && cursadaOK && !anyFail) {
    const thr = promo.threshold ?? 7;
    const meets = promo.mode === "parciales" ? parcialVals.every(v => v >= thr) : avg >= thr;
    if (meets) return "promocionada";
  }

  const finalVal = ev.final ? g.final : (ev.coloquio ? g.coloquio : null);
  if (finalVal != null && finalVal !== "") return Number(finalVal) >= PASSING ? "aprobada" : "recuperar";

  if (allParciales) return cursadaOK ? "regular" : "recuperar";
  /* si falta rendir algún parcial: en modo "ambos" un desaprobado ya manda a recuperar;
     en modo "promedio" se espera a tener todos para juzgar por promedio */
  if (anyFail && aprobaModo === "ambos") return "recuperar";
  return "cursando";
}

/* materia "terminada": aprobada o promocionada (se apaga y sale de los selectores) */
function isSubjectDone(s) {
  const e = deriveEstado(s);
  return e === "aprobada" || e === "promocionada";
}

/* ── "¿Llegás a promocionar?" (diseño FacuDeck: Progreso y arriba de cada materia) ──
   Devuelve { k, l, hint, need } — k: promo | aprobada | va | curso | final | rec | sinpar
   l = etiqueta corta; hint = la frase que explica qué nota necesitás. */
const fmt1 = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
function condicionPromo(s) {
  const estado = deriveEstado(s);
  if (estado === "promocionada") return { k: "promo", l: "Promocionada", hint: "Listo, no tenés que rendir final." };
  if (estado === "aprobada") return { k: "aprobada", l: "Aprobada", hint: "Aprobaste el final. Materia terminada." };
  if (estado === "recuperar") return { k: "rec", l: "Tenés que recuperar", hint: `Hay una nota debajo de ${PASSING}. Con el recuperatorio podés seguir regular.` };
  const ev = s.eval || DEFAULT_EVAL, g = s.grades || {}, promo = ev.promo || {};
  const n = ev.parciales || 0;
  if (!n) return { k: "sinpar", l: "Sin parciales", hint: "Decí cuántos parciales tiene la materia para calcular cómo venís." };
  const done = Array.from({ length: n }, (_, i) => parcialGrade(g, i + 1)).filter((v) => v != null);
  const left = n - done.length;
  if (!promo.on || promo.mode === "manual") {
    if (estado === "regular") return { k: "final", l: "Regular · va a final", hint: "Aprobaste la cursada. Te queda rendir el final." };
    return { k: "curso", l: "En curso", hint: promo.mode === "manual" ? "La promoción la confirma la cátedra: marcala cuando te avisen." : "Esta materia no tiene promoción: aprobá los parciales y vas a final." };
  }
  const thr = promo.threshold ?? 7;
  const anyFail = done.some((v) => v < PASSING);
  let can, need = null;
  if (promo.mode === "parciales") { can = !anyFail && done.every((v) => v >= thr); need = thr; }
  else {
    const req = thr * n - done.reduce((a, b) => a + b, 0);
    need = left ? Math.max(PASSING, req / left) : null;
    can = !anyFail && (left ? need <= 10 : req <= 0);
  }
  if (left) {
    if (!can) return { k: "curso", l: "En curso · regular", hint: promo.mode === "parciales" ? `Con una nota menor a ${thr} ya no promocionás. Vas a final si aprobás todo.` : `Aunque te saques 10, el promedio no llega a ${thr}. Vas a final si aprobás todo.` };
    const col = ev.coloquio ? " y aprobar el coloquio" : "";
    return { k: "va", l: "Vas para promoción", need, hint: promo.mode === "parciales" ? `Necesitás ${thr} o más en cada parcial que falta${col}.` : `Necesitás ${fmt1(need)} o más ${left > 1 ? `de promedio en los ${left} parciales que faltan` : "en el parcial que falta"}${col}.` };
  }
  return { k: "final", l: "Regular · va a final", hint: "Aprobaste la cursada. Te queda rendir el final." };
}

/* Para el número grande de Progreso: cuántas de las materias que cursás van para promoción. */
function resumenPromo(subjects) {
  const cursando = (subjects || []).filter((s) => !isSubjectDone(s) || deriveEstado(s) === "promocionada");
  const conds = cursando.map(condicionPromo);
  const ok = conds.filter((c) => c.k === "va" || c.k === "promo").length;
  return { ok, de: cursando.length, conds };
}

export { DEFAULT_EVAL, PASSING, parcialGrade, subjectPromedio, deriveEstado, isSubjectDone, condicionPromo, resumenPromo };
