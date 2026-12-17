import React from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';

import { Icon } from './icons.jsx';
import { useStore, uid, toast, deriveCourseStatus, deriveEstado } from './store.jsx';
import { Btn, Modal, Field, Seg, PageHead } from './ui.jsx';
import { planAModelo, planesOfrecibles, norm } from './planes.js';
import { CarreraResumen } from './carreraResumen.jsx';
import '../correl.css';
import { supabase } from '../supabase.js';

/* estado de una materia de Facultad → estado base del plan */
const estadoToBase = (e) => (e === "aprobada" || e === "promocionada") ? "aprobada" : e === "regular" ? "regularizada" : e === "cursando" ? "cursando" : "no_cursada";

/* ============================================================
   MAPA DE CORRELATIVIDADES — BETA (Fase 10, DESIGN.md "Pendientes")
   Un solo lienzo zoomeable (pan/zoom con react-zoom-pan-pinch).
   Lo único que debe andar perfecto: "¿puedo cursarla?" con motivo
   (deriveCourseStatus, en store.jsx).
   ============================================================ */

const BASE_OPTS = [
  { id: "no_cursada",   label: "No cursada" },
  { id: "cursando",     label: "Cursando" },
  { id: "regularizada", label: "Regularizada" },
  { id: "aprobada",     label: "Aprobada" },
];
const SEM_OPTS = [{ id: "1", label: "1º cuat." }, { id: "2", label: "2º cuat." }, { id: "anual", label: "Anual" }];

const STATUS_META = {
  aprobada:     { label: "Aprobada",      color: "#2f5e10", bg: "var(--green-bg)", border: "var(--green)" },
  regularizada: { label: "Regularizada",  color: "var(--org-deep)", bg: "var(--org-bg)", border: "var(--org)" },
  cursando:     { label: "Cursando",      color: "var(--org-deep)", bg: "var(--org-bg)", border: "var(--org)" },
  disponible:   { label: "Podés cursarla",color: "var(--ink)",  bg: "var(--card)", border: "var(--line-2)" },
  bloqueada:    { label: "Bloqueada",     color: "var(--tx-3)", bg: "var(--off)", border: "var(--line)" },
};

const COL_W = 200, ROW_H = 92, YEAR_PAD = 40;

/* el año puede venir como texto libre ("1°", "primero", "") → lo llevamos a 1-9 */
const normYear = (v) => { const n = parseInt(String(v ?? "").replace(/[^0-9]/g, ""), 10); return (n >= 1 && n <= 9) ? n : 1; };

/* posiciona cada materia: x por año, y apilado dentro del año */
function layout(subjects) {
  const byYear = {};
  subjects.forEach(s => { const y = normYear(s.year); (byYear[y] ||= []).push(s); });
  const pos = {};
  Object.entries(byYear).forEach(([year, list]) => {
    list.forEach((s, i) => {
      pos[s.id] = { x: (Number(year) - 1) * (COL_W + YEAR_PAD) + YEAR_PAD, y: i * ROW_H + 70 };
    });
  });
  return pos;
}

