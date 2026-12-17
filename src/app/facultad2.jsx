import React from 'react';

import { DndContext, DragOverlay, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, todayLocal } from './store.jsx';
import { SubjectModal, SubjectFiles } from './facultad.jsx';
import { DatePicker, Modal, Field, Btn } from './ui.jsx';
import { CondicionMateria } from './promo.jsx';
import { Estudio, EstudioEntrada } from './estudio.jsx';

/* ============================================================
   INTERIOR DE UNA MATERIA — rediseño cálido (mockup v5)
   Qué hacer · Anotaciones · Temario con estados · Parciales/TPs · Archivos
   ============================================================ */

/* color del puntito según el estado más avanzado del tema */
const stateColor = (it) => (it.repasos > 0) ? "#639922" : it.estudiado ? "var(--ink)" : it.resumido ? "var(--org)" : "#cfc3ae";

const Card = ({ children, style }) => (
  <div style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 16, padding: "16px 18px", boxShadow: "0 2px 0 var(--step), 0 6px 14px rgba(22,20,28,.05)", ...style }}>{children}</div>
);

const CardTitle = ({ icon, children, right }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>
      {icon && <span style={{ color: "var(--org)", display: "flex" }}><Icon name={icon} size={16} /></span>}{children}
    </div>
    {right}
  </div>
);

const AddInput = ({ placeholder, onAdd }) => {
  const [v, setV] = React.useState("");
  const submit = (e) => { e.preventDefault(); const t = v.trim(); if (t) { onAdd(t); setV(""); } };
  return (
    <form onSubmit={submit} style={{ display: "flex", gap: 8, marginTop: 11 }}>
      <input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder}
        style={{ flex: 1, background: "var(--field)", border: "1px solid var(--line)", borderRadius: 10, padding: "9px 12px", fontSize: 13.5, color: "var(--tx-1)", fontFamily: "var(--font-body)" }} />
      <button type="submit" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 10, padding: "0 13px", color: "var(--org)", cursor: "pointer", boxShadow: "0 2px 0 var(--step)" }}><Icon name="plus" size={16} /></button>
    </form>
  );
};

const FOLDERS = [
  { k: "material",  label: "Material",  icon: "book" },
  { k: "resumenes", label: "Resúmenes", icon: "fileText" },
  { k: "clases",    label: "Clases",    icon: "layers" },
];

/* ============================================================
   DETALLE DE UN TEMA (DESIGN.md punto 4)
   Mi explicación · Videos/links · Material
   ============================================================ */
/* ============================================================
   PLANIFICAR LA SEMANA (por materia) — DESIGN.md punto 5
   Temas sin ubicar (solo de esta materia) + grilla Lun-Dom ×
   Mañana/Tarde/Noche, arrastrando con dnd-kit.
   ============================================================ */
/* Grilla por HORA (7:00 a 23:00) — antes eran 3 franjas fijas
   (Mañana/Tarde/Noche), muy poco lugar para elegir y hacía que todo el
   calendario se viera chico. Cada hora es su propia fila, como un
   calendario de verdad. Los datos viejos con franja "m"/"t"/"n" (de
   antes de este cambio) se siguen mostrando via LEGACY_HORA, mapeados
   a una hora representativa — no desaparecen. */
const HORAS = Array.from({ length: 17 }, (_, i) => i + 7); // 7,8,…,23
const LEGACY_HORA = { m: 9, t: 15, n: 20 };
const horaDe = (franja) => typeof franja === "number" ? Math.floor(franja) : (LEGACY_HORA[franja] ?? 9);
const fmtHora = (h) => `${String(h).padStart(2, "0")}:00`;
/* franja del día para el tinte de fondo sutil de cada fila (solo visual) */
const periodoDe = (h) => h < 12 ? "m" : h < 19 ? "t" : "n";
const PERIODO_ICON = { m: "sun", t: "sunset", n: "moon" };

const DIAS_PLAN = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const startOfWeekPlan = (d) => { const x = new Date(d); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); x.setHours(0, 0, 0, 0); return x; };
const isoOfPlan = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/* apariencia separada del "agarre" arrastrable — se reusa tal cual en
   el DragOverlay (el fantasma que sigue al dedo/mouse mientras se
   arrastra). Antes se arrastraba el elemento REAL de la lista, con el
   ancho de la columna angosta de origen — un tema largo quedaba cortado
   o desbordado apenas se lo arrastraba fuera de esa columna. */
