import React from 'react';
import { Icon } from './icons.jsx';
import { Store, todayLocal, isSubjectDone } from './store.jsx';
import { parseNota, esPregunta, aAccion } from './anotar.js';
import { buildSystemPrompt } from './aiPrompt.js';
import { askAI } from './aiClient.js';
import { parseActions, applyActions, needsConfirm } from './chatActions.js';
import { ConfirmItem } from './actionReview.jsx';

/* ============================================================
   ANOTAR (diseño FacuDeck, variante "Aurora")
   Una frase suelta: mientras escribís se ve qué entendió (tipo,
   materia, día) y con la flecha se guarda. SIN IA (src/app/anotar.js).
   Solo las preguntas y pedidos van a Hubby, y esas sí se revisan
   antes de guardar.
   ============================================================ */
const PLACEHOLDERS = [
  "TP de Física para mañana",
  "Parcial de Álgebra el 24 a las 18",
  "Estudiar recursión el jueves",
  "¿Qué me falta para promocionar?",
];

const isoMas = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const DIAS = [["hoy", "Hoy"], ["man", "Mañana"], ["sin", "Sin día"]];

/* lo que el parser entendió, con el día elegido a mano (si lo hay) */
function entender(texto, data, dia) {
  const materias = (data.subjects || []).filter((s) => !isSubjectDone(s));
  const p = parseNota(texto, { hoy: new Date(), materias });
  if (!dia) return p;
  if (dia === "sin") return { ...p, dia: null, fecha: null, fechaL: "Sin día" };
  return { ...p, dia, fecha: dia === "hoy" ? todayLocal() : isoMas(1), fechaL: dia === "hoy" ? "Hoy" : "Mañana" };
}

/* a dónde lleva "Ver ›" después de guardar */
function destinoDe(accion, p) {
  if (accion.type === "add_event") return p.fecha ? { sec: "calendario", iso: p.fecha, l: "Calendario" } : { sec: "calendario", l: "Calendario" };
  if (p.fecha === todayLocal()) return { sec: "armar-hoy", l: "Planificar" };
  if (p.fecha === isoMas(1)) return { sec: "manana", l: "Planificar" };
  return { sec: "tareas", l: "Tareas" };
}

