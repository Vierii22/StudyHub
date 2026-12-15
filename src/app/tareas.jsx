import React from 'react';

import { Icon } from './icons.jsx';
import { useStore, uid, toast, PRIO, getAllTasks, todayLocal } from './store.jsx';
import { Btn, PageHead, Empty, MonoLabel } from './ui.jsx';
import { useTaskForm, TaskFormModal } from './useTaskForm.jsx';

/* ============================================================
   TAREAS — vista general: por materia → por prioridad
   (toggle a "por fecha"). Junta las tareas globales + las de
   cada materia (getAllTasks). Reusa el modal de useTaskForm.
   ============================================================ */
const PRIO_RANK = { alta: 0, media: 1, baja: 2 };
const sortTasks = (arr) => [...arr].sort((a, b) => (Number(a.done) - Number(b.done)) || (PRIO_RANK[a.prio] - PRIO_RANK[b.prio]));

const PrioBadge  = ({ p })  => <span className="prio" style={{ color: PRIO[p], background: PRIO[p] + "22" }}>{p}</span>;
const StatusBadge = ({ st }) => {
  const c = st === "lista" ? "#3B6D11" : st === "progreso" ? "#C68A2E" : "var(--tx-2)";
  return <span className="chip" style={{ color: c, borderColor: c + "55", background: c + "15", fontSize: 10 }}>{st === "lista" ? "Lista" : st === "progreso" ? "En progreso" : "Pendiente"}</span>;
};
const DueBadge = ({ due }) => {
  const isToday = due === "Hoy";
  if (!due || due === "—") return <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--tx-3)", minWidth: 36, textAlign: "right" }}>—</span>;
  return <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: isToday ? 700 : 500, color: isToday ? "var(--org-deep)" : "var(--tx-3)", minWidth: 36, textAlign: "right" }}>{isToday ? "HOY" : due}</span>;
};

