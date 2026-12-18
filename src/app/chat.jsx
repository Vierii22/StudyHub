import React from 'react';

import { Icon } from './icons.jsx';
import { useStore, ChatStore, useChatStore } from './store.jsx';
import { Hubby } from './ui.jsx';
import '../asistente.css';
import { buildSystemPrompt } from './aiPrompt.js';
import { askAI } from './aiClient.js';
import { parseActions, applyActions, needsConfirm } from './chatActions.js';
import { ConfirmItem } from './actionReview.jsx';

/* ============================================================
   CHAT IA (Gemini via /api/chat) — "Hubby", tu organizador in-app
   Dos funciones: (1) entender/usar la app, (2) organizarte y ejecutar.
   El prompt (manual de la app + protocolo de acciones) vive en
   aiPrompt.js, COMPARTIDO con la captura rápida del dashboard —
   mismo cerebro en los dos lugares.
   ============================================================ */
const RAPIDAS = [
  ["Armar plan de estudio", "Armame un plan de estudio para mi próximo parcial"],
  ["Ordenar mi día", "Ordená mi día con lo que tengo pendiente"],
  ["¿Qué priorizo hoy?", "¿Qué priorizo hoy?"],
  ["Próxima clase", "¿Cuándo es mi próxima clase?"],
];

const ChatIA = () => {
  const [data] = useStore();
  /* ChatStore — los mensajes sobreviven al navegar a otra sección */
  const chat   = useChatStore();
  const msgs   = chat.msgs;
  const draft  = chat.draft;
  const typing = chat.typing;
  const endRef = React.useRef();

  React.useEffect(() => {
    endRef.current?.scrollTo(0, endRef.current.scrollHeight);
  }, [msgs, typing]);

  const send = async (textOverride) => {
    const text = (textOverride || draft).trim();
    if (!text || typing) return;
    const now = () => new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    const userMsg = { role: "user", content: text, me: true, displayTime: now() };
    const newMsgs = [...msgs, userMsg];
    ChatStore.setMsgs(newMsgs);
    ChatStore.setDraft("");
    ChatStore.setTyping(true);

    try {
      const json = await askAI({
        systemPrompt: buildSystemPrompt(data),
        messages: newMsgs.map(m => ({ role: m.me ? "user" : "assistant", content: m.content })),
      });
      const reply = json.text || "No pude responder. Intentá de nuevo.";
      const { text, actions } = parseActions(reply);
      const confirmables = actions.filter(needsConfirm);
      const safe         = actions.filter(a => !needsConfirm(a));
      const done         = safe.length ? applyActions(safe) : [];
      ChatStore.setTyping(false);
      ChatStore.addMsg({ role: "assistant", content: text, me: false, displayTime: now(), done, confirm: confirmables });
    } catch (err) {
      ChatStore.setTyping(false);
      const msg = err?.message === "sin-sesion"
        ? "Se cerró tu sesión. Volvé a entrar para usar la IA."
        : (err?.message && err.message !== "error" ? err.message : "Error de conexión. Verificá tu internet.");
      ChatStore.addMsg({ role: "assistant", content: msg, me: false, displayTime: "ahora" });
    }
  };

  /* confirmar / cancelar / editar las acciones pendientes de revisión de un mensaje */
  const confirmActions = (i) => {
    const m = msgs[i];
    if (!m?.confirm?.length) return;
    const results = applyActions(m.confirm);
    ChatStore.setMsgs(msgs.map((mm, j) =>
      j === i ? { ...mm, confirm: [], done: [...(mm.done || []), ...results] } : mm));
  };
  const cancelActions = (i) => {
    ChatStore.setMsgs(msgs.map((mm, j) =>
      j === i ? { ...mm, confirm: [], canceled: true } : mm));
  };
  const editConfirmField = (i, k, editedAction) => {
    ChatStore.setMsgs(msgs.map((mm, j) =>
      j === i ? { ...mm, confirm: mm.confirm.map((a, ai) => ai === k ? editedAction : a) } : mm));
  };

  const nombre = (data.profile?.name || "").trim().split(/\s+/)[0];

  return (
    <div className="as">
      <div className="as-cab">
        <Hubby pose={typing ? "pensando" : "idle"} size={48} />
        <span className="t"><b>Asistente</b><small>{typing ? "Escribiendo…" : "Te ayuda a organizarte y a usar la app"}</small></span>
        {msgs.length > 0 && <button type="button" onClick={() => { ChatStore.setMsgs([]); ChatStore.setTyping(false); }} title="Nueva conversación" aria-label="Nueva conversación"><Icon name="refresh" size={16} /></button>}
      </div>

      <div className="as-lista" ref={endRef}>
        {msgs.length === 0 && (
          <div className="as-hola">
            <Hubby pose="saluda" size={120} className="hubby-float" />
            <b>{nombre ? `Hola ${nombre}, ¿en qué te ayudo?` : "Hola, ¿en qué te ayudo?"}</b>
            <span>Puedo armarte un plan de estudio, ordenar tu día, anotar una tarea o decirte cuándo es tu próxima clase. También te explico cómo se usa la app.</span>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`as-msg${m.me ? " yo" : ""}`}>
            {m.content && <span className="burbuja">{m.content}</span>}

            {m.done?.length > 0 && (
              <div className="as-hecho">
                {m.done.map((r, k) => <span key={k} className={r.ok ? "ok" : "mal"}><Icon name={r.ok ? "check" : "x"} size={13} />{r.label}</span>)}
              </div>
            )}

            {m.confirm?.length > 0 && (
              <div className="as-tarjeta">
                <small>REVISÁ ANTES DE GUARDAR</small>
                {m.confirm.map((a, k) => (
                  <ConfirmItem key={k} action={a} subjects={data.subjects} onChange={edited => editConfirmField(i, k, edited)} />
                ))}
                <div className="btns">
                  <button type="button" className="si" onClick={() => confirmActions(i)}>Guardar</button>
                  <button type="button" onClick={() => cancelActions(i)}>Cancelar</button>
                </div>
              </div>
            )}
            {m.canceled && <div className="as-hecho"><span className="nada"><Icon name="x" size={13} />Cancelado</span></div>}
          </div>
        ))}
        {typing && <span className="as-escribe"><i /><i /><i /></span>}
      </div>

      <div className="as-rapidas">
        {RAPIDAS.map(([l, q], i) => <button key={l} type="button" className={i === 0 ? "uno" : ""} onClick={() => send(q)} disabled={typing}>{l}</button>)}
      </div>
      <form className="as-escribir" onSubmit={e => { e.preventDefault(); send(); }}>
        <input placeholder="Escribile al asistente…" value={draft} onChange={e => ChatStore.setDraft(e.target.value)} disabled={typing} aria-label="Mensaje para el asistente" />
        <button type="submit" disabled={typing || !draft.trim()} aria-label="Enviar"><Icon name="arrowUp" size={18} /></button>
      </form>
    </div>
  );
};

export { ChatIA };
