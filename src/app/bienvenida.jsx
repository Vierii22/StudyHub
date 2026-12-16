import React from 'react';
import '../acceso.css';

import { Store, uid, COLORS } from './store.jsx';
import { HubbyOrb } from './hubbyOrb.jsx';
import { planAModelo, planesOfrecibles } from './planes.js';

/* ============================================================
   BIENVENIDA — primeras preguntas después de crear la cuenta.
   Port de diseno/Bienvenida.dc.html (versión de fábrica, sin el
   recorrido largo). Pasos:
     0 hola · 1 nombre · 2 carrera (+ plan oficial si lo tenemos)
     3 materias · 4 clases · 5 parciales · 6 listo
   El paso "¿Cómo te gusta estudiar?" del diseño no está: la app
   todavía no usa esas preferencias (alcance congelado).
   ============================================================ */

const DIAS = [["lun", "L", "Lun"], ["mar", "M", "Mar"], ["mie", "X", "Mié"], ["jue", "J", "Jue"], ["vie", "V", "Vie"], ["sab", "S", "Sáb"], ["dom", "D", "Dom"]];
const ANIOS = [["1", "1.º"], ["2", "2.º"], ["3", "3.º"], ["4", "4.º"], ["5", "5.º+"]];
const LAST = 6;
const POSES = ["saluda", "habla", "neutral", "idea", "piensa", "ok", "festeja"];

const _n = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

