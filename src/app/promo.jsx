import React from 'react';
import { condicionPromo, resumenPromo, isSubjectDone, deriveEstado } from './notasLogic.js';

/* ============================================================
   "¿Llegás a promocionar?" — diseño FacuDeck.
   - CondicionMateria: tarjeta arriba de cada materia.
   - PromoResumen: lo primero de Progreso (número grande + una fila por materia).
   La cuenta vive en notasLogic.js (probada con npm run test-condicion).
   ============================================================ */

const PILL = {
  promo:    { background: "var(--org)", color: "#fff" },
  va:       { background: "var(--org-bg)", color: "var(--org-deep)" },
  final:    { background: "var(--ink)", color: "var(--on-ink)" },
  rec:      { background: "var(--red)", color: "#fff" },
  aprobada: { background: "var(--green-bg)", color: "var(--green)" },
  curso:    { background: "var(--field)", color: "var(--tx-1)" },
  sinpar:   { background: "var(--field)", color: "var(--tx-2)" },
};

const Pill = ({ k, children }) => (
  <span style={{ height: 26, padding: "0 11px", borderRadius: 13, display: "inline-flex", alignItems: "center", fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap", flex: "0 0 auto", ...(PILL[k] || PILL.curso) }}>{children}</span>
);

/* notas cargadas de la materia, en chips chiquitos (P1 8 · P2 — · Final —) */
function chipsDe(s) {
  const ev = s.eval || {}, g = s.grades || {};
  const n = ev.parciales ?? 2, out = [];
  for (let i = 1; i <= n; i++) {
    const r = g["p" + i + "r"], p = g["p" + i];
    const v = r != null && r !== "" ? r : p;
    out.push(["P" + i, v != null && v !== "" ? String(v).replace(".", ",") : "—"]);
  }
  if (ev.coloquio) out.push(["Col", g.coloquio != null && g.coloquio !== "" ? String(g.coloquio) : "—"]);
  return out;
}

export function CondicionMateria({ subject, onVerNotas }) {
  if (!subject) return null;
  const c = condicionPromo(subject);
  return (
    <div
      onClick={onVerNotas}
      role={onVerNotas ? "button" : undefined}
      className="cond-materia"
      style={{ display: "flex", alignItems: "center", gap: "12px 18px", flexWrap: "wrap", padding: "14px 16px 14px 18px", borderRadius: 22, background: "var(--glass)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.9), var(--shadow)", cursor: onVerNotas ? "pointer" : "default", marginBottom: 14, transition: "transform var(--dur-fast) var(--ease-out)" }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 220 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--tx-2)" }}>¿Llegás a promocionar?</span>
          <Pill k={c.k}>{c.l}</Pill>
        </div>
        <span style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.4, color: "var(--tx-1)", textWrap: "pretty" }}>{c.hint}</span>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {chipsDe(subject).map(([l, v]) => (
          <span key={l} style={{ height: 26, padding: "0 9px", borderRadius: 13, display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, background: "var(--field)", fontVariantNumeric: "tabular-nums" }}>
            <span style={{ opacity: .55 }}>{l}</span>{v}
          </span>
        ))}
        {onVerNotas && <span style={{ marginLeft: 4, fontSize: 12.5, fontWeight: 700, color: "var(--org-deep)", whiteSpace: "nowrap" }}>Cargar notas →</span>}
      </div>
    </div>
  );
}

export function PromoResumen({ subjects }) {
  const { ok, de, conds } = resumenPromo(subjects);
  if (!de) return null;
  const lista = (subjects || []).filter((s) => !isSubjectDone(s) || deriveEstado(s) === "promocionada"); /* mismo filtro que resumenPromo */
  const mensaje = ok === de
    ? "Todas van para promoción. Mantené el ritmo en los parciales que vienen."
    : ok > 0 ? `Vas para promocionar ${ok} ${ok === 1 ? "materia" : "materias"}. Mirá abajo cuáles necesitan más atención.`
    : "Por ahora ninguna llega a promoción. Mirá abajo qué nota necesitás en cada una.";
  return (
    <div style={{ padding: "20px 20px 10px", borderRadius: 26, background: "var(--glass)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.9), var(--shadow)", marginBottom: 18 }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--tx-2)" }}>¿Llegás a promocionar?</span>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 2 }}>
        <span style={{ fontSize: 60, fontWeight: 800, letterSpacing: "-.05em", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{ok}</span>
        <span style={{ fontSize: 18, fontWeight: 700, color: "var(--tx-2)" }}>de {de} {de === 1 ? "materia" : "materias"}</span>
      </div>
      <p style={{ margin: "8px 0 12px", fontSize: 14.5, fontWeight: 500, lineHeight: 1.45, color: "var(--tx-2)", textWrap: "pretty" }}>{mensaje}</p>
      {lista.map((s, i) => {
        const c = conds[i];
        return (
          <div key={s.id} style={{ display: "flex", gap: 12, padding: "12px 0", borderTop: "1px solid var(--line)", alignItems: "flex-start" }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: s.color || "var(--org)", marginTop: 6, flex: "0 0 auto" }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                <span style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
                <Pill k={c.k}>{c.l}</Pill>
              </div>
              <div style={{ fontSize: 13, color: "var(--tx-2)", marginTop: 3, lineHeight: 1.4 }}>{c.hint}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
