import React from 'react';
import '../tareas.css';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, getAllTasks, todayLocal, isSubjectDone } from './store.jsx';
import { syncTaskToCalendar, formatDateToDue } from './syncEngine.js';
import { aHora } from './inicioLogic.js';

/* ============================================================
   TAREAS — igual al boceto:
   · celu: diseno/Pantalla Tareas Hub.dc.html (filtros, materias, agrupar,
     tarjetas que se deslizan: → completar, ← borrar; hoja para crear/editar).
   · PC: diseno/PC Tareas.dc.html (tablero por columnas con arrastrar entre
     columnas, o lista; buscador; ventana para crear/editar).
   Una tarea tiene un DÍA (cuándo la hacés: dueDate; la hora la pone
   Planificar) y, aparte, una ENTREGA opcional (entrega + entregaHora).
   ============================================================ */

const DAY = 86400000;
const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (n) => isoDe(new Date(Date.now() + n * DAY));
const bucket = (t) => !t.dueDate ? "sin" : t.dueDate <= plus(0) ? "hoy" : t.dueDate === plus(1) ? "man" : "luego";
const prioDe = (t) => (t.prio === "alta" || t.prio === "media" ? t.prio : null);
const hhmm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const diaCorto = (iso) => new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric" }).replace(".", "");

