import React from 'react';

import { DndContext, DragOverlay, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, getAllTasks, todayLocal } from './store.jsx';
import { syncTaskToCalendar, formatDateToDue } from './syncEngine.js';
import { mutateTaskIn } from './weekplanner.jsx';
import { eventosDelDia } from './calendario.jsx';

/* ============================================================
   PLANEAR MAÑANA (y "armar tu día")
   El ritual de antes de dormir: qué hago mañana y a qué hora.
   Rápido a propósito: escribís arriba, Enter, y la tarea queda
   elegida — el próximo toque en una hora ya la ubica. Se ven las
   clases, eventos y parciales fijos del día para planificar
   alrededor, y "Armar mi mañana" reparte en un toque lo que no
   tiene hora en los huecos libres.
   Es el mismo dato que "Organizar semana" (fecha + hora en la tarea
   real, donde viva) y se sincroniza con el Calendario.
   Llegan acá los avisos: noche → mañana, mañana → hoy.
   ============================================================ */

const HORAS = Array.from({ length: 17 }, (_, i) => i + 7); /* 7:00 a 23:00 */
const LEGACY_HORA = { m: 9, t: 15, n: 20 };
const horaDe = (f) => typeof f === "number" ? f : (f && LEGACY_HORA[f] != null ? LEGACY_HORA[f] : null);
const fmt = (h) => `${String(h).padStart(2, "0")}:00`;
const PRIO_ORDEN = { alta: 0, media: 1, baja: 2 };
const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const horaDeEvento = (e) => {
  const m = /^(\d{1,2})/.exec(e.time || "");
  if (!m) return null;
  return Math.min(23, Math.max(7, parseInt(m[1], 10)));
};

/* tarea que se toca o se arrastra */
const Chip = ({ t, materia, elegida, enHora, onElegir, onSacar }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `t|${t.id}`, data: { id: t.id } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes}
      className={`pd-chip prio-${t.prio || "media"}${elegida ? " elegida" : ""}${enHora ? " en-hora" : ""}${isDragging ? " arrastrando" : ""}`}
      onClick={(e) => { e.stopPropagation(); onElegir(); }}>
      <span className="pd-chip-punto" />
      <span className="pd-chip-t">{t.t}</span>
      {materia && <span className="pd-chip-m">{materia}</span>}
      {onSacar && (
        <button type="button" className="pd-chip-x" aria-label={`Sacarle la hora a ${t.t}`}
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onSacar(); }}>
          <Icon name="x" size={12} />
        </button>
      )}
    </div>
  );
};

/* una hora del día: se toca (con una tarea elegida) o se suelta encima */
const Fila = ({ h, fijos, tareas, hayElegida, esAhora, onTocar, children }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `h|${h}` });
  const vacia = !fijos.length && !tareas.length;
  return (
    <div ref={setNodeRef}
      className={`pd-fila${isOver ? " encima" : ""}${hayElegida ? " esperando" : ""}${vacia ? " vacia" : ""}${esAhora ? " ahora" : ""}${h < 13 ? " manana" : ""}`}
      onClick={hayElegida ? () => onTocar(h) : undefined}
      role={hayElegida ? "button" : undefined}
      aria-label={hayElegida ? `Ubicar a las ${fmt(h)}` : undefined}>
      <div className="pd-hora">{fmt(h)}</div>
      <div className="pd-slot">
        {fijos.map((f) => (
          <div key={f.id} className={`pd-fijo k-${f.kind || "evento"}`}>
            <span className="pd-fijo-barra" style={f.color ? { background: f.color } : undefined} />
            <span className="pd-fijo-t">{f.title}</span>
            <span className="pd-fijo-h">{f.time}{f.timeTo ? `–${f.timeTo}` : ""}</span>
          </div>
        ))}
        {children}
        {vacia && hayElegida && <span className="pd-aca">Ubicar acá</span>}
      </div>
    </div>
  );
};

