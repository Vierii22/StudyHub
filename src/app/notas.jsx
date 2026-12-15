import React from 'react';

import { Icon } from './icons.jsx';
import { useStore, toast, DEFAULT_EVAL, PASSING, subjectPromedio, deriveEstado, isSubjectDone } from './store.jsx';
import { PromoResumen } from './promo.jsx';
import { Modal, Field, Seg, Toggle, Hubby } from './ui.jsx';

/* ============================================================
   NOTAS DEL CUATRIMESTRE (DESIGN.md punto 8)
   Una tarjeta por materia con su recorrido de evaluación,
   estado derivado, y animaciones al aprobar/promocionar.
   ============================================================ */

const ESTADO_META = {
  cursando:     { label: "Cursando",            color: "var(--tx-2)",    bg: "var(--off)" },
  regular:      { label: "Regular · falta final", color: "var(--org-deep)", bg: "var(--org-bg)" },
  recuperar:    { label: "A recuperar",         color: "var(--org-deep)", bg: "var(--org-bg)" },
  aprobada:     { label: "Aprobada",            color: "#2f5e10",        bg: "var(--green-bg)" },
  promocionada: { label: "Promocionada",        color: "#2f5e10",        bg: "var(--green-bg)" },
};

const gradeKeys = (ev) => [
  ...Array.from({ length: ev.parciales || 0 }, (_, i) => ({ k: "p" + (i + 1), label: `Parcial ${i + 1}` })),
  ...(ev.coloquio ? [{ k: "coloquio", label: "Coloquio" }] : []),
  ...(ev.final ? [{ k: "final", label: "Final" }] : []),
];

/* ---------- stepper −/valor/+ (reemplaza el input numérico con flechas) ---------- */
const Stepper = ({ value, onChange, min = 1, max = 10, step = 0.5 }) => {
  const round = (n) => Math.round(n * 10) / 10;
  return (
    <div className="stepper">
      <button type="button" aria-label="Menos" onClick={() => onChange(round(Math.max(min, value - step)))}>−</button>
      <span className="val">{value}</span>
      <button type="button" aria-label="Más" onClick={() => onChange(round(Math.min(max, value + step)))}>+</button>
    </div>
  );
};

/* ---------- modal de esquema de evaluación (⚙️) ---------- */
const EvalConfigModal = ({ subject, onClose, onSave }) => {
  const [ev, setEv] = React.useState({ ...DEFAULT_EVAL, ...subject.eval, promo: { ...DEFAULT_EVAL.promo, ...(subject.eval?.promo || {}) } });
  const up = (k, v) => setEv(x => ({ ...x, [k]: v }));
  const upPromo = (k, v) => setEv(x => ({ ...x, promo: { ...x.promo, [k]: v } }));
  return (
    <Modal title="Esquema de evaluación" sub={subject.name} icon="gear" onClose={onClose}
      footer={<><span className="link" style={{ color: "var(--tx-3)" }} onClick={onClose}>Cancelar</span>
        <button className="btn btn-primary" onClick={() => { onSave(ev); onClose(); }}>Guardar</button></>}>
      <Field label="Parciales">
        <Seg opts={[{ id: 1, label: "1" }, { id: 2, label: "2" }, { id: 3, label: "3" }]} value={ev.parciales} onChange={v => up("parciales", Number(v))} />
      </Field>
      {ev.parciales >= 2 && (
        <Field label="Para aprobar la cursada" hint="cómo cuentan los parciales">
          <Seg opts={[{ id: "ambos", label: "Aprobar los 2" }, { id: "promedio", label: "Promediando" }]} value={ev.aprobaModo || "ambos"} onChange={v => up("aprobaModo", v)} />
          <div className="small" style={{ color: "var(--tx-3)", marginTop: 8, lineHeight: 1.45 }}>
            {(ev.aprobaModo || "ambos") === "promedio"
              ? `El promedio de los parciales tiene que dar ${PASSING} o más — podés compensar uno bajo con otro alto.`
              : `Cada parcial tiene que ser ${PASSING} o más por separado.`}
          </div>
        </Field>
      )}
      <Field label="Coloquio">
        <div className="row between"><span className="small">¿Esta materia tiene coloquio?</span><Toggle on={ev.coloquio} onChange={v => up("coloquio", v)} /></div>
      </Field>
      <Field label="Final">
        <div className="row between"><span className="small">¿Esta materia tiene final?</span><Toggle on={ev.final} onChange={v => up("final", v)} /></div>
      </Field>
      <Field label="Promoción" hint="siempre se puede marcar a mano en la tarjeta">
        <div className="row between" style={{ marginBottom: ev.promo.on ? 12 : 0 }}><span className="small">¿Se puede promocionar?</span><Toggle on={ev.promo.on} onChange={v => upPromo("on", v)} /></div>
        {ev.promo.on && <>
          <Seg opts={[{ id: "promedio", label: "Promedio" }, { id: "parciales", label: "Todos ≥ X" }, { id: "manual", label: "Manual" }]} value={ev.promo.mode} onChange={v => upPromo("mode", v)} />
          {ev.promo.mode !== "manual" && (
            <div className="row" style={{ gap: 12, marginTop: 12, alignItems: "center" }}>
              <span className="small">Umbral</span>
              <Stepper value={ev.promo.threshold ?? 7} min={1} max={10} step={0.5} onChange={v => upPromo("threshold", v)} />
              <span className="small" style={{ color: "var(--tx-3)" }}>{ev.promo.mode === "parciales" ? "cada parcial ≥ este valor" : "promedio ≥ este valor"}</span>
            </div>
          )}
        </>}
      </Field>
      <Field label="Promedio final" hint="mostrar el promedio en la tarjeta">
        <div className="row between"><span className="small">¿Mostrar promedio?</span><Toggle on={ev.promedioOn} onChange={v => up("promedioOn", v)} /></div>
      </Field>
    </Modal>
  );
};