const PlanChipVisual = ({ tema, selected }) => (
  <div className="plan-chip plan-chip-compact" style={{ display: "flex", alignItems: "center", gap: 6, background: selected ? "var(--org)" : "var(--field)", border: "1px solid " + (selected ? "var(--org)" : "var(--line)"), borderRadius: 8, padding: "6px 9px", fontSize: 12.5, fontWeight: 600, color: selected ? "#fff" : "var(--ink)", overflow: "hidden", maxWidth: "100%" }}>
    <Icon name="dots" size={12} color={selected ? "#fff" : "var(--tx-3)"} />
    <span className="plan-chip-text" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tema.t}</span>
  </div>
);

const PlanChip = ({ tema, planId, selected, onSelect }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: planId ? `plan-${planId}` : `pool-${tema.id}`, data: { temaId: tema.id, planId } });
  const style = { transform: CSS.Translate.toString(transform), opacity: isDragging ? 0.3 : 1, cursor: "grab", touchAction: "none" };
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} onClick={onSelect} style={style}>
      <PlanChipVisual tema={tema} selected={selected} />
    </div>
  );
};

const PlanCell = ({ id, children, onClick, periodo }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  const vacia = !Array.isArray(children) || children.length === 0;
  return (
    <div ref={setNodeRef} onClick={onClick}
      className={`plan-cell${onClick ? " clickable" : ""}${isOver ? " over" : ""}${vacia ? " vacia" : ""}${periodo ? " periodo-" + periodo : ""}`}
      style={{ minHeight: 42, borderRadius: 8, padding: 5, display: "flex", flexDirection: "column", gap: 4 }}>
      {children}
    </div>
  );
};

