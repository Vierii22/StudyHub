/* ============================================================
   Planes de estudio (carreras): convierte un plan de
   carreras/planes/*.json (formato FORMATO-PLAN.md) al modelo del
   mapa de correlatividades (data.plan.subjects). Sin dependencias
   del navegador: se prueba en Node (npm run test-planes).
   ============================================================ */

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/* estado de una materia de Facultad → estado base del plan (igual que en correlatividades.jsx) */
const baseDe = (estado) => (estado === "aprobada" || estado === "promocionada") ? "aprobada" : estado === "regular" ? "regularizada" : estado === "cursando" ? "cursando" : "no_cursada";

/* plan JSON → lista de materias del mapa.
   cursar:  débiles = regularizada · fuertes = final aprobado
   final:   rendir_regulares = regularizada · rendir = final aprobado
   `estados` = { nombreNormalizado: estadoDeriveEstado } de las materias que el alumno ya tiene en Facultad. */
function planAModelo(plan, estados = {}) {
  const ids = new Set(plan.materias.map((m) => m.codigo));
  const ref = (codes, req) => (codes || []).filter((c) => ids.has(c)).map((id) => ({ id, req, tipo: "fuerte" }));
  return plan.materias.map((m) => ({
    id: m.codigo,
    name: m.nombre,
    year: String(m.anio),
    semester: m.periodo === "1C" ? "1" : m.periodo === "2C" ? "2" : "anual",
    base: baseDe(estados[norm(m.nombre)]),
    optativa: !!m.optativa,
    correlativas: {
      cursar: [...ref(m.cursar, "regular"), ...ref(m.cursar_aprobadas, "final")],
      final: [...ref(m.rendir_regulares, "regular"), ...ref(m.rendir, "final")],
    },
  }));
}

/* solo se ofrecen planes revisados o que pasaron los chequeos automáticos */
const planesOfrecibles = (indice) => (indice || []).filter((p) => p.estado === "verificado" || p.estado === "cargado");

/* ── resumen del mapa: qué podés cursar, qué podés rendir y qué te traba ── */
const cumple = (subj, req) => !!subj && (req === "final" ? subj.base === "aprobada" : subj.base === "aprobada" || subj.base === "regularizada");
const faltantes = (materia, lista, porId) => lista
  .filter((c) => c.tipo !== "debil" && !cumple(porId.get(c.id), c.req))
  .map((c) => ({ id: c.id, req: c.req, name: porId.get(c.id)?.name || "(materia eliminada)", base: porId.get(c.id)?.base || "no_cursada" }));

/* materias sin cursar, ordenadas por lo cerca que están:
   "ya" · "regularizando" (con aprobar la cursada de lo que cursás) · "aprobando" (tenés que aprobar finales) · "lejos" */
function proximasACursar(materias) {
  const porId = new Map(materias.map((m) => [m.id, m]));
  const orden = { ya: 0, regularizando: 1, aprobando: 2, lejos: 3 };
  return materias.filter((m) => !m.base || m.base === "no_cursada").map((m) => {
    const falta = faltantes(m, m.correlativas?.cursar || [], porId);
    const estado = !falta.length ? "ya"
      : falta.some((f) => f.base === "no_cursada") ? "lejos"
      : falta.every((f) => f.req !== "final" && f.base === "cursando") ? "regularizando"
      : "aprobando";
    return { id: m.id, name: m.name, year: m.year, optativa: !!m.optativa, estado, falta };
  }).sort((a, b) => orden[a.estado] - orden[b.estado] || Number(a.year || 0) - Number(b.year || 0));
}

/* materias regulares (falta el final): ¿ya podés rendirlas? */
function paraRendir(materias) {
  const porId = new Map(materias.map((m) => [m.id, m]));
  return materias.filter((m) => m.base === "regularizada").map((m) => {
    const falta = faltantes(m, m.correlativas?.final || [], porId);
    return { id: m.id, name: m.name, year: m.year, puede: !falta.length, falta };
  }).sort((a, b) => Number(b.puede) - Number(a.puede));
}

/* todo lo que se atrasa si no sacás esta materia (directas y las que dependen de esas) */
function seTraban(materias, id) {
  const porId = new Map(materias.map((m) => [m.id, m]));
  const vistas = new Map();
  let tanda = [id];
  for (let nivel = 1; tanda.length && nivel <= 12; nivel++) {
    const sigue = [];
    for (const m of materias) {
      if (m.id === id || vistas.has(m.id) || m.base === "aprobada") continue;
      const via = (m.correlativas?.cursar || []).find((c) => c.tipo !== "debil" && tanda.includes(c.id));
      if (!via) continue;
      vistas.set(m.id, { id: m.id, name: m.name, nivel, via: porId.get(via.id)?.name || "" });
      sigue.push(m.id);
    }
    tanda = sigue;
  }
  return [...vistas.values()];
}

export { norm, baseDe, planAModelo, planesOfrecibles, proximasACursar, paraRendir, seTraban };
