import React from 'react';

import { DndContext, DragOverlay, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, getAllTasks, todayLocal } from './store.jsx';
import { syncTaskToCalendar, formatDateToDue } from './syncEngine.js';
import { mutateTaskIn } from './weekplanner.jsx';
import { eventosDelDia } from './calendario.jsx';
import { aHora, huecosDelDia, duracionTxt } from './inicioLogic.js';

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

const HORAS = Array.from({ length: 24 }, (_, i) => i); /* el día entero: 00 a 23 */
const LEGACY_HORA = { m: 9, t: 15, n: 20 };
const horaDe = (f) => typeof f === "number" ? f : (f && LEGACY_HORA[f] != null ? LEGACY_HORA[f] : null);
const fmt = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const horaFila = (f) => { const h = horaDe(f); return h == null ? null : Math.floor(h); };
const PRIO_ORDEN = { alta: 0, media: 1, baja: 2 };
const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const horaDeEvento = (e) => {
  const m = /^(\d{1,2})/.exec(e.time || "");
  if (!m) return null;
  return Math.min(23, Math.max(0, parseInt(m[1], 10)));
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

/* un libre del día: se toca (con una tarea elegida) o se suelta encima */
const inicioHueco = (g) => Math.ceil(g.s * 4 - 1e-6) / 4;
const Hueco = ({ g, hayElegida, onTocar }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `g|${g.s}|${g.e}`, disabled: g.pasado });
  const activo = hayElegida && !g.pasado;
  const desde = inicioHueco(g);
  return (
    <div ref={setNodeRef}
      className={`pd-hueco${g.pasado ? " pasado" : ""}${activo ? " esperando" : ""}${isOver ? " encima" : ""}`}
      onClick={activo ? () => onTocar(desde) : undefined}
      role={activo ? "button" : undefined}
      aria-label={activo ? `Ubicar a las ${fmt(desde)}` : undefined}>
      <div className="pd-hueco-h"><b>{fmt(g.s)}</b><span>{fmt(g.e)}</span></div>
      <div className="pd-hueco-t"><b>Libre</b><small>{duracionTxt(g.e - g.s)}</small></div>
      {activo && <span className="pd-hueco-cta">Ubicar {fmt(desde)}</span>}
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
  const listaRef = React.useRef(null);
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
    const nuevo = Math.min(23.75, Math.max(0, h + d));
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

  /* la hora exacta sale de dónde cae el centro de lo arrastrado dentro del libre:
     arriba = el principio, abajo = el final (de a 15 min) */
  const horaExacta = ({ active, over }) => {
    if (!over) return null;
    const [tipo, a, b] = String(over.id).split("|");
    if (tipo !== "g") return null;
    const gs = Number(a), ge = Number(b);
    if (Number.isNaN(gs) || Number.isNaN(ge)) return null;
    const base = inicioHueco({ s: gs });
    const ult = Math.max(base, Math.floor((ge - 0.25) * 4) / 4);
    const r = active.rect.current.translated, o = over.rect;
    if (!r || !o || !o.height) return base;
    const frac = Math.max(0, Math.min(1, (r.top + r.height / 2 - o.top) / o.height));
    return Math.max(base, Math.min(ult, Math.floor((gs + frac * (ge - gs)) * 4) / 4));
  };
  const alSoltar = (ev) => {
    const h = horaExacta(ev);
    setArrastrada(null); setHoraSobre(null);
    if (h != null) ubicar(ev.active.data.current.id, h);
  };

  /* la lista: lo que tiene hora y, entre medio, TODOS los libres de 00 a 24 */
  const esHoy = dia === "hoy";
  const ahoraH = new Date().getHours() + new Date().getMinutes() / 60;
  const cosas = [
    ...fijos.filter((f) => f.h != null).map((f) => {
      const ini = aHora(f.time), fin = aHora(f.timeTo);
      return ini == null ? null : { id: "f" + f.id, s: ini, e: fin != null && fin > ini ? fin : ini + 1, fijo: f };
    }).filter(Boolean),
    ...conHora.map((t) => { const ini = horaDe(t.franja); return { id: "t" + t.id, s: ini, e: ini + (Number(t.dur) > 0 ? Number(t.dur) : 0.75), tarea: t }; }),
  ];
  const filas = [
    ...cosas.map((c) => ({ ...c, k: "c" })),
    ...huecosDelDia(cosas, esHoy ? ahoraH : null).map((g) => ({ ...g, id: `g${g.s}`, k: "g" })),
  ].sort((a, b) => a.s - b.s || (a.k === "g") - (b.k === "g"));
  /* hoy: la marca de "ahora" va antes de lo primero que no pasó; mañana se abre en las 7 */
  const ancla = esHoy ? filas.findIndex((f) => (f.k === "g" ? !f.pasado : f.e > ahoraH)) : filas.findIndex((f) => f.e > 7);
  const anclaEn = ancla < 0 ? filas.length : ancla;

  React.useEffect(() => {
    const caja = listaRef.current;
    const m = caja && caja.querySelector("[data-ancla]");
    if (!caja || !m || caja.scrollHeight <= caja.clientHeight) return;
    caja.scrollTop = Math.max(0, m.offsetTop - 6);
  }, [dia]);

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
            {elegida && <div className="pd-ayuda activa">Ahora tocá un libre 👇 (después la ajustás de a 15 min)</div>}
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

        <section className="pd-dia" ref={listaRef} aria-label={`Horas de ${dia === "hoy" ? "hoy" : "mañana"}`}>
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
          {filas.map((f, i) => (
            <React.Fragment key={f.id}>
              {i === anclaEn && (esHoy ? <div className="pd-ahora" data-ancla="1"><span>Ahora · {fmt(ahoraH)}</span></div> : <span data-ancla="1" />)}
              {f.k === "g"
                ? <Hueco g={f} hayElegida={!!elegida} onTocar={(hh) => ubicar(elegida, hh)} />
                : (
                  <div className="pd-fila">
                    <div className="pd-hora">{fmt(f.s)}</div>
                    <div className="pd-slot">
                      {f.fijo ? (
                        <div className={`pd-fijo k-${f.fijo.kind || "evento"}`}>
                          <span className="pd-fijo-barra" style={f.fijo.color ? { background: f.fijo.color } : undefined} />
                          <span className="pd-fijo-t">{f.fijo.title}</span>
                          <span className="pd-fijo-h">{f.fijo.time}{f.fijo.timeTo ? `–${f.fijo.timeTo}` : ""}</span>
                        </div>
                      ) : (
                        <Chip t={f.tarea} materia={materia(f.tarea.subject)} enHora hora={fmt(f.s)} onMover={(d) => mover(f.tarea.id, d)} elegida={elegida === f.tarea.id}
                          onElegir={() => setElegida(elegida === f.tarea.id ? null : f.tarea.id)} onSacar={() => sacarHora(f.tarea.id)} />
                      )}
                    </div>
                  </div>
                )}
            </React.Fragment>
          ))}
          {anclaEn === filas.length && esHoy && <div className="pd-ahora" data-ancla="1"><span>Ahora · {fmt(ahoraH)}</span></div>}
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