/* fila de tarea reutilizable */
const TaskLine = ({ t, onToggle, onEdit, onDelete, last }) => (
  <div className="tsk-line" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", borderBottom: last ? "none" : "1px solid var(--line)", opacity: t.done ? 0.5 : 1 }}>
    <div className={`cbox${t.done ? " on" : ""}`} onClick={() => onToggle(t)}>{t.done && <Icon name="check" size={13} color="#fff" />}</div>
    <div style={{ flex: 1, minWidth: 0, cursor: "pointer" }} onClick={() => onEdit(t)}>
      <div style={{ fontSize: 14, fontWeight: 600, textDecoration: t.done ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.t}</div>
    </div>
    <PrioBadge p={t.prio} />
    <DueBadge due={t.due} />
    <span className="tsk-del" onClick={() => onDelete(t)} title="Eliminar" style={{ cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto", display: "flex" }}><Icon name="x" size={14} /></span>
  </div>
);

const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/* en qué "cajón" cae una tarea: atrasada, hoy, mañana, luego (con fecha) o sin día */
const bucketDe = (t, hoyISO, manISO) => {
  const f = t.dueDate || "";
  if (t.due === "Hoy" || f === hoyISO) return "hoy";
  if (f && f < hoyISO) return "atrasada";
  if (f === manISO) return "man";
  if (f || (t.due && t.due !== "—")) return "luego";
  return "sin";
};
const BUCKET_ORD = { atrasada: 0, hoy: 1, man: 2, luego: 3, sin: 4 };
const BUCKET_LBL = { atrasada: "Atrasada", hoy: "Hoy", man: "Mañana", luego: "Más adelante", sin: "Sin día" };
const FILTROS = [["todas", "Todas"], ["hoy", "Hoy"], ["man", "Mañana"], ["sin", "Sin día"], ["hechas", "Hechas"]];

const Tareas = ({ onOpenSubject, autoNew }) => {
  const [data, set] = useStore();
  const [filtro, setFiltro] = React.useState("todas");
  const [mat, setMat] = React.useState(null);
  const [grp, setGrp] = React.useState("dia"); /* dia | mat | prio */
  const tf = useTaskForm();

  React.useEffect(() => { if (autoNew) tf.open(); }, []);

  const allTasks = getAllTasks(data);
  const subjects = data.subjects || [];
  const subjOf = (t) => subjects.find(x => x.id === t.subject);

  /* toggle done y delete — robustos: sirven para tareas globales y de materia */
  const toggleDone = (task) => set(s => {
    const today = todayLocal();
    const g = s.tasks.find(x => x.id === task.id);
    if (g) { g.done = !g.done; g.status = g.done ? "lista" : "pendiente"; g.completedAt = g.done ? today : null; return; }
    const sub = s.subjects.find(x => x.id === task.subject);
    const it = sub?.lists?.tareas?.find(x => x.id === task.id);
    if (it) { it.done = !it.done; it.completedAt = it.done ? today : null; }
  });
  const del = (task) => set(s => {
    if (s.tasks.some(x => x.id === task.id)) { s.tasks = s.tasks.filter(t => t.id !== task.id); toast("Tarea eliminada"); return; }
    const sub = s.subjects.find(x => x.id === task.subject);
    if (sub?.lists?.tareas) { sub.lists.tareas = sub.lists.tareas.filter(x => x.id !== task.id); toast("Tarea eliminada"); }
  });

  const hoyISO = todayLocal();
  const manISO = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return isoDe(d); })();
  const conBucket = allTasks.map(t => ({ ...t, _b: bucketDe(t, hoyISO, manISO) }));
  const pend = conBucket.filter(t => !t.done);
  const paraHoy = pend.filter(t => t._b === "hoy" || t._b === "atrasada").length;
  const sinDia = pend.filter(t => t._b === "sin").length;

  const matName = (t) => subjOf(t)?.name || "Sin materia";
  const gkey = (t) => grp === "mat" ? [subjOf(t) ? 1 : 2, matName(t)]
    : grp === "prio" ? [PRIO_RANK[t.prio] ?? 3, t.prio === "alta" ? "Prioridad alta" : t.prio === "media" ? "Prioridad media" : t.prio === "baja" ? "Prioridad baja" : "Sin prioridad"]
    : [BUCKET_ORD[t._b], BUCKET_LBL[t._b]];
  const lista = conBucket
    .filter(t => filtro === "hechas" ? t.done : !t.done && (filtro === "todas" || t._b === filtro || (filtro === "hoy" && t._b === "atrasada")))
    .filter(t => !mat || t.subject === mat)
    .sort((a, b) => { const x = gkey(a), y = gkey(b); return (x[0] - y[0]) || String(x[1]).localeCompare(String(y[1])) || (BUCKET_ORD[a._b] - BUCKET_ORD[b._b]) || (PRIO_RANK[a.prio] - PRIO_RANK[b.prio]); });
  const materiasConTareas = subjects.filter(sub => allTasks.some(t => t.subject === sub.id));

  const chip = (on) => ({ cursor: "pointer", border: "none", font: "inherit", fontSize: 13, fontWeight: 700, padding: "8px 14px", borderRadius: 99, whiteSpace: "nowrap", background: on ? "var(--ink)" : "var(--card)", color: on ? "var(--on-ink, #fff)" : "var(--tx-2)", boxShadow: on ? "none" : "inset 0 0 0 1px var(--line)" });

  return (
    <div className="page page-wide">
      <PageHead title="Tareas" meta={`${pend.length} pendientes · ${paraHoy} para hoy · ${sinDia} sin día`}>
        <Btn variant="primary" icon="plus" onClick={() => tf.open()}>Nueva tarea</Btn>
      </PageHead>

      <div role="tablist" aria-label="Filtrar tareas" style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: materiasConTareas.length > 1 ? 8 : 16 }}>
        {FILTROS.map(([k, l]) => <button key={k} role="tab" aria-selected={filtro === k} style={chip(filtro === k)} onClick={() => setFiltro(k)}>{l}</button>)}
      </div>
      {materiasConTareas.length > 1 && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: 16 }}>
          {materiasConTareas.map(sub => (
            <button key={sub.id} aria-pressed={mat === sub.id} style={{ ...chip(mat === sub.id), fontSize: 12, padding: "6px 12px", display: "flex", alignItems: "center", gap: 6 }} onClick={() => setMat(m => m === sub.id ? null : sub.id)}>
              <span style={{ width: 7, height: 7, borderRadius: 99, background: sub.color }} />{sub.name}
            </button>
          ))}
        </div>
      )}

      <div className="row" style={{ gap: 10, alignItems: "center", marginBottom: 14 }}>
        <span className="small" style={{ fontWeight: 700, color: "var(--tx-3)", whiteSpace: "nowrap" }}>Agrupar por</span>
        <div className="seg">
          {[["dia", "Día"], ["mat", "Materia"], ["prio", "Prioridad"]].map(([k, l]) => <button key={k} className={grp === k ? "on" : ""} onClick={() => setGrp(k)}>{l}</button>)}
        </div>
      </div>

      {lista.length === 0 && (
        <Empty hubby="idle" title={filtro === "hechas" ? "Todavía no hiciste ninguna" : allTasks.length === 0 ? "Sin tareas todavía" : "Nada por acá"} sub={allTasks.length === 0 ? 'Creá una con "Nueva tarea" arriba.' : "Probá con otro filtro."} />
      )}

      {lista.length > 0 && (
        <div className="card card-flush">
          {lista.map((t, i) => {
            const sub = subjOf(t);
            const cab = i === 0 || gkey(lista[i - 1])[1] !== gkey(t)[1];
            return (
              <React.Fragment key={t.id}>
              {cab && <div className="mono" style={{ padding: i === 0 ? "14px 16px 4px" : "16px 16px 4px", fontSize: 11, fontWeight: 800, letterSpacing: ".08em", color: "var(--tx-3)", borderTop: i === 0 ? "none" : "1px solid var(--line)" }}>{String(gkey(t)[1]).toUpperCase()}</div>}
              <div className="tsk-line" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", borderBottom: i === lista.length - 1 ? "none" : "1px solid var(--line)", opacity: t.done ? 0.5 : 1 }}>
                <div className={`cbox${t.done ? " on" : ""}`} onClick={() => toggleDone(t)}>{t.done && <Icon name="check" size={13} color="#fff" />}</div>
                <div style={{ flex: 1, minWidth: 0, cursor: "pointer" }} onClick={() => tf.open(t)}>
                  <div style={{ fontSize: 14.5, fontWeight: 600, textDecoration: t.done ? "line-through" : "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.t}</div>
                  <div className="small" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, color: "var(--tx-3)" }}>
                    {sub && <><span style={{ width: 7, height: 7, borderRadius: 99, background: sub.color, flex: "0 0 auto" }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub.name}</span><span>·</span></>}
                    <span style={{ color: t._b === "atrasada" ? "var(--org-deep)" : undefined, fontWeight: t._b === "atrasada" || t._b === "hoy" ? 700 : 500 }}>{t.done ? "Hecha" : t._b === "luego" && t.due && t.due !== "—" ? t.due : BUCKET_LBL[t._b]}</span>
                    {(t.subs || []).length > 0 && <><span>·</span><span>{t.subs.filter(x => x.d).length}/{t.subs.length} pasos</span></>}
                  </div>
                </div>
                {t.prio === "alta" && <PrioBadge p={t.prio} />}
                <span className="tsk-del" onClick={() => del(t)} title="Eliminar" style={{ cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto", display: "flex" }}><Icon name="x" size={14} /></span>
              </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      <TaskFormModal hook={tf} />
    </div>
  );
};

export { Tareas, PrioBadge, StatusBadge, DueBadge };
