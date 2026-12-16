import React from 'react';
import '../acceso.css';

import { Icon } from './icons.jsx';
import { toast } from './store.jsx';
import { supabase } from '../supabase.js';
import { HubbyOrb } from './hubbyOrb.jsx';
import { useInstallState, promptInstall } from './pwaInstall.js';
import { InstallSheet } from './installSheet.jsx';

/* ============================================================
   ACCESO — entrada a FacuDeck (port de diseno/Acceso.dc.html en
   el celu y de "PC Acceso Opciones" v=E en la compu).
   Una sola pantalla con vistas:
     inicio → registro | login → recuperar → enviado
     confirmar (después de crear la cuenta: "revisá tu mail")
   El login es el de Supabase de siempre; solo cambió la cara.
   ============================================================ */

const okMail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
const FLOJAS = ["12345678", "contraseña", "password", "qwertyui", "studyhub", "facudeck", "11111111", "123456789"];

/* los errores de Supabase vienen en inglés */
const traducir = (err) => {
  const m = (err?.message || "").toLowerCase();
  if (m.includes("invalid login")) return "El email o la contraseña no coinciden.";
  if (m.includes("not confirmed")) return "Todavía no confirmaste tu mail. Buscá el link que te mandé.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Ya hay una cuenta con ese email. Iniciá sesión.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("security purposes")) return "Muchos intentos seguidos. Esperá un minuto y probá de nuevo.";
  if (m.includes("fetch") || m.includes("network")) return "No hay conexión. Revisá internet y probá de nuevo.";
  if (m.includes("weak") || m.includes("password should")) return "Esa contraseña es muy fácil de adivinar. Probá otra.";
  return "Algo falló. Probá de nuevo en un ratito.";
};

const TEXTOS = {
  registro:  { pose: "habla",   title: "Creá tu cuenta", sub: "Con tu email y una contraseña. Después te hago unas preguntas para armar tu cuatrimestre.", cta: "Crear cuenta", sw: ["¿Ya tenés cuenta?", "Iniciá sesión", "login"] },
  login:     { pose: "ok",      title: "Hola de nuevo", sub: "Entrá y seguimos donde lo dejaste.", cta: "Iniciar sesión", sw: ["¿No tenés cuenta?", "Creala", "registro"] },
  recuperar: { pose: "piensa",  title: "¿Olvidaste tu contraseña?", sub: "Pasa seguido. Escribí tu email y te mando un link para entrar.", cta: "Mandar link" },
};

