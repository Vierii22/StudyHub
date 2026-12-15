import React from 'react';

import { DndContext, DragOverlay, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, getAllTasks, todayLocal } from './store.jsx';
import { syncTaskToCalendar, formatDateToDue } from './syncEngine.js';
import { mutateTaskIn } from './weekplanner.jsx';
import { eventosDelDia } from './calendario.jsx';
import { columnas, aHora } from './inicioLogic.js';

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
const fmt = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const horaFila = (f) => { const h = horaDe(f); return h == null ? null : Math.floor(h); };
const PRIO_ORDEN = { alta: 0, media: 1, baja: 2 };
const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const horaDeEvento = (e) => {
  const m = /^(\d{1,2})/.exec(e.time || "");
  if (!m) return null;
  return Math.min(23, Math.max(7, parseInt(m[1], 10)));
};

/* tarea que se toca o se arrastra */
const Chip = ({ t, materia, elegida, enHora, onElegir, onSacar, hora, onMover }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `t|${t.id}`, data: { id: t.id } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes}
      className={`pd-chip prio-${t.prio || "media"}${elegida ? " elegida" : ""}${enHora ? " en-hora" : ""}${isDragging ? " arrastrando" : ""}`}
      onClick={(e) => { e.stopPropagation(); onElegir(); }}>
      <span className="pd-chip-punto" />
      {hora && <span className="mono" style={{ fontSize: 11, fontWeight: 800, flex: "0 0 auto" }}>{hora}</span>}
      <span className="pd-chip-t">{t.t}</span>
      {onMover && elegida && (
        <span style={{ display: "inline-flex", gap: 4, flex: "0 0 auto" }} onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" className="pd-chip-x" style={{ width: "auto", padding: "0 7px", fontWeight: 800 }} aria-label="15 minutos antes" onClick={(e) => { e.stopPropagation(); onMover(-0.25); }}>−15</button>
          <button type="button" className="pd-chip-x" style={{ width: "auto", padding: "0 7px", fontWeight: 800 }} aria-label="15 minutos después" onClick={(e) => { e.stopPropagation(); onMover(0.25); }}>+15</button>
        </span>
      )}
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

/* ---------- vista AGENDA: las horas como grilla y cada cosa en su lugar y su tamaño ---------- */
const PX_HORA = 60;

const HoraAgenda = ({ h, hayElegida, onTocar }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `h|${h}` });
  /* con una tarea elegida, el toque cae en el cuarto de hora que tocaste */
  const tocar = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const cuarto = Math.max(0, Math.min(3, Math.floor(((e.clientY - r.top) / r.height) * 4)));
    onTocar(h + cuarto * 0.25);
  };
  return (
    <div ref={setNodeRef} className={`pd-ag-hora${isOver ? " encima" : ""}${hayElegida ? " esperando" : ""}`} style={{ height: PX_HORA }}
      onClick={hayElegida ? tocar : undefined} role={hayElegida ? "button" : undefined} aria-label={hayElegida ? `Ubicar a las ${fmt(h)}` : undefined}>
      <span>{fmt(h)}</span>
    </div>
  );
};

