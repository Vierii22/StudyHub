import React from 'react';

import { Icon } from './icons.jsx';
import { Store, useStore, uid, toast, COLORS } from './store.jsx';
import { Btn, Field, Seg } from './ui.jsx';
import { usePushNotifications } from './pushNotifications.js';
import { supabase } from '../supabase.js';
import { planAModelo, planesOfrecibles } from './planes.js';

/* ============================================================
   LOGIN + ONBOARDING (wizard 4 pasos) + CONFIRM EMAIL
   Fondo piedra con orbes cálidos (parallax al mouse) + tarjeta
   crema que se inclina apenas — mockup aprobado (DESIGN.md Fase 7)
   ============================================================ */

/* ---------- fondo de orbes cálidos con parallax ---------- */
const ORBS = [
  { x: 12, y: 18, size: 420, color: "#D9551F", opacity: 0.12, depth: 0.05 },
  { x: 82, y: 70, size: 380, color: "#F4A94E", opacity: 0.15, depth: 0.04 },
  { x: 78, y: 12, size: 260, color: "#C9B896", opacity: 0.14, depth: 0.07 },
  { x: 8, y: 78, size: 300, color: "#F4A94E", opacity: 0.10, depth: 0.06 },
];

const AuthOrbs = () => {
  const mouseRef = React.useRef({ x: 0.5, y: 0.5 });
  const currentRef = React.useRef({ x: 0.5, y: 0.5 });
  const rafRef = React.useRef(null);
  const orbRefs = React.useRef([]);
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  React.useEffect(() => {
    if (reducedMotion) return;
    const onMove = (e) => { mouseRef.current = { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight }; };
    const animate = () => {
      currentRef.current.x += (mouseRef.current.x - currentRef.current.x) * 0.04;
      currentRef.current.y += (mouseRef.current.y - currentRef.current.y) * 0.04;
      const cx = currentRef.current.x - 0.5, cy = currentRef.current.y - 0.5;
      orbRefs.current.forEach((el, i) => {
        if (!el) return;
        const o = ORBS[i];
        el.style.transform = `translate(${cx * o.depth * window.innerWidth}px, ${cy * o.depth * window.innerHeight}px)`;
      });
      rafRef.current = requestAnimationFrame(animate);
    };
    window.addEventListener('mousemove', onMove);
    rafRef.current = requestAnimationFrame(animate);
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(rafRef.current); };
  }, [reducedMotion]);

  return (
    <div className="auth-orbs" aria-hidden="true">
      {ORBS.map((o, i) => (
        <div key={i} ref={el => { orbRefs.current[i] = el; }} className="auth-orb"
          style={{ left: `${o.x}%`, top: `${o.y}%`, width: o.size, height: o.size, background: o.color, opacity: o.opacity }} />
      ))}
    </div>
  );
};