const CaptureBar = ({ data, onNav }) => {
  const [text, setText] = React.useState("");
  const [dia, setDia] = React.useState(null); /* null = lo que diga la frase */
  const [foco, setFoco] = React.useState(false);
  const [phIdx, setPhIdx] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState(null); /* { text, done, confirm, canceled, deshacer } */

  React.useEffect(() => {
    const t = setInterval(() => setPhIdx(i => (i + 1) % PLACEHOLDERS.length), 4000);
    return () => clearInterval(t);
  }, []);

  const pregunta = esPregunta(text);
  const previa = text.trim() && !pregunta ? entender(text, data, dia) : null;
  const previaAccion = previa ? aAccion(previa) : null;
  const abierto = foco || !!text;
  const diaActivo = dia || (previa ? (previa.dia === "hoy" || previa.dia === "man" ? previa.dia : previa.fecha ? "" : "sin") : "");

  /* guarda sin IA y deja deshacer: se anota qué había antes para sacar solo lo nuevo */
  const guardar = (p) => {
    const antes = Store.get();
    const tareas = new Set((antes.tasks || []).map((t) => t.id));
    const eventos = new Set((antes.events || []).map((e) => e.id));
    const accion = aAccion(p);
    if (accion.type === "add_task" && p.hora && p.fecha) accion.franja = Number(p.hora.slice(0, 2)) + Number(p.hora.slice(3)) / 60;
    const [r] = applyActions([accion]);
    /* lo nuevo se identifica YA: si después llega algo sincronizado de otro
       dispositivo, "Deshacer" no lo tiene que tocar */
    const despues = Store.get();
    const nuevasT = new Set((despues.tasks || []).filter((t) => !tareas.has(t.id)).map((t) => t.id));
    const nuevosE = new Set((despues.events || []).filter((e) => !eventos.has(e.id)).map((e) => e.id));
    const deshacer = () => {
      Store.set((s) => {
        for (const id of nuevasT) {
          const ev = s.taskCalendarMap?.[id];
          if (ev) { nuevosE.add(ev); delete s.taskCalendarMap[id]; }
        }
        s.tasks = (s.tasks || []).filter((t) => !nuevasT.has(t.id));
        s.events = (s.events || []).filter((e) => !nuevosE.has(e.id));
      });
      setResult({ text: "Listo, lo saqué.", done: [], confirm: [] });
    };
    const partes = [p.tipoL, p.mat, p.fechaL + (p.hora ? " " + p.hora : "")].filter(Boolean).join(" · ");
    setResult(r?.ok
      ? { text: `${accion.type === "add_event" ? "En el Calendario" : "En Tareas"}: ${p.title} (${partes})`, done: [], confirm: [], deshacer, ir: destinoDe(accion, p) }
      : { text: r?.label || "No pude guardarlo.", done: [], confirm: [] });
  };

  const submit = async (e) => {
    e.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    setResult(null);
    if (!esPregunta(q)) {
      guardar(entender(q, data, dia));
      setText(""); setDia(null);
      return;
    }
    setBusy(true);
    try {
      const json = await askAI({
        systemPrompt: buildSystemPrompt(data, "quick"),
        messages: [{ role: "user", content: q }],
      });
      const reply = json.text || "No pude entenderlo. Probá desde el chat completo.";
      const { text: replyText, actions } = parseActions(reply);
      const confirm = actions.filter(needsConfirm);
      const safe    = actions.filter(a => !needsConfirm(a));
      const done    = safe.length ? applyActions(safe) : [];
      setResult({ text: replyText, done, confirm });
      setText("");
    } catch (err) {
      const msg = err?.message === "sin-sesion"
        ? "Se cerró tu sesión. Volvé a entrar para usar la IA."
        : (err?.message && err.message !== "error" ? err.message : "Error de conexión — probá de nuevo.");
      setResult({ text: msg, done: [], confirm: [] });
    }
    setBusy(false);
  };

  const confirmPending = () => {
    if (!result?.confirm?.length) return;
    const done = applyActions(result.confirm);
    setResult(r => ({ ...r, confirm: [], done: [...(r.done || []), ...done] }));
  };
  const cancelPending = () => setResult(r => ({ ...r, confirm: [], canceled: true }));
  const editPending = (k, editedAction) => setResult(r => ({ ...r, confirm: r.confirm.map((a, ai) => ai === k ? editedAction : a) }));

  return (
    <div className="an">
      <div className={`an-ring${abierto ? " on" : ""}`}>
        <span className="an-glow" aria-hidden="true" />
        <form className="an-box" onSubmit={submit}>
          <span className="an-ic" aria-hidden="true"><Icon name={busy ? "sparkles" : "edit"} size={17} className={busy ? "capture-spin" : ""} /></span>
          <input
            value={text}
            onChange={e => { setText(e.target.value); if (!e.target.value) setDia(null); }}
            onFocus={() => setFoco(true)}
            onBlur={() => setTimeout(() => setFoco(false), 150)}
            placeholder={busy ? "Pensando…" : PLACEHOLDERS[phIdx]}
            disabled={busy}
            aria-label="Anotar algo"
            enterKeyHint="done"
          />
          <button type="submit" className="an-send" aria-label={pregunta ? "Preguntarle al asistente" : "Guardar"} disabled={!text.trim() || busy}>
            <Icon name="arrowUp" size={16} />
          </button>
        </form>
      </div>

      {abierto && !pregunta && (
        <div className="an-chips">
          {previa && (
            <>
              <span className="an-chip fuerte">{previa.tipoL}</span>
              {previa.mat && <span className="an-chip">{previa.mat}</span>}
              {(previa.hora || (previa.fecha && !["hoy", "man"].includes(previa.dia))) && <span className="an-chip">{previa.fechaL}{previa.hora ? " " + previa.hora : ""}</span>}
              <span className="an-chip destino">→ {previaAccion.type === "add_event" ? "Calendario" : "Tareas"}</span>
            </>
          )}
          <span className="an-dias" role="group" aria-label="Día">
            {DIAS.map(([id, l]) => (
              <button key={id} type="button" className={diaActivo === id ? "on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => setDia(id)}>{l}</button>
            ))}
          </span>
        </div>
      )}

      {result && (
        <div className="capture-result">
          <div className="row between" style={{ gap: 10, alignItems: "flex-start" }}>
            <div className="capture-result-text">{result.text}</div>
            <div className="row" style={{ gap: 6, flex: "0 0 auto" }}>
              {result.ir && onNav && <button type="button" className="an-chip boton fuerte" onClick={() => { if (result.ir.iso) { try { sessionStorage.setItem("sh_cal_ir", result.ir.iso); } catch {} } setResult(null); onNav(result.ir.sec); }} aria-label={`Ver en ${result.ir.l}`}>Ver ›</button>}
              {result.deshacer && <button type="button" className="an-chip boton" onClick={result.deshacer}>Deshacer</button>}
              <button type="button" className="an-chip boton" onClick={() => setResult(null)} aria-label="Cerrar"><Icon name="x" size={13} /></button>
            </div>
          </div>
          {result.done?.length > 0 && (
            <div className="chat-acts" style={{ marginTop: 6 }}>
              {result.done.map((r, k) => (
                <div key={k} className={`chat-act ${r.ok ? "ok" : "bad"}`}>
                  <Icon name={r.ok ? "check" : "x"} size={13} /> {r.label}
                </div>
              ))}
            </div>
          )}
          {result.confirm?.length > 0 && (
            <div className="chat-confirm" style={{ marginTop: 8 }}>
              <div className="chat-confirm-t"><Icon name="edit" size={14} /> Revisá antes de guardar</div>
              {result.confirm.map((a, k) => (
                <ConfirmItem key={k} action={a} subjects={data.subjects} onChange={edited => editPending(k, edited)} />
              ))}
              <div className="chat-confirm-btns">
                <button className="chat-confirm-yes" onClick={confirmPending}>Aceptar</button>
                <button className="chat-confirm-no" onClick={cancelPending}>Cancelar</button>
              </div>
            </div>
          )}
          {result.canceled && <div className="chat-act muted" style={{ marginTop: 6 }}><Icon name="x" size={13} /> Cancelado</div>}
        </div>
      )}
    </div>
  );
};

export { CaptureBar };
