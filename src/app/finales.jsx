import React from 'react';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, todayLocal, deriveEstado, resumenPromo, isSubjectDone, condicionPromo } from './store.jsx';
import { PageHead } from './ui.jsx';
import { norm, paraRendir } from './planes.js';

/* ============================================================
   FINALES Y CONDICIÓN (diseño: Pantalla Extras → Finales)
   - Finales que debés: materias regulares (de Facultad o del mapa
     de correlatividades), con "regular hasta" (lo carga el alumno:
     cada facultad tiene su plazo), si ya podés rendirla según las
     correlativas, y las mesas que anotes (van al Calendario).
   - Cómo venís este cuatrimestre: sale de las notas de Progreso.
   ============================================================ */

const fechaCorta = (iso) => new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" });
const mesesHasta = (v) => { const [y, m] = v.split("-").map(Number); const d = new Date(); return (y - d.getFullYear()) * 12 + (m - 1 - d.getMonth()); };

/* junta lo regular de Facultad con lo regular del mapa (por nombre, sin repetir) */
function finalesQueDebes(data) {
  const plan = data.plan?.subjects || [];
  const rendir = new Map(paraRendir(plan).map((m) => [norm(m.name), m]));
  const out = [];
  const vistos = new Set();
  for (const s of data.subjects || []) {
    if (deriveEstado(s) !== "regular") continue;
    const k = norm(s.name);
    vistos.add(k);
    out.push({ key: s.id, name: s.name, subject: s, plan: rendir.get(k) || null });
  }
  for (const m of paraRendir(plan)) {
    const k = norm(m.name);
    if (vistos.has(k) || (data.subjects || []).some((s) => norm(s.name) === k && isSubjectDone(s))) continue;
    out.push({ key: "plan-" + m.id, name: m.name, subject: null, plan: m });
  }
  return out;
}

const Final = ({ f, data, set }) => {
  const [fecha, setFecha] = React.useState("");
  const hoy = todayLocal();
  const titulo = `Final de ${f.name}`;
  const mesas = (data.events || []).filter((e) => e.title === titulo && e.date >= hoy).sort((a, b) => a.date.localeCompare(b.date));
  const hasta = f.subject?.regularHasta || "";
  const faltan = hasta ? mesesHasta(hasta) : null;

  const anotar = () => {
    if (!fecha) return;
    if (fecha < hoy) return toast("Esa fecha ya pasó");
    if (mesas.some((m) => m.date === fecha)) return toast("Esa mesa ya está anotada");
    set((s) => {
      if (!s.events) s.events = [];
      s.events.push({ id: uid(), title: titulo, date: fecha, day: Number(fecha.slice(8, 10)), time: "", kind: "parcial", important: true, subjectId: f.subject?.id || null, color: f.subject?.color || "#D9551F" });
    });
    setFecha("");
    toast("Mesa anotada en el Calendario");
  };
  const quitar = (id) => set((s) => { s.events = (s.events || []).filter((e) => e.id !== id); });
  const regularHasta = (v) => set((s) => { const x = (s.subjects || []).find((m) => m.id === f.subject.id); if (x) x.regularHasta = v; });

  return (
    <div className="fin-card">
      <div className="fin-cab">
        <span className="fin-punto" style={{ background: f.subject?.color || "var(--org)" }} />
        <b>{f.name}</b>
        {f.plan && (f.plan.puede
          ? <span className="fin-chip fuerte">Podés rendir</span>
          : <span className="fin-chip">Todavía no</span>)}
      </div>
      {f.plan && !f.plan.puede && (
        <p className="fin-nota">Antes: {f.plan.falta.map((x) => `${x.name} (${x.req === "final" ? "aprobada" : "regular"})`).join(" · ")}</p>
      )}
      {f.subject && (
        <label className="fin-campo">
          <span>Regular hasta{faltan != null && <em className={faltan <= 8 ? "alerta" : ""}> · {faltan < 0 ? "vencida" : faltan === 0 ? "vence este mes" : `quedan ${faltan} meses`}</em>}</span>
          <input type="month" value={hasta} onChange={(e) => regularHasta(e.target.value)} aria-label={`Regular hasta (${f.name})`} />
        </label>
      )}
      {mesas.length > 0 && (
        <div className="fin-mesas">
          {mesas.map((m) => (
            <span key={m.id} className="fin-mesa">{fechaCorta(m.date)}
              <button type="button" onClick={() => quitar(m.id)} aria-label={`Sacar la mesa del ${fechaCorta(m.date)}`}><Icon name="x" size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="fin-anotar">
        <input type="date" value={fecha} min={hoy} onChange={(e) => setFecha(e.target.value)} aria-label={`Fecha de mesa de ${f.name}`} />
        <button type="button" onClick={anotar} disabled={!fecha}>Anotar mesa</button>
      </div>
    </div>
  );
};

const Finales = ({ onNav, onOpenSubject }) => {
  const [data, set] = useStore();
  const debes = finalesQueDebes(data);
  const cursando = (data.subjects || []).filter((s) => !isSubjectDone(s) && deriveEstado(s) !== "regular");
  const { ok, de } = resumenPromo(cursando); /* cuenta lo mismo que se lista */

  return (
    <div className="page page-cozy">
      <PageHead title="Finales y condición" meta="Lo que te queda rendir y cómo venís">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNav("correlatividades")}>Correlativas</button>
      </PageHead>

      <div className="fin-cols">
        <section>
          <h2 className="fin-h">Finales que debés {debes.length > 0 && <span>{debes.length}</span>}</h2>
          <p className="fin-sub">Materias regulares: ya cursaste, falta rendir.</p>
          {debes.length === 0 && <div className="fin-vacio">No tenés finales pendientes. Cuando una materia quede regular aparece acá.</div>}
          {debes.map((f) => <Final key={f.key} f={f} data={data} set={set} />)}
          {debes.length > 0 && <p className="fin-nota">Cada facultad tiene su plazo de regularidad: confirmalo en la tuya.</p>}
        </section>

        <section>
          <h2 className="fin-h">Cómo venís este cuatrimestre</h2>
          <p className="fin-sub">{de ? `${ok} de ${de} van para promoción, según tus notas de Progreso.` : "Según tus notas de Progreso."}</p>
          {cursando.length === 0 && <div className="fin-vacio">No hay materias en curso.</div>}
          {cursando.length > 0 && (
            <div className="fin-card">
              {cursando.map((s) => {
                const c = condicionPromo(s);
                return (
                  <button key={s.id} type="button" className="fin-fila" onClick={() => onOpenSubject?.(s.id)}>
                    <span className="fin-punto" style={{ background: s.color || "var(--org)" }} />
                    <span className="fin-nombre">{s.name}</span>
                    <span className={`fin-chip${c.k === "va" || c.k === "promo" ? " fuerte" : ""}`}>{c.l}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export { Finales, finalesQueDebes };