/* ---------- tarjeta que se inclina apenas con el mouse ---------- */
const TiltCard = ({ children, style }) => {
  const ref = React.useRef(null);
  const onMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${px * 5}deg) rotateX(${-py * 5}deg)`;
  };
  const onLeave = () => { if (ref.current) ref.current.style.transform = ""; };
  return (
    <div ref={ref} className="auth-card fade-in" style={style} onMouseMove={onMove} onMouseLeave={onLeave}>
      {children}
    </div>
  );
};

const AuthLogo = () => (
  <img src="/assets/icon.png" alt="studyhub." className="auth-logo" />
);

const Login = ({ onEnter, onRegister }) => {
  const [show,     setShow]     = React.useState(false);
  const [mode,     setMode]     = React.useState("login"); /* "login" | "register" */
  const [email,    setEmail]    = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm,  setConfirm]  = React.useState("");
  const [error,    setError]    = React.useState("");
  const [loading,  setLoading]  = React.useState(false);

  const sb = () => supabase;

  const handleLogin = async () => {
    if (!email || !password) { setError("Completá email y contraseña."); return; }
    setLoading(true); setError("");
    const { error: err } = await sb().auth.signInWithPassword({ email, password });
    setLoading(false);
    if (err) { setError(err.message); return; }
    /* onAuthStateChange en app.jsx se encarga del setAuth("app") */
    onEnter();
  };

  const handleRegister = async () => {
    if (!email || !password) { setError("Completá email y contraseña."); return; }
    if (password !== confirm) { setError("Las contraseñas no coinciden."); return; }
    const flojas = ["12345678", "contraseña", "password", "qwertyui", "studyhub", "11111111", "123456789"];
    if (password.length < 8) { setError("La contraseña debe tener al menos 8 caracteres."); return; }
    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) { setError("Usá al menos una letra y un número."); return; }
    if (flojas.some(f => password.toLowerCase().includes(f))) { setError("Esa contraseña es muy fácil de adivinar. Probá otra."); return; }
    setLoading(true); setError("");
    const { error: err } = await sb().auth.signUp({ email, password });
    setLoading(false);
    if (err) { setError(err.message); return; }
    onRegister(email); /* → setAuth("confirm-email") en app.jsx */
  };

  const submit = () => mode === "login" ? handleLogin() : handleRegister();

  return (
    <div className="auth-root">
      <AuthOrbs />
      <div className="auth-wrap">
        <TiltCard style={{ width: "min(420px, calc(100vw - 48px))", padding: "40px 38px", textAlign: "center" }}>
          <AuthLogo />
          <div className="auth-wordmark"><span className="w1">study</span><span className="w2">hub</span><span className="w3">.</span></div>
          <div className="mono" style={{ marginTop: 12, marginBottom: 28 }}>
            {mode === "login" ? "Bienvenido de vuelta" : "Creá tu cuenta gratis"}
          </div>

          <div style={{ display: "grid", gap: 12, textAlign: "left" }}>
            <input
              className="input"
              placeholder="Email"
              type="email"
              value={email}
              onChange={e => { setEmail(e.target.value); setError(""); }}
              onKeyDown={e => e.key === "Enter" && submit()}
            />
            <div style={{ position: "relative" }}>
              <input
                className="input"
                type={show ? "text" : "password"}
                placeholder="Contraseña"
                value={password}
                onChange={e => { setPassword(e.target.value); setError(""); }}
                onKeyDown={e => e.key === "Enter" && submit()}
              />
              <div onClick={() => setShow(s => !s)} style={{ position: "absolute", right: 14, top: "50%", transform: "translateY(-50%)", cursor: "pointer", color: "var(--tx-3)" }}>
                <Icon name="eye" size={18} />
              </div>
            </div>

            {mode === "register" && (
              <input
                className="input"
                type="password"
                placeholder="Repetir contraseña"
                value={confirm}
                onChange={e => { setConfirm(e.target.value); setError(""); }}
                onKeyDown={e => e.key === "Enter" && submit()}
              />
            )}

            {error && (
              <div style={{ fontSize: 13, color: "var(--org-deep)", background: "var(--org-bg)", border: "1px solid rgba(150,54,15,.25)", borderRadius: "var(--r)", padding: "10px 14px" }}>
                {error}
              </div>
            )}

            <button className="btnC-crear" style={{ marginTop: 6, justifyContent: "center", padding: "13px" }} onClick={submit} disabled={loading}>
              <span className="btnC-chip"><Icon name={loading ? "clock" : "arrowR"} size={14} /></span>
              {loading ? "…" : mode === "login" ? "Entrar" : "Crear cuenta"}
            </button>
          </div>

          <div style={{ marginTop: 22, fontSize: 13.5, color: "var(--tx-2)" }}>
            {mode === "login"
              ? <>¿No tenés cuenta? <span className="link" onClick={() => { setMode("register"); setError(""); }}>Registrate</span></>
              : <>¿Ya tenés cuenta? <span className="link" onClick={() => { setMode("login"); setError(""); }}>Iniciá sesión</span></>}
          </div>
        </TiltCard>
      </div>
    </div>
  );
};

/* ── ONBOARDING ──────────────────────────────────────────── */
const ROLES = [
  { id: "uni",  emoji: "🎓", label: "Estudiante universitario", sub: "Facultad, carrera, materias" },
  { id: "work", emoji: "💼", label: "Trabajo",                   sub: "Contanos en qué trabajás"    },
];

const Onboarding = ({ onDone }) => {
  const [step, setStep]         = React.useState(0);
  const [d, setD]               = React.useState({ name: "", role: "uni", place: "", career: "", year: "1", work: "", subjects: ["", ""] });
  const [photoSrc, setPhoto]    = React.useState(null);
  /* carreras con plan oficial cargado (public/planes): al elegir una, las materias y correlativas vienen solas */
  const [planes, setPlanes]     = React.useState([]);
  const [plan, setPlan]         = React.useState(null);   /* plan elegido, ya descargado */
  const [cursada, setCursada] = React.useState({});     /* por materia: días de cursada, hora y fecha del primer parcial */
  const setCur = (key, patch) => setCursada(c => ({ ...c, [key]: { days: [], desde: "", parcial: "", ...(c[key] || {}), ...patch } }));
  const [elegidas, setElegidas] = React.useState([]);     /* códigos de las materias que cursa este cuatrimestre */
  React.useEffect(() => { fetch("/planes/index.json").then(r => r.json()).then(j => setPlanes(planesOfrecibles(j))).catch(() => {}); }, []);
  const elegirPlan = async (pl) => {
    if (plan && plan._archivo === pl.archivo) { setPlan(null); setElegidas([]); return; }
    try {
      const r = await fetch(`/planes/${pl.archivo}`); const j = await r.json();
      j._archivo = pl.archivo; setPlan(j); setElegidas([]);
      setD(x => ({ ...x, place: j.sigla, career: j.carrera }));
    } catch { toast("No pude cargar ese plan"); }
  };
  const { status: notifStatus, enable: enableNotif } = usePushNotifications();
  const set   = (k, v) => setD(x => ({ ...x, [k]: v }));
  const steps = ["Perfil", "Carrera", "Materias", "Cursada"];

  const _n = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const ofrecidos = planes.filter(pl => {
    const hay = _n(`${pl.carrera} ${pl.sigla} ${pl.facultad}`), txt = _n(`${d.place} ${d.career}`).split(/\s+/).filter(w => w.length > 2);
    return txt.some(w => hay.includes(w));
  });
  const materiasCursada = plan
    ? plan.materias.filter(m => elegidas.includes(m.codigo)).map(m => ({ key: m.codigo, name: m.nombre }))
    : d.subjects.map((n, i) => ({ key: "m" + i, name: n.trim() })).filter(m => m.name);
  const cursadaDe = (key) => {
    const c = cursada[key] || {};
    const out = {};
    out.schedule = (c.days || []).map(day => ({ day, from: c.desde || "", to: "" }));
    out.lists = c.parcial ? { fechas: [{ id: uid(), t: "Primer parcial", date: c.parcial, important: true }] } : undefined;
    return out;
  };
  const finish = () => {
    Store.set(s => {
      s.profile.name    = d.name || "Estudiante";
      s.profile.initial = (d.name || "E")[0].toUpperCase();
      s.profile.role    = d.role || "uni";
      s.profile.uni     = d.place;
      s.profile.career  = d.role === "work" ? d.work : d.career;
      s.profile.year    = d.year;
      if (photoSrc) s.profile.photo = photoSrc;
      const subs = d.subjects.filter(x => x.trim());
      if (plan) {
        /* carrera con plan oficial: el mapa de correlativas queda armado y las materias elegidas pasan a "cursando" */
        const cod = new Set(elegidas);
        const mapa = planAModelo(plan, {}).map(m => cod.has(m.id) ? { ...m, base: "cursando" } : m);
        s.plan.subjects = mapa;
        s.plan.carrera = { archivo: plan._archivo, sigla: plan.sigla, carrera: plan.carrera, plan: plan.plan, estado: plan.estado };
        s.subjects = plan.materias.filter(m => cod.has(m.codigo)).map((m, i) => ({
          id: uid(), name: m.nombre, color: COLORS[i % COLORS.length], year: String(m.anio),
          prof: "", profs: [], next: "", link: "", pct: 0,
          board: null, boardMode: false, showDots: true, files: [], photo: null,
          ...cursadaDe(m.codigo),
        }));
      } else if (subs.length) {
        s.subjects = d.subjects.map((n, i) => ({ n: n.trim(), i })).filter(x => x.n).map((x, k) => ({
          id: uid(), name: x.n, color: COLORS[k % COLORS.length],
          prof: "", profs: [], next: "", link: "", pct: 0,
          board: null, boardMode: false, showDots: true, files: [], photo: null,
          ...cursadaDe("m" + x.i),
        }));
      }
    });
    toast("¡Perfil creado! 🎉");
    onDone();
  };

  const next = () => step < 3 ? setStep(step + 1) : finish();

  const handlePhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => setPhoto(ev.target.result);
    reader.readAsDataURL(file);
  };

  return (
    <div className="auth-root">
      <AuthOrbs />
      <div className="auth-wrap">
        <div className="auth-card fade-in" style={{ width: "min(560px, calc(100vw - 48px))", padding: 36 }}>
          {/* progress dots */}
          <div className="row" style={{ gap: 0, marginBottom: 28, justifyContent: "center" }}>
            {steps.map((s, i) => (
              <React.Fragment key={s}>
                <div style={{ textAlign: "center" }}>
                  <div className={`ob-step-dot${i === step ? " on" : i < step ? " done" : ""}`} style={{ margin: "0 auto" }}>
                    {i < step ? <Icon name="check" size={15} /> : i + 1}
                  </div>
                  <div className="mono" style={{ fontSize: 9.5, marginTop: 7, color: i === step ? "var(--org)" : "var(--tx-3)" }}>{s}</div>
                </div>
                {i < steps.length - 1 && <div style={{ flex: 1, height: 1.5, background: i < step ? "var(--org)" : "var(--line-2)", margin: "0 8px", marginBottom: 18 }}></div>}
              </React.Fragment>
            ))}
          </div>

          {/* paso 0: nombre + foto */}
          {step === 0 && (
            <div className="fade-in">
              <div className="h2" style={{ marginBottom: 6 }}>¿Cómo te llamás?</div>
              <div className="small" style={{ marginBottom: 22 }}>Así personalizamos tu experiencia.</div>
              <div className="row" style={{ gap: 16 }}>
                <label style={{ width: 72, height: 72, borderRadius: 18, background: photoSrc ? "transparent" : "var(--field)", border: "1px dashed var(--line-2)", display: "grid", placeItems: "center", cursor: "pointer", color: "var(--tx-3)", flex: "0 0 auto", overflow: "hidden" }}>
                  {photoSrc ? <img src={photoSrc} style={{ width: 72, height: 72, objectFit: "cover" }} /> : <Icon name="camera" size={22} />}
                  <input type="file" accept="image/*" style={{ display: "none" }} onChange={handlePhoto} />
                </label>
                <input className="input" placeholder="Tu nombre" value={d.name} onChange={e => set("name", e.target.value)} autoFocus />
              </div>
            </div>
          )}

          {/* paso 2: detalles */}
          {(step === 1 || step === 2) && (
            <div className="fade-in">
              <div className="h2" style={{ marginBottom: 6 }}>{step === 1 ? "Tu carrera" : "Tus materias"}</div>
              <div className="small" style={{ marginBottom: 22 }}>Podés completar lo que quieras ahora.</div>
              {d.role === "work" ? (
                <Field label="¿En qué trabajás?"><textarea className="input" rows={4} value={d.work} onChange={e => set("work", e.target.value)} placeholder="Describí tu trabajo…" /></Field>
              ) : (
                <div style={{ display: "grid", gap: 16 }}>
                  {step === 2 && plan && (
                    <Field label={`¿Qué materias cursás ahora? (${elegidas.length})`} hint={`año ${d.year}`}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {plan.materias.filter(m => String(m.anio) === String(d.year) || elegidas.includes(m.codigo)).map(m => {
                          const on = elegidas.includes(m.codigo);
                          return (
                            <button key={m.codigo} type="button" className="chip" aria-pressed={on}
                              style={{ cursor: "pointer", ...(on ? { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" } : {}) }}
                              onClick={() => setElegidas(e => on ? e.filter(c => c !== m.codigo) : [...e, m.codigo])}>{m.nombre}</button>
                          );
                        })}
                      </div>
                    </Field>
                  )}
                  {step === 1 && <Field label="Facultad / universidad">
                    <input className="input" value={d.place} onChange={e => set("place", e.target.value)} placeholder="Ej: UCSE, UTN FRBA…" />
                  </Field>}
                  {step === 1 && <Field label="Carrera">
                    <input className="input" value={d.career} onChange={e => set("career", e.target.value)} placeholder="Ej: Ing. en Sistemas" />
                  </Field>}
                  {step === 1 && <Field label="Año">
                    <Seg opts={[1, 2, 3, 4, 5].map(y => ({ id: String(y), label: y < 5 ? `${y}°` : "5°+" }))} value={String(d.year)} onChange={v => set("year", v)} />
                  </Field>}
                  {step === 1 && (ofrecidos.length > 0 || plan) && (
                    <Field label="Encontramos tu carrera 🎉" hint="¿es esta? te cargamos las materias y las correlativas">
                      <div style={{ display: "grid", gap: 8 }}>
                        {(plan && !ofrecidos.some(p => p.archivo === plan._archivo) ? [planes.find(p => p.archivo === plan._archivo)].filter(Boolean) : []).concat(ofrecidos).map(pl => {
                          const on = plan && plan._archivo === pl.archivo;
                          return (
                            <button key={pl.archivo} type="button" className={`pickcard${on ? " sel" : ""}`} style={{ padding: "12px 14px", textAlign: "left", font: "inherit", color: "inherit" }} onClick={() => elegirPlan(pl)}>
                              <div className="row" style={{ gap: 10 }}>
                                <div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>{pl.carrera}</div><div className="small">{pl.sigla} · {pl.facultad} · plan {pl.plan}</div></div>
                                {on && <span style={{ color: "var(--org)" }}><Icon name="check" size={18} /></span>}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </Field>
                  )}

                  {step === 2 && !plan && <Field label="Materias" hint="podés agregar más después">
                    <div style={{ display: "grid", gap: 8 }}>
                      {d.subjects.map((s, i) => (
                        <div className="ob-subj-row" key={i}>
                          <span className="ob-subj-num">{String(i + 1).padStart(2, "0")}</span>
                          <input className="ob-subj-in" value={s} placeholder={`Materia ${i + 1}`} onChange={e => set("subjects", d.subjects.map((x, j) => j === i ? e.target.value : x))} />
                          {d.subjects.length > 1 && <button type="button" className="ob-subj-del" onClick={() => set("subjects", d.subjects.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>}
                        </div>
                      ))}
                      <button className="addbtn" onClick={() => set("subjects", [...d.subjects, ""])}><Icon name="plus" size={15} /> Agregar materia</button>
                    </div>
                  </Field>}
                </div>
              )}
            </div>
          )}

          {/* paso 3: días de cursada y primer parcial de cada materia */}
          {step === 3 && (
            <div className="fade-in">
              <div className="h2" style={{ marginBottom: 6 }}>Tu cursada</div>
              <div className="small" style={{ marginBottom: 18 }}>Así tu calendario ya arranca armado. Todo es opcional: lo podés cambiar después.</div>
              {materiasCursada.length === 0 ? (
                <div className="small" style={{ color: "var(--tx-3)" }}>No cargaste materias. Podés volver atrás o seguir y agregarlas después.</div>
              ) : (
                <div style={{ display: "grid", gap: 14, maxHeight: "46vh", overflowY: "auto", paddingRight: 2 }}>
                  {materiasCursada.map(m => {
                    const c = cursada[m.key] || { days: [], desde: "", parcial: "" };
                    return (
                      <div key={m.key} className="card card-2" style={{ padding: 14 }}>
                        <div style={{ fontWeight: 700, marginBottom: 10 }}>{m.name}</div>
                        <div className="small" style={{ marginBottom: 6, color: "var(--tx-3)" }}>¿Qué días cursás?</div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                          {[["lun", "Lun"], ["mar", "Mar"], ["mie", "Mié"], ["jue", "Jue"], ["vie", "Vie"], ["sab", "Sáb"]].map(([k, l]) => {
                            const on = c.days.includes(k);
                            return <button key={k} type="button" className="chip" aria-pressed={on} style={{ cursor: "pointer", ...(on ? { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" } : {}) }}
                              onClick={() => setCur(m.key, { days: on ? c.days.filter(x => x !== k) : [...c.days, k] })}>{l}</button>;
                          })}
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          <label className="small" style={{ display: "grid", gap: 4 }}>Empieza a las
                            <input className="input" type="time" value={c.desde} onChange={e => setCur(m.key, { desde: e.target.value })} /></label>
                          <label className="small" style={{ display: "grid", gap: 4 }}>Primer parcial
                            <input className="input" type="date" value={c.parcial} onChange={e => setCur(m.key, { parcial: e.target.value })} /></label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="row between" style={{ marginTop: 28 }}>
            <span className="link" style={{ color: "var(--tx-3)" }} onClick={finish}>Completar después</span>
            <div className="row" style={{ gap: 10 }}>
              {step > 0 && <Btn variant="secondary" onClick={() => setStep(step - 1)}>Atrás</Btn>}
              <Btn variant="primary" icon={step === 3 ? "check" : "arrowR"} onClick={next}>
                {step === 3 ? "Empezar" : "Siguiente"}
              </Btn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ── CONFIRM EMAIL ──────────────────────────────────────── */
const ConfirmEmail = ({ email, onGoLogin }) => {
  const [resent, setResent] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const resend = async () => {
    setLoading(true);
    const sb = supabase;
    if (sb) await sb.auth.resend({ type: "signup", email });
    setLoading(false);
    setResent(true);
    setTimeout(() => setResent(false), 5000);
  };

  return (
    <div className="auth-root">
      <AuthOrbs />
      <div className="auth-wrap">
        <div className="auth-card fade-in" style={{ width: "min(460px, calc(100vw - 48px))", padding: "40px 38px", textAlign: "center" }}>
          <div style={{ width: 68, height: 68, borderRadius: 18, background: "var(--field)", display: "grid", placeItems: "center", margin: "0 auto 20px" }}>
            <Icon name="send" size={30} color="var(--org)" />
          </div>

          <div className="h1" style={{ fontSize: 25, marginBottom: 10 }}>
            Confirmá tu email
          </div>

          <div style={{ fontSize: 14.5, color: "var(--tx-2)", lineHeight: 1.6, marginBottom: 6 }}>
            Te mandamos un link de confirmación a:
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 700, color: "var(--org-deep)", marginBottom: 20, wordBreak: "break-all" }}>
            {email}
          </div>

          <div style={{ fontSize: 13.5, color: "var(--tx-2)", lineHeight: 1.7, marginBottom: 26, background: "var(--field)", borderRadius: 12, padding: "14px 18px" }}>
            Abrí el mail y tocá el link de confirmación.<br />
            <strong style={{ color: "var(--tx-1)" }}>No vas a poder entrar hasta que confirmes.</strong>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            <Btn variant="primary" icon="refresh" onClick={resend} disabled={loading || resent}>
              {resent ? "¡Reenviado!" : loading ? "Enviando…" : "Reenviar email"}
            </Btn>
            {/* Si el link del mail se abre en OTRO lado (en iPhone la app instalada y
                Safari no comparten sesión; o confirmaste desde la compu), esta
                pantalla no se entera sola — antes quedabas trabado acá sin salida. */}
            {onGoLogin && (
              <Btn variant="secondary" icon="enter" onClick={onGoLogin}>Ya confirmé, iniciar sesión</Btn>
            )}
            <div className="mono" style={{ fontSize: 11, color: "var(--tx-3)", marginTop: 4, lineHeight: 1.5 }}>
              Si confirmás desde este mismo navegador, avanza solo.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export { Login, Onboarding, ConfirmEmail, Field };