const Atras = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
);
const Cruz = ({ s = 12 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
);
const Mas = ({ s = 18 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
);

function Bienvenida({ onDone }) {
  const [step, setStep] = React.useState(0);
  const [nombre, setNombre] = React.useState("");
  const [carrera, setCarrera] = React.useState("");
  const [inst, setInst] = React.useState("");
  const [anio, setAnio] = React.useState("1");
  const [mats, setMats] = React.useState([]);          /* materias escritas a mano: { key, name } */
  const [draft, setDraft] = React.useState("");
  /* carreras con plan oficial (public/planes): al elegir una, las materias y las correlativas vienen solas */
  const [planes, setPlanes] = React.useState([]);
  const [plan, setPlan] = React.useState(null);
  const [elegidas, setElegidas] = React.useState([]);  /* códigos del plan que cursa ahora */
  const [cur, setCur] = React.useState({});            /* por materia: { slots:[{day,ini,fin}], pars:[iso] } */
  const scRef = React.useRef(null);

  React.useEffect(() => { fetch("/planes/index.json").then(r => r.json()).then(j => setPlanes(planesOfrecibles(j))).catch(() => {}); }, []);
  React.useEffect(() => { scRef.current?.querySelector(".bv-paso.on")?.scrollTo?.(0, 0); }, [step]);

  const first = nombre.trim().split(/\s+/)[0] || "";
  const ofrecidos = planes.filter(pl => {
    const hay = _n(`${pl.carrera} ${pl.sigla} ${pl.facultad}`), txt = _n(`${inst} ${carrera}`).split(/\s+/).filter(w => w.length > 2);
    return txt.some(w => hay.includes(w));
  });
  const elegirPlan = async (pl) => {
    if (plan && plan._archivo === pl.archivo) { setPlan(null); setElegidas([]); return; }
    try {
      const j = await (await fetch(`/planes/${pl.archivo}`)).json();
      j._archivo = pl.archivo; setPlan(j); setElegidas([]);
      setInst(j.sigla); setCarrera(j.carrera);
    } catch { /* sin conexión: sigue a mano */ }
  };

  const materias = plan
    ? plan.materias.filter(m => elegidas.includes(m.codigo)).map(m => ({ key: m.codigo, name: m.nombre }))
    : mats;
  const colorDe = (i) => COLORS[i % COLORS.length];
  const c = (key) => cur[key] || { slots: [], pars: [""] };
  const setC = (key, fn) => setCur(x => ({ ...x, [key]: fn(c(key)) }));

  const addMat = () => {
    const v = draft.trim(); if (!v) return;
    setMats(m => [...m, { key: "m" + uid(), name: v }]); setDraft("");
  };

  const nClases = materias.reduce((a, m) => a + c(m.key).slots.length, 0);
  const nPar = materias.reduce((a, m) => a + c(m.key).pars.filter(Boolean).length, 0);

  const finish = () => {
    Store.set(s => {
      s.profile.name = nombre.trim() || "Estudiante";
      s.profile.initial = (nombre.trim() || "E")[0].toUpperCase();
      s.profile.role = "uni";
      s.profile.uni = inst.trim();
      s.profile.career = carrera.trim();
      s.profile.year = anio;
      if (!s.events) s.events = [];
      const armar = (m, i, extra) => {
        const id = uid(), color = colorDe(i), k = c(m.key);
        const fechas = k.pars.filter(Boolean).map((date, j) => {
          const eventId = uid(), t = `Parcial ${j + 1}`;
          s.events.push({ id: eventId, title: `${t} · ${m.name}`, date, day: parseInt(date.slice(8, 10)), kind: "parcial", important: true, subjectId: id, color });
          return { id: uid(), t, date, important: true, eventId };
        });
        return {
          id, name: m.name, color, prof: "", profs: [], next: "", link: "", pct: 0,
          board: null, boardMode: false, showDots: true, files: [], photo: null,
          schedule: k.slots.slice().sort((a, b) => DIAS.findIndex(d => d[0] === a.day) - DIAS.findIndex(d => d[0] === b.day)).map(x => ({ day: x.day, from: x.ini || "", to: x.fin || "" })),
          ...(fechas.length ? { lists: { fechas } } : {}),
          ...extra,
        };
      };
      if (plan) {
        /* carrera con plan oficial: el mapa de correlativas queda armado y las elegidas pasan a "cursando" */
        const cod = new Set(elegidas);
        s.plan.subjects = planAModelo(plan, {}).map(m => cod.has(m.id) ? { ...m, base: "cursando" } : m);
        s.plan.carrera = { archivo: plan._archivo, sigla: plan.sigla, carrera: plan.carrera, plan: plan.plan, estado: plan.estado };
        s.subjects = plan.materias.filter(m => cod.has(m.codigo)).map((m, i) => armar({ key: m.codigo, name: m.nombre }, i, { year: String(m.anio) }));
      } else if (mats.length) {
        s.subjects = mats.map((m, i) => armar(m, i, {}));
      }
    });
    onDone?.();
  };

  const valido = step === 1 ? !!nombre.trim() : step === 3 ? (materias.length > 0 || !!draft.trim()) : true;
  const next = () => {
    if (step === 0) return setStep(1);
    if (!valido) return;
    if (step === 3 && draft.trim() && !plan) addMat();
    if (step === LAST) return finish();
    setStep(step + 1);
  };
  const back = () => setStep(Math.max(0, step - 1));
  const cta = step === 0 ? "Empezar" : step === LAST ? "Entrar a FacuDeck" : "Continuar";

  const paso = (i) => "bv-paso" + (step === i ? " on" : i < step ? " antes" : "") + (i === 0 || i === LAST ? " lleno" : "");
  const cabeza = (i, titulo, sub) => (
    <>
      <div className="bv-hubby"><HubbyOrb pose={POSES[i]} size={84} /></div>
      <h1 className="bv-h1">{titulo}</h1>
      {sub && <p className="bv-sub">{sub}</p>}
    </>
  );

  return (
    <div className="ac-root bv-root" ref={scRef}>
      <div className="ac-cielo" aria-hidden="true"><i className="ac-b1" /><i className="ac-b2" /><i className="ac-b3" /></div>

      <div className={"bv-top" + (step > 0 && step < LAST ? " on" : "")}>
        <button className="bv-atras" onClick={back} aria-label="Atrás"><Atras /></button>
        <div className="bv-segs">{[1, 2, 3, 4, 5].map(i => <span key={i} className={i <= step ? "on" : ""} />)}</div>
        <button className="bv-saltar" style={{ visibility: step >= 4 && step <= 5 ? "visible" : "hidden" }} onClick={() => setStep(step + 1)}>Saltar</button>
      </div>

      <div className="bv-cuerpo">
        {/* 0 · hola */}
        <section className={paso(0)}>
          <div className="bv-hola">
            <div className="bv-hola-hubby"><span className="ac-sombra" /><div className="ac-flota"><HubbyOrb pose="saluda" size={196} /></div></div>
            <h1 className="bv-h1 grande">Hola, soy tu asistente</h1>
            <p className="bv-sub centro">Unas preguntas rápidas y la app arranca con tus materias. Lo demás lo vas sumando de a poco.</p>
            <span className="bv-pastilla">Son 5 pasos, menos de 2 minutos</span>
          </div>
        </section>

        {/* 1 · nombre */}
        <section className={paso(1)}>
          {cabeza(1, "¿Cómo te llamás?", "Así te saludo cada día.")}
          <input className="ac-input bv-grande" placeholder="Tu nombre" value={nombre} autoComplete="given-name"
            onChange={e => setNombre(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && nombre.trim()) setStep(2); }} />
        </section>

        {/* 2 · carrera */}
        <section className={paso(2)}>
          {cabeza(2, first ? `¿Qué estudiás, ${first}?` : "¿Qué estudiás?", "Lo uso para tu perfil y para entender cómo es tu cursada.")}
          <div className="bv-col">
            <input className="ac-input" placeholder="Carrera" value={carrera} onChange={e => setCarrera(e.target.value)} />
            <input className="ac-input" placeholder="Universidad o instituto" value={inst} onChange={e => setInst(e.target.value)} />
          </div>
          <span className="bv-rotulo">AÑO QUE CURSÁS</span>
          <div className="bv-fila">
            {ANIOS.map(([v, l]) => <button key={v} className={"bv-pill" + (anio === v ? " on" : "")} onClick={() => setAnio(v)}>{l}</button>)}
          </div>
          {(ofrecidos.length > 0 || plan) && (
            <>
              <span className="bv-rotulo">¿ES ESTA TU CARRERA?</span>
              <p className="bv-nota">Si la elegís, te cargo las materias y las correlativas solas.</p>
              <div className="bv-col">
                {(plan && !ofrecidos.some(p => p.archivo === plan._archivo) ? [planes.find(p => p.archivo === plan._archivo)].filter(Boolean) : []).concat(ofrecidos).map(pl => {
                  const on = plan && plan._archivo === pl.archivo;
                  return (
                    <button key={pl.archivo} className={"bv-plan" + (on ? " on" : "")} onClick={() => elegirPlan(pl)}>
                      <span className="bv-plan-txt"><b>{pl.carrera}</b><span>{pl.sigla} · {pl.facultad} · plan {pl.plan}</span></span>
                      <span className="bv-check">{on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* 3 · materias */}
        <section className={paso(3)}>
          {cabeza(3, "¿Qué materias cursás este cuatrimestre?", plan ? `Tocá las que cursás ahora. Te muestro las de ${ANIOS.find(a => a[0] === anio)?.[1] || anio} año.` : "Cada una tiene su color. Después podés sumar más.")}
          {plan ? (
            <div className="bv-chips">
              {plan.materias.filter(m => String(m.anio) === String(anio) || elegidas.includes(m.codigo)).map(m => {
                const on = elegidas.includes(m.codigo);
                return <button key={m.codigo} className={"bv-chip" + (on ? " on" : "")} aria-pressed={on}
                  onClick={() => setElegidas(e => on ? e.filter(x => x !== m.codigo) : [...e, m.codigo])}>{m.nombre}</button>;
              })}
            </div>
          ) : (
            <>
              <div className="bv-fila">
                <input className="ac-input" placeholder="Nombre de la materia" value={draft}
                  onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter") addMat(); }} />
                <button className="bv-mas" onClick={addMat} aria-label="Agregar materia"><Mas /></button>
              </div>
              <div className="bv-col bv-lista">
                {mats.map((m, i) => (
                  <div key={m.key} className="bv-mat">
                    <span className="bv-dot" style={{ background: colorDe(i) }} />
                    <span className="bv-mat-n">{m.name}</span>
                    <button className="bv-x" onClick={() => setMats(x => x.filter(y => y.key !== m.key))} aria-label={`Quitar ${m.name}`}><Cruz /></button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* 4 · clases */}
        <section className={paso(4)}>
          {cabeza(4, "¿Cuándo tenés clases?", "Marcá los días y el horario. Lo paso solo a tu calendario, todas las semanas.")}
          <div className="bv-col">
            {materias.length === 0 && <p className="bv-nota">No cargaste materias. Podés seguir y sumarlas después.</p>}
            {materias.map((m, i) => {
              const k = c(m.key), col = colorDe(i);
              return (
                <div key={m.key} className="bv-card">
                  <div className="bv-card-cab"><span className="bv-dot" style={{ background: col }} /><b>{m.name}</b></div>
                  <div className="bv-dias">
                    {DIAS.map(([d, l, ln]) => {
                      const on = k.slots.some(x => x.day === d);
                      return <button key={d} className={"bv-dia" + (on ? " on" : "")} style={on ? { background: col } : undefined} aria-label={ln} aria-pressed={on}
                        onClick={() => setC(m.key, x => ({ ...x, slots: on ? x.slots.filter(y => y.day !== d) : [...x.slots, { day: d, ini: x.slots[0]?.ini || "", fin: x.slots[0]?.fin || "" }] }))}>{l}</button>;
                    })}
                  </div>
                  {k.slots.slice().sort((a, b) => DIAS.findIndex(d => d[0] === a.day) - DIAS.findIndex(d => d[0] === b.day)).map(sl => (
                    <div key={sl.day} className="bv-hora">
                      <span>{DIAS.find(d => d[0] === sl.day)[2]}</span>
                      <input type="time" value={sl.ini} aria-label="Empieza" onChange={e => { const v = e.target.value; setC(m.key, x => ({ ...x, slots: x.slots.map(y => y.day === sl.day ? { ...y, ini: v } : y) })); }} />
                      <i>a</i>
                      <input type="time" value={sl.fin} aria-label="Termina" onChange={e => { const v = e.target.value; setC(m.key, x => ({ ...x, slots: x.slots.map(y => y.day === sl.day ? { ...y, fin: v } : y) })); }} />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>

        {/* 5 · parciales */}
        <section className={paso(5)}>
          {cabeza(5, "¿Ya tenés fechas de parciales?", "Si todavía no las anunciaron, dejalas vacías y las cargás después.")}
          <div className="bv-col">
            {materias.map((m, i) => {
              const k = c(m.key);
              return (
                <div key={m.key} className="bv-par">
                  <div className="bv-card-cab"><span className="bv-dot" style={{ background: colorDe(i) }} /><b>{m.name}</b></div>
                  {k.pars.map((v, j) => (
                    <div key={j} className="bv-par-fila">
                      <span>Parcial {j + 1}</span>
                      <input type="date" value={v} aria-label={`Parcial ${j + 1} de ${m.name}`} onChange={e => { const val = e.target.value; setC(m.key, x => ({ ...x, pars: x.pars.map((p, q) => q === j ? val : p) })); }} />
                      <button className="bv-x chico" style={{ visibility: k.pars.length > 1 || v ? "visible" : "hidden" }} aria-label="Quitar"
                        onClick={() => setC(m.key, x => ({ ...x, pars: x.pars.length > 1 ? x.pars.filter((_, q) => q !== j) : [""] }))}><Cruz s={11} /></button>
                    </div>
                  ))}
                  {k.pars.length < 4 && (
                    <button className="bv-otro" onClick={() => setC(m.key, x => ({ ...x, pars: [...x.pars, ""] }))}><Mas s={11} />Agregar parcial {k.pars.length + 1}</button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 6 · listo */}
        <section className={paso(LAST)}>
          <div className="bv-hola">
            <div className="bv-hola-hubby chico"><HubbyOrb pose="festeja" size={132} /></div>
            <h1 className="bv-h1 grande">{first ? `Listo, ${first}` : "Listo"}</h1>
            <p className="bv-sub centro">
              {materias.length
                ? `Cargué ${plural(materias.length, "materia", "materias")}, ${plural(nClases, "clase", "clases")} por semana y ${plural(nPar, "parcial", "parciales")}. Todo ya está en tu calendario.`
                : "Tu cuenta está lista. Las materias las sumás cuando quieras desde Facultad, o contale al asistente y él las carga."}
            </p>
          </div>
        </section>
      </div>

      <div className="ac-pie bv-pie">
        <button className={"ac-cta" + (valido ? "" : " apagado")} onClick={next}>{cta}</button>
        {step === 0 && <button className="ac-switch" onClick={finish}>Completar después</button>}
      </div>
    </div>
  );
}

export { Bienvenida };