const Flecha = ({ s = 15 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
const Atras = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
);

const Marca = ({ grande }) => (
  <span className={"ac-marca" + (grande ? " grande" : "")}>
    <img src="/assets/logo.png" alt="" width={grande ? 52 : 30} height={grande ? 52 : 30} />
    <span className="ac-wordmark">Facu<span>Deck</span></span>
  </span>
);

function Acceso({ inicial = "inicio", emailInicial = "", onEnter, onRegister }) {
  const inst = useInstallState();
  const [installOpen, setInstallOpen] = React.useState(false);
  const [view, setView] = React.useState(inicial);
  const [email, setEmail] = React.useState(emailInicial);
  const [pass, setPass] = React.useState("");
  const [ver, setVer] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [reenviado, setReenviado] = React.useState(false);
  const mailRef = React.useRef(null);

  const enForm = view !== "inicio";
  const go = (v) => { setView(v); setErr(""); setLoading(false); };

  /* al abrir un formulario, el foco va al email (en la compu; en el celu abriría el teclado de golpe) */
  React.useEffect(() => {
    if ((view === "registro" || view === "login" || view === "recuperar") && window.matchMedia?.("(min-width: 900px)").matches) {
      const t = setTimeout(() => mailRef.current?.focus(), 380);
      return () => clearTimeout(t);
    }
  }, [view]);

  const descargar = async () => {
    if (inst.canPrompt) {
      const r = await promptInstall();
      if (r === "accepted") { toast("¡Listo! Ya está en tu pantalla de inicio"); return; }
      if (r === "dismissed") return;
    }
    setInstallOpen(true);
  };

  const mail = email.trim();
  const valido =
    view === "enviado" || view === "confirmar" ||
    (okMail(mail) && (view === "recuperar" || pass.length >= (view === "registro" ? 8 : 1)));

  const submit = async () => {
    if (loading) return;
    if (view === "enviado" || view === "confirmar") { setPass(""); return go("login"); }
    if (!okMail(mail)) return setErr("Revisá el email, parece que le falta algo.");
    const sb = supabase;
    if (!sb) return setErr("No hay conexión con el servidor. Probá en un ratito.");

    if (view === "recuperar") {
      setLoading(true); setErr("");
      const { error } = await sb.auth.resetPasswordForEmail(mail, { redirectTo: window.location.origin });
      setLoading(false);
      if (error) return setErr(traducir(error));
      return go("enviado");
    }

    if (view === "registro") {
      if (pass.length < 8) return setErr("La contraseña necesita al menos 8 caracteres.");
      if (!/[a-zA-Z]/.test(pass) || !/[0-9]/.test(pass)) return setErr("Usá al menos una letra y un número.");
      if (FLOJAS.some(f => pass.toLowerCase().includes(f))) return setErr("Esa contraseña es muy fácil de adivinar. Probá otra.");
      setLoading(true); setErr("");
      const { error } = await sb.auth.signUp({ email: mail, password: pass });
      setLoading(false);
      if (error) return setErr(traducir(error));
      onRegister?.(mail);
      return go("confirmar");
    }

    /* login */
    if (!pass) return setErr("Te faltó la contraseña.");
    setLoading(true); setErr("");
    const { error } = await sb.auth.signInWithPassword({ email: mail, password: pass });
    setLoading(false);
    if (error) return setErr(traducir(error));
    onEnter?.();
  };

  const reenviar = async () => {
    if (reenviado || !supabase) return;
    setReenviado(true);
    await supabase.auth.resend({ type: "signup", email: mail });
    toast("Te lo mandé de nuevo");
    setTimeout(() => setReenviado(false), 30000);
  };

  const T = view === "enviado"
    ? { pose: "festeja", title: "Revisá tu mail", sub: `Te mandé el link a ${mail || "tu email"}. Tocalo y entrás directo; después cambiás la contraseña en Ajustes → Cuenta. Si no lo ves, fijate en spam.`, cta: "Volver a iniciar sesión" }
    : view === "confirmar"
    ? { pose: "festeja", title: "Confirmá tu mail", sub: `Te mandé un link a ${mail || "tu email"}. Tocalo para activar tu cuenta y seguimos. Si no lo ves, fijate en spam.`, cta: "Ya confirmé, iniciar sesión" }
    : TEXTOS[view] || TEXTOS.registro;

  const conCampos = view === "registro" || view === "login" || view === "recuperar";
  const conPass = view === "registro" || view === "login";
  const onKey = e => { if (e.key === "Enter") submit(); };
  const back = () => go(view === "recuperar" || view === "enviado" ? "login" : "inicio");

  /* ---------- formulario (el mismo en celu y PC; cambia el marco) ---------- */
  const formulario = (
    <>
      <div className="ac-form-cab">
        <button className="ac-volver" onClick={back} aria-label="Volver"><Atras /><span>Volver</span></button>
      </div>
      <div className="ac-hubby-fila">
        <div className="ac-hubby-chico"><HubbyOrb pose={err ? "piensa" : T.pose} size={96} /></div>
        {err && <span className="ac-burbuja" role="alert">{err}</span>}
      </div>
      <h1 className="ac-titulo">{T.title}</h1>
      <p className="ac-sub">{T.sub}</p>
      {err && <p className="ac-error-pc" role="alert">{err}</p>}

      {conCampos && (
        <div className="ac-campos">
          <label className="ac-label" htmlFor="ac-mail">Email</label>
          <input id="ac-mail" ref={mailRef} className="ac-input" type="email" inputMode="email" autoComplete="email"
            placeholder="vos@mail.com" value={email} onKeyDown={onKey}
            onChange={e => { setEmail(e.target.value); setErr(""); }} />
          {conPass && (
            <>
              <label className="ac-label" htmlFor="ac-pass">Contraseña</label>
              <div className="ac-pass">
                <input id="ac-pass" className="ac-input" type={ver ? "text" : "password"}
                  autoComplete={view === "registro" ? "new-password" : "current-password"}
                  placeholder={view === "registro" ? "Creá una contraseña" : "Tu contraseña"} value={pass} onKeyDown={onKey}
                  onChange={e => { setPass(e.target.value); setErr(""); }} />
                <button type="button" className="ac-ver" onClick={() => setVer(v => !v)}>{ver ? "Ocultar" : "Ver"}</button>
              </div>
            </>
          )}
          {view === "registro" && (
            <div className="ac-req">
              <span className={"ac-req-dot" + (pass.length >= 8 ? " ok" : "")}>
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </span>
              <span>Mínimo 8 caracteres, con letras y números</span>
            </div>
          )}
          {view === "login" && (
            <button type="button" className="ac-olvide" onClick={() => go("recuperar")}>¿Olvidaste tu contraseña?</button>
          )}
        </div>
      )}

      <div className="ac-pie">
        <button className={"ac-cta" + (valido ? "" : " apagado")} onClick={submit} disabled={loading}>
          {loading ? <span className="ac-spin" aria-label="Cargando" /> : <span>{T.cta}</span>}
        </button>
        {view === "confirmar" && (
          <button type="button" className="ac-switch" onClick={reenviar} disabled={reenviado}>
            {reenviado ? "Listo, revisá tu mail" : <>¿No te llegó? <b>Mandámelo de nuevo</b></>}
          </button>
        )}
        {T.sw && (
          <button type="button" className="ac-switch" onClick={() => go(T.sw[2])}>{T.sw[0]} <b>{T.sw[1]}</b></button>
        )}
      </div>
    </>
  );

  return (
    <div className={"ac-root" + (enForm ? " en-form" : "")}>
      <div className="ac-cielo" aria-hidden="true"><i className="ac-b1" /><i className="ac-b2" /><i className="ac-b3" /></div>

      {/* barra de arriba (solo compu) */}
      <header className="ac-top">
        <button className="ac-top-marca" onClick={() => go("inicio")} aria-label="FacuDeck, inicio"><Marca /></button>
        <nav className="ac-top-acc">
          {!inst.standalone && <button className="ac-chip" onClick={descargar}><Icon name="download" size={15} />Descargar app</button>}
          <button className="ac-top-link" onClick={() => go("login")}>Iniciá sesión</button>
          <button className="ac-top-cta" onClick={() => go("registro")}>Crear cuenta <Flecha s={13} /></button>
        </nav>
      </header>

      {/* ── INICIO ── */}
      <section className="ac-inicio" aria-hidden={enForm}>
        {!inst.standalone && (
          <button className="ac-chip ac-instalar-cel" onClick={descargar}><Icon name="download" size={15} />Descargar app</button>
        )}
        <div className="ac-hero">
          <div className="ac-hubby-cel">
            <span className="ac-sombra" />
            <div className="ac-flota"><HubbyOrb pose="saluda" size={206} /></div>
          </div>
          <div className="ac-marca-cel"><Marca grande /></div>
          <span className="ac-eyebrow">Con tu asistente, todos los días</span>
          <h1 className="ac-h1">Tu facultad,<br /><span>tu orden.</span></h1>
          <p className="ac-lead">Materias, calendario, notas y un asistente que te ayuda a ordenar el cuatrimestre.</p>
          <div className="ac-botones">
            <button className="ac-cta ac-cta-inicio" onClick={() => go("registro")}>Crear cuenta <Flecha s={14} /></button>
            <button className="ac-switch ac-ya" onClick={() => go("login")}>¿Ya tenés cuenta? <b>Iniciá sesión</b></button>
          </div>
          <ul className="ac-rasgos">
            <li><Icon name="target" size={14} />Plan hasta cada parcial</li>
            <li><Icon name="calendar" size={14} />Todo en un calendario</li>
            <li><Icon name="sparkles" size={14} />Anotá rápido, se ordena solo</li>
          </ul>
        </div>
        <div className="ac-hubby-pc" aria-hidden="true">
          <span className="ac-puntos" />
          <div className="ac-flota"><HubbyOrb pose="saluda" size={300} /></div>
        </div>
      </section>

      {/* ── FORMULARIOS ── */}
      <section className="ac-form" aria-hidden={!enForm}>
        <div className="ac-tarjeta">{formulario}</div>
        <div className="ac-hubby-pc" aria-hidden="true">
          <span className="ac-puntos" />
          <div className="ac-flota"><HubbyOrb pose={err ? "piensa" : T.pose} size={300} /></div>
        </div>
      </section>

      {installOpen && <InstallSheet context="landing" onClose={() => setInstallOpen(false)} />}
    </div>
  );
}

export { Acceso };