const PlanDia = ({ diaInicial = "manana", onBack }) => {
  const [data, set] = useStore();
  const [dia, setDia] = React.useState(diaInicial === "hoy" ? "hoy" : "manana");
  const [elegida, setElegida] = React.useState(null);
  const [texto, setTexto] = React.useState("");
  const [arrastrada, setArrastrada] = React.useState(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const hoy = todayLocal();
  const fecha = new Date(); if (dia === "manana") fecha.setDate(fecha.getDate() + 1);
  const iso = isoDe(fecha);
  const nombreDia = fecha.toLocaleDateString("es-AR", { weekday: "long", day: "numeric" });
  const horaActual = new Date().getHours();

  const materia = (id) => (data.subjects || []).find((s) => s.id === id)?.name || "";
  const pendientes = getAllTasks(data).filter((t) => !t.done);
  const delDia = pendientes.filter((t) => t.dueDate === iso);
  const conHora = delDia.filter((t) => horaDe(t.franja) != null);
  const sinHora = delDia.filter((t) => horaDe(t.franja) == null)
    .sort((a, b) => (PRIO_ORDEN[a.prio] ?? 1) - (PRIO_ORDEN[b.prio] ?? 1));
  /* para traer: sin fecha, atrasadas y (si planeás mañana) lo que quedó de hoy */
  const paraTraer = pendientes.filter((t) => !t.dueDate || t.dueDate < iso)
    .sort((a, b) => (b.dueDate ? 1 : 0) - (a.dueDate ? 1 : 0) || (PRIO_ORDEN[a.prio] ?? 1) - (PRIO_ORDEN[b.prio] ?? 1));
  const fijos = eventosDelDia(iso, data).map((e) => ({ ...e, h: horaDeEvento(e) }));
  const fijosSinHora = fijos.filter((f) => f.h == null);

  const ocupadas = new Set([...fijos.filter((f) => f.h != null).map((f) => f.h), ...conHora.map((t) => horaDe(t.franja))]);
  const arranca = [...ocupadas].sort((a, b) => a - b)[0];
  const cuantas = conHora.length + fijos.length;

  /* ── acciones (todas sobre la tarea real, donde viva) ── */
  const sincronizar = (id) => { const t = getAllTasks(data).find((x) => x.id === id); if (t) syncTaskToCalendar(t, data, set); };
  const ubicar = (id, h) => {
    set((s) => mutateTaskIn(s, id, { dueDate: iso, due: formatDateToDue(iso), franja: h }));
    sincronizar(id);
    setElegida(null);
  };
  const sacarHora = (id) => { set((s) => mutateTaskIn(s, id, { franja: null })); sincronizar(id); };
  const traer = (id) => {
    set((s) => mutateTaskIn(s, id, { dueDate: iso, due: formatDateToDue(iso), franja: null }));
    sincronizar(id);
    setElegida(id); /* queda elegida: el próximo toque en una hora la ubica */
  };
  const agregar = (e) => {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    const id = uid();
    set((s) => { s.tasks = [...(s.tasks || []), { id, t, due: formatDateToDue(iso), dueDate: iso, desc: "", subject: null, prio: "media", status: "pendiente", done: false }]; });
    sincronizar(id);
    setTexto("");
    setElegida(id);
  };
  /* reparte lo que no tiene hora en los huecos libres, de la más urgente a la menos */
  const armar = () => {
    const desde = dia === "hoy" ? Math.max(8, horaActual + 1) : 9;
    const libres = HORAS.filter((h) => h >= desde && !ocupadas.has(h));
    const plan = sinHora.slice(0, libres.length).map((t, i) => [t.id, libres[i]]);
    if (!plan.length) { toast(libres.length ? "No hay tareas sin hora" : "No quedan horas libres"); return; }
    set((s) => { for (const [id, h] of plan) mutateTaskIn(s, id, { franja: h }); });
    plan.forEach(([id]) => sincronizar(id));
    setElegida(null);
    toast(`Listo: ubiqué ${plan.length === 1 ? "1 tarea" : plan.length + " tareas"}. Tocá la ✕ para sacar la que no.`);
  };

  const alSoltar = ({ active, over }) => {
    setArrastrada(null);
    if (!over) return;
    const h = parseInt(String(over.id).split("|")[1], 10);
    if (!Number.isNaN(h)) ubicar(active.data.current.id, h);
  };

  const tareaArrastrada = arrastrada ? delDia.find((t) => t.id === arrastrada) : null;
  const resumen = cuantas + sinHora.length === 0
    ? "Todavía no hay nada. Escribí lo primero que tenés que hacer."
    : [cuantas && `${cuantas === 1 ? "1 cosa" : cuantas + " cosas"} con hora`, sinHora.length && `${sinHora.length} sin hora`, arranca != null && `arrancás ${fmt(arranca)}`].filter(Boolean).join(" · ");

  return (
    <div className="page pd">
      <div className="pd-cab">
        <span className="pd-volver" onClick={onBack}><Icon name="arrowLeft" size={14} /> Hoy</span>
        <div className="pd-cab-fila">
          <div style={{ minWidth: 0 }}>
            <div className="pd-ceja">{dia === "hoy" ? "Armá tu día" : "Planeá mañana"}</div>
            <h1 className="pd-titulo">{dia === "hoy" ? "Hoy" : "Mañana"}, <em>{nombreDia}</em></h1>
            <div className="pd-resumen">{resumen}</div>
          </div>
          <div className="seg pd-seg" role="tablist" aria-label="Qué día">
            <button type="button" role="tab" aria-selected={dia === "hoy"} className={dia === "hoy" ? "on" : ""} onClick={() => { setDia("hoy"); setElegida(null); }}>Hoy</button>
            <button type="button" role="tab" aria-selected={dia === "manana"} className={dia === "manana" ? "on" : ""} onClick={() => { setDia("manana"); setElegida(null); }}>Mañana</button>
          </div>
        </div>
      </div>

      <form className="pd-agregar" onSubmit={agregar}>
        <Icon name="plus" size={17} />
        <input id="pd-nueva" value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder={dia === "hoy" ? "¿Qué más hacés hoy?" : "¿Qué hacés mañana?"}
          enterKeyHint="done" autoComplete="off" />
        <button type="submit" disabled={!texto.trim()}>Agregar</button>
      </form>

      <DndContext sensors={sensors} onDragStart={({ active }) => setArrastrada(active.data.current?.id || null)} onDragEnd={alSoltar} onDragCancel={() => setArrastrada(null)}>
        {sinHora.length > 0 && (
          <section className="pd-bandeja" aria-label="Sin hora">
            <div className="pd-bandeja-cab">
              <span className="pd-etiqueta">Sin hora · {sinHora.length}</span>
              <button type="button" className="pd-armar" onClick={armar}>
                <Icon name="sparkles" size={15} /> {dia === "hoy" ? "Armar mi día" : "Armar mi mañana"}
              </button>
            </div>
            <div className="pd-chips">
              {sinHora.map((t) => (
                <Chip key={t.id} t={t} materia={materia(t.subject)} elegida={elegida === t.id}
                  onElegir={() => setElegida(elegida === t.id ? null : t.id)} />
              ))}
            </div>
            <div className={`pd-ayuda${elegida ? " activa" : ""}`}>
              {elegida ? "Ahora tocá la hora 👇" : "Tocá una y después la hora (o arrastrala)."}
            </div>
          </section>
        )}

        {paraTraer.length > 0 && (
          <details className="pd-traer" open={delDia.length === 0}>
            <summary>
              <span>Traer de tus pendientes</span>
              <span className="pd-traer-n">{paraTraer.length}</span>
            </summary>
            <div className="pd-chips">
              {paraTraer.slice(0, 14).map((t) => (
                <button type="button" key={t.id} className="pd-sug" onClick={() => traer(t.id)}>
                  <Icon name="plus" size={13} />
                  <span className="pd-sug-t">{t.t}</span>
                  {t.dueDate && t.dueDate < hoy && <span className="pd-atrasada">atrasada</span>}
                  {t.dueDate === hoy && dia === "manana" && <span className="pd-dehoy">de hoy</span>}
                </button>
              ))}
            </div>
          </details>
        )}

        <section className="pd-dia" aria-label={`Horas de ${dia === "hoy" ? "hoy" : "mañana"}`}>
          {fijosSinHora.length > 0 && (
            <div className="pd-todo-el-dia">
              <span className="pd-etiqueta">Todo el día</span>
              {fijosSinHora.map((f) => (
                <span key={f.id} className={`pd-fijo mini k-${f.kind || "evento"}`}>
                  <span className="pd-fijo-barra" style={f.color ? { background: f.color } : undefined} />{f.title}
                </span>
              ))}
            </div>
          )}
          {HORAS.map((h) => {
            const tareas = conHora.filter((t) => horaDe(t.franja) === h);
            return (
              <Fila key={h} h={h} fijos={fijos.filter((f) => f.h === h)} tareas={tareas}
                hayElegida={!!elegida} esAhora={dia === "hoy" && h === horaActual} onTocar={(hh) => ubicar(elegida, hh)}>
                {tareas.map((t) => (
                  <Chip key={t.id} t={t} materia={materia(t.subject)} enHora elegida={elegida === t.id}
                    onElegir={() => setElegida(elegida === t.id ? null : t.id)} onSacar={() => sacarHora(t.id)} />
                ))}
              </Fila>
            );
          })}
        </section>

        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" }}>
          {tareaArrastrada ? (
            <div className={`pd-chip prio-${tareaArrastrada.prio || "media"} flotando`}>
              <span className="pd-chip-punto" /><span className="pd-chip-t">{tareaArrastrada.t}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
};

export { PlanDia };