/* ---------- tarjeta de una materia ---------- */
const GRADE_INPUT_STYLE = { background: "var(--field)", border: "1px solid var(--line)", borderRadius: 9, padding: "8px 10px", color: "var(--tx-2)", fontFamily: "var(--font-body)", fontSize: 14, fontWeight: 600, width: "100%" };

const SubjectNoteCard = ({ s, onGrade, onPromoManual, onOpenConfig }) => {
  const ev = s.eval || DEFAULT_EVAL;
  const estado = deriveEstado(s);
  const meta = ESTADO_META[estado];
  const keys = gradeKeys(ev);
  const promedio = ev.promedioOn ? subjectPromedio(s) : null;
  const showPromedioBadge = promedio != null && (estado === "aprobada" || estado === "promocionada");
  const [openRec, setOpenRec] = React.useState({}); /* qué parciales muestran su recuperatorio */

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ width: 9, height: 9, borderRadius: 99, background: s.color, flex: "0 0 auto" }} />
            <div style={{ fontWeight: 700, fontSize: 15.5, color: "var(--tx-1)" }}>{s.name}</div>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: meta.color, background: meta.bg, padding: "4px 11px", borderRadius: 20 }}>{meta.label}</span>
            {showPromedioBadge && <span style={{ fontSize: 11.5, fontWeight: 700, color: "#2f5e10", background: "var(--green-bg)", padding: "4px 11px", borderRadius: 20 }}>prom. {promedio}</span>}
          </div>
        </div>
        <div className="icon-btn" style={{ width: 30, height: 30, flex: "0 0 auto" }} title="Esquema de evaluación" onClick={onOpenConfig}><Icon name="gear" size={15} /></div>
      </div>

      {keys.length === 0
        ? <div className="small" style={{ color: "var(--tx-3)" }}>Sin evaluaciones configuradas — abrí el ⚙️ para definir el esquema.</div>
        : (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {keys.map(({ k, label }) => {
              const isParcial = /^p\d+$/.test(k);
              const recKey  = k + "r";
              const baseVal = s.grades?.[k];
              const recVal  = s.grades?.[recKey];
              const failed  = baseVal != null && baseVal !== "" && Number(baseVal) < PASSING;
              const showRec = isParcial && (openRec[k] || (recVal != null && recVal !== "") || failed);
              return (
                <div key={k} style={{ display: "flex", flexDirection: "column", gap: 5, flex: "1 1 90px", minWidth: 90 }}>
                  <span className="mono" style={{ fontSize: 9.5, color: "var(--tx-3)" }}>{label.toUpperCase()}</span>
                  <input type="number" min="1" max="10" step="0.5" placeholder="—"
                    value={baseVal ?? ""}
                    onChange={e => onGrade(k, e.target.value === "" ? null : Number(e.target.value))}
                    style={GRADE_INPUT_STYLE} />
                  {isParcial && !showRec && (
                    <button type="button" className="recu-add" onClick={() => setOpenRec(o => ({ ...o, [k]: true }))}>+ recuperatorio</button>
                  )}
                  {showRec && (
                    <div className="recu-row">
                      <span className="mono recu-lbl">RECU</span>
                      <input type="number" min="1" max="10" step="0.5" placeholder="—"
                        value={recVal ?? ""}
                        onChange={e => onGrade(recKey, e.target.value === "" ? null : Number(e.target.value))}
                        style={{ ...GRADE_INPUT_STYLE, padding: "6px 9px", fontSize: 13 }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

      <div className="row" style={{ gap: 8, marginTop: -2 }}>
        <span
          className="small"
          style={{ cursor: "pointer", color: s.promoManual ? "var(--org-deep)" : "var(--tx-3)", display: "flex", alignItems: "center", gap: 6 }}
          onClick={() => onPromoManual(!s.promoManual)}
        >
          <span style={{ width: 15, height: 15, borderRadius: 4, border: "1.5px solid currentColor", display: "grid", placeItems: "center" }}>
            {s.promoManual && <Icon name="check" size={10} />}
          </span>
          Marcar promocionada a mano
        </span>
      </div>
    </div>
  );
};

/* ---------- animación de festejo ---------- */
const CONFETTI_COLORS = ["#D9551F", "#F4A94E", "#3A332B", "#639922", "#96360F"];

const Celebration = ({ info, onClose }) => {
  /* el hook va ANTES del return condicional (reglas de React): hoy no rompía
     porque sin festejo no corría ningún hook, pero agregar otro arriba lo hacía
     reventar justo al aprobar una materia */
  const pieces = React.useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.5,
    dur: 1.6 + Math.random() * 1,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    rot: Math.random() * 360,
    size: 6 + Math.random() * 6,
  })), [info]);

  if (!info) return null;
  const isPromo = info.type === "promocionada";

  return (
    <div className="cele-overlay" onClick={onClose}>
      {isPromo && pieces.map((p, i) => (
        <span key={i} className="cele-confetti" style={{
          left: `${p.left}%`, background: p.color, width: p.size, height: p.size * 0.5,
          animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)`,
        }} />
      ))}
      <div className="cele-card" onClick={e => e.stopPropagation()}>
        <Hubby pose={isPromo ? "festejo" : "contento"} size={76} className="cele-hubby" />
        {isPromo ? (
          <div className="cele-stamp">PROMOCIONADA<span>promedio {info.promedio}</span></div>
        ) : (
          <>
            <svg className="cele-check" viewBox="0 0 52 52">
              <circle cx="26" cy="26" r="23" fill="none" stroke="#3B6D11" strokeWidth="3" />
              <path fill="none" stroke="#3B6D11" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" d="M15 27l7 7 16-16" />
            </svg>
            <div className="cele-title">¡Aprobada!</div>
          </>
        )}
        <div className="small" style={{ marginTop: 6, color: "var(--tx-2)" }}>{info.subjectName}</div>
        <div className="row" style={{ gap: 10, marginTop: 18, justifyContent: "center" }}>
          <button className="btn btn-secondary btn-sm" onClick={() => onClose(true)}>Repetir</button>
          <button className="btn btn-primary btn-sm" onClick={() => onClose(false)}>Cerrar</button>
        </div>
      </div>
    </div>
  );
};

/* ---------- avance por materia (temas estudiados / resumidos) ---------- */
const AvanceMaterias = ({ subjects, onOpenSubject }) => {
  const [open, setOpen] = React.useState({});
  const rows = subjects.map(s => {
    const ts = s.lists?.temas || [];
    const est = ts.filter(t => t.estudiado).length, res = ts.filter(t => t.resumido).length;
    return { s, ts, est, res, pct: ts.length ? Math.round(est / ts.length * 100) : 0 };
  }).filter(r => r.ts.length > 0);
  if (!rows.length) return null;
  return (
    <div style={{ marginTop: 28 }}>
      <div className="row between" style={{ alignItems: "baseline", marginBottom: 6 }}>
        <div className="h2">Avance por materia</div>
        <span className="small" style={{ color: "var(--tx-3)" }}>tocá para ver detalle</span>
      </div>
      <div className="row" style={{ gap: 14, marginBottom: 12, fontSize: 12, fontWeight: 700, color: "var(--tx-2)" }}>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 6, borderRadius: 3, background: "color-mix(in oklch, var(--acc) 35%, #fff)" }} />Resumido</span>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 6, borderRadius: 3, background: "var(--acc)" }} />Estudiado</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {rows.map(({ s, ts, est, res, pct }) => {
          const on = !!open[s.id];
          return (
            <div key={s.id} className="card" style={{ padding: 0, overflow: "hidden" }}>
              <div role="button" tabIndex={0} aria-expanded={on} style={{ padding: "14px 16px", cursor: "pointer" }}
                onClick={() => setOpen(o => ({ ...o, [s.id]: !o[s.id] }))}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(o => ({ ...o, [s.id]: !o[s.id] })); } }}>
                <div className="row between" style={{ gap: 10 }}>
                  <span className="row" style={{ gap: 8, minWidth: 0, fontWeight: 700, fontSize: 15 }}>
                    <span style={{ width: 9, height: 9, borderRadius: 99, background: s.color, flex: "0 0 auto" }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</span>
                  </span>
                  <span style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
                </div>
                <div style={{ position: "relative", marginTop: 10, height: 6, borderRadius: 3, background: "var(--line)", overflow: "hidden" }}>
                  <div style={{ position: "absolute", inset: 0, width: `${Math.round(res / ts.length * 100)}%`, background: "color-mix(in oklch, var(--acc) 35%, #fff)", borderRadius: 3 }} />
                  <div style={{ position: "absolute", inset: 0, width: `${pct}%`, background: "var(--acc)", borderRadius: 3 }} />
                </div>
                <div className="small" style={{ marginTop: 8, color: "var(--tx-2)" }}>{est}/{ts.length} estudiados · {res} resumidos</div>
              </div>
              {on && (
                <div style={{ padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: 2 }}>
                  {ts.map(t => (
                    <div key={t.id} className="row" style={{ gap: 10, minHeight: 38, padding: "0 6px" }}>
                      <span style={{ width: 9, height: 9, borderRadius: 99, flex: "0 0 auto", background: t.estudiado ? "var(--acc)" : t.resumido ? "color-mix(in oklch, var(--acc) 35%, #fff)" : "var(--line-2)" }} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600 }}>{t.t}</span>
                      <span className="small" style={{ color: "var(--tx-3)", whiteSpace: "nowrap" }}>{t.estudiado ? "Estudiado" : t.resumido ? "Resumido" : "Pendiente"}</span>
                    </div>
                  ))}
                  {onOpenSubject && <button className="btn btn-primary btn-sm" style={{ marginTop: 8, alignSelf: "stretch" }} onClick={() => onOpenSubject(s.id)}>Editar temas en la materia</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ---------- pantalla principal ---------- */
const Notas = ({ onNav, onOpenSubject }) => {
  const [data, set] = useStore();
  const subjects = data.subjects || [];
  const [configFor, setConfigFor] = React.useState(null);
  const [celebrate, setCelebrate] = React.useState(null);
  const [replayInfo, setReplayInfo] = React.useState(null);

  const counts = subjects.reduce((acc, s) => {
    const e = deriveEstado(s);
    if (e === "promocionada") acc.promo++;
    else if (e === "aprobada") acc.aprobadas++;
    else acc.curso++;
    return acc;
  }, { promo: 0, aprobadas: 0, curso: 0 });

  const maybeCelebrate = (s, prevEstado, nextEstado) => {
    if (nextEstado === prevEstado) return;
    if (nextEstado === "promocionada" && prevEstado !== "promocionada") {
      const info = { type: "promocionada", subjectName: s.name, promedio: subjectPromedio({ ...s }) };
      setCelebrate(info); setReplayInfo(info);
    } else if (nextEstado === "aprobada" && !["aprobada", "promocionada"].includes(prevEstado)) {
      const info = { type: "aprobada", subjectName: s.name };
      setCelebrate(info); setReplayInfo(info);
    }
  };

  const setGrade = (s, k, v) => {
    const prevEstado = deriveEstado(s);
    set(st => { const sub = st.subjects.find(x => x.id === s.id); sub.grades = { ...(sub.grades || {}), [k]: v }; });
    const next = { ...s, grades: { ...(s.grades || {}), [k]: v } };
    maybeCelebrate(s, prevEstado, deriveEstado(next));
  };

  const setPromoManual = (s, v) => {
    const prevEstado = deriveEstado(s);
    set(st => { st.subjects.find(x => x.id === s.id).promoManual = v; });
    maybeCelebrate(s, prevEstado, deriveEstado({ ...s, promoManual: v }));
    if (v) toast(`${s.name} marcada como promocionada`);
  };

  const saveEval = (s, ev) => {
    set(st => { st.subjects.find(x => x.id === s.id).eval = ev; });
    toast("Esquema actualizado");
  };

  return (
    <div className="page page-cozy">
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="h2">Notas del cuatrimestre</div>
          <div className="small" style={{ marginTop: 4, color: "var(--tx-2)" }}>
            {counts.promo} promocionadas · {counts.aprobadas} aprobadas · {counts.curso} en curso
          </div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button className="btn-soft" onClick={() => onNav && onNav("finales")}><Icon name="flag" size={14} /> Finales</button>
          <button className="btn-soft" onClick={() => onNav && onNav("correlatividades")}><Icon name="space" size={14} /> Plan de correlatividades</button>
        </div>
      </div>

      {subjects.length > 0 && <PromoResumen subjects={subjects} />}

      {subjects.length === 0 ? (
        <div className="empty"><div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}><Hubby pose="idle" size={92} /><div className="h3" style={{ marginTop: 10 }}>Todavía no tenés materias</div><div className="small" style={{ marginTop: 6 }}>Creá tu primera materia desde Facultad.</div></div></div>
      ) : (() => {
        const activas    = subjects.filter(s => !isSubjectDone(s));
        const terminadas = subjects.filter(s =>  isSubjectDone(s));
        const gridCols = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 };
        const renderCard = (s) => (
          <SubjectNoteCard key={s.id} s={s}
            onGrade={(k, v) => setGrade(s, k, v)}
            onPromoManual={v => setPromoManual(s, v)}
            onOpenConfig={() => setConfigFor(s)} />
        );
        return (
          <>
            <div style={gridCols}>{activas.map(renderCard)}</div>
            {terminadas.length > 0 && (
              <div className="subj-done-sec">
                <div className="subj-done-head">
                  <span className="mono" style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".1em", color: "var(--tx-3)" }}>TERMINADAS</span>
                  <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
                  <span className="mono" style={{ fontSize: 11, color: "var(--tx-3)" }}>{terminadas.length}</span>
                </div>
                <div style={gridCols}>{terminadas.map(renderCard)}</div>
              </div>
            )}
          </>
        );
      })()}

      {subjects.length > 0 && <AvanceMaterias subjects={subjects} onOpenSubject={onOpenSubject} />}

      {configFor && <EvalConfigModal subject={configFor} onClose={() => setConfigFor(null)} onSave={ev => saveEval(configFor, ev)} />}

      <Celebration
        info={celebrate}
        onClose={(repeat) => { setCelebrate(null); if (repeat) setTimeout(() => setCelebrate(replayInfo), 50); }}
      />
    </div>
  );
};

export { Notas };
