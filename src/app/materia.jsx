import React from 'react';
import '../materia.css';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, todayLocal, COLORS } from './store.jsx';
import { SubjectModal, SubjectFiles } from './facultad.jsx';
import { StudyPlanner } from './facultad2.jsx';
import { condicionPromo, deriveEstado } from './notasLogic.js';
import { Estudio } from './estudio.jsx';

/* ============================================================
   UNA MATERIA POR DENTRO — igual al boceto:
   · celu: diseno/Pantalla Materia Hub.dc.html (arriba nombre grande,
     ¿llegás a promocionar?, temas estudiados y próximo parcial, Aula
     virtual / Color, Activar modo parcial; abajo las secciones).
   · PC: diseno/PC Materia.dc.html (la misma cabecera en una tarjeta del
     color de la materia y las secciones en dos columnas).
   La lógica (temario, parciales con calendario, archivos) es la de antes.
   ============================================================ */

const DL = [["lun", "L"], ["mar", "M"], ["mie", "X"], ["jue", "J"], ["vie", "V"], ["sab", "S"], ["dom", "D"]];
const DIA_LARGO = { lun: "Lun", mar: "Mar", mie: "Mié", "mié": "Mié", jue: "Jue", vie: "Vie", sab: "Sáb", "sáb": "Sáb", dom: "Dom" };
const normDia = (d) => String(d || "").toLowerCase().replace("é", "e").replace("á", "a");
const FOLDERS = [["material", "Material"], ["resumenes", "Resúmenes"], ["clases", "Clases"]];
const fechaCorta = (iso) => iso ? new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "") : "";
const yLista = (xs) => xs.length > 1 ? xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1] : xs[0] || "";
const nf = (v) => String(v).replace(".", ",");

/* color: del círculo cromático (hue) a hex, para que siga andando en toda la app */
const hueHex = (h) => {
  const s = 0.55, l = 0.55, k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, "0");
  return `#${f(0)}${f(8)}${f(4)}`;
};
const hexHue = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return 20;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
};

/* el estado de un tema, como en el boceto: a estudiar · resumido · estudiado · repasado */
const estadoTema = (t) => (t.repasos > 0 ? "rep" : t.estudiado ? "est" : t.resumido ? "res" : "gris");
const COL_EST = { gris: "var(--line2)", res: "var(--t4)", est: "var(--acc)", rep: "var(--accd)" };
const resumenTema = (t) => { const e = estadoTema(t); return e === "rep" ? `Repasado · ${t.repasos} ${t.repasos === 1 ? "vez" : "veces"}` : e === "est" ? "Estudiado" : e === "res" ? "Resumido" : "A estudiar"; };
const Dot = ({ k }) => <span className={`mt-dot${k === "rep" ? " rep" : ""}`} style={{ background: COL_EST[k] }} />;

/* notas cargadas para "¿Llegás a promocionar?" */
const slotsDe = (s) => {
  const ev = s.eval || {}, g = s.grades || {}, n = ev.parciales ?? 2, aprob = 4, promo = ev.promo?.threshold ?? 7, out = [];
  const slot = (l, v) => { const has = v != null && v !== ""; const x = has ? Number(String(v).replace(",", ".")) : null; out.push({ l, v: has ? nf(v) : "—", c: has && x < aprob ? "mal" : has && x >= promo ? "bien" : "" }); };
  for (let i = 1; i <= n; i++) { const r = g["p" + i + "r"]; slot("P" + i, r != null && r !== "" ? r : g["p" + i]); }
  if (ev.coloquio) slot("Col", g.coloquio);
  return out;
};