/* ---------- modal de configuración de una materia del plan ---------- */
const PlanSubjectModal = ({ subject, allSubjects, onClose, onSave, onDelete, onLink }) => {
  const [f, setF] = React.useState(subject || { name: "", year: "1", semester: "1", base: "no_cursada", correlativas: { cursar: [], final: [] } });
  const up = (k, v) => setF(x => ({ ...x, [k]: v }));
  const others = allSubjects.filter(s => s.id !== f.id);

  const addCorrel = (kind) => {
    if (!others.length) return toast("Primero cargá otra materia para poder vincularla");
    const cur = f.correlativas[kind] || [];
    up("correlativas", { ...f.correlativas, [kind]: [...cur, { id: others[0].id, req: "regular", tipo: "fuerte" }] });
  };
  const updCorrel = (kind, i, patch) => {
    const cur = [...(f.correlativas[kind] || [])];
    cur[i] = { ...cur[i], ...patch };
    up("correlativas", { ...f.correlativas, [kind]: cur });
  };
  const rmCorrel = (kind, i) => {
    up("correlativas", { ...f.correlativas, [kind]: f.correlativas[kind].filter((_, j) => j !== i) });
  };

  const CorrelList = ({ kind, label }) => (
    <Field label={label}>
      <div style={{ display: "grid", gap: 8 }}>
        {(f.correlativas[kind] || []).map((c, i) => (
          <div key={i} className="row" style={{ gap: 8 }}>
            <select className="input" style={{ flex: 1 }} value={c.id} onChange={e => updCorrel(kind, i, { id: e.target.value })}>
              {others.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <select className="input" style={{ width: 130, flex: "0 0 auto" }} value={c.req} onChange={e => updCorrel(kind, i, { req: e.target.value })}>
              <option value="regular">Regularizada</option>
              <option value="final">Final aprobado</option>
            </select>
            <select className="input" style={{ width: 100, flex: "0 0 auto" }} value={c.tipo} onChange={e => updCorrel(kind, i, { tipo: e.target.value })}>
              <option value="fuerte">Fuerte</option>
              <option value="debil">Débil</option>
            </select>
            <div className="icon-btn" onClick={() => rmCorrel(kind, i)}><Icon name="x" size={14} /></div>
          </div>
        ))}
        <button className="addbtn" onClick={() => addCorrel(kind)}><Icon name="plus" size={15} /> Agregar correlativa</button>
      </div>
    </Field>
  );

  return (
    <Modal title={subject ? "Editar materia del plan" : "Nueva materia del plan"} icon="space" onClose={onClose} wide
      footer={<><span className="link" style={{ color: subject ? "var(--org-deep)" : "var(--tx-3)" }} onClick={() => subject ? onDelete(f.id) : onClose()}>{subject ? "Eliminar" : "Cancelar"}</span><Btn variant="primary" onClick={() => { if (!f.name.trim()) return toast("Poné un nombre"); onSave({ ...f, id: f.id || uid() }); }}>Guardar</Btn></>}>
      <div style={{ display: "grid", gap: 14 }}>
        <Field label="Nombre *"><input className="input" value={f.name} onChange={e => up("name", e.target.value)} autoFocus /></Field>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <Field label="Año"><Seg opts={[1, 2, 3, 4, 5].map(y => ({ id: String(y), label: String(y) }))} value={f.year} onChange={v => up("year", v)} /></Field>
          <Field label="Cuatrimestre"><Seg opts={SEM_OPTS} value={f.semester} onChange={v => up("semester", v)} /></Field>
        </div>
        <Field label="Estado"><Seg opts={BASE_OPTS} value={f.base} onChange={v => up("base", v)} /></Field>
        {subject && onLink && (
          <button className="btn-soft" style={{ width: "100%", justifyContent: "center" }} onClick={() => onLink(subject.id)}>
            <Icon name="space" size={15} /> Elegir correlativas tocando el mapa
          </button>
        )}
        <CorrelList kind="cursar" label="Correlativas para CURSAR" />
        <CorrelList kind="final" label="Correlativas para RENDIR EL FINAL" />
      </div>
    </Modal>
  );
};

/* ---------- nodo de materia ---------- */
/* linkState: null | "source" | "fuerte" | "debil" — resalta durante el modo vincular */
const SubjectNode = ({ s, computed, pos, onClick, linkState, linkingMode }) => {
  const meta = STATUS_META[computed.status];
  const ring = linkState === "source" ? "0 0 0 3px var(--ink)"
    : linkState === "fuerte" ? "0 0 0 3px var(--org)"
    : linkState === "debil" ? "0 0 0 3px var(--org-2)"
    : "none";
  const dim = linkingMode && !linkState;
  return (
    <div
      onClick={onClick}
      title={linkingMode ? "" : (computed.reason || "")}
      className="plan-node"
      style={{
        position: "absolute", left: pos.x, top: pos.y, width: COL_W - 24,
        background: meta.bg, border: `1.5px solid ${meta.border}`, borderRadius: 12,
        padding: "10px 12px", cursor: "pointer",
        boxShadow: ring === "none" ? "0 2px 0 rgba(22,20,28,.08)" : `${ring}, 0 2px 0 rgba(22,20,28,.08)`,
        opacity: dim ? 0.5 : 1, transition: "box-shadow .14s ease, opacity .14s ease",
      }}
    >
      <div className="row between" style={{ marginBottom: 4 }}>
        <span className="mono" style={{ fontSize: 9, color: "var(--tx-3)" }}>{s.semester === "anual" ? "ANUAL" : `${s.semester}º CUAT.`}</span>
        {linkState === "fuerte" && <span className="mono" style={{ fontSize: 9, fontWeight: 700, color: "var(--org)" }}>FUERTE</span>}
        {linkState === "debil" && <span className="mono" style={{ fontSize: 9, fontWeight: 700, color: "var(--org-deep)" }}>DÉBIL</span>}
        {linkState === "source" && <span className="mono" style={{ fontSize: 9, fontWeight: 700, color: "var(--ink)" }}>ESTA</span>}
        {!linkingMode && computed.status === "bloqueada" && <Icon name="x" size={11} color="var(--tx-3)" />}
      </div>
      <div style={{ fontWeight: 700, fontSize: 13, lineHeight: 1.25, color: "var(--tx-1)" }}>{s.name}</div>
      <div style={{ fontSize: 10.5, fontWeight: 600, color: meta.color, marginTop: 5 }}>{meta.label}</div>
    </div>
  );
};

/* ---------- líneas de correlatividad (SVG) ---------- */
const CorrelLines = ({ subjects, positions }) => {
  const lines = [];
  subjects.forEach(s => {
    (s.correlativas?.cursar || []).forEach(c => {
      const from = positions[c.id], to = positions[s.id];
      if (!from || !to) return;
      lines.push({
        key: `${c.id}-${s.id}`,
        x1: from.x + (COL_W - 24) / 2, y1: from.y + 40,
        x2: to.x + (COL_W - 24) / 2, y2: to.y,
        dashed: c.tipo === "debil",
      });
    });
  });
  const maxX = Math.max(600, ...Object.values(positions).map(p => p.x + COL_W));
  const maxY = Math.max(400, ...Object.values(positions).map(p => p.y + ROW_H));
  return (
    <svg width={maxX} height={maxY} style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none" }}>
      {lines.map(l => (
        <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}
          stroke="var(--tx-2)" strokeWidth="1.5" strokeDasharray={l.dashed ? "5,4" : "none"} opacity="0.55" />
      ))}
    </svg>
  );
};