const Agenda = ({ fijos, tareas, elegida, esHoy, onTocar, materia, onElegir, onSacar, onMover }) => {
  const items = [
    ...fijos.filter((f) => f.h != null).map((f) => {
      const s = aHora(f.time), fin = aHora(f.timeTo);
      return { id: f.id, s, e: fin != null && fin > s ? fin : s + 1, fijo: f };
    }),
    ...tareas.map((t) => ({ id: t.id, s: horaDe(t.franja), e: horaDe(t.franja) + (Number(t.dur) > 0 ? Number(t.dur) : 0.75), tarea: t })),
  ];
  const desde = Math.min(HORAS[0], ...items.map((i) => Math.floor(i.s)));
  const horas = HORAS[0] > desde ? [...Array.from({ length: HORAS[0] - desde }, (_, i) => desde + i), ...HORAS] : HORAS;
  const ahora = new Date().getHours() + new Date().getMinutes() / 60;
  return (
    <div className="pd-ag">
      {horas.map((h) => <HoraAgenda key={h} h={h} hayElegida={!!elegida} onTocar={onTocar} />)}
      <div className="pd-ag-capa">
        {columnas(items).map((it) => (
          <div key={it.id} className="pd-ag-bloque" style={{ top: (it.s - desde) * PX_HORA + 1, height: Math.max(38, (it.e - it.s) * PX_HORA - 3), left: `${(it.col / it.cols) * 100}%`, width: `calc(${100 / it.cols}% - 4px)` }}>
            {it.fijo ? (
              <div className={`pd-ag-fijo k-${it.fijo.kind || "evento"}`} style={{ borderLeftColor: it.fijo.color || "var(--org)" }}>
                <b>{it.fijo.title}</b><small>{it.fijo.time}{it.fijo.timeTo ? `–${it.fijo.timeTo}` : ""}</small>
              </div>
            ) : (
              <Chip t={it.tarea} materia={it.cols > 1 ? "" : materia(it.tarea.subject)} enHora hora={fmt(it.s)} elegida={elegida === it.id}
                onElegir={() => onElegir(it.id)} onSacar={() => onSacar(it.id)} onMover={(d) => onMover(it.id, d)} />
            )}
          </div>
        ))}
        {esHoy && ahora >= desde && ahora <= HORAS[HORAS.length - 1] + 1 && <span className="pd-ag-ahora" style={{ top: (ahora - desde) * PX_HORA }} />}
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
  const [horaSobre, setHoraSobre] = React.useState(null); /* hora exacta (con minutos) sobre la que se está arrastrando */
  const [vista, setVista] = React.useState(() => { try { return localStorage.getItem("sh_plan_vista") === "agenda" ? "agenda" : "lista"; } catch { return "lista"; } });
  const cambiarVista = (v) => { setVista(v); try { localStorage.setItem("sh_plan_vista", v); } catch {} };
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

  const ocupadas = new Set([...fijos.filter((f) => f.h != null).map((f) => f.h), ...conHora.map((t) => horaFila(t.franja))]);
  const arranca = [...ocupadas].sort((a, b) => a - b)[0];
  const cuantas = conHora.length + fijos.length;

  /* ── acciones (todas sobre la tarea real, donde viva) ── */
  const sincronizar = (id) => { const t = getAllTasks(data).find((x) => x.id === id); if (t) syncTaskToCalendar(t, data, set); };
  const ubicar = (id, h) => {
    set((s) => mutateTaskIn(s, id, { dueDate: iso, due: formatDateToDue(iso), franja: h }));
    sincronizar(id);
    setElegida(null);
  };
  const mover = (id, d) => {
    const t = getAllTasks(data).find((x) => x.id === id); const h = horaDe(t?.franja);
    if (h == null) return;
    const nuevo = Math.min(23.75, Math.max(7, h + d));
    set((s) => mutateTaskIn(s, id, { franja: nuevo })); sincronizar(id);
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

  /* la hora exacta sale de dónde cae el centro de lo arrastrado dentro de la fila: arriba = :00, abajo = :45 */
  const horaExacta = ({ active, over }) => {
    if (!over) return null;
    const h = parseInt(String(over.id).split("|")[1], 10);
    if (Number.isNaN(h)) return null;
    const a = active.rect.current.translated, o = over.rect;
    if (!a || !o || !o.height) return h;
    const centro = a.top + a.height / 2;
    const cuarto = Math.max(0, Math.min(3, Math.floor(((centro - o.top) / o.height) * 4)));
    return h + cuarto * 0.25;
  };
  const alSoltar = (ev) => {
    const h = horaExacta(ev);
    setArrastrada(null); setHoraSobre(null);
    if (h != null) ubicar(ev.active.data.current.id, h);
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

      <DndContext sensors={sensors} onDragStart={({ active }) => setArrastrada(active.data.current?.id || null)} onDragMove={(ev) => setHoraSobre(horaExacta(ev))} onDragEnd={alSoltar} onDragCancel={() => { setArrastrada(null); setHoraSobre(null); }}>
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
              {elegida ? "Ahora tocá la hora 👇 (después podés ajustarla de a 15 min)" : "Tocá una y después la hora, o arrastrala: soltala en la parte de arriba o de abajo de la fila para 8:00, 8:15, 8:30 o 8:45 (el cartel te muestra la hora). Con ella elegida, −15 / +15 también."}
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
          <div className="seg pd-vista" role="tablist" aria-label="Cómo verlo">
            <button type="button" role="tab" aria-selected={vista === "lista"} className={vista === "lista" ? "on" : ""} onClick={() => cambiarVista("lista")}>Lista</button>
            <button type="button" role="tab" aria-selected={vista === "agenda"} className={vista === "agenda" ? "on" : ""} onClick={() => cambiarVista("agenda")}>Agenda</button>
          </div>
          {vista === "agenda" && (
            <Agenda fijos={fijos} tareas={conHora} elegida={elegida} esHoy={dia === "hoy"} materia={materia}
              onTocar={(hh) => ubicar(elegida, hh)} onElegir={(id) => setElegida(elegida === id ? null : id)} onSacar={sacarHora} onMover={mover} />
          )}
          {vista === "lista" && HORAS.map((h) => {
            const tareas = conHora.filter((t) => horaFila(t.franja) === h);
            return (
              <Fila key={h} h={h} fijos={fijos.filter((f) => f.h === h)} tareas={tareas}
                hayElegida={!!elegida} esAhora={dia === "hoy" && h === horaActual} onTocar={(hh) => ubicar(elegida, hh)}>
                {tareas.map((t) => (
                  <Chip key={t.id} t={t} materia={materia(t.subject)} enHora hora={fmt(horaDe(t.franja))} onMover={(d) => mover(t.id, d)} elegida={elegida === t.id}
                    onElegir={() => setElegida(elegida === t.id ? null : t.id)} onSacar={() => sacarHora(t.id)} />
                ))}
              </Fila>
            );
          })}
        </section>

        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" }}>
          {tareaArrastrada ? (
            <div className={`pd-chip prio-${tareaArrastrada.prio || "media"} flotando`}>
              <span className="pd-chip-punto" />{horaSobre != null && <span className="mono" style={{ fontWeight: 800, fontSize: 12 }}>{fmt(horaSobre)}</span>}<span className="pd-chip-t">{tareaArrastrada.t}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
};

export { PlanDia };