const StudyPlanner = ({ subject, onBack, onChangePlan }) => {
  const [weekStart, setWeekStart] = React.useState(() => startOfWeekPlan(new Date()));
  const [sel, setSel] = React.useState(null); /* tema seleccionado para "tocar y colocar" */
  const [activeId, setActiveId] = React.useState(null); /* tema que se está arrastrando ahora */
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const temas = subject.lists?.temas || [];
  const unidades = subject.lists?.unidades || [];
  const plan = subject.studyPlan || [];
  const weekDays = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d; });
  const weekIsos = weekDays.map(isoOfPlan);
  const todayISO = isoOfPlan(new Date());
  const placedThisWeek = plan.filter(p => weekIsos.includes(p.date));
  const unlocated = temas.filter(t => !placedThisWeek.some(p => p.temaId === t.id));
  const activeTema = activeId ? temas.find(t => t.id === activeId) : null;
  /* temas sin ubicar agrupados por su unidad (para arrastrar cada tema por separado) */
  const unlocatedByUnidad = unidades
    .map(u => ({ unidad: u, temas: unlocated.filter(t => t.unidadId === u.id) }))
    .filter(g => g.temas.length > 0);
  const unlocatedHuerfanos = unlocated.filter(t => !unidades.some(u => u.id === t.unidadId));

  const onDragStart = ({ active }) => setActiveId(active.data.current?.temaId || null);
  const onDragEnd = ({ active, over }) => {
    setActiveId(null);
    if (!over) return;
    const [, iso, horaStr] = over.id.split("|");
    const franja = parseInt(horaStr, 10);
    const { temaId, planId } = active.data.current;
    if (planId) onChangePlan(plan.map(p => p.id === planId ? { ...p, date: iso, franja } : p));
    else onChangePlan([...plan, { id: uid(), temaId, date: iso, franja }]);
  };
  const removeFromPlan = (planId) => onChangePlan(plan.filter(p => p.id !== planId));
  /* tocar-y-colocar: si hay un tema seleccionado, al tocar una celda lo pone ahí */
  const placeSelected = (iso, hora) => {
    if (!sel) return;
    if (!placedThisWeek.some(p => p.temaId === sel && p.date === iso && horaDe(p.franja) === hora)) {
      onChangePlan([...plan, { id: uid(), temaId: sel, date: iso, franja: hora }]);
    }
    setSel(null);
  };

  return (
    <div className="page">
      <div className="row between planner-head" style={{ marginBottom: 18, alignItems: "flex-end", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, color: "var(--tx-3)", fontWeight: 500, marginBottom: 8 }}>
            <span onClick={onBack} style={{ cursor: "pointer", color: "var(--org)", fontWeight: 600 }}>← {subject.name}</span>
          </div>
          <h1 style={{ fontSize: 26, fontWeight: 700, color: "var(--ink)", margin: 0 }}>Planificar la semana</h1>
        </div>
        <div className="seg" style={{ padding: 3, flex: "0 0 auto" }}>
          <button onClick={() => setWeekStart(d => { const x = new Date(d); x.setDate(x.getDate() - 7); return x; })} style={{ padding: "7px 10px" }}><Icon name="chevL" size={15} /></button>
          <button className="on" style={{ padding: "7px 14px" }}>{weekDays[0].getDate()} — {weekDays[6].getDate()}</button>
          <button onClick={() => setWeekStart(d => { const x = new Date(d); x.setDate(x.getDate() + 7); return x; })} style={{ padding: "7px 10px" }}><Icon name="chevR" size={15} /></button>
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        {/* Franja angosta arriba en vez de columna lateral — el calendario
            de abajo, a todo el ancho, es lo que manda en la pantalla. */}
        <Card style={{ marginBottom: 16 }}>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: unlocated.length ? 8 : 0, gap: 10 }}>
            <CardTitle icon="target">Temas sin ubicar</CardTitle>
            {unlocated.length > 0 && <span className="mono plan-count">{unlocated.length}</span>}
          </div>
          {unlocated.length === 0
            ? <div className="small" style={{ color: "var(--tx-3)" }}>Todos los temas están ubicados esta semana.</div>
            : <div className="small" style={{ color: sel ? "var(--org-deep)" : "var(--tx-3)", marginBottom: 10, lineHeight: 1.4 }}>{sel ? "Ahora tocá el día y la franja donde va 👇" : "Tocá un tema y después la celda donde va (o arrastralo)."}</div>}
          {unlocatedByUnidad.map(({ unidad, temas: uts }) => (
            <div key={unidad.id} style={{ marginTop: 8 }}>
              <div className="mono" style={{ fontSize: 9.5, color: "var(--tx-3)", letterSpacing: ".05em", marginBottom: 6 }}>{(unidad.name || "").toUpperCase()}</div>
              <div className="plan-tray">
                {uts.map(t => <PlanChip key={t.id} tema={t} selected={sel === t.id} onSelect={() => setSel(sel === t.id ? null : t.id)} />)}
              </div>
            </div>
          ))}
          {unlocatedHuerfanos.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div className="mono" style={{ fontSize: 9.5, color: "var(--tx-3)", letterSpacing: ".05em", marginBottom: 6 }}>SIN UNIDAD</div>
              <div className="plan-tray">
                {unlocatedHuerfanos.map(t => <PlanChip key={t.id} tema={t} selected={sel === t.id} onSelect={() => setSel(sel === t.id ? null : t.id)} />)}
              </div>
            </div>
          )}
        </Card>

        <Card style={{ overflowX: "auto" }}>
          <div className="grid planner-grid" style={{ gridTemplateColumns: "60px repeat(7,minmax(0,1fr))", gap: 6, minWidth: 900 }}>
              <div></div>
              {DIAS_PLAN.map((d, i) => {
                const esHoy = weekIsos[i] === todayISO;
                return (
                  <div key={d} className="mono" style={{ textAlign: "center", fontSize: 10.5, color: "var(--tx-3)", paddingBottom: 6 }}>
                    {d} <span className={esHoy ? "plan-hoy" : undefined} style={!esHoy ? { color: "var(--ink)", fontWeight: 700 } : undefined}>{weekDays[i].getDate()}</span>
                  </div>
                );
              })}
              {HORAS.map(hora => (
                <React.Fragment key={hora}>
                  <div className={`mono plan-hora-label periodo-${periodoDe(hora)}`}>
                    {hora % 3 === 0 && <Icon name={PERIODO_ICON[periodoDe(hora)]} size={11} />}
                    {fmtHora(hora)}
                  </div>
                  {weekIsos.map(iso => {
                    const items = placedThisWeek.filter(p => p.date === iso && horaDe(p.franja) === hora);
                    return (
                      <PlanCell key={iso + hora} id={`cell|${iso}|${hora}`} periodo={periodoDe(hora)} onClick={sel ? () => placeSelected(iso, hora) : undefined}>
                        {items.map(p => {
                          const tema = temas.find(t => t.id === p.temaId);
                          if (!tema) return null;
                          return (
                            <div key={p.id} className="row" style={{ gap: 4 }}>
                              <div className="plan-inplace" style={{ flex: 1, minWidth: 0 }}><PlanChip tema={tema} planId={p.id} /></div>
                              <span onClick={(e) => { e.stopPropagation(); removeFromPlan(p.id); }} style={{ cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto" }}><Icon name="x" size={12} /></span>
                            </div>
                          );
                        })}
                      </PlanCell>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </Card>

        <DragOverlay dropAnimation={{ duration: 160, easing: "ease" }}>
          {activeTema ? <div style={{ width: 210 }}><PlanChipVisual tema={activeTema} /></div> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
};

/* ============================================================
   DIARIO DE CLASES — un "cuaderno" por clase: Clase 1, 2, 3…
   con su fecha y el tema dado, y adentro texto libre.
   ============================================================ */
const claseFmt = (iso) => { if (!iso) return "sin fecha"; const [y, m, d] = iso.split("-"); return `${parseInt(d)}/${parseInt(m)}/${String(y).slice(2)}`; };
export { StudyPlanner };