/* ---------- modal de carga rápida (varias materias de una) ---------- */
const BulkAddModal = ({ onClose, onAdd }) => {
  const [text, setText] = React.useState("");
  const [year, setYear] = React.useState("1");
  const submit = () => {
    const names = text.split("\n").map(l => l.trim()).filter(Boolean);
    if (!names.length) return toast("Escribí al menos una materia");
    onAdd(names, year);
  };
  return (
    <Modal title="Cargar varias materias" icon="layers" onClose={onClose}
      footer={<><span className="link" style={{ color: "var(--tx-3)", cursor: "pointer" }} onClick={onClose}>Cancelar</span><Btn variant="primary" onClick={submit}>Agregar</Btn></>}>
      <div style={{ display: "grid", gap: 14 }}>
        <Field label="Año de estas materias"><Seg opts={[1, 2, 3, 4, 5].map(y => ({ id: String(y), label: String(y) }))} value={year} onChange={setYear} /></Field>
        <Field label="Una materia por línea">
          <textarea className="input" rows={8} value={text} onChange={e => setText(e.target.value)}
            placeholder={"Álgebra\nAnálisis Matemático I\nIntroducción a la Programación"}
            style={{ resize: "vertical", fontFamily: "var(--font-body)", lineHeight: 1.7 }} />
        </Field>
        <div className="small" style={{ color: "var(--tx-3)" }}>Después las vinculás tocando cada una en el mapa. Podés repetir esto por cada año.</div>
      </div>
    </Modal>
  );
};

