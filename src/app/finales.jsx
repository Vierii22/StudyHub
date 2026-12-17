import React from 'react';
import { Icon } from './icons.jsx';
import '../correl.css';
import { useStore, uid, toast, todayLocal, deriveEstado, resumenPromo, isSubjectDone, condicionPromo } from './store.jsx';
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
  const [abierto, setAbierto] = React.useState(false);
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
    setFecha(""); setAbierto(false);
    toast("Mesa anotada en el Calendario");
  };
  const quitar = (id) => set((s) => { s.events = (s.events || []).filter((e) => e.id !== id); });
  const regularHasta = (v) => set((s) => { const x = (s.subjects || []).find((m) => m.id === f.subject.id); if (x) x.regularHasta = v; });

  return (
    <div className="cx-card">
      <div className="cab">
        <div className="iz">
          <b>{f.name}</b>
          {f.subject
            ? <label className="hasta">{hasta ? `Regular hasta ${new Date(hasta + "-15T12:00").toLocaleDateString("es-AR", { month: "short", year: "numeric" }).replace(".", "")}` : "¿Hasta cuándo es regular? Tocá para cargarlo"}
                <input type="month" value={hasta} onChange={(e) => regularHasta(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch {} }} aria-label={`Regular hasta (${f.name})`} /></label>
            : <span className="hasta">Del mapa de correlativas</span>}
        </div>
        {faltan != null
          ? <span className={`cx-badge ${faltan <= 8 ? "ya" : "lejos"}`}>{faltan < 0 ? "Vencida" : faltan === 0 ? "Vence este mes" : `Quedan ${faltan} ${faltan === 1 ? "mes" : "meses"}`}</span>
          : f.plan && <span className={`cx-badge ${f.plan.puede ? "ya" : "lejos"}`}>{f.plan.puede ? "Podés rendir" : "Todavía no"}</span>}
      </div>
      {f.plan && !f.plan.puede && <span className="hint">Antes tenés que tener: {f.plan.falta.map((x) => `${x.name} (${x.req === "final" ? "aprobada" : "regular"})`).join(" · ")}</span>}
      <div className="mesas">
        {mesas.map((m) => (
          <span key={m.id} className="mesa on">✓ {fechaCorta(m.date)}
            <button type="button" onClick={() => quitar(m.id)} aria-label={`Sacar la mesa del ${fechaCorta(m.date)}`}><Icon name="x" size={12} /></button>
          </span>
        ))}
        {!abierto && <button type="button" className="mesa" onClick={() => setAbierto(true)}><Icon name="plus" size={13} />{mesas.length ? "Otra mesa" : "Anotar una mesa"}</button>}
      </div>
      {abierto && (
        <div className="anotar">
          <input type="date" value={fecha} min={hoy} onChange={(e) => setFecha(e.target.value)} aria-label={`Fecha de mesa de ${f.name}`} autoFocus />
          <button type="button" className="si" onClick={anotar} disabled={!fecha}>Anotar</button>
          <button type="button" onClick={() => { setAbierto(false); setFecha(""); }}>Cancelar</button>
        </div>
      )}
    </div>
  );
};

const Finales = ({ onOpenSubject, onBack }) => {
  const [data, set] = useStore();
  const debes = finalesQueDebes(data);
  const cursando = (data.subjects || []).filter((s) => !isSubjectDone(s) && deriveEstado(s) !== "regular");
  const { ok, de } = resumenPromo(cursando); /* cuenta lo mismo que se lista */
  const prox = (data.events || []).filter((e) => /^Final de /.test(e.title || "") && e.date >= todayLocal()).sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <div className="cx">
      <div className="cx-manchas" aria-hidden="true"><i /><i /></div>
      <div className="cx-volver">
        <button type="button" onClick={onBack} aria-label="Volver"><Icon name="chevL" size={18} /></button>
        <span>Tu carrera</span>
      </div>
      <div className="cx-tit">
        <span>{prox ? `Próxima mesa: ${fechaCorta(prox.date)}` : debes.length ? `${debes.length} ${debes.length === 1 ? "final pendiente" : "finales pendientes"}` : "Lo que te queda rendir y cómo venís"}</span>
        <h1>Finales y condición</h1>
      </div>

      <div className="cx-dos">
        <section>
          <div className="cx-sec"><b>Finales que debés</b><span>Materias regulares: ya cursaste, falta rendir.</span></div>
          {debes.length === 0 && <p className="cx-vacio">No tenés finales pendientes. Cuando una materia quede regular aparece acá.</p>}
          <div className="cx-lista">{debes.map((f) => <Final key={f.key} f={f} data={data} set={set} />)}</div>
        </section>

        <section>
          <div className="cx-sec"><b>Cómo venís este cuatrimestre</b><span>{de ? `${ok} de ${de} van para promoción, según tus notas de Progreso.` : "Según tus notas de Progreso."}</span></div>
          {cursando.length === 0 && <p className="cx-vacio">No hay materias en curso.</p>}
          {cursando.length > 0 && (
            <div className="cx-cond">
              {cursando.map((s) => {
                const c = condicionPromo(s);
                return (
                  <button key={s.id} type="button" onClick={() => onOpenSubject?.(s.id)}>
                    <span className="n"><i style={{ background: s.color || "var(--acc)" }} />{s.name}</span>
                    <span className={`cx-badge ${c.k === "va" || c.k === "promo" ? "ya" : c.k === "final" ? "neg" : "regularizando"}`}>{c.l}</span>
                  </button>
                );
              })}
            </div>
          )}
          <p className="cx-pie">Si regularizás una materia, normalmente tenés unos 3 años para rendir el final. Cada facultad tiene su plazo: confirmalo en la tuya.</p>
        </section>
      </div>
    </div>
  );
};

export { Finales, finalesQueDebes };