const Check = ({ size = 12 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>;
const Chev = ({ open }) => <span className="mt-chev" style={{ transform: `rotate(${open ? 180 : 0}deg)` }}><Icon name="chevron" size={16} /></span>;
const Circ = ({ on, size = 26, onClick }) => <button type="button" className={`mt-circ${on ? " on" : ""}`} style={{ width: size, height: size }} onClick={onClick} aria-pressed={on}>{on && <Check size={size > 22 ? 13 : 11} />}</button>;
const Sec = ({ titulo, der, sub, children, delay = 0, onHead }) => (
  <section className="mt-sec" style={{ animationDelay: `${delay}s` }}>
    <div className={`cab${onHead ? " toca" : ""}`} onClick={onHead}><h2>{titulo}</h2>{der}</div>
    {sub && <p>{sub}</p>}
    {children}
  </section>
);

/* hoja de "Explicación y material" de un tema */
const TemaHoja = ({ subject, tema, unidad, onUpdate, onClose }) => {
  const [link, setLink] = React.useState("");
  const addLink = () => { const v = link.trim(); if (!v) return; onUpdate({ videos: [...(tema.videos || []), { id: uid(), url: v }] }); setLink(""); };
  return (
    <>
      <div className="mt-velo" onClick={onClose} />
      <div className="mt-hoja" role="dialog">
        <div className="cab">
          <div><span>{unidad}</span><b>{tema.t}</b></div>
          <button type="button" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={15} /></button>
        </div>
        <div className="cuerpo">
          <div className="bloque">
            <span className="lbl">Mi explicación</span>
            <textarea rows={5} value={tema.explicacion || ""} onChange={(e) => onUpdate({ explicacion: e.target.value })} placeholder="Escribí con tus palabras lo importante de este tema…" />
          </div>
          <div className="bloque">
            <span className="lbl">Videos y links</span>
            {(tema.videos || []).map((v, i) => (
              <div key={v.id || i} className="arch">
                <span className="ext">LINK</span>
                <a href={v.url?.startsWith("http") ? v.url : "https://" + v.url} target="_blank" rel="noreferrer">{v.url}</a>
                <button type="button" onClick={() => onUpdate({ videos: (tema.videos || []).filter((_, j) => j !== i) })} aria-label="Sacar"><Icon name="x" size={13} /></button>
              </div>
            ))}
            <div className="mt-nuevo">
              <input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addLink(); }} placeholder="Pegá un link" />
              <button type="button" onClick={addLink} aria-label="Agregar"><Icon name="plus" size={16} /></button>
            </div>
          </div>
          <div className="bloque">
            <span className="lbl">Material</span>
            <SubjectFiles files={tema.files || []} onChange={(v) => onUpdate({ files: v })} accent={subject.color} />
          </div>
        </div>
      </div>
    </>
  );
};