/* ---------- avisar un error del plan: el alumno lo corrige en su mapa y a nosotros
   nos llega para revisar el plan oficial (va a la tabla feedback, sección "plan") ---------- */
const AvisoPlanModal = ({ carrera, onClose }) => {
  const [text, setText] = React.useState("");
  const [enviando, setEnviando] = React.useState(false);
  const enviar = async () => {
    if (!text.trim()) return toast("Contanos qué está mal");
    setEnviando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const nombre = carrera ? `${carrera.sigla || ""} ${carrera.carrera || ""} ${carrera.plan ? "(plan " + carrera.plan + ")" : ""}`.trim() : "plan armado a mano";
      const { error } = await supabase.from("feedback").insert({
        type: "sugerencia", section: "plan-correlativas", message: `[Plan: ${nombre}] ${text.trim()}`,
        user_id: session?.user?.id ?? null, created_at: new Date().toISOString(),
      });
      if (error) throw error;
      toast("¡Gracias! Lo revisamos y corregimos el plan.");
      onClose();
    } catch (e) { toast("No se pudo enviar. Probá de nuevo."); }
    setEnviando(false);
  };
  return (
    <Modal title="¿Algo está mal en tu plan?" icon="flag" onClose={onClose}
      footer={<><span className="link" style={{ color: "var(--tx-3)", cursor: "pointer" }} onClick={onClose}>Cancelar</span><Btn variant="primary" onClick={enviar} disabled={enviando}>{enviando ? "Enviando…" : "Enviar"}</Btn></>}>
      <div style={{ display: "grid", gap: 14 }}>
        <div className="small" style={{ color: "var(--tx-2)", lineHeight: 1.55 }}>
          Vos ya lo podés arreglar en tu mapa: tocá la materia y cambiale las correlativas. Si el error es del plan de tu carrera, contanos y lo corregimos para todos.
        </div>
        <Field label="Qué está mal">
          <textarea className="input" rows={6} value={text} onChange={e => setText(e.target.value)} maxLength={1500}
            placeholder={"Ej: Para cursar Física II no hace falta Análisis I, alcanza con Álgebra regularizada."}
            style={{ resize: "vertical", fontFamily: "var(--font-body)", lineHeight: 1.6 }} />
        </Field>
      </div>
    </Modal>
  );
};

/* ---------- pantalla principal ---------- */
/* ---------- elegir carrera (planes de public/planes) ---------- */
const CarreraModal = ({ tiene, onClose, onPick }) => {
  const [lista, setLista] = React.useState(null);
  const [err, setErr] = React.useState(false);
  const [q, setQ] = React.useState("");
  React.useEffect(() => {
    fetch("/planes/index.json").then(r => r.json()).then(j => setLista(planesOfrecibles(j))).catch(() => setErr(true));
  }, []);
  const ql = norm(q);
  const ver = (lista || []).filter(p => !ql || norm(`${p.universidad} ${p.sigla} ${p.carrera} ${p.facultad}`).includes(ql));
  return (
    <Modal title="Elegí tu carrera" icon="layers" onClose={onClose}
      footer={<span className="link" style={{ color: "var(--tx-3)" }} onClick={onClose}>Cancelar</span>}>
      <div style={{ display: "grid", gap: 12 }}>
        <input className="input" placeholder="Buscá tu universidad o carrera" value={q} onChange={e => setQ(e.target.value)} />
        {err && <div className="small">No pude cargar la lista. Revisá tu conexión.</div>}
        {lista && !ver.length && <div className="small">Todavía no tenemos ese plan cargado. Podés armar el tuyo con "Nueva materia" o "Cargar varias".</div>}
        {ver.map(p => (
          <button key={p.archivo} className="chat-fn" onClick={() => onPick(p)} style={{ alignItems: "center" }}>
            <div style={{ flex: 1, textAlign: "left" }}>
              <div className="h3">{p.carrera}</div>
              <div className="small">{p.universidad} · {p.facultad} · plan {p.plan} · {p.materias} materias</div>
            </div>
            <span className="chip" style={{ flex: "0 0 auto" }}>{p.estado === "verificado" ? "Verificado" : "Cargado"}</span>
          </button>
        ))}
        {tiene > 0 && <div className="small" style={{ color: "var(--tx-3)" }}>Ojo: esto reemplaza el mapa actual. Las materias que ya tenés en Facultad conservan su estado.</div>}
      </div>
    </Modal>
  );
};