/* la entrega: "Entrega en 2 días", "Venció ayer", … */
const entregaDe = (f, h) => {
  if (!f) return null;
  const now = new Date(), d = new Date(`${f}T${h || "23:59"}`);
  const days = Math.round((new Date(f + "T00:00") - new Date(isoDe(now) + "T00:00")) / DAY), hrs = (d - now) / 3600000;
  if (hrs < 0) return { l: days === 0 ? "Venció hoy" : days === -1 ? "Venció ayer" : `Venció hace ${-days} días`, k: "vencida" };
  if (days === 0) return { l: hrs < 8 ? `Entrega en ${Math.max(1, Math.round(hrs))} h` : `Entrega hoy ${h || ""}`.trim(), k: "hoy" };
  if (days === 1) return { l: "Entrega mañana", k: "pronto" };
  if (days <= 3) return { l: `Entrega en ${days} días`, k: "pronto" };
  return { l: "Entrega " + new Date(f + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").replace(",", ""), k: "lejos" };
};

/* ── cambios sobre la tarea real, viva donde viva (lista general o adentro de una materia) ── */
const buscar = (s, id) => {
  const g = (s.tasks || []).find((x) => x.id === id);
  if (g) return { t: g, enMateria: null };
  for (const m of s.subjects || []) { const it = (m.lists?.tareas || []).find((x) => x.id === id); if (it) return { t: it, enMateria: m }; }
  return {};
};
const useTareas = () => {
  const [data, set] = useStore();
  const todas = getAllTasks(data);
  const mats = data.subjects || [];
  const matDe = (id) => mats.find((m) => m.id === id);
  const cambiar = (id, patch) => {
    let final = null;
    set((s) => {
      const { t, enMateria } = buscar(s, id); if (!t) return;
      if (enMateria && "subject" in patch && patch.subject !== enMateria.id) {
        /* la cambiaste de materia: pasa a la lista general con su nueva materia */
        enMateria.lists.tareas = enMateria.lists.tareas.filter((x) => x.id !== id);
        const nueva = { ...t, ...patch, status: t.status || (t.done ? "lista" : "pendiente") };
        if (!s.tasks) s.tasks = [];
        s.tasks.push(nueva); final = nueva; return;
      }
      const { subject, ...resto } = patch;
      Object.assign(t, enMateria ? resto : patch);
      final = { ...t, subject: enMateria ? enMateria.id : t.subject };
      void subject;
    });
    if (final && final.dueDate) syncTaskToCalendar(final, data, set);
  };
  const toggle = (t) => set((s) => {
    const { t: x, enMateria } = buscar(s, t.id); if (!x) return;
    x.done = !x.done; x.completedAt = x.done ? todayLocal() : null;
    if (!enMateria) x.status = x.done ? "lista" : "pendiente";
  });
  const borrar = (t) => {
    set((s) => {
      if ((s.tasks || []).some((x) => x.id === t.id)) s.tasks = s.tasks.filter((x) => x.id !== t.id);
      else for (const m of s.subjects || []) if (m.lists?.tareas) m.lists.tareas = m.lists.tareas.filter((x) => x.id !== t.id);
      const ev = s.taskCalendarMap?.[t.id];
      if (ev) { s.events = (s.events || []).filter((e) => e.id !== ev); delete s.taskCalendarMap[t.id]; }
    });
    toast("Tarea borrada");
  };
  const crear = (f) => {
    const t = { id: uid(), t: f.t.trim(), desc: "", subject: f.subject || null, prio: f.prio || "baja", status: "pendiente", done: false,
      dueDate: f.dueDate || "", due: f.dueDate ? formatDateToDue(f.dueDate) : "—", entrega: f.entrega || "", entregaHora: f.entregaHora || "", subs: f.subs || [] };
    set((s) => { if (!s.tasks) s.tasks = []; s.tasks.unshift(t); });
    if (t.dueDate) syncTaskToCalendar(t, data, set);
    toast("Tarea creada");
  };
  return { data, todas, mats, matDe, cambiar, toggle, borrar, crear };
};

/* el formulario (hoja en el celu, ventana en la PC) */
const nuevaForm = (preset = {}) => ({ t: "", subject: null, dueDate: "", entrega: "", entregaHora: "", prio: null, subs: [], ...preset });
const Formulario = ({ pc, inicial, editando, mats, onGuardar, onBorrar, onCerrar }) => {
  const [f, setF] = React.useState(() => ({ ...inicial, prio: prioDe(inicial), subs: (inicial.subs || []).map((x) => ({ ...x })) }));
  const [nuevoSub, setNuevoSub] = React.useState("");
  const up = (p) => setF((x) => ({ ...x, ...p }));
  const ok = f.t.trim().length > 0;
  const guardar = () => {
    if (!ok) return;
    const extra = nuevoSub.trim() ? [{ id: uid(), t: nuevoSub.trim(), d: false }] : [];
    onGuardar({ ...f, subs: [...f.subs, ...extra] });
  };
  const addSub = () => { const v = nuevoSub.trim(); if (!v) return; up({ subs: [...f.subs, { id: uid(), t: v, d: false }] }); setNuevoSub(""); };
  const pill = (on, extra = "") => `tf-pill${on ? " on" : ""}${extra}`;
  const activas = mats.filter((m) => !isSubjectDone(m) || m.id === f.subject);
  const conHora = inicial.franja != null && aHora(inicial.franja) != null && f.dueDate === inicial.dueDate;
  return (
    <>
      <div className="tk-velo" onClick={onCerrar} />
      <div className={pc ? "tk-dlg" : "tk-hoja"} role="dialog" onKeyDown={(e) => { if (e.key === "Escape") onCerrar(); }}>
        <div className="tf-cab"><b>{editando ? "Editar tarea" : "Nueva tarea"}</b><button type="button" onClick={onCerrar} aria-label="Cerrar"><Icon name="x" size={15} /></button></div>
        <div className="tf-cuerpo">
          <input className="tf-titulo" autoFocus={pc || !editando} value={f.t} onChange={(e) => up({ t: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && pc) guardar(); }} placeholder="¿Qué tenés que hacer?" />
          <div className="tf-g">
            <span className="tf-lbl">Materia</span>
            <div className="tf-fila">
              {[null, ...activas.map((m) => m.id)].map((k) => { const m = mats.find((x) => x.id === k); return (
                <button key={k || "sin"} type="button" className={pill(f.subject === k)} onClick={() => up({ subject: k })}>{m && <span className="pt" style={{ background: m.color }} />}{m ? m.name : "Sin materia"}</button>
              ); })}
            </div>
          </div>
          <div className="tf-g">
            <span className="tf-lbl">¿Cuándo la hacés?</span>
            <div className="tf-fila">
              {[["Hoy", 0], ["Mañana", 1], ["Sin día", null]].map(([l, n]) => (
                <button key={l} type="button" className={pill(n == null ? !f.dueDate : f.dueDate === plus(n))} onClick={() => up({ dueDate: n == null ? "" : plus(n) })}>{l}</button>
              ))}
              <input type="date" className="tf-fecha chica" value={f.dueDate || ""} onChange={(e) => up({ dueDate: e.target.value })} aria-label="Otro día" />
            </div>
            <span className="tf-hint">{conHora ? `Planificada a las ${hhmm(aHora(inicial.franja))}. Si cambiás el día, vuelve a Sin hora.` : "Queda sin hora. La hora se la ponés en Planificar."}</span>
          </div>
          <div className="tf-g">
            <span className="tf-lbl">Entrega (opcional)</span>
            <div className="tf-fila">
              {[["Sin entrega", null], ["Hoy", 0], ["Mañana", 1], ["En una semana", 7]].map(([l, n]) => (
                <button key={l} type="button" className={pill(n == null ? !f.entrega : f.entrega === plus(n))} onClick={() => up({ entrega: n == null ? "" : plus(n), ...(n == null ? { entregaHora: "" } : {}) })}>{l}</button>
              ))}
            </div>
            {!!f.entrega && (
              <div className="tf-dos">
                <input type="date" className="tf-fecha" value={f.entrega} onChange={(e) => up({ entrega: e.target.value })} />
                <input type="time" className="tf-fecha hora" value={f.entregaHora || ""} onChange={(e) => up({ entregaHora: e.target.value })} />
              </div>
            )}
          </div>
          <div className="tf-g">
            <span className="tf-lbl">Prioridad</span>
            <div className="tf-prios">
              {[[null, "Ninguna"], ["media", "Media"], ["alta", "Alta"]].map(([k, l]) => (
                <button key={l} type="button" className={pill(f.prio === k, k === "alta" ? " alta" : "")} onClick={() => up({ prio: k })}>{l}</button>
              ))}
            </div>
          </div>
          <div className="tf-g sin-gap">
            <span className="tf-lbl">Subtareas</span>
            {f.subs.map((s) => (
              <div key={s.id} className="tf-sub">
                <button type="button" className={`tk-check chico${s.d ? " on" : ""}`} onClick={() => up({ subs: f.subs.map((x) => x.id === s.id ? { ...x, d: !x.d } : x) })}>{s.d && <Icon name="check" size={11} color="#fff" />}</button>
                <input value={s.t} onChange={(e) => up({ subs: f.subs.map((x) => x.id === s.id ? { ...x, t: e.target.value } : x) })} />
                <button type="button" className="quitar" onClick={() => up({ subs: f.subs.filter((x) => x.id !== s.id) })} aria-label="Sacar"><Icon name="x" size={13} /></button>
              </div>
            ))}
            <input className="tf-nuevo" value={nuevoSub} onChange={(e) => setNuevoSub(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSub(); } }} placeholder="+ Agregar subtarea y Enter" />
          </div>
        </div>
        <div className="tf-pie">
          {editando && <button type="button" className="tf-borrar" onClick={onBorrar}>Borrar</button>}
          <button type="button" className={`tf-guardar${ok ? "" : " off"}`} onClick={guardar}>{editando ? "Guardar cambios" : "Crear tarea"}</button>
        </div>
      </div>
    </>
  );
};

/* qué se muestra de una tarea en los chips */
const chipsDe = (t, grupo) => {
  const b = bucket(t), atr = !!t.dueDate && t.dueDate < plus(0), ph = aHora(t.franja);
  const e = !t.done ? entregaDe(t.entrega, t.entregaHora) : null;
  return {
    b, atr, ph, e,
    cuando: t.done ? "Hecha" : { hoy: atr ? "Atrasada" : "Hoy", man: "Mañana", sin: "Sin día", luego: t.dueDate ? diaCorto(t.dueDate) : "" }[b],
    cuandoK: t.done ? "lejos" : b === "hoy" ? (atr ? "vencida" : "hoy") : b === "man" ? "pronto" : "lejos",
    cuandoPC: (atr && !t.done ? "Atrasada · " : "") + (ph != null ? hhmm(ph) : "Sin hora") + (grupo !== "dia" && t.dueDate ? " · " + (t.dueDate === plus(0) ? "hoy" : t.dueDate === plus(1) ? "mañana" : diaCorto(t.dueDate)) : ""),
  };
};

/* ════════ CELU ════════ */
const TarjetaCelu = ({ t, m, i, cabeza, onToggle, onToggleSub, onEdit, onBorrar }) => {
  const [dx, setDx] = React.useState(0);
  const [arr, setArr] = React.useState(false);
  const [abierta, setAbierta] = React.useState(false);
  const [ida, setIda] = React.useState(false);
  const g = React.useRef(null), bloqueo = React.useRef(false), dxRef = React.useRef(0);
  const c = chipsDe(t, "dia"), prio = prioDe(t), subs = t.subs || [], sd = subs.filter((x) => x.d).length;
  const down = (e) => { if (e.button) return; g.current = { x: e.clientX, y: e.clientY, mov: false }; setArr(true); };
  React.useEffect(() => {
    if (!arr) return;
    const mv = (e) => {
      const s = g.current; if (!s) return;
      const ddx = e.clientX - s.x, ddy = e.clientY - s.y;
      if (!s.mov && Math.abs(ddy) > 10 && Math.abs(ddy) > Math.abs(ddx)) { g.current = null; setArr(false); dxRef.current = 0; setDx(0); return; }
      if (Math.abs(ddx) > 6) s.mov = true;
      if (s.mov) { dxRef.current = Math.max(-120, Math.min(120, ddx)); setDx(dxRef.current); }
    };
    const up = () => {
      const s = g.current; g.current = null; setArr(false);
      if (s?.mov) { bloqueo.current = true; setTimeout(() => { bloqueo.current = false; }, 60); }
      const d = dxRef.current; dxRef.current = 0; setDx(0);
      if (d > 80) onToggle();
      if (d < -80) { setIda(true); setTimeout(onBorrar, 300); }
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [arr]);
  const p = (v) => Math.min(1, v);
  const pd = p(dx > 10 ? dx / 80 : 0), pb = p(dx < -10 ? -dx / 80 : 0);
  return (
    <>
      {cabeza && <span className="tk-cab" style={{ paddingTop: i === 0 ? 0 : 10 }}>{cabeza}</span>}
      <div className={`tk-wrap${ida ? " ida" : ""}`} style={{ animationDelay: `${0.1 + Math.min(i, 8) * 0.05}s` }}>
        <div className="tk-fondo">
          <span style={{ background: "var(--acc)", opacity: pd, transform: `scale(${0.5 + pd * 0.5})` }}><Icon name="check" size={18} color="#fff" /></span>
          <span style={{ background: "#16141C", opacity: pb, transform: `scale(${0.5 + pb * 0.5})` }}><Icon name="trash" size={17} color="#fff" /></span>
        </div>
        <div className={`tk-cara${t.done ? " hecha" : ""}${arr ? " arr" : ""}`} onPointerDown={down} style={{ transform: `translateX(${dx}px)` }}>
          <div className="fila">
            <button type="button" className={`tk-check${t.done ? " on" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={onToggle} aria-label={t.done ? "Desmarcar" : "Completar"}>{t.done && <Icon name="check" size={14} color="#fff" />}</button>
            <div className="tx" onClick={() => { if (!bloqueo.current) onEdit(); }} role="button" tabIndex={0}>
              <span className="t">{t.t}</span>
              <div className="chips">
                {m && <span className="mat"><span className="pt" style={{ background: m.color }} />{m.name}</span>}
                <span className={`ch ${c.cuandoK}`}>{c.cuando}</span>
                {c.e && <span className={`ch borde${c.e.k === "vencida" ? " fuerte" : ""}`}>{c.e.l}</span>}
                {prio && !t.done && <span className={`ch prio ${prio}`}>{prio === "alta" ? "Prioridad alta" : "Media"}</span>}
              </div>
            </div>
            {subs.length > 0 && <button type="button" className="tk-subs" onPointerDown={(e) => e.stopPropagation()} onClick={() => setAbierta(!abierta)}>{sd}/{subs.length}<span style={{ transform: `rotate(${abierta ? 180 : 0}deg)` }}><Icon name="chevron" size={13} /></span></button>}
          </div>
          {abierta && subs.length > 0 && (
            <div className="tk-sublista">
              {subs.map((s) => (
                <div key={s.id} className={s.d ? "hecho" : ""} onPointerDown={(e) => e.stopPropagation()} onClick={() => onToggleSub(s.id)} role="button" tabIndex={0}>
                  <span className={`tk-check chico${s.d ? " on" : ""}`}>{s.d && <Icon name="check" size={11} color="#fff" />}</span>
                  <span>{s.t}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

const TareasCelu = ({ T, abrir }) => {
  const [filtro, setFiltro] = React.useState("todas");
  const [mat, setMat] = React.useState(null);
  const [grp, setGrp] = React.useState("dia");
  const ORD = { hoy: 0, man: 1, luego: 2, sin: 3 };
  const pend = T.todas.filter((t) => !t.done);
  const lista = T.todas.filter((t) => filtro === "hechas" ? t.done : !t.done && (filtro === "todas" || bucket(t) === filtro)).filter((t) => !mat || t.subject === mat);
  const gkey = (t) => grp === "mat" ? [T.matDe(t.subject) ? 1 : 2, T.matDe(t.subject)?.name || "Sin materia"]
    : grp === "prio" ? [prioDe(t) === "alta" ? 0 : prioDe(t) ? 1 : 2, prioDe(t) === "alta" ? "Prioridad alta" : prioDe(t) ? "Prioridad media" : "Sin prioridad"]
    : (() => { const b = bucket(t); return [ORD[b], b === "hoy" ? (t.dueDate < plus(0) ? "Atrasadas" : "Hoy") : { man: "Mañana", luego: "Más adelante", sin: "Sin día" }[b]]; })();
  lista.sort((a, b) => { const x = gkey(a), y = gkey(b); return x[0] - y[0] || String(x[1]).localeCompare(String(y[1])) || ORD[bucket(a)] - ORD[bucket(b)] || (a.dueDate || "").localeCompare(b.dueDate || ""); });
  const conTareas = T.mats.filter((m) => T.todas.some((t) => t.subject === m.id));
  return (
    <div className="tk">
      <div className="tk-manchas" aria-hidden="true"><i /><i /></div>
      <div className="tk-top tk-sube">
        <div className="tit"><span>{`${pend.length} pendientes · ${pend.filter((t) => bucket(t) === "hoy").length} para hoy · ${pend.filter((t) => !t.dueDate).length} sin día`}</span><h1>Tareas</h1></div>
        <button type="button" className="tk-mas" onClick={() => abrir(null, { dueDate: filtro === "man" ? plus(1) : filtro === "hoy" ? plus(0) : "", subject: mat })} aria-label="Nueva tarea"><Icon name="plus" size={19} /></button>
      </div>
      <div className="tk-seg-wrap tk-sube" style={{ animationDelay: ".05s" }}>
        <div className="tk-seg">{[["todas", "Todas"], ["hoy", "Hoy"], ["man", "Mañana"], ["sin", "Sin día"], ["hechas", "Hechas"]].map(([k, l]) => <button key={k} type="button" className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{l}</button>)}</div>
      </div>
      {conTareas.length > 0 && (
        <div className="tk-mats tk-sube" style={{ animationDelay: ".08s" }}>
          {[null, ...conTareas.map((m) => m.id)].map((k) => { const m = T.matDe(k); return <button key={k || "todas"} type="button" className={mat === k ? "on" : ""} onClick={() => setMat(k)}>{m && <span className="pt" style={{ background: m.color }} />}{m ? m.name : "Todas las materias"}</button>; })}
        </div>
      )}
      <div className="tk-agrupar">
        <span>Agrupar por</span>
        <div className="tk-seg">{[["dia", "Día"], ["mat", "Materia"], ["prio", "Prioridad"]].map(([k, l]) => <button key={k} type="button" className={grp === k ? "on" : ""} onClick={() => setGrp(k)}>{l}</button>)}</div>
      </div>
      <div className="tk-lista">
        {lista.map((t, i) => {
          const k = gkey(t)[1], cab = i === 0 || gkey(lista[i - 1])[1] !== k;
          return <TarjetaCelu key={t.id} t={t} m={T.matDe(t.subject)} i={i} cabeza={cab ? k : null}
            onToggle={() => T.toggle(t)} onToggleSub={(sid) => T.cambiar(t.id, { subs: (t.subs || []).map((x) => x.id === sid ? { ...x, d: !x.d } : x) })}
            onEdit={() => abrir(t)} onBorrar={() => T.borrar(t)} />;
        })}
        {!lista.length && <span className="tk-vacio">{T.todas.length ? "Nada por acá. Disfrutá el rato libre." : "Todavía no tenés tareas. Tocá + para crear la primera."}</span>}
        {lista.length > 0 && <span className="tk-ayuda">Tocá una tarea para editarla · deslizá para completar o borrar</span>}
      </div>
    </div>
  );
};

/* ════════ PC ════════ */
const COLS_DIA = [["sin", "Sin día", "#DAD8E0", null], ["hoy", "Hoy", "var(--acc)", 0], ["man", "Mañana", "color-mix(in oklch, var(--acc) 45%, #FFFFFF)", 1], ["luego", "Más adelante", "#B9B7C4", 3]];
const COLS_PRIO = [["alta", "Prioridad alta", "var(--acc)"], ["media", "Prioridad media", "#8C8A96"], ["none", "Sin prioridad", "#DAD8E0"]];

const ChipsPC = ({ t, grupo, m }) => {
  const c = chipsDe(t, grupo), prio = prioDe(t);
  const k = c.atr && !t.done ? "vencida" : c.ph != null ? "puesta" : "borde";
  return (
    <>
      <span className={`ch ${k}`}>{c.cuandoPC}</span>
      {m && grupo !== "mat" && <span className="mat" style={{ background: `color-mix(in oklch, ${m.color} 16%, #FFFFFF)` }}><span className="pt" style={{ background: m.color }} />{m.name}</span>}
      {(t.done || c.e) && <span className={`ch ${!t.done && c.e.k === "vencida" ? "vencida" : "lejos"}`}>{t.done ? "Hecha" : c.e.l}</span>}
      {prio && !t.done && grupo !== "prio" && <span className={`ch prio ${prio}`}>{prio === "alta" ? "Alta" : "Media"}</span>}
    </>
  );
};

const TareasPC = ({ T, abrir }) => {
  const [estado, setEstado] = React.useState("pend");
  const [mat, setMat] = React.useState(null);
  const [grupo, setGrupo] = React.useState("dia");
  const [vista, setVista] = React.useState("board");
  const [q, setQ] = React.useState("");
  const [drag, setDrag] = React.useState(null);
  const [over, setOver] = React.useState(null);
  const [drafts, setDrafts] = React.useState({});
  const pend = T.todas.filter((t) => !t.done);
  const qq = q.trim().toLowerCase();
  const vis = T.todas.filter((t) => (estado === "pend" ? !t.done : estado === "done" ? t.done : true) && (!mat || t.subject === mat) && (!qq || t.t.toLowerCase().includes(qq)));
  const activas = T.mats.filter((m) => !isSubjectDone(m));
  const porHora = (a, b) => ((aHora(a.franja) == null) - (aHora(b.franja) == null)) || ((aHora(a.franja) || 0) - (aHora(b.franja) || 0));
  const grupos = grupo === "dia" ? COLS_DIA.map(([k, t, c]) => ({ k, t, c, items: vis.filter((x) => bucket(x) === k).sort(porHora) }))
    : grupo === "mat" ? [...activas.map((m) => ({ k: m.id, t: m.name, c: m.color })), { k: "none", t: "Sin materia", c: "#DAD8E0" }].map((g) => ({ ...g, items: vis.filter((x) => (x.subject || "none") === g.k) }))
    : COLS_PRIO.map(([k, t, c]) => ({ k, t, c, items: vis.filter((x) => (prioDe(x) || "none") === k) }));
  const campoDe = (k) => {
    if (grupo === "dia") { const n = COLS_DIA.find((x) => x[0] === k)[3]; return { dueDate: n == null ? "" : plus(n), due: n == null ? "—" : formatDateToDue(plus(n)), franja: null }; }
    if (grupo === "mat") return { subject: k === "none" ? null : k };
    return { prio: k === "none" ? "baja" : k };
  };
  const soltar = (k) => {
    if (drag) {
      const t = T.todas.find((x) => x.id === drag);
      const igual = t && (grupo === "dia" ? bucket(t) === k : grupo === "mat" ? (t.subject || "none") === k : (prioDe(t) || "none") === k);
      if (t && !igual) T.cambiar(drag, campoDe(k));
    }
    setDrag(null); setOver(null);
  };
  const agregar = (k) => {
    const v = (drafts[k] || "").trim(); if (!v) return;
    const p = campoDe(k);
    T.crear({ t: v, subject: grupo === "mat" ? p.subject : mat, dueDate: p.dueDate || "", prio: grupo === "prio" ? p.prio : null });
    setDrafts((d) => ({ ...d, [k]: "" }));
  };
  return (
    <div className="tp">
      <header className="tp-cab">
        <div className="tit"><span>{`${pend.length} pendientes · ${pend.filter((t) => bucket(t) === "hoy").length} para hoy · ${pend.filter((t) => aHora(t.franja) == null).length} sin hora`}</span><h1>Tareas</h1></div>
        <div className="acc">
          <label className="tp-buscar"><Icon name="search" size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar tarea" /></label>
          <button type="button" className="tp-negro" onClick={() => abrir(null, { subject: mat })}><Icon name="plus" size={16} />Nueva tarea</button>
        </div>
      </header>
      <div className="tp-barra">
        <div className="izq">
          <div className="tp-seg">{[["pend", "Pendientes", pend.length], ["done", "Hechas", T.todas.length - pend.length], ["all", "Todas", T.todas.length]].map(([k, l, n]) => <button key={k} type="button" className={estado === k ? "on" : ""} onClick={() => setEstado(k)}>{l}<span>{n}</span></button>)}</div>
          <span className="sep" />
          <div className="tp-mats">{[null, ...activas.map((m) => m.id)].map((k) => { const m = T.matDe(k); return <button key={k || "todas"} type="button" className={mat === k ? "on" : ""} onClick={() => setMat(k)}>{m && <span className="pt" style={{ background: m.color }} />}{m ? m.name : "Todas"}</button>; })}</div>
        </div>
        <div className="der">
          <span className="lbl">Agrupar por</span>
          <div className="tp-seg">{[["dia", "Día"], ["mat", "Materia"], ["prio", "Prioridad"]].map(([k, l]) => <button key={k} type="button" className={grupo === k ? "on" : ""} onClick={() => setGrupo(k)}>{l}</button>)}</div>
          <div className="tp-seg">
            <button type="button" className={`ic${vista === "board" ? " on" : ""}`} onClick={() => setVista("board")} title="Tablero"><Icon name="columns" size={16} /></button>
            <button type="button" className={`ic${vista === "list" ? " on" : ""}`} onClick={() => setVista("list")} title="Lista"><Icon name="list" size={16} /></button>
          </div>
        </div>
      </div>

      {vista === "board" ? (
        <div className="tp-tablero" style={{ gridTemplateColumns: `repeat(${grupos.length},minmax(240px,1fr))` }}>
          {grupos.map((g) => (
            <section key={g.k} className={`tp-col${over === g.k ? " over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); if (over !== g.k) setOver(g.k); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); soltar(g.k); }}>
              <div className="cab"><span className="n"><span className="pt" style={{ background: g.c }} /><span>{g.t}</span></span><span className="num">{g.items.length}</span></div>
              <div className="items">
                {g.items.map((t, i) => {
                  const subs = t.subs || [], sd = subs.filter((x) => x.d).length, m = T.matDe(t.subject);
                  return (
                    <article key={t.id} draggable onDragStart={(e) => { try { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; } catch { /* nada */ } setDrag(t.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
                      onClick={() => abrir(t)} className={`tp-card${t.done ? " hecha" : ""}`} style={{ opacity: drag === t.id ? 0.35 : 1, animationDelay: `${Math.min(i, 8) * 0.03}s` }}>
                      <div className="a">
                        <button type="button" className={`tk-check med${t.done ? " on" : ""}`} onClick={(e) => { e.stopPropagation(); T.toggle(t); }} aria-label="Completar">{t.done && <Icon name="check" size={12} color="#fff" />}</button>
                        <span className="t">{t.t}</span>
                      </div>
                      <div className="chips"><ChipsPC t={t} grupo={grupo} m={m} /></div>
                      {subs.length > 0 && <div className="subs"><span className="b"><i style={{ width: `${sd / subs.length * 100}%`, background: m ? m.color : "var(--acc)" }} /></span><span>{sd}/{subs.length}</span></div>}
                    </article>
                  );
                })}
                {!g.items.length && <span className="vacio">Soltá una tarea acá</span>}
              </div>
              <input className="tp-draft" value={drafts[g.k] || ""} onChange={(e) => setDrafts((d) => ({ ...d, [g.k]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") agregar(g.k); }} placeholder="+ Agregar tarea" />
            </section>
          ))}
        </div>
      ) : (
        <div className="tp-lista">
          {grupos.map((g) => (
            <section key={g.k}>
              <div className="cab"><span className="pt" style={{ background: g.c }} /><b>{g.t}</b><span>{g.items.length}</span></div>
              {g.items.map((t) => {
                const subs = t.subs || [];
                return (
                  <div key={t.id} className={`fila${t.done ? " hecha" : ""}`} onClick={() => abrir(t)} role="button" tabIndex={0}>
                    <button type="button" className={`tk-check med${t.done ? " on" : ""}`} onClick={(e) => { e.stopPropagation(); T.toggle(t); }} aria-label="Completar">{t.done && <Icon name="check" size={12} color="#fff" />}</button>
                    <span className="tx"><span className="t">{t.t}</span>{subs.length > 0 && <span className="s">{subs.filter((x) => x.d).length}/{subs.length}</span>}</span>
                    <span className="chips"><ChipsPC t={t} grupo={grupo} m={T.matDe(t.subject)} /></span>
                  </div>
                );
              })}
              {!g.items.length && <span className="vacio">Nada por acá.</span>}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

const esPC = () => typeof window !== "undefined" && window.innerWidth > 960;
const Tareas = ({ autoNew }) => {
  const T = useTareas();
  const [pc, setPc] = React.useState(esPC);
  const [form, setForm] = React.useState(null); /* { id|null, inicial } */
  React.useEffect(() => { const f = () => setPc(esPC()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  React.useEffect(() => { if (autoNew) setForm({ id: null, inicial: nuevaForm() }); }, []);
  const abrir = (t, preset) => setForm(t ? { id: t.id, inicial: { ...nuevaForm(), ...t } } : { id: null, inicial: nuevaForm(preset || {}) });
  const guardar = (f) => {
    if (!form.id) T.crear(f);
    else {
      const antes = T.todas.find((x) => x.id === form.id) || {};
      T.cambiar(form.id, {
        t: f.t.trim(), subject: f.subject || null, prio: f.prio || "baja", entrega: f.entrega || "", entregaHora: f.entregaHora || "", subs: f.subs,
        dueDate: f.dueDate || "", due: f.dueDate ? formatDateToDue(f.dueDate) : "—", ...(f.dueDate !== antes.dueDate ? { franja: null } : {}),
      });
      toast("Tarea guardada");
    }
    setForm(null);
  };
  return (
    <>
      {pc ? <TareasPC T={T} abrir={abrir} /> : <TareasCelu T={T} abrir={abrir} />}
      {form && <Formulario key={form.id || "nueva"} pc={pc} inicial={form.inicial} editando={!!form.id} mats={T.mats}
        onGuardar={guardar} onCerrar={() => setForm(null)} onBorrar={() => { const t = T.todas.find((x) => x.id === form.id); if (t) T.borrar(t); setForm(null); }} />}
    </>
  );
};

export { Tareas };
