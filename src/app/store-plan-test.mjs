// copia EXACTA de las funciones de store.jsx para probarlas en Node (store.jsx importa React)
function planSubjectMeets(subj, req) {
  if (!subj) return false;
  if (req === "final") return subj.base === "aprobada";
  return subj.base === "aprobada" || subj.base === "regularizada"; /* "regular" */
}
function deriveCourseStatus(subject, allSubjects) {
  if (subject.base && subject.base !== "no_cursada") return { status: subject.base, reason: null };

  const byId = (id) => allSubjects.find(s => s.id === id);
  const cursar = subject.correlativas?.cursar || [];
  const missing = cursar
    .filter(c => !planSubjectMeets(byId(c.id), c.req))
    .map(c => {
      const other = byId(c.id);
      const name = other ? other.name : "(materia eliminada)";
      const reqLabel = c.req === "final" ? "con final aprobado" : "regularizada o aprobada";
      const tipoLabel = c.tipo === "debil" ? " (débil)" : "";
      return `${name} ${reqLabel}${tipoLabel}`;
    });

  /* las débiles no bloquean, sólo se avisan */
  const blockingMissing = cursar
    .filter(c => c.tipo !== "debil" && !planSubjectMeets(byId(c.id), c.req));

  if (blockingMissing.length === 0) return { status: "disponible", reason: missing.length ? `Podés cursarla, pero te falta (débil): ${missing.join(", ")}` : null };
  return { status: "bloqueada", reason: `Te falta: ${missing.join(", ")}` };
}
export { deriveCourseStatus };
