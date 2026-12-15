/* ============================================================
   ESTUDIO — tarjetas, repaso espaciado y simulacro. Puro (sin
   React ni Store): se prueba en Node con `npm run test-estudio`.

   Datos (viven adentro de la materia, así se sincronizan solos):
     subject.lists.mazos     [{ id, nombre, creado }]
     subject.lists.tarjetas  [{ id, mazoId, q, a, caja, proxima, vistas, fallos }]
     subject.lists.simulacros [{ id, fecha, bien, total }]
   Repaso tipo "cajas": si la sabías sube de caja y vuelve más
   tarde; si no, vuelve a la caja 0 y aparece otra vez hoy.
   ============================================================ */

export const DIAS_POR_CAJA = [0, 1, 3, 7, 14];
const MAX_TARJETAS = 500;
const MAX_TEXTO = 600;

const sumarDias = (iso, n) => {
  const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const diasEntre = (desde, hasta) => Math.round((new Date(hasta + "T12:00:00") - new Date(desde + "T12:00:00")) / 864e5);

const limpiar = (t) => String(t || "").replace(/\*\*/g, "").trim().slice(0, MAX_TEXTO);

/* texto pegado desde otra IA (o escrito a mano) → [{ q, a }] */
export function parsearTarjetas(texto) {
  const t = String(texto || "").replace(/\r/g, "").replace(/^\s*```[a-z]*\s*$/gim, "").trim();
  if (!t) return [];
  const listo = (arr) => arr.map((c) => ({ q: limpiar(c.q), a: limpiar(c.a) })).filter((c) => c.q && c.a).slice(0, MAX_TARJETAS);

  /* 1) JSON */
  const ini = t.indexOf("["), fin = t.lastIndexOf("]");
  if (ini >= 0 && fin > ini) {
    try {
      const j = JSON.parse(t.slice(ini, fin + 1));
      if (Array.isArray(j)) {
        const r = listo(j.map((c) => ({ q: c?.q ?? c?.pregunta ?? c?.frente, a: c?.a ?? c?.respuesta ?? c?.dorso })));
        if (r.length) return r;
      }
    } catch { /* no era JSON */ }
  }

  /* 2) P: … / R: … (las respuestas pueden tener varias líneas) */
  const P = /^\s*(?:\d+[.)]\s*)?[-*•]?\s*\**(?:p|q|pregunta)\**\s*[:.)-]\s*(.*)$/i;
  const R = /^\s*[-*•]?\s*\**(?:r|a|respuesta)\**\s*[:.)-]\s*(.*)$/i;
  const pares = [];
  let actual = null, en = null;
  for (const linea of t.split("\n")) {
    let m;
    if ((m = P.exec(linea))) { actual = { q: m[1], a: "" }; pares.push(actual); en = "q"; }
    else if (actual && (m = R.exec(linea))) { actual.a = m[1]; en = "a"; }
    else if (!linea.trim()) { if (en === "a") en = null; }
    else if (actual && en) actual[en] += (actual[en] ? "\n" : "") + linea.trim();
  }
  const r = listo(pares);
  if (r.length) return r;

  /* 3) una por línea: "pregunta :: respuesta" o separadas por tabulación */
  return listo(t.split("\n").map((l) => {
    const m = l.split(/\s*::\s*|\t+/);
    return m.length >= 2 ? { q: m[0].replace(/^\s*(?:\d+[.)]|[-*•])\s*/, ""), a: m.slice(1).join(" ") } : {};
  }));
}

export const nuevaTarjeta = (id, mazoId, { q, a }, hoy) => ({ id, mazoId, q: limpiar(q), a: limpiar(a), caja: 0, proxima: hoy, vistas: 0, fallos: 0 });

export const paraHoy = (tarjetas, hoy) => tarjetas.filter((c) => !c.proxima || c.proxima <= hoy);
export const misErrores = (tarjetas) => tarjetas.filter((c) => c.fallos > 0 && c.caja < 2).sort((a, b) => b.fallos - a.fallos);

/* devuelve la tarjeta actualizada; si hay parcial cerca, nunca la manda para después del parcial */
export function responder(tarjeta, sabia, hoy, fechaParcial = null) {
  const caja = sabia ? Math.min(DIAS_POR_CAJA.length - 1, (tarjeta.caja || 0) + 1) : 0;
  let dias = sabia ? DIAS_POR_CAJA[caja] : 0;
  if (fechaParcial && fechaParcial > hoy) dias = Math.min(dias, Math.max(0, diasEntre(hoy, fechaParcial) - 1));
  return { ...tarjeta, caja, proxima: sumarDias(hoy, dias), vistas: (tarjeta.vistas || 0) + 1, fallos: (tarjeta.fallos || 0) + (sabia ? 0 : 1) };
}

export function mezclar(lista, azar = Math.random) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* simulacro: primero las que más fallaste, completando al azar */
export function armarSimulacro(tarjetas, n, azar = Math.random) {
  const flojas = mezclar(misErrores(tarjetas), azar).slice(0, Math.ceil(n / 2));
  const resto = mezclar(tarjetas.filter((c) => !flojas.includes(c)), azar);
  return mezclar([...flojas, ...resto].slice(0, n), azar);
}

/* nota de 1 a 10 sobre las respuestas bien */
export const notaDe = (bien, total) => total ? Math.max(1, Math.round((bien / total) * 100) / 10) : 0;

/* el próximo parcial/final/coloquio de la materia (de sus fechas y del calendario) */
export function proximoParcial(subject, eventos, hoy) {
  const es = /parcial|final|recu|coloquio|examen/i;
  const todas = [
    ...((subject.lists?.fechas || []).filter((f) => f.date && (es.test(f.t || "") || f.important)).map((f) => ({ titulo: f.t, fecha: f.date }))),
    ...((eventos || []).filter((e) => e.subjectId === subject.id && e.date && (e.kind === "parcial" || es.test(e.title || ""))).map((e) => ({ titulo: e.title, fecha: e.date }))),
  ].filter((x) => x.fecha >= hoy).sort((a, b) => a.fecha.localeCompare(b.fecha));
  return todas[0] ? { ...todas[0], dias: diasEntre(hoy, todas[0].fecha) } : null;
}

/* el pedido para pegar en otra IA (no gasta la IA de la app) */
export function promptTarjetas(subject, parcial, cantidad = 25) {
  const temas = subject.lists?.temas || [];
  const nombres = temas.map((t) => t.t).filter(Boolean);
  const dominados = temas.filter((t) => t.estudiado || t.repasos > 0).map((t) => t.t);
  const cuestan = nombres.filter((n) => !dominados.includes(n));
  return [
    `Soy estudiante de ${subject.name}.${parcial ? ` Tengo "${parcial.titulo}" el ${parcial.fecha.split("-").reverse().join("/")}.` : ""}`,
    nombres.length ? `Temas: ${nombres.join(", ")}.` : "Te paso mis apuntes a continuación.",
    dominados.length ? `Ya domino: ${dominados.join(", ")}.` : "",
    dominados.length && cuestan.length ? `Me cuestan: ${cuestan.join(", ")}.` : "",
    "",
    `Armame ${cantidad} tarjetas de estudio: preguntas cortas, respuestas de 1 a 3 líneas${cuestan.length && dominados.length ? ", con más preguntas de lo que me cuesta" : ""}.`,
    "Respondé SOLO con las tarjetas, en este formato y con una línea en blanco entre cada una:",
    "P: la pregunta",
    "R: la respuesta",
  ].filter((l, i) => l !== "" || i === 4).join("\n");
}