const Correlatividades = ({ onBack }) => {
  const [data, set] = useStore();
  const subjects = data.plan.subjects;
  const [vista, setVista] = React.useState(subjects.length ? "cursar" : "mapa");
  const car = data.plan?.carrera;
  const carreraNombre = car ? [car.carrera, car.sigla].filter(Boolean).join(" · ") : "Tu plan de estudios";
  const [modal, setModal] = React.useState(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [linking, setLinking] = React.useState(null); /* { id, kind: 'cursar'|'final' } */
  const [carreraOpen, setCarreraOpen] = React.useState(false);
  const [avisoOpen, setAvisoOpen] = React.useState(false);
  /* ojo: el store muta data.plan.subjects in-place (misma referencia),
     por eso NO se memoiza en base a `subjects` — un useMemo con esa
     dependencia queda stale después de agregar/editar una materia. */
  const positions = layout(subjects);
  const computedAll = {};
  subjects.forEach(s => { computedAll[s.id] = deriveCourseStatus(s, subjects); });

  const years = [...new Set(subjects.map(s => normYear(s.year)))].sort((a, b) => a - b);
  const maxYear = Math.max(5, ...years);

  const saveSubject = (subj) => {
    set(s => {
      const idx = s.plan.subjects.findIndex(x => x.id === subj.id);
      if (idx >= 0) s.plan.subjects[idx] = subj; else s.plan.subjects.push(subj);
    });
    toast("Guardado");
    setModal(null);
  };
  const deleteSubject = (id) => {
    set(s => { s.plan.subjects = s.plan.subjects.filter(x => x.id !== id); });
    if (linking?.id === id) setLinking(null);
    toast("Eliminada");
    setModal(null);
  };

  /* traer las materias que ya existen en Facultad (nombre, año y estado) */
  const importFromFacultad = () => {
    const src = data.subjects || [];
    if (!src.length) return toast("No tenés materias en Facultad todavía");
    let added = 0;
    set(s => {
      const existing = new Set(s.plan.subjects.map(x => (x.name || "").toLowerCase().trim()));
      src.forEach(sub => {
        const key = (sub.name || "").toLowerCase().trim();
        if (!key || existing.has(key)) return;
        existing.add(key);
        s.plan.subjects.push({ id: uid(), name: sub.name, year: String(normYear(sub.year)), semester: "1", base: estadoToBase(deriveEstado(sub)), correlativas: { cursar: [], final: [] } });
        added++;
      });
    });
    toast(added ? `${added} materia${added !== 1 ? "s" : ""} traída${added !== 1 ? "s" : ""} ✓` : "Ya estaban todas cargadas");
  };

  /* cargar el plan oficial de una carrera (public/planes): reemplaza el mapa, conservando el estado de las materias que ya tenés en Facultad */
  const cargarCarrera = async (p) => {
    try {
      const r = await fetch(`/planes/${p.archivo}`);
      if (!r.ok) throw new Error("http " + r.status);
      const plan = await r.json();
      const estados = {};
      (data.subjects || []).forEach(sub => { estados[norm(sub.name)] = deriveEstado(sub); });
      /* lo que ya marcaste a mano en el mapa también se respeta */
      (data.plan.subjects || []).forEach(x => { if (x.base && x.base !== "no_cursada" && !estados[norm(x.name)]) estados[norm(x.name)] = x.base === "aprobada" ? "aprobada" : x.base === "regularizada" ? "regular" : "cursando"; });
      const mapa = planAModelo(plan, estados);
      set(s => { s.plan.subjects = mapa; s.plan.carrera = { archivo: p.archivo, sigla: p.sigla, carrera: p.carrera, plan: p.plan, estado: p.estado }; });
      setCarreraOpen(false);
      setVista("cursar"); toast(`Cargué ${mapa.length} materias de ${p.carrera} ✓`);
    } catch (e) { toast("No pude cargar el plan. Probá de nuevo."); }
  };

  /* agregar varias de una (del modal de carga rápida) */
  const addBulk = (names, year) => {
    set(s => {
      const existing = new Set(s.plan.subjects.map(x => (x.name || "").toLowerCase().trim()));
      names.forEach(n => {
        const key = n.toLowerCase().trim();
        if (existing.has(key)) return;
        existing.add(key);
        s.plan.subjects.push({ id: uid(), name: n, year: String(year), semester: "1", base: "no_cursada", correlativas: { cursar: [], final: [] } });
      });
    });
    setBulkOpen(false);
    toast("Materias agregadas ✓");
  };

  /* modo vincular: tocar una materia la cicla fuerte → débil → sacada */
  const cycleCorrel = (targetId) => {
    if (!linking || targetId === linking.id) return;
    set(s => {
      const srcS = s.plan.subjects.find(x => x.id === linking.id);
      if (!srcS) return;
      if (!srcS.correlativas) srcS.correlativas = { cursar: [], final: [] };
      const arr = srcS.correlativas[linking.kind] || (srcS.correlativas[linking.kind] = []);
      const idx = arr.findIndex(c => c.id === targetId);
      if (idx < 0) arr.push({ id: targetId, req: "regular", tipo: "fuerte" });
      else if (arr[idx].tipo === "fuerte") arr[idx] = { ...arr[idx], tipo: "debil" };
      else arr.splice(idx, 1);
    });
  };
  const linkStateFor = (nodeId) => {
    if (!linking) return null;
    if (nodeId === linking.id) return "source";
    const srcS = subjects.find(x => x.id === linking.id);
    const c = (srcS?.correlativas?.[linking.kind] || []).find(c => c.id === nodeId);
    return c ? c.tipo : null;
  };
  const linkingSubj = linking && subjects.find(x => x.id === linking.id);

  return (
    <div className="cx">
      <div className="cx-manchas" aria-hidden="true"><i /><i /></div>
      <div className="cx-volver">
        <button type="button" onClick={onBack} aria-label="Volver"><Icon name="chevL" size={18} /></button>
        <span>Tu carrera</span>
      </div>
      <div className="cx-tit">
        <span>{carreraNombre}</span>
        <h1>Correlativas</h1>
      </div>
      <div className="cx-tabs" role="tablist">
        {[["cursar", "Qué podés cursar"], ["traba", "Qué te traba"], ["mapa", "Mapa"]].map(([id, l]) => (
          <button key={id} type="button" role="tab" aria-selected={vista === id} className={vista === id ? "on" : ""} onClick={() => { setVista(id); setLinking(null); }}>{l}</button>
        ))}
      </div>

      {vista !== "mapa" && subjects.length > 0 && <CarreraResumen materias={subjects} tab={vista} />}

      {vista === "mapa" && subjects.length > 0 && (
        <div className="cx-herr">
          <button type="button" onClick={() => setCarreraOpen(true)}><Icon name="layers" size={15} />Mi carrera</button>
          <button type="button" onClick={importFromFacultad}><Icon name="download" size={15} />Traer de Materias</button>
          <button type="button" onClick={() => setBulkOpen(true)}><Icon name="list" size={15} />Cargar varias</button>
          <button type="button" onClick={() => setAvisoOpen(true)}><Icon name="flag" size={15} />Avisar un error</button>
          <button type="button" className="neg" onClick={() => setModal("new")}><Icon name="plus" size={15} />Nueva materia</button>
        </div>
      )}
      {vista === "mapa" && subjects.length > 0 && <p className="cx-intro">Tocá una materia para marcar si la aprobaste o la estás cursando, y para cambiar sus correlativas. Arrastrá para moverte y usá la rueda o dos dedos para acercar.</p>}

      {vista === "mapa" && linking && (
        <div className="plan-linkbar">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", minWidth: 0 }}>
            <Icon name="space" size={16} />
            <span style={{ fontSize: 13 }}>Correlativas de <b>{linkingSubj?.name}</b> para {linking.kind === "final" ? "rendir el FINAL" : "CURSAR"} — tocá las materias que van antes.</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span className="plan-legend"><i style={{ background: "var(--org)" }} />1 toque fuerte</span>
            <span className="plan-legend"><i style={{ background: "var(--org-2)" }} />2 débil</span>
            <span className="plan-legend"><i style={{ background: "rgba(244,237,224,.3)" }} />3 sacar</span>
            <div className="plan-kind">
              <button className={linking.kind === "cursar" ? "on" : ""} onClick={() => setLinking(l => ({ ...l, kind: "cursar" }))}>Cursar</button>
              <button className={linking.kind === "final" ? "on" : ""} onClick={() => setLinking(l => ({ ...l, kind: "final" }))}>Final</button>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setLinking(null)}>Listo</button>
          </div>
        </div>
      )}


      {subjects.length === 0 ? (
        <div className="cx-card cx-vaciocard">
          <div className="h3" style={{ marginBottom: 8 }}>Todavía no cargaste tu plan</div>
          <div className="small" style={{ marginBottom: 16, maxWidth: 420, marginLeft: "auto", marginRight: "auto" }}>Traé las materias que ya tenés en Materias, cargá varias juntas, o agregá una por una. Después vinculás las correlativas tocándolas en el mapa.</div>
          <div className="row" style={{ gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <Btn variant="primary" icon="layers" onClick={() => setCarreraOpen(true)}>Elegir mi carrera</Btn>
            <Btn variant="secondary" icon="layers" onClick={importFromFacultad}>Traer de Materias</Btn>
            <Btn variant="secondary" icon="plus" onClick={() => setBulkOpen(true)}>Cargar varias</Btn>
          </div>
        </div>
      ) : vista === "mapa" && (
        <div className="cx-mapa">
          <TransformWrapper minScale={0.3} maxScale={2} initialScale={0.6} limitToBounds={false}>
            <TransformComponent wrapperStyle={{ width: "100%", height: "100%" }}>
              <div style={{ position: "relative", padding: 24 }}>
                {Array.from({ length: maxYear }, (_, i) => i + 1).map(y => (
                  <div key={y} className="mono" style={{ position: "absolute", left: (y - 1) * (COL_W + YEAR_PAD) + YEAR_PAD, top: 20, fontSize: 11, color: "var(--org-deep)", fontWeight: 700 }}>
                    AÑO {y}
                  </div>
                ))}
                <CorrelLines subjects={subjects} positions={positions} />
                {subjects.map(s => (
                  <SubjectNode key={s.id} s={s} computed={computedAll[s.id]} pos={positions[s.id]}
                    linkingMode={!!linking} linkState={linkStateFor(s.id)}
                    onClick={() => linking ? cycleCorrel(s.id) : setModal(s)} />
                ))}
              </div>
            </TransformComponent>
          </TransformWrapper>
        </div>
      )}

      {modal && (
        <PlanSubjectModal
          subject={modal === "new" ? null : modal}
          allSubjects={subjects}
          onClose={() => setModal(null)}
          onSave={saveSubject}
          onDelete={deleteSubject}
          onLink={(id) => { setModal(null); setLinking({ id, kind: "cursar" }); }}
        />
      )}
      {avisoOpen && <AvisoPlanModal carrera={data.plan?.carrera} onClose={() => setAvisoOpen(false)} />}
      {carreraOpen && <CarreraModal tiene={subjects.length} onClose={() => setCarreraOpen(false)} onPick={cargarCarrera} />}
      {bulkOpen && <BulkAddModal onClose={() => setBulkOpen(false)} onAdd={addBulk} />}
    </div>
  );
};

export { Correlatividades };
