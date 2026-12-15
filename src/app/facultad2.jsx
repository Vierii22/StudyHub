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
const TemaDetail = ({ subject, tema, onBack, onUpdate }) => (
  <div className="page page-cozy">
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 12.5, color: "var(--tx-3)", fontWeight: 500, marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
        <span onClick={onBack} style={{ cursor: "pointer", color: "var(--org)", fontWeight: 600 }}>← {subject.name}</span>
        <span>·</span><span style={{ width: 8, height: 8, borderRadius: "50%", background: stateColor(tema) }} />
        {tema.repasos > 0 && <span className="rep" style={{ background: "#E4EEDB", color: "#3B6D11" }}><Icon name="refresh" size={11} /> {tema.repasos}</span>}
      </div>
      <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-.5px", color: "var(--ink)", margin: 0 }}>{tema.t}</h1>
    </div>

    <Card style={{ marginBottom: 14 }}>
      <CardTitle icon="pen">Mi explicación</CardTitle>
      <textarea
        value={tema.explicacion || ""}
        onChange={e => onUpdate({ explicacion: e.target.value })}
        placeholder="Explicalo con tus palabras — te va a servir para repasar después…"
        rows={6}
        style={{ width: "100%", background: "var(--field)", border: "1px solid var(--line)", borderRadius: 11, padding: "12px 14px", fontSize: 14, color: "var(--tx-2)", fontFamily: "var(--font-body)", lineHeight: 1.6, resize: "vertical" }} />
    </Card>

    <Card style={{ marginBottom: 14 }}>
      <CardTitle icon="link">Videos / links</CardTitle>
      {(tema.videos || []).length === 0 && <div style={{ fontSize: 13, color: "var(--tx-3)" }}>Sin videos ni links todavía.</div>}
      {(tema.videos || []).map((v, i) => (
        <div key={v.id || i} style={{ display: "flex", alignItems: "center", gap: 9, padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
          <Icon name="play" size={13} color="var(--org)" />
          <a href={v.url?.startsWith("http") ? v.url : "https://" + v.url} target="_blank" rel="noreferrer" style={{ flex: 1, fontSize: 13.5, color: "var(--tx-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{v.url}</a>
          <span onClick={() => onUpdate({ videos: (tema.videos || []).filter((_, j) => j !== i) })} style={{ cursor: "pointer", color: "var(--tx-3)" }}><Icon name="x" size={13} /></span>
        </div>
      ))}
      <AddInput placeholder="Pegar link y enter…" onAdd={url => onUpdate({ videos: [...(tema.videos || []), { id: uid(), url }] })} />
    </Card>

    <Card>
      <CardTitle icon="paperclip">Material</CardTitle>
      <SubjectFiles files={tema.files || []} onChange={v => onUpdate({ files: v })} accent={subject.color} />
    </Card>
  </div>
);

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
const ClasesCard = ({ clases, onChange }) => {
  const [open, setOpen] = React.useState(null); /* id de la clase abierta */
  const add = () => { const id = uid(); onChange([...clases, { id, date: todayLocal(), tema: "", texto: "" }]); setOpen(id); };
  const up  = (id, patch) => onChange(clases.map(c => c.id === id ? { ...c, ...patch } : c));
  const del = (id) => { onChange(clases.filter(c => c.id !== id)); if (open === id) setOpen(null); };
  return (
    <Card style={{ marginBottom: 14 }}>
      <CardTitle icon="book" right={<button className="btn-soft" onClick={add}><Icon name="plus" size={14} /> Nueva clase</button>}>Diario de clases</CardTitle>
      <div style={{ fontSize: 11.5, color: "var(--tx-3)", marginBottom: 10 }}>Registrá qué se dio en cada clase: la fecha y el tema, y adentro lo que quieras (como un cuaderno).</div>
      {clases.length === 0 && <div style={{ fontSize: 13, color: "var(--tx-3)" }}>Sin clases registradas todavía. Agregá la primera con "Nueva clase".</div>}
      {clases.map((c, i) => {
        const isOpen = open === c.id;
        return (
          <div key={c.id} className="clase-block">
            <div className="clase-head" onClick={() => setOpen(o => o === c.id ? null : c.id)}>
              <span className="clase-caret" style={{ transform: isOpen ? "none" : "rotate(-90deg)" }}><Icon name="chevron" size={15} /></span>
              <span className="clase-n">Clase {i + 1}</span>
              <span className="clase-meta">{c.tema ? c.tema : <span style={{ color: "var(--tx-3)", fontStyle: "italic" }}>sin tema todavía</span>}</span>
              <span className="clase-date">{claseFmt(c.date)}</span>
              <span className="clase-del" title="Eliminar clase" onClick={e => { e.stopPropagation(); del(c.id); }}><Icon name="trash" size={14} /></span>
            </div>
            {isOpen && (
              <div className="clase-body">
                <div className="grid" style={{ gridTemplateColumns: "160px 1fr", gap: 10, marginTop: 12, alignItems: "center" }}>
                  <DatePicker value={c.date || ""} onChange={v => up(c.id, { date: v })} allowClear={false} />
                  <input className="clase-tema-in" value={c.tema || ""} onChange={e => up(c.id, { tema: e.target.value })} placeholder="Tema de la clase…" />
                </div>
                <textarea value={c.texto || ""} onChange={e => up(c.id, { texto: e.target.value })} rows={6}
                  placeholder="Anotá lo que se dio en esta clase, ejemplos, dudas, lo que quieras…" />
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
};

/* ── editar un parcial/TP ya creado (antes no se podía tocar, solo borrar) ── */
const EditParcialModal = ({ item, onClose, onSave, onDelete }) => {
  const [t, setT] = React.useState(item.t || "");
  const [date, setDate] = React.useState(item.date || "");
  const [important, setImportant] = React.useState(!!item.important);

  const save = () => {
    if (!t.trim()) return toast("Poné un nombre");
    onSave({ t: t.trim(), date, important });
    onClose();
  };
  const del = () => { onDelete(); onClose(); };

  return (
    <Modal title="Editar parcial/TP" icon="calendar" onClose={onClose}
      footer={<><span className="link" style={{ color: "var(--org-deep)" }} onClick={del}>Eliminar</span><Btn variant="primary" onClick={save}>Guardar</Btn></>}>
      <div style={{ display: "grid", gap: 14 }}>
        <Field label="Título *"><input className="input" value={t} onChange={e => setT(e.target.value)} autoFocus /></Field>
        <Field label="Fecha" hint="opcional"><DatePicker value={date} onChange={setDate} placeholder="Sin fecha" /></Field>
        <div className="row" style={{ gap: 10, padding: "10px 14px", borderRadius: 10, background: important ? "var(--field)" : "var(--field)", cursor: "pointer", transition: "background .15s" }} onClick={() => setImportant(v => !v)}>
          <div className={`cbox${important ? " on" : ""}`} style={{ flexShrink: 0 }}>{important && <Icon name="check" size={13} color="#fff" />}</div>
          <div style={{ fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}><Icon name="star" size={13} color="var(--org)" /> Destacar en el calendario</div>
        </div>
      </div>
    </Modal>
  );
};

const SubjectView = ({ subjectId, onBack, autoOpenPlanner, onPlannerConsumed, onVerNotas }) => {
  const [data, set] = useStore();
  const s = data.subjects.find(x => x.id === subjectId);
  const [editModal, setEditModal] = React.useState(false);
  const [folder, setFolder] = React.useState("material");
  const [openTemaId, setOpenTemaId] = React.useState(null);
  const [plannerOpen, setPlannerOpen] = React.useState(false);
  const [estudiando, setEstudiando] = React.useState(false);
  const cerrarEstudio = React.useCallback(() => setEstudiando(false), []);
  /* alta de parcial/TP con fecha + destacado */
  const [pTitle, setPTitle] = React.useState("");
  const [pDate, setPDate] = React.useState("");
  const [pImportant, setPImportant] = React.useState(false);
  const [editFechaIdx, setEditFechaIdx] = React.useState(null); /* qué parcial/TP se está editando */
  const [openSub, setOpenSub] = React.useState({}); /* subtemas abiertos — declarado ACÁ, antes del "if (!s) return null" de abajo: un hook después de un return condicional rompe las reglas de React (orden de hooks distinto entre renders) */
  React.useEffect(() => {
    if (autoOpenPlanner) { setPlannerOpen(true); onPlannerConsumed && onPlannerConsumed(); }
  }, [autoOpenPlanner]);

  /* normaliza el temario a unidades: si hay temas sueltos (p.ej. cargados en el
     modal de materia) los mete en una "Unidad 1", sin esperar a recargar */
  React.useEffect(() => {
    const sub = data.subjects.find(x => x.id === subjectId);
    if (!sub) return;
    const L = sub.lists || {};
    const ts = Array.isArray(L.temas) ? L.temas : [];
    const us = Array.isArray(L.unidades) ? L.unidades : [];
    const validIds = new Set(us.map(u => u.id));
    if (!ts.some(t => !validIds.has(t.unidadId))) return; /* sin huérfanos → nada que hacer */
    set(st => {
      const sb = st.subjects.find(x => x.id === subjectId);
      const LL = sb.lists || (sb.lists = {});
      let uu = Array.isArray(LL.unidades) ? LL.unidades : [];
      if (uu.length === 0) uu = [{ id: uid(), name: "Unidad 1", collapsed: false }];
      const valid = new Set(uu.map(u => u.id));
      LL.unidades = uu;
      LL.temas = (LL.temas || []).map(t => valid.has(t.unidadId) ? t : { ...t, unidadId: uu[0].id });
    });
  }, [subjectId, data.subjects]);

  if (!s) return null;

  const lists = s.lists || {};
  const temas = lists.temas || [];
  const tareas = lists.tareas || [];
  const notas = lists.notas || [];
  const clases = lists.clases || [];
  const fechas = lists.fechas || [];
  const tps = lists.tps || [];
  const files = s.files || [];
  const idx = data.subjects.indexOf(s);
  const num = String(idx + 1).padStart(2, "0");

  const unidades = lists.unidades || [];
  const setList = (k, v) => set(st => { const sub = st.subjects.find(x => x.id === subjectId); sub.lists = { ...(sub.lists || {}), [k]: v }; });
  const setFiles = (v) => set(st => { st.subjects.find(x => x.id === subjectId).files = v; });
  const upTemaById = (id, patch) => setList("temas", temas.map(t => t.id === id ? { ...t, ...patch } : t));
  const setStudyPlan = (v) => set(st => { st.subjects.find(x => x.id === subjectId).studyPlan = v; });

  /* ── unidades del temario ── */
  const addUnidad = () => setList("unidades", [...unidades, { id: uid(), name: `Unidad ${unidades.length + 1}`, collapsed: false }]);
  const upUnidad  = (id, patch) => setList("unidades", unidades.map(u => u.id === id ? { ...u, ...patch } : u));
  const delUnidad = (id) => set(st => {
    const sub = st.subjects.find(x => x.id === subjectId);
    sub.lists = { ...(sub.lists || {}),
      unidades: (sub.lists?.unidades || []).filter(u => u.id !== id),
      temas: (sub.lists?.temas || []).filter(t => t.unidadId !== id),
    };
  });
  const addTema = (unidadId, t) => setList("temas", [...temas, { id: uid(), t, unidadId, resumido: false, estudiado: false, repasos: 0, subtemas: [] }]);
  const delTema = (id) => setList("temas", temas.filter(t => t.id !== id));

  /* ── subtemas dentro de cada tema ── */
  const addSubtema = (temaId, t) => { const tm = temas.find(x => x.id === temaId); upTemaById(temaId, { subtemas: [...(tm?.subtemas || []), { id: uid(), t, done: false }] }); setOpenSub(o => ({ ...o, [temaId]: true })); };
  const upSubtema  = (temaId, subId, patch) => { const tm = temas.find(x => x.id === temaId); upTemaById(temaId, { subtemas: (tm?.subtemas || []).map(s => s.id === subId ? { ...s, ...patch } : s) }); };
  const delSubtema = (temaId, subId) => { const tm = temas.find(x => x.id === temaId); upTemaById(temaId, { subtemas: (tm?.subtemas || []).filter(s => s.id !== subId) }); };
  /* marca/desmarca resumido|estudiado en TODA la unidad (propaga a sus temas) */
  const toggleUnidadState = (unidadId, key) => {
    const unitTemas = temas.filter(t => t.unidadId === unidadId);
    const allOn = unitTemas.length > 0 && unitTemas.every(t => t[key]);
    setList("temas", temas.map(t => t.unidadId === unidadId ? { ...t, [key]: !allOn } : t));
  };

  /* ── parciales/TPs: alta con fecha → crea evento en el calendario ── */
  const fmtFechaShort = (iso) => { if (!iso) return ""; const [, m, d] = iso.split("-"); return `${parseInt(d)}/${parseInt(m)}`; };
  const addParcial = () => {
    const t = pTitle.trim();
    if (!t) return toast("Poné un nombre");
    set(st => {
      const sub = st.subjects.find(x => x.id === subjectId);
      let eventId = null;
      if (pDate) {
        eventId = uid();
        if (!st.events) st.events = [];
        st.events.push({ id: eventId, title: t, date: pDate, day: parseInt(pDate.slice(8, 10)), kind: "parcial", important: pImportant, subjectId, color: sub?.color || "#D9551F" });
      }
      sub.lists = { ...(sub.lists || {}), fechas: [...(sub.lists?.fechas || []), { id: uid(), t, date: pDate || "", important: pImportant, eventId }] };
    });
    toast(pDate ? "Agregado y sincronizado al calendario ✓" : "Agregado");
    setPTitle(""); setPDate(""); setPImportant(false);
  };
  const delFecha = (i) => set(st => {
    const sub = st.subjects.find(x => x.id === subjectId);
    const list = sub.lists?.fechas || [];
    const item = list[i];
    if (item?.eventId) st.events = (st.events || []).filter(e => e.id !== item.eventId);
    sub.lists = { ...(sub.lists || {}), fechas: list.filter((_, j) => j !== i) };
  });
  /* editar un parcial/TP ya creado — mantiene sincronizado el evento vinculado
     del calendario (lo actualiza, lo crea si antes no tenía fecha, o lo borra
     si le sacaron la fecha) */
  const editFecha = (i, patch) => set(st => {
    const sub = st.subjects.find(x => x.id === subjectId);
    const list = sub.lists?.fechas || [];
    const item = list[i];
    if (!item) return;
    const next = { ...item, ...patch };
    if (!st.events) st.events = [];
    if (next.date) {
      const ev = next.eventId ? st.events.find(e => e.id === next.eventId) : null;
      if (ev) { ev.title = next.t; ev.date = next.date; ev.day = parseInt(next.date.slice(8, 10)); ev.important = next.important; }
      else {
        const eventId = uid();
        st.events.push({ id: eventId, title: next.t, date: next.date, day: parseInt(next.date.slice(8, 10)), kind: "parcial", important: next.important, subjectId, color: sub?.color || "#D9551F" });
        next.eventId = eventId;
      }
    } else if (next.eventId) {
      st.events = st.events.filter(e => e.id !== next.eventId);
      next.eventId = null;
    }
    sub.lists = { ...(sub.lists || {}), fechas: list.map((x, j) => j === i ? next : x) };
  });
  const toggleFechaImportant = (i) => set(st => {
    const sub = st.subjects.find(x => x.id === subjectId);
    const list = [...(sub.lists?.fechas || [])];
    const item = list[i];
    if (!item) return;
    list[i] = { ...item, important: !item.important };
    if (item.eventId) { const ev = (st.events || []).find(e => e.id === item.eventId); if (ev) ev.important = !item.important; }
    sub.lists = { ...(sub.lists || {}), fechas: list };
  });

  const link = s.link && (s.link.startsWith("http") ? s.link : "https://" + s.link);
  const folderFiles = files.filter(f => (f.folder || "material") === folder);
  const onFolderChange = (v) => setFiles([
    ...files.filter(f => (f.folder || "material") !== folder),
    ...v.map(f => ({ ...f, folder: f.folder || folder })),
  ]);

  if (plannerOpen) return <StudyPlanner subject={s} onBack={() => setPlannerOpen(false)} onChangePlan={setStudyPlan} />;

  const openTema = openTemaId && temas.find(t => t.id === openTemaId);
  if (openTema) {
    return (
      <TemaDetail
        subject={s}
        tema={openTema}
        onBack={() => setOpenTemaId(null)}
        onUpdate={patch => setList("temas", temas.map(t => t.id === openTemaId ? { ...t, ...patch } : t))}
      />
    );
  }

  return (
    <div className="page page-cozy">
      {/* ── header ── */}
      <div className="subj-head" style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 22 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <button className="btn-back" onClick={onBack} title="Volver a Mis materias"><Icon name="arrowLeft" size={15} /> Mis materias</button>
            <div style={{ fontSize: 12.5, color: "var(--tx-3)", fontWeight: 500, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--org)" }}>{num}</span>
              <span>cursando</span>
              {s.next && <><span>·</span><span>{s.next}</span></>}
            </div>
          </div>
          <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-1px", color: "var(--ink)", margin: 0, lineHeight: 1 }}>{s.name}</h1>
        </div>
        <div className="subj-head-actions" style={{ display: "flex", gap: 9, flex: "0 0 auto" }}>
          {link && <a href={link} target="_blank" rel="noreferrer" className="btnB-aula"><Icon name="link" size={15} /> Aula virtual</a>}
          <button className="btn-soft" onClick={() => setEditModal(true)}><Icon name="edit" size={14} /> Editar</button>
        </div>
      </div>

      {/* ── ¿llegás a promocionar? (diseño FacuDeck: lo primero al abrir una materia) ── */}
      <CondicionMateria subject={s} onVerNotas={onVerNotas} />

      {/* estudiar / modo parcial */}
      <EstudioEntrada subjectId={s.id} onAbrir={() => setEstudiando(true)} />
      {estudiando && <Estudio subjectId={s.id} onCerrar={cerrarEstudio} onPlanificar={() => { setEstudiando(false); setPlannerOpen(true); }} />}

      {/* ── qué hacer + parciales y TPs ── */}
      <div className="subj-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
        <Card>
          <CardTitle icon="check">Qué tengo que hacer</CardTitle>
          {tareas.length === 0 && <div style={{ fontSize: 13, color: "var(--tx-3)" }}>Nada pendiente todavía.</div>}
          {tareas.map((it, i) => (
            <div key={it.id || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
              <span onClick={() => setList("tareas", tareas.map((x, j) => j === i ? { ...x, done: !x.done, completedAt: !x.done ? todayLocal() : null } : x))} style={{ width: 18, height: 18, borderRadius: 6, border: "2px solid " + (it.done ? "#639922" : "#c3b7a3"), background: it.done ? "#639922" : "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 auto" }}>{it.done && <Icon name="check" size={11} color="#fff" />}</span>
              <span style={{ flex: 1, fontSize: 14, textDecoration: it.done ? "line-through" : "none", color: it.done ? "var(--tx-3)" : "var(--tx-1)" }}>{it.t}</span>
              {it.due && it.due !== "—" && (
                <span className="mono" title="Se ubicó desde Organizar semana" style={{ fontSize: 10.5, fontWeight: 700, color: it.due === "Hoy" ? "var(--org-deep)" : "var(--tx-3)", flex: "0 0 auto" }}>{it.due === "Hoy" ? "HOY" : it.due}</span>
              )}
              <span onClick={() => setList("tareas", tareas.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: "var(--tx-3)" }}><Icon name="x" size={13} /></span>
            </div>
          ))}
          <AddInput placeholder="Agregar tarea…" onAdd={t => setList("tareas", [...tareas, { id: uid(), t, done: false }])} />
        </Card>

        <Card>
          <CardTitle icon="calendar">Parciales y TPs</CardTitle>
          <div style={{ fontSize: 11.5, color: "var(--tx-3)", marginBottom: 8 }}>Poné una fecha y se agrega solo al <span style={{ color: "var(--org-deep)" }}>Calendario</span>. La estrella lo destaca ahí.</div>
          {(fechas.length + tps.length) === 0 && <div style={{ fontSize: 13, color: "var(--tx-3)" }}>Sin fechas cargadas.</div>}
          {fechas.map((it, i) => (
            <div key={it.id || "f" + i} className="parcial-row" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 0", fontSize: 13.5, borderBottom: "1px solid var(--line)" }}>
              <span style={{ flex: 1, minWidth: 0, cursor: "pointer" }} title="Tocar para editar" onClick={() => setEditFechaIdx(i)}>{it.t}</span>
              {it.date && <span className="mono" style={{ fontSize: 10.5, color: it.important ? "var(--org-deep)" : "var(--tx-3)", flex: "0 0 auto", cursor: "pointer" }} onClick={() => setEditFechaIdx(i)}>{fmtFechaShort(it.date)}</span>}
              {it.date && <span onClick={() => toggleFechaImportant(i)} title={it.important ? "Quitar destacado" : "Destacar en el calendario"} style={{ cursor: "pointer", display: "flex", flex: "0 0 auto" }}><Icon name="star" size={14} color={it.important ? "var(--org)" : "var(--tx-3)"} /></span>}
              <span onClick={() => setEditFechaIdx(i)} title="Editar" style={{ cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto", display: "flex" }}><Icon name="edit" size={13} /></span>
              <span onClick={() => delFecha(i)} style={{ cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto" }}><Icon name="x" size={13} /></span>
            </div>
          ))}
          {tps.map((it, i) => (
            <div key={"t" + i} className="parcial-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", fontSize: 13.5, color: "var(--tx-2)", borderBottom: "1px solid var(--line)" }}><span>TP · {it.t}</span><span onClick={() => setList("tps", tps.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: "var(--tx-3)" }}><Icon name="x" size={12} /></span></div>
          ))}
          <div className="parcial-add">
            <input className="p-title" value={pTitle} placeholder="Parcial, TP o fecha…" onChange={e => setPTitle(e.target.value)} onKeyDown={e => e.key === "Enter" && addParcial()} />
            <input className="p-date" type="date" value={pDate} onChange={e => setPDate(e.target.value)} title="Fecha (opcional)" />
            <div className={`p-star${pImportant ? " on" : ""}`} onClick={() => setPImportant(v => !v)} title="Destacar en el calendario"><Icon name="star" size={16} color={pImportant ? "#fff" : "var(--org)"} /></div>
            <button className="p-add" onClick={addParcial} title="Agregar"><Icon name="plus" size={16} /></button>
          </div>
        </Card>
      </div>

      {/* ── fila 2: temario dividido en unidades ── */}
      <Card style={{ marginBottom: 14 }}>
        <CardTitle icon="target" right={<button className="btn-soft" onClick={() => setPlannerOpen(true)}><Icon name="calendar" size={14} /> Planificar la semana</button>}>Temario del parcial</CardTitle>
        <div style={{ fontSize: 11.5, color: "var(--tx-3)", marginBottom: 10 }}>Dividí cada unidad en temas. Marcá <span style={{ color: "var(--org-deep)" }}>resumido / estudiado</span> por tema o de toda la unidad. Entrá a un tema para su detalle.</div>

        {unidades.length === 0 && <div style={{ fontSize: 13, color: "var(--tx-3)", padding: "2px 0 12px" }}>Todavía no hay unidades. Creá la primera abajo y cargale sus temas.</div>}

        {unidades.map((u, ui) => {
          const unitTemas = temas.filter(t => t.unidadId === u.id);
          const estudiados = unitTemas.filter(t => t.estudiado).length;
          const allResumido = unitTemas.length > 0 && unitTemas.every(t => t.resumido);
          const allEstudiado = unitTemas.length > 0 && unitTemas.every(t => t.estudiado);
          return (
            <div key={u.id} className="unidad-block" style={{ borderLeft: `3px solid ${allEstudiado ? "var(--ink)" : unitTemas.length ? "var(--org)" : "#cbbfa8"}`, paddingLeft: 14, marginBottom: 16, animationDelay: `${ui * 55}ms` }}>
              {/* encabezado de la unidad */}
              <div className="row uni-head" style={{ gap: 8, marginBottom: 8, alignItems: "center" }}>
                <span className="uni-caret" onClick={() => upUnidad(u.id, { collapsed: !u.collapsed })} style={{ cursor: "pointer", color: "var(--tx-3)", display: "flex", flex: "0 0 auto", transform: u.collapsed ? "rotate(-90deg)" : "none", transition: "transform .2s ease" }} title={u.collapsed ? "Desplegar" : "Plegar"}><Icon name="chevron" size={16} /></span>
                <span className="mono" style={{ fontSize: 10.5, fontWeight: 800, color: "var(--ink)", letterSpacing: ".05em", flex: "0 0 auto" }}>U{ui + 1}</span>
                <input value={u.name || ""} onChange={e => upUnidad(u.id, { name: e.target.value })} placeholder={`Unidad ${ui + 1}`}
                  style={{ flex: 1, minWidth: 0, background: "transparent", border: "none", outline: "none", fontSize: 14.5, fontWeight: 700, color: "var(--ink)", fontFamily: "var(--font-body)", padding: "2px 0" }} />
                <span className="mono" style={{ fontSize: 10.5, color: "var(--tx-3)", flex: "0 0 auto" }}>{unitTemas.length ? `${estudiados}/${unitTemas.length} estudiados` : "vacía"}</span>
                {unitTemas.length > 0 && <>
                  <span className="ms" style={allResumido ? { background: "var(--org-bg)", color: "var(--org-deep)", borderColor: "var(--org-bg)" } : undefined} onClick={() => toggleUnidadState(u.id, "resumido")} title="Marcar toda la unidad">resumido</span>
                  <span className="ms" style={allEstudiado ? { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" } : undefined} onClick={() => toggleUnidadState(u.id, "estudiado")} title="Marcar toda la unidad">estudiado</span>
                </>}
                <span onClick={() => delUnidad(u.id)} title="Eliminar unidad" style={{ cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto" }}><Icon name="trash" size={14} /></span>
              </div>

              {/* cuerpo colapsable */}
              <div className={`unidad-body${u.collapsed ? " collapsed" : ""}`}>
                <div>
                  {unitTemas.map((it, ti) => {
                    const subs = it.subtemas || [];
                    const subOpen = !!openSub[it.id];
                    const subDone = subs.filter(x => x.done).length;
                    return (
                      <div key={it.id} className="tema-wrap" style={{ animationDelay: `${ti * 40}ms` }}>
                        <div className="tema-row" style={{ display: "flex", alignItems: "center", gap: 9, padding: "9px 0", borderBottom: subOpen ? "none" : "1px solid var(--line)" }}>
                          <span className="tema-caret" onClick={() => setOpenSub(o => ({ ...o, [it.id]: !o[it.id] }))} title="Subtemas" style={{ cursor: "pointer", color: subs.length ? "var(--org)" : "var(--tx-3)", display: "flex", flex: "0 0 auto", transform: subOpen ? "none" : "rotate(-90deg)", transition: "transform .2s ease" }}><Icon name="chevron" size={14} /></span>
                          <span onClick={() => setPlannerOpen(true)} title="Planificar" style={{ cursor: "grab", color: "var(--tx-3)", display: "flex", flex: "0 0 auto" }}><Icon name="dots" size={13} /></span>
                          <span style={{ width: 9, height: 9, borderRadius: "50%", background: stateColor(it), flex: "0 0 auto" }} />
                          <span onClick={() => setOpenTemaId(it.id)} style={{ flex: 1, fontSize: 14.5, fontWeight: 500, color: "var(--ink)", cursor: "pointer" }}>{it.t}</span>
                          {subs.length > 0 && <span className="subt-count" onClick={() => setOpenSub(o => ({ ...o, [it.id]: !o[it.id] }))}>{subDone}/{subs.length}</span>}
                          <span className="ms" style={it.resumido ? { background: "var(--org-bg)", color: "var(--org-deep)", borderColor: "var(--org-bg)" } : undefined} onClick={() => upTemaById(it.id, { resumido: !it.resumido })}>resumido</span>
                          <span className="ms" style={it.estudiado ? { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" } : undefined} onClick={() => upTemaById(it.id, { estudiado: !it.estudiado })}>estudiado</span>
                          <span className="rep" style={(it.repasos > 0) ? { background: "#E4EEDB", color: "#3B6D11" } : undefined}>
                            <b onClick={() => upTemaById(it.id, { repasos: Math.max(0, (it.repasos || 0) - 1) })}>−</b>
                            <Icon name="refresh" size={12} /> {it.repasos || 0}
                            <b onClick={() => upTemaById(it.id, { repasos: (it.repasos || 0) + 1, estudiado: true })}>+</b>
                          </span>
                          <span onClick={() => delTema(it.id)} style={{ cursor: "pointer", color: "var(--tx-3)" }}><Icon name="x" size={14} /></span>
                        </div>
                        {subOpen && (
                          <div className="subt-panel">
                            {subs.map(st => (
                              <div key={st.id} className="subt-row">
                                <span className="subt-check" onClick={() => upSubtema(it.id, st.id, { done: !st.done })} style={{ borderColor: st.done ? "#639922" : "#c3b7a3", background: st.done ? "#639922" : "transparent" }}>{st.done && <Icon name="check" size={10} color="#fff" />}</span>
                                <input className="subt-name" value={st.t} onChange={e => upSubtema(it.id, st.id, { t: e.target.value })} style={{ textDecoration: st.done ? "line-through" : "none", color: st.done ? "var(--tx-3)" : "var(--tx-2)" }} />
                                <span className="subt-del" onClick={() => delSubtema(it.id, st.id)}><Icon name="x" size={12} /></span>
                              </div>
                            ))}
                            <AddInput placeholder="Agregar subtema…" onAdd={t => addSubtema(it.id, t)} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <AddInput placeholder="Agregar tema a esta unidad…" onAdd={t => addTema(u.id, t)} />
                </div>
              </div>
            </div>
          );
        })}

        <div onClick={addUnidad} className="add-unidad" style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: "var(--ink)", fontWeight: 700, fontSize: 13, borderTop: "1px dashed #d8cdb6", paddingTop: 14, marginTop: 2 }}>
          <span style={{ color: "var(--org)", display: "flex" }}><Icon name="plus" size={16} /></span> Agregar unidad
        </div>
      </Card>

      {/* ── horario de cursada ── */}
      <Card style={{ marginBottom: 14 }}>
        <CardTitle icon="clock" right={<button className="btn-soft" onClick={() => setEditModal(true)}><Icon name="edit" size={14} /> {(s.schedule || []).length ? "Editar" : "Cargar"}</button>}>Horario</CardTitle>
        {(s.schedule || []).length === 0
          ? <div style={{ fontSize: 13, color: "var(--tx-3)" }}>Todavía no cargaste los días y horarios de cursada. Cargalos y las clases aparecen solas en tu Calendario.</div>
          : (s.schedule || []).map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderBottom: i === s.schedule.length - 1 ? "none" : "1px solid var(--line)", fontSize: 14 }}>
              <span style={{ width: 44, fontWeight: 800, textTransform: "capitalize" }}>{r.day}</span>
              <span className="mono" style={{ color: "var(--tx-2)" }}>{r.from ? `${r.from}${r.to ? " – " + r.to : ""}` : "sin horario"}</span>
              {r.aula && <span className="small" style={{ marginLeft: "auto", color: "var(--tx-3)" }}>{r.aula}</span>}
            </div>
          ))}
      </Card>

      {/* ── anotaciones ── */}
      <div style={{ marginBottom: 14 }}>
        <Card>
          <CardTitle icon="pen">Anotaciones</CardTitle>
          {notas.length === 0 && <div style={{ fontSize: 13, color: "var(--tx-3)" }}>Sin anotaciones.</div>}
          {notas.map((it, i) => (
            <div key={it.id || i} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "6px 0", fontSize: 13.5, color: "var(--tx-2)", lineHeight: 1.5 }}>
              <span style={{ color: "var(--org)", fontWeight: 700 }}>·</span>
              <span style={{ flex: 1 }}>{it.t}</span>
              <span onClick={() => setList("notas", notas.filter((_, j) => j !== i))} style={{ cursor: "pointer", color: "var(--tx-3)" }}><Icon name="x" size={13} /></span>
            </div>
          ))}
          <AddInput placeholder="Agregar anotación…" onAdd={t => setList("notas", [...notas, { id: uid(), t }])} />
        </Card>
      </div>

      {/* ── diario de clases (Clase 1, 2, 3… con fecha y tema) ── */}
      <ClasesCard clases={clases} onChange={v => setList("clases", v)} />

      {/* ── archivos ── */}
        <Card>
          <CardTitle icon="paperclip">Archivos</CardTitle>
          <div style={{ display: "flex", gap: 9, marginBottom: 12 }}>
            {FOLDERS.map(fd => {
              const count = files.filter(f => (f.folder || "material") === fd.k).length;
              const on = folder === fd.k;
              return (
                <div key={fd.k} onClick={() => setFolder(fd.k)} style={{ flex: 1, background: on ? "var(--field)" : "var(--card)", border: "1px solid " + (on ? "var(--org)" : "var(--line)"), borderRadius: 11, padding: "10px 8px", textAlign: "center", cursor: "pointer", boxShadow: on ? "none" : "0 1.5px 0 var(--step)" }}>
                  <span style={{ color: "var(--ink)", display: "flex", justifyContent: "center" }}><Icon name={fd.icon} size={18} /></span>
                  <div style={{ fontWeight: 600, fontSize: 12.5, color: "var(--ink)", marginTop: 5 }}>{fd.label}</div>
                  <div style={{ fontSize: 11, color: "var(--tx-3)" }}>{count}</div>
                </div>
              );
            })}
          </div>
          <SubjectFiles files={folderFiles} onChange={onFolderChange} accent={s.color} />
        </Card>

      {editModal && <SubjectModal subject={s} onClose={() => setEditModal(false)} />}
      {editFechaIdx != null && fechas[editFechaIdx] && (
        <EditParcialModal
          item={fechas[editFechaIdx]}
          onClose={() => setEditFechaIdx(null)}
          onSave={patch => editFecha(editFechaIdx, patch)}
          onDelete={() => delFecha(editFechaIdx)}
        />
      )}
    </div>
  );
};

export { SubjectView, Card, CardTitle, PlanCell, HORAS, horaDe, fmtHora, periodoDe, PERIODO_ICON, DIAS_PLAN, startOfWeekPlan, isoOfPlan };