const SubjectView = ({ subjectId, onBack, autoOpenPlanner, onPlannerConsumed, onVerNotas, onNav }) => {
  const [data, set] = useStore();
  const s = (data.subjects || []).find((x) => x.id === subjectId);
  const [editar, setEditar] = React.useState(false);
  const [colorAbierto, setColorAbierto] = React.useState(false);
  const [planner, setPlanner] = React.useState(false);
  const [estudiando, setEstudiando] = React.useState(false);
  const [nuevaTarea, setNuevaTarea] = React.useState("");
  const [addPar, setAddPar] = React.useState(false);
  const [pT, setPT] = React.useState(""); const [pF, setPF] = React.useState("");
  const [abiertos, setAbiertos] = React.useState({});
  const [nuevoTema, setNuevoTema] = React.useState({});
  const [nuevoSub, setNuevoSub] = React.useState({});
  const [hoja, setHoja] = React.useState(null);
  const [hAdd, setHAdd] = React.useState(false);
  const [notasAbiertas, setNotasAbiertas] = React.useState(true);
  const [nuevaNota, setNuevaNota] = React.useState("");
  const [claseAbierta, setClaseAbierta] = React.useState(null);
  const [carpeta, setCarpeta] = React.useState(null);
  const [compacto, setCompacto] = React.useState(false);
  const cerrarEstudio = React.useCallback(() => setEstudiando(false), []);

  React.useEffect(() => { if (autoOpenPlanner) { setPlanner(true); onPlannerConsumed && onPlannerConsumed(); } }, [autoOpenPlanner]);
  React.useEffect(() => {
    const sc = document.querySelector(".scroll") || document.querySelector(".main") || window;
    const f = () => setCompacto(((sc === window ? window.scrollY : sc.scrollTop) || 0) > 220);
    sc.addEventListener("scroll", f, { passive: true }); window.addEventListener("scroll", f, { passive: true });
    return () => { sc.removeEventListener("scroll", f); window.removeEventListener("scroll", f); };
  }, []);
  /* temas sueltos (sin unidad) van a una "Unidad 1", igual que antes */
  React.useEffect(() => {
    if (!s) return;
    const L = s.lists || {}, ts = L.temas || [], us = L.unidades || [], ok = new Set(us.map((u) => u.id));
    if (!ts.some((t) => !ok.has(t.unidadId))) return;
    set((st) => {
      const sb = st.subjects.find((x) => x.id === subjectId), LL = sb.lists || (sb.lists = {});
      let uu = Array.isArray(LL.unidades) ? LL.unidades : [];
      if (!uu.length) uu = [{ id: uid(), name: "Unidad 1", collapsed: false }];
      const v = new Set(uu.map((u) => u.id));
      LL.unidades = uu; LL.temas = (LL.temas || []).map((t) => v.has(t.unidadId) ? t : { ...t, unidadId: uu[0].id });
    });
  }, [subjectId, data.subjects]);

  if (!s) return null;
  if (planner) return <StudyPlanner subject={s} onBack={() => setPlanner(false)} onChangePlan={(v) => set((st) => { st.subjects.find((x) => x.id === subjectId).studyPlan = v; })} />;

  const hoy = todayLocal();
  const L = s.lists || {};
  const temas = L.temas || [], tareas = L.tareas || [], notas = L.notas || [], clases = L.clases || [], fechas = L.fechas || [], unidades = L.unidades || [];
  const files = s.files || [];
  const acc = s.color || "#D9551F";
  const num = String((data.subjects || []).indexOf(s) + 1).padStart(2, "0");
  const estado = deriveEstado(s);
  const dias = yLista([...new Set((s.schedule || []).map((r) => DIA_LARGO[normDia(r.day)]).filter(Boolean))]);
  const sub = [estado === "aprobada" ? "Aprobada" : estado === "promocionada" ? "Promocionada" : "Cursando", dias, s.prof].filter(Boolean).join(" · ");
  const estudiados = temas.filter((t) => t.estudiado).length;
  const avance = temas.length ? `${estudiados} de ${temas.length}` : "—";
  const prox = [
    ...(data.events || []).filter((e) => e.subjectId === s.id && e.date >= hoy && e.kind === "parcial").map((e) => ({ t: e.title.replace(new RegExp(`\\s*·\\s*${s.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), ""), date: e.date })),
    ...fechas.filter((f) => f.date >= hoy && !f.eventId).map((f) => ({ t: f.t, date: f.date })),
  ].sort((a, b) => a.date.localeCompare(b.date))[0];
  const proxLabel = prox ? prox.t : "Próximo parcial";
  const proxValue = prox ? fechaCorta(prox.date) : "Sin fecha";
  const cond = condicionPromo(s);
  const link = s.link && (s.link.startsWith("http") ? s.link : "https://" + s.link);

  const setList = (k, v) => set((st) => { const sb = st.subjects.find((x) => x.id === subjectId); sb.lists = { ...(sb.lists || {}), [k]: v }; });
  const upTema = (id, patch) => setList("temas", temas.map((t) => t.id === id ? { ...t, ...patch } : t));
  const setColor = (c) => set((st) => {
    const sb = st.subjects.find((x) => x.id === subjectId); sb.color = c;
    (st.events || []).forEach((e) => { if (e.subjectId === subjectId) e.color = c; });
  });

  /* tareas */
  const addTarea = () => { const v = nuevaTarea.trim(); if (!v) return; setList("tareas", [...tareas, { id: uid(), t: v, done: false }]); setNuevaTarea(""); };
  const fechaTarea = (it) => {
    const d = it.dueDate || null;
    if (d) return d === hoy ? "HOY" : fechaCorta(d);
    return it.due && it.due !== "—" ? it.due : null;
  };

  /* parciales y TPs (con fecha → al calendario) */
  const guardarParcial = () => {
    const t = pT.trim(); if (!t) return toast("Poné un nombre");
    set((st) => {
      const sb = st.subjects.find((x) => x.id === subjectId); let eventId = null;
      if (pF) { eventId = uid(); if (!st.events) st.events = []; st.events.push({ id: eventId, title: t, date: pF, day: parseInt(pF.slice(8, 10)), kind: "parcial", important: false, subjectId, color: sb.color || "#D9551F" }); }
      sb.lists = { ...(sb.lists || {}), fechas: [...(sb.lists?.fechas || []), { id: uid(), t, date: pF || "", important: false, eventId }] };
    });
    toast(pF ? "Agregado al calendario" : "Agregado");
    setPT(""); setPF(""); setAddPar(false);
  };
  const delFecha = (i) => set((st) => {
    const sb = st.subjects.find((x) => x.id === subjectId), list = sb.lists?.fechas || [], it = list[i];
    if (it?.eventId) st.events = (st.events || []).filter((e) => e.id !== it.eventId);
    sb.lists = { ...(sb.lists || {}), fechas: list.filter((_, j) => j !== i) };
  });
  const estrella = (i) => set((st) => {
    const sb = st.subjects.find((x) => x.id === subjectId), list = [...(sb.lists?.fechas || [])], it = list[i]; if (!it) return;
    list[i] = { ...it, important: !it.important };
    if (it.eventId) { const ev = (st.events || []).find((e) => e.id === it.eventId); if (ev) ev.important = !it.important; }
    sb.lists = { ...(sb.lists || {}), fechas: list };
  });

  /* temario */
  const addUnidad = () => setList("unidades", [...unidades, { id: uid(), name: `Unidad ${unidades.length + 1}`, collapsed: false }]);
  const upUnidad = (id, patch) => setList("unidades", unidades.map((u) => u.id === id ? { ...u, ...patch } : u));
  const delUnidad = (id) => set((st) => { const sb = st.subjects.find((x) => x.id === subjectId); sb.lists = { ...(sb.lists || {}), unidades: (sb.lists?.unidades || []).filter((u) => u.id !== id), temas: (sb.lists?.temas || []).filter((t) => t.unidadId !== id) }; });
  const addTema = (uId) => { const v = (nuevoTema[uId] || "").trim(); if (!v) return; setList("temas", [...temas, { id: uid(), t: v, unidadId: uId, resumido: false, estudiado: false, repasos: 0, subtemas: [] }]); setNuevoTema((o) => ({ ...o, [uId]: "" })); };
  const marcarUnidad = (uId, key) => { const ts = temas.filter((t) => t.unidadId === uId), all = ts.length > 0 && ts.every((t) => t[key]); setList("temas", temas.map((t) => t.unidadId === uId ? { ...t, [key]: !all } : t)); };
  const addSub = (tm) => { const v = (nuevoSub[tm.id] || "").trim(); if (!v) return; upTema(tm.id, { subtemas: [...(tm.subtemas || []), { id: uid(), t: v, done: false }] }); setNuevoSub((o) => ({ ...o, [tm.id]: "" })); };

  /* horario */
  const sched = s.schedule || [];
  const setSched = (v) => set((st) => { st.subjects.find((x) => x.id === subjectId).schedule = v; });
  const toggleDia = (k) => {
    const i = sched.findIndex((r) => normDia(r.day) === k);
    if (i >= 0) setSched(sched.filter((_, j) => j !== i));
    else { const prev = sched[sched.length - 1]; setSched([...sched, { day: k, from: prev?.from || "", to: prev?.to || "" }].sort((a, b) => DL.findIndex((d) => d[0] === normDia(a.day)) - DL.findIndex((d) => d[0] === normDia(b.day)))); }
  };
  const upSched = (i, patch) => setSched(sched.map((r, j) => j === i ? { ...r, ...patch } : r));

  /* notas y clases */
  const addNota = () => { const v = nuevaNota.trim(); if (!v) return; setList("notas", [...notas, { id: uid(), t: v }]); setNuevaNota(""); };
  const addClase = () => { const id = uid(); setList("clases", [...clases, { id, date: hoy, tema: "", texto: "" }]); setClaseAbierta(id); };
  const upClase = (id, patch) => setList("clases", clases.map((c) => c.id === id ? { ...c, ...patch } : c));

  const temaHoja = hoja && temas.find((t) => t.id === hoja);
  const vars = { "--acc": acc };

  const colorPanel = colorAbierto && (
    <div className="mt-color">
      <div className="cab"><b>Color de la materia</b><span>Se usa en toda la app</span></div>
      <input data-hue="1" type="range" min="0" max="359" value={hexHue(acc)} onChange={(e) => setColor(hueHex(+e.target.value))} aria-label="Color" />
      <div className="sw">{COLORS.slice(0, 10).map((c) => <span key={c} role="button" tabIndex={0} onClick={() => setColor(c)} style={{ background: c, boxShadow: c.toLowerCase() === acc.toLowerCase() ? "0 0 0 2px #FFFFFF, 0 0 0 4px #16141C" : "none" }} />)}</div>
    </div>
  );

  return (
    <div className="mt" style={vars}>
      <div className="mt-manchas" aria-hidden="true"><i /><i /></div>
      <div className={`mt-compacto${compacto ? " on" : ""}`}>
        <button type="button" onClick={onBack} aria-label="Volver"><Icon name="chevL" size={18} /></button>
        <span>{s.name}</span>
      </div>

      <header className="mt-hero">
        <div className="fila1">
          <button type="button" className="volver" onClick={onBack}><Icon name="chevL" size={17} />Mis materias</button>
          <span className="der"><button type="button" className="editar" onClick={() => setEditar(true)}>Editar</button><span className="num">{num}</span></span>
        </div>
        <div className="mt-card">
        <div className="tit">
          <div className="sub">{sub}</div>
          <h1>{s.name}</h1>
        </div>

        <div className="mt-cond" onClick={onVerNotas} role="button" tabIndex={0}>
          <div className="a"><span>¿Llegás a promocionar?</span><span className={`pill ${cond.k}`}>{cond.l}</span></div>
          <div className="hint">{cond.hint}</div>
          <div className="slots">{slotsDe(s).map((c) => <span key={c.l} className={c.c}><i>{c.l}</i>{c.v}</span>)}<b>Cargar notas →</b></div>
        </div>

        <div className="mt-base">
          <div className="stats">
            <div><span>Temas estudiados</span><b>{avance}</b></div>
            <div><span>{proxLabel}</span><b>{proxValue}</b></div>
          </div>
          <div className="btns">
            {link
              ? <a className="negro" href={link} target="_blank" rel="noreferrer">Aula virtual<Icon name="link" size={15} /></a>
              : <button type="button" className="negro" onClick={() => setEditar(true)}>Aula virtual<Icon name="plus" size={15} /></button>}
            <button type="button" className="claro" onClick={() => setColorAbierto(!colorAbierto)}><span className="pt" style={{ background: acc }} />Color</button>
            <button type="button" className="claro solo-pc" onClick={() => onNav?.("chat")}>Preguntarle a Hubby</button>
            <button type="button" className="negro solo-pc" onClick={() => setEstudiando(true)}><Icon name="bolt" size={15} />{prox ? "Modo parcial" : "Estudiar"}</button>
            {colorPanel && <div className="solo-pc mt-color-pop">{colorPanel}</div>}
          </div>
        </div>
        </div>
        <button type="button" className="mt-parcial solo-celu" onClick={() => setEstudiando(true)}>
          <Icon name="bolt" size={20} />
          <span className="tx"><b>{prox ? "Activar modo parcial" : "Estudiar esta materia"}</b><small>{prox ? `${proxLabel} · ${proxValue}` : "Tarjetas de repaso y simulacros"}</small></span>
          <span className="ir"><Icon name="chevR" size={17} /></span>
        </button>
        {colorPanel && <div className="solo-celu">{colorPanel}</div>}
      </header>

      <div className="mt-hoja-fondo">
        <div className="mt-cols">
          <div className="col">
            <Sec titulo="Qué tengo que hacer" der={<span className="cnt acc">{(() => { const p = tareas.filter((t) => !t.done).length; return p ? `${p} pendiente${p === 1 ? "" : "s"}` : "Al día"; })()}</span>} sub="Tareas de esta materia. También aparecen en la sección Tareas." delay={0.05}>
              {tareas.map((it, i) => {
                const f = fechaTarea(it);
                return (
                  <div key={it.id || i} className={`mt-tarea${it.done ? " hecha" : ""}`}>
                    <Circ on={!!it.done} onClick={() => setList("tareas", tareas.map((x, j) => j === i ? { ...x, done: !x.done, completedAt: !x.done ? hoy : null } : x))} />
                    <span className="t">{it.t}</span>
                    {f && <span className={`f${f === "HOY" ? " hoy" : ""}`}>{f}</span>}
                    <button type="button" className="x" onClick={() => setList("tareas", tareas.filter((_, j) => j !== i))} aria-label="Borrar"><Icon name="x" size={14} /></button>
                  </div>
                );
              })}
              <div className="mt-add">
                <span><Icon name="plus" size={14} /></span>
                <input value={nuevaTarea} onChange={(e) => setNuevaTarea(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addTarea(); }} placeholder="Escribí una tarea y apretá Enter" />
              </div>
            </Sec>

            <Sec titulo="Temario del parcial" der={<span className="cnt acc">{temas.length ? `${estudiados} de ${temas.length} estudiados` : "Vacío"}</span>} sub="Marcá cómo vas con cada tema. Tocá un tema para ver sus opciones." delay={0.12}>
              <div className="mt-ley">{[["gris", "A estudiar"], ["res", "Resumido"], ["est", "Estudiado"], ["rep", "Repasado"]].map(([k, l]) => <div key={k}><Dot k={k} /><span>{l}</span></div>)}</div>
              <div className="mt-unis">
                {unidades.map((u, ui) => {
                  const ts = temas.filter((t) => t.unidadId === u.id), est = ts.filter((t) => t.estudiado).length;
                  const allR = ts.length > 0 && ts.every((t) => t.resumido), allE = ts.length > 0 && ts.every((t) => t.estudiado);
                  const open = !u.collapsed;
                  return (
                    <div key={u.id} className="mt-uni">
                      <div className="top">
                        <div className="n">
                          <div className="nn"><span>UNIDAD {ui + 1}</span><input value={u.name || ""} onChange={(e) => upUnidad(u.id, { name: e.target.value })} placeholder={`Unidad ${ui + 1}`} /></div>
                          <button type="button" onClick={() => upUnidad(u.id, { collapsed: open })} aria-label={open ? "Cerrar" : "Abrir"}><Chev open={open} /></button>
                        </div>
                        <div className="bar"><div><i style={{ width: ts.length ? `${est / ts.length * 100}%` : 0 }} /></div><span>{ts.length ? `${est}/${ts.length}` : "vacía"}</span></div>
                      </div>
                      {open && (
                        <div className="temas">
                          {ts.map((tm) => {
                            const ab = !!abiertos[tm.id], subs = tm.subtemas || [], hechos = subs.filter((x) => x.done).length;
                            return (
                              <div key={tm.id} className={`mt-tema${ab ? " ab" : ""}`}>
                                <div className="row" onClick={() => setAbiertos((o) => ({ ...o, [tm.id]: !o[tm.id] }))} role="button" tabIndex={0}>
                                  <Dot k={estadoTema(tm)} />
                                  <div className="tx"><b>{tm.t}</b><small>{resumenTema(tm) + (subs.length ? ` · ${hechos}/${subs.length} subtemas` : "")}</small></div>
                                  <Chev open={ab} />
                                </div>
                                {ab && (
                                  <div className="op">
                                    <div className="g">
                                      <span className="lbl">¿Cómo vas?</span>
                                      <div className="dos">
                                        <button type="button" className={tm.resumido ? "on res" : ""} onClick={() => upTema(tm.id, { resumido: !tm.resumido })}><span className="bx">{tm.resumido && <Check size={11} />}</span>Lo resumí</button>
                                        <button type="button" className={tm.estudiado ? "on est" : ""} onClick={() => upTema(tm.id, { estudiado: !tm.estudiado })}><span className="bx">{tm.estudiado && <Check size={11} />}</span>Lo estudié</button>
                                      </div>
                                    </div>
                                    <div className="rep">
                                      <div><b>Repasos</b><small>Sumar uno lo marca estudiado</small></div>
                                      <div className="ctr">
                                        <button type="button" onClick={() => upTema(tm.id, { repasos: Math.max(0, (tm.repasos || 0) - 1) })}>−</button>
                                        <span>{tm.repasos || 0}</span>
                                        <button type="button" className="mas" onClick={() => upTema(tm.id, { repasos: (tm.repasos || 0) + 1, estudiado: true })}>+</button>
                                      </div>
                                    </div>
                                    <div className="subs">
                                      <div className="h"><b>Subtemas</b><small>{subs.length ? `${hechos} de ${subs.length}` : "Ninguno"}</small></div>
                                      {subs.map((st) => (
                                        <div key={st.id} className={`sb${st.done ? " hecho" : ""}`}>
                                          <Circ on={!!st.done} size={20} onClick={() => upTema(tm.id, { subtemas: subs.map((x) => x.id === st.id ? { ...x, done: !x.done } : x) })} />
                                          <input value={st.t} onChange={(e) => upTema(tm.id, { subtemas: subs.map((x) => x.id === st.id ? { ...x, t: e.target.value } : x) })} />
                                          <button type="button" onClick={() => upTema(tm.id, { subtemas: subs.filter((x) => x.id !== st.id) })} aria-label="Borrar subtema"><Icon name="x" size={13} /></button>
                                        </div>
                                      ))}
                                      <input className="nuevo" value={nuevoSub[tm.id] || ""} onChange={(e) => setNuevoSub((o) => ({ ...o, [tm.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") addSub(tm); }} placeholder="+ Agregar subtema" />
                                    </div>
                                    <div className="pie">
                                      <button type="button" className="mat" onClick={() => setHoja(tm.id)}>Explicación y material<Icon name="chevR" size={14} /></button>
                                      <button type="button" className="borrar" onClick={() => setList("temas", temas.filter((t) => t.id !== tm.id))}>Borrar</button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          <div className="mt-add chico">
                            <span><Icon name="plus" size={13} /></span>
                            <input value={nuevoTema[u.id] || ""} onChange={(e) => setNuevoTema((o) => ({ ...o, [u.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") addTema(u.id); }} placeholder="Agregar tema" />
                          </div>
                          {ts.length > 0 && (
                            <div className="toda">
                              <span>Marcar toda la unidad</span>
                              <div>
                                <button type="button" className={allR ? "on" : ""} onClick={() => marcarUnidad(u.id, "resumido")}>Resumida</button>
                                <button type="button" className={allE ? "on" : ""} onClick={() => marcarUnidad(u.id, "estudiado")}>Estudiada</button>
                                <span />
                                <button type="button" className="borrar" onClick={() => delUnidad(u.id)}>Borrar unidad</button>
                              </div>
                            </div>
                          )}
                          {!ts.length && <button type="button" className="mt-borrar-u" onClick={() => delUnidad(u.id)}>Borrar unidad</button>}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" className="mt-punteado" onClick={addUnidad}><Icon name="plus" size={16} />Nueva unidad</button>
              </div>
            </Sec>

            <Sec titulo="Diario de clases" der={<button type="button" className="mt-chip" onClick={addClase}><Icon name="plus" size={14} />Clase</button>} sub="Lo que se vio en cada clase, como un cuaderno." delay={0.26}>
              {clases.map((c, i) => {
                const ab = claseAbierta === c.id;
                return (
                  <div key={c.id} className="mt-clase">
                    <div className="row" onClick={() => setClaseAbierta(ab ? null : c.id)} role="button" tabIndex={0}>
                      <div className="n">{i + 1}</div>
                      <div className="tx"><b>{c.tema || `Clase ${i + 1}`}</b><small>{c.date ? fechaCorta(c.date) : "Sin fecha"}</small></div>
                      <Chev open={ab} />
                    </div>
                    {ab && (
                      <div className="body">
                        <div className="dos">
                          <input value={c.tema || ""} onChange={(e) => upClase(c.id, { tema: e.target.value })} placeholder="Tema de la clase" />
                          <input type="date" value={c.date || ""} onChange={(e) => upClase(c.id, { date: e.target.value })} />
                        </div>
                        <textarea rows={5} value={c.texto || ""} onChange={(e) => upClase(c.id, { texto: e.target.value })} placeholder="Qué se vio en clase…" />
                        <div className="pie"><button type="button" onClick={() => { setList("clases", clases.filter((x) => x.id !== c.id)); setClaseAbierta(null); }}>Borrar clase</button></div>
                      </div>
                    )}
                  </div>
                );
              })}
              {!clases.length && <span className="mt-vacio">Todavía no anotaste ninguna clase. Tocá + Clase.</span>}
            </Sec>
          </div>

          <div className="col">
            <Sec titulo="Parciales y TPs" der={<button type="button" className={`mt-chip${addPar ? " on" : ""}`} onClick={() => setAddPar(!addPar)}>{addPar ? "Cancelar" : "+ Agregar"}</button>} sub="Si tiene fecha, aparece solo en el Calendario. La estrella lo destaca." delay={0.08}>
              {addPar && (
                <div className="mt-form">
                  <input autoFocus value={pT} onChange={(e) => setPT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") guardarParcial(); }} placeholder="Título (ej: Parcial 2)" />
                  <input type="date" value={pF} onChange={(e) => setPF(e.target.value)} />
                  <button type="button" onClick={guardarParcial}>Guardar</button>
                </div>
              )}
              {fechas.map((p, i) => (
                <div key={p.id || i} className="mt-par">
                  <button type="button" className={`star${p.important ? " on" : ""}`} onClick={() => estrella(i)} aria-label="Destacar"><Icon name="star" size={20} /></button>
                  <div className="tx"><b>{p.t}</b><small className={p.date ? "con" : ""}>{p.date ? fechaCorta(p.date) : "Sin fecha"}</small></div>
                  <button type="button" className="x" onClick={() => delFecha(i)} aria-label="Borrar"><Icon name="x" size={14} /></button>
                </div>
              ))}
              {!fechas.length && !addPar && <span className="mt-vacio">Sin parciales ni TPs cargados.</span>}
            </Sec>

            <Sec titulo="Horario de clases" der={<button type="button" className={`mt-chip${hAdd ? " on" : ""}`} onClick={() => setHAdd(!hAdd)}><Icon name="plus" size={14} />Día</button>} sub="Cuándo cursás. Se completa solo en tu calendario, todas las semanas." delay={0.16}>
              {hAdd && <div className="mt-hdias">{DL.map(([k, l]) => <button key={k} type="button" className={sched.some((r) => normDia(r.day) === k) ? "on" : ""} onClick={() => toggleDia(k)}>{l}</button>)}</div>}
              {sched.map((r, i) => (
                <div key={i} className="mt-hor">
                  <div className="d">{DIA_LARGO[normDia(r.day)] || r.day}</div>
                  <div className="c">
                    <div className="hs"><input type="time" value={r.from || ""} onChange={(e) => upSched(i, { from: e.target.value })} /><span>a</span><input type="time" value={r.to || ""} onChange={(e) => upSched(i, { to: e.target.value })} /></div>
                    <input className="aula" value={r.aula || ""} onChange={(e) => upSched(i, { aula: e.target.value })} placeholder="Aula o link (opcional)" />
                  </div>
                  <button type="button" onClick={() => setSched(sched.filter((_, j) => j !== i))} aria-label="Sacar día"><Icon name="trash" size={15} /></button>
                </div>
              ))}
              {!sched.length && <span className="mt-vacio">Todavía no cargaste cuándo cursás. Tocá + Día.</span>}
            </Sec>

            <Sec titulo="Anotaciones" onHead={() => setNotasAbiertas(!notasAbiertas)} der={<span className="cnt">{notas.length || ""}<span className="bola"><Chev open={notasAbiertas} /></span></span>} sub={notas.length ? "Lo que no querés olvidarte de esta materia." : "Todavía no anotaste nada."} delay={0.2}>
              <div className="mt-notas">
                {notasAbiertas && notas.map((n, i) => (
                  <div key={n.id || i} className="n"><span>{n.t}</span><button type="button" onClick={() => setList("notas", notas.filter((_, j) => j !== i))} aria-label="Borrar"><Icon name="x" size={13} /></button></div>
                ))}
                <div className="mt-nuevo">
                  <input value={nuevaNota} onChange={(e) => setNuevaNota(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addNota(); }} placeholder="Anotar algo" />
                  <button type="button" onClick={addNota} aria-label="Anotar"><Icon name="plus" size={16} /></button>
                </div>
              </div>
            </Sec>

            <Sec titulo="Archivos" der={<span className="cnt">{files.length} {files.length === 1 ? "archivo" : "archivos"}</span>} sub="Tocá una carpeta para ver, subir, descargar o borrar." delay={0.3}>
              <div className="mt-carpetas">
                {FOLDERS.map(([k, l], i) => {
                  const n = files.filter((f) => (f.folder || "material") === k).length;
                  return (
                    <div key={k} className={carpeta === k ? "on" : ""} style={{ background: `var(--t${i + 1})` }} onClick={() => setCarpeta(carpeta === k ? null : k)} role="button" tabIndex={0}>
                      <Icon name="book" size={20} />
                      <b>{n}</b><span>{l}</span>
                    </div>
                  );
                })}
              </div>
              {carpeta && (
                <div className="mt-archivos">
                  <SubjectFiles files={files.filter((f) => (f.folder || "material") === carpeta)} accent={acc}
                    onChange={(v) => set((st) => { const sb = st.subjects.find((x) => x.id === subjectId); sb.files = [...(sb.files || []).filter((f) => (f.folder || "material") !== carpeta), ...v.map((f) => ({ ...f, folder: f.folder || carpeta }))]; })} />
                </div>
              )}
            </Sec>
          </div>
        </div>
      </div>

      {temaHoja && <TemaHoja subject={s} tema={temaHoja} unidad={(unidades.find((u) => u.id === temaHoja.unidadId) || {}).name || ""} onUpdate={(p) => upTema(temaHoja.id, p)} onClose={() => setHoja(null)} />}
      {estudiando && <Estudio subjectId={s.id} onCerrar={cerrarEstudio} onPlanificar={() => { setEstudiando(false); setPlanner(true); }} />}
      {editar && <SubjectModal subject={s} onClose={() => setEditar(false)} />}
    </div>
  );
};

export { SubjectView };
