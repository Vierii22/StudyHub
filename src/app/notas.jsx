import React from 'react';
import '../progreso.css';
import { Icon } from './icons.jsx';
import { useStore, toast, DEFAULT_EVAL, PASSING, subjectPromedio, deriveEstado, isSubjectDone, todayLocal } from './store.jsx';
import { condicionPromo, resumenPromo } from './notasLogic.js';
import { Hubby } from './ui.jsx';

/* ============================================================
   PROGRESO — igual al boceto:
   · celu: diseno/Pantalla Progreso Hub.dc.html (¿llegás a promocionar?
     grande, una fila por materia, notas y condición con su configuración,
     avance del temario).
   · PC: diseno/PC Progreso.dc.html (4 números arriba, notas en grilla,
     temario por materia y horas de estudio de la semana).
   La cuenta de la condición vive en notasLogic.js (npm run test-condicion).
   ============================================================ */

const fmt = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
const cuatri = () => { const d = new Date(); return `${d.getMonth() < 7 ? "1.º" : "2.º"} cuatrimestre · ${d.getFullYear()}`; };
const evDe = (s) => ({ ...DEFAULT_EVAL, ...(s.eval || {}), promo: { ...DEFAULT_EVAL.promo, ...(s.eval?.promo || {}) } });

/* las notas que se cargan: P1…Pn (con su recuperatorio si hace falta), coloquio y final */
const slotsDe = (s) => {
  const ev = evDe(s), g = s.grades || {}, out = [];
  for (let i = 1; i <= (ev.parciales || 0); i++) {
    out.push({ k: "p" + i, l: "Parcial " + i, c: "P" + i });
    const v = g["p" + i], r = g["p" + i + "r"];
    if ((v != null && v !== "" && Number(v) < PASSING) || (r != null && r !== "")) out.push({ k: "p" + i + "r", l: "Recu " + i, c: "R" + i, recu: true });
  }
  if (ev.coloquio) out.push({ k: "coloquio", l: "Coloquio", c: "Col", col: true });
  if (ev.final) out.push({ k: "final", l: "Final", c: "Final" });
  return out;
};

/* ── festejo al aprobar / promocionar ── */
const CONFETTI_COLORS = ["#D9551F", "#F4A94E", "#3A332B", "#639922", "#96360F"];
const Celebration = ({ info, onClose }) => {
  const pieces = React.useMemo(() => Array.from({ length: 26 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.5, dur: 1.6 + Math.random() * 1,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], rot: Math.random() * 360, size: 6 + Math.random() * 6,
  })), [info]);
  if (!info) return null;
  const isPromo = info.type === "promocionada";
  return (
    <div className="cele-overlay" onClick={() => onClose(false)}>
      {isPromo && pieces.map((p, i) => (
        <span key={i} className="cele-confetti" style={{ left: `${p.left}%`, background: p.color, width: p.size, height: p.size * 0.5, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }} />
      ))}
      <div className="cele-card" onClick={(e) => e.stopPropagation()}>
        <Hubby pose={isPromo ? "festejo" : "contento"} size={76} className="cele-hubby" />
        {isPromo ? <div className="cele-stamp">PROMOCIONADA<span>promedio {info.promedio}</span></div> : (
          <>
            <svg className="cele-check" viewBox="0 0 52 52"><circle cx="26" cy="26" r="23" fill="none" stroke="#3B6D11" strokeWidth="3" /><path fill="none" stroke="#3B6D11" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" d="M15 27l7 7 16-16" /></svg>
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

const Switch = ({ on }) => <span className={`pg-sw${on ? " on" : ""}`}><span /></span>;
const Stepper = ({ l, v, onMenos, onMas }) => (
  <div className="pg-step">
    <span>{l}</span>
    <div><button type="button" onClick={onMenos}>−</button><b>{v}</b><button type="button" className="mas" onClick={onMas}>+</button></div>
  </div>
);

/* tarjeta de notas de una materia (igual en celu y PC) */
const NotasMateria = ({ s, onGrade, onEval, onPromoManual, onOpen }) => {
  const [cfg, setCfg] = React.useState(false);
  const ev = evDe(s), g = s.grades || {};
  const c = condicionPromo(s);
  const prom = subjectPromedio(s);
  const slots = slotsDe(s);
  const thr = ev.promo.threshold ?? 7;
  const promedia = ev.promo.mode !== "parciales";
  return (
    <article className="pg-nota">
      <div className="arriba">
        <div className="iz">
          <span className="nom" onClick={onOpen} role="button" tabIndex={0}><span className="pt" style={{ background: s.color }} /><span>{s.name}</span></span>
          <span className={`pg-estado ${c.k}`}>{c.l}</span>
        </div>
        <span className="prom"><small>Promedio</small><b>{prom != null ? fmt(prom) : "—"}</b></span>
      </div>
      {slots.length > 0 && (
        <div className="slots" style={{ gridTemplateColumns: `repeat(${Math.min(4, slots.length)},minmax(0,1fr))` }}>
          {slots.map((x) => {
            const v = g[x.k], has = v != null && v !== "", bad = has && Number(v) < PASSING, good = has && Number(v) >= thr;
            return (
              <label key={x.k} className={`slot${bad ? " mal" : good ? " bien" : ""}${x.col ? " col" : ""}`}>
                <span>{x.l}</span>
                <input type="number" min="0" max="10" step="0.5" inputMode="decimal" value={has ? v : ""} placeholder="—"
                  onChange={(e) => { const raw = e.target.value; const n = raw === "" ? null : Math.max(0, Math.min(10, parseFloat(raw))); onGrade(x.k, n == null || isNaN(n) ? null : n); }} />
              </label>
            );
          })}
        </div>
      )}
      <span className="hint">{c.hint}</span>
      <button type="button" className={`pg-cfg${cfg ? " on" : ""}`} onClick={() => setCfg(!cfg)}><Icon name="gear" size={13} />{cfg ? "Listo" : "Configurar evaluación"}</button>
      {cfg && (
        <div className="pg-cfgbox">
          <Stepper l="Parciales" v={ev.parciales} onMenos={() => onEval({ parciales: Math.max(1, ev.parciales - 1) })} onMas={() => onEval({ parciales: Math.min(4, ev.parciales + 1) })} />
          <Stepper l="Nota para promocionar" v={fmt(thr)} onMenos={() => onEval({ promo: { ...ev.promo, threshold: Math.max(4, thr - 0.5) } })} onMas={() => onEval({ promo: { ...ev.promo, threshold: Math.min(10, thr + 0.5) } })} />
          <div className="tg" onClick={() => onEval({ promo: { ...ev.promo, on: !ev.promo.on } })} role="button" tabIndex={0}>
            <div><b>¿Se puede promocionar?</b><small>{ev.promo.on ? "Sí, sin rendir final" : "No: siempre vas a final"}</small></div><Switch on={ev.promo.on} />
          </div>
          {ev.promo.on && (
            <div className="tg" onClick={() => onEval({ promo: { ...ev.promo, mode: promedia ? "parciales" : "promedio" } })} role="button" tabIndex={0}>
              <div><b>¿Los parciales se promedian?</b><small>{promedia ? `Sí: el promedio tiene que dar ${fmt(thr)} o más` : `No: cada parcial tiene que ser ${fmt(thr)} o más`}</small></div><Switch on={promedia} />
            </div>
          )}
          <div className="tg" onClick={() => onEval({ coloquio: !ev.coloquio })} role="button" tabIndex={0}>
            <div><b>Coloquio para promocionar</b><small>Además de los parciales</small></div><Switch on={!!ev.coloquio} />
          </div>
          <div className="tg" onClick={() => onEval({ final: !ev.final })} role="button" tabIndex={0}>
            <div><b>Tiene final</b><small>Para cargar la nota del final</small></div><Switch on={!!ev.final} />
          </div>
          <div className="tg ult" onClick={onPromoManual} role="button" tabIndex={0}>
            <div><b>Marcar promocionada a mano</b><small>Cuando te lo confirma la cátedra</small></div><Switch on={!!s.promoManual} />
          </div>
        </div>
      )}
    </article>
  );
};

/* avance del temario de una materia */
const Avance = ({ s, pc, onOpen }) => {
  const [open, setOpen] = React.useState(false);
  const ts = s.lists?.temas || [];
  const est = ts.filter((t) => t.estudiado).length, res = ts.filter((t) => t.resumido || t.estudiado).length;
  const pct = ts.length ? Math.round(est / ts.length * 100) : 0;
  const prox = (s.lists?.fechas || []).filter((f) => f.date && f.date >= todayLocal()).sort((a, b) => a.date.localeCompare(b.date))[0];
  return (
    <div className={`pg-av${pc ? " pc" : ""}`}>
      <div className="top" onClick={() => setOpen(!open)} role="button" tabIndex={0}>
        <div className="a">
          <span className="nom"><span className="pt" style={{ background: s.color }} /><span>{s.name}</span></span>
          <span className="der">{pc && <small>{`${est}/${ts.length} estudiados`}</small>}<b>{pct}%</b><span className="chev" style={{ transform: `rotate(${open ? 180 : 0}deg)` }}><Icon name="chevron" size={14} /></span></span>
        </div>
        <div className="bar"><i className="r" style={{ width: `${ts.length ? res / ts.length * 100 : 0}%` }} /><i className="e" style={{ width: `${pct}%` }} /></div>
        {!pc && <div className="b"><span>{`${est} de ${ts.length} estudiados · ${res} resumidos`}</span><span>{prox ? `${prox.t} · ${new Date(prox.date + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "")}` : ""}</span></div>}
      </div>
      {open && (
        <div className="temas">
          {ts.map((t) => (
            <div key={t.id}><span className="d" style={{ background: t.estudiado ? "var(--acc)" : t.resumido ? "color-mix(in oklch, var(--acc) 35%, #FFFFFF)" : "rgba(22,20,28,.15)" }} /><span className="n">{t.t}</span><span className="e">{t.estudiado ? "Estudiado" : t.resumido ? "Resumido" : "A estudiar"}</span></div>
          ))}
          {!ts.length && <span className="vacio">Todavía no cargaste temas.</span>}
          <button type="button" className="ir" onClick={onOpen}>{pc ? "Editar temario" : "Editar temas en la materia"}{!pc && <Icon name="chevR" size={14} />}</button>
        </div>
      )}
    </div>
  );
};

const esPC = () => typeof window !== "undefined" && window.innerWidth > 960;
const Notas = ({ onOpenSubject }) => {
  const [data, set] = useStore();
  const subjects = data.subjects || [];
  const [pc, setPc] = React.useState(esPC);
  const [celebrate, setCelebrate] = React.useState(null);
  const [replay, setReplay] = React.useState(null);
  React.useEffect(() => { const f = () => setPc(esPC()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);

  const festejo = (s, antes, despues) => {
    if (antes === despues) return;
    let info = null;
    if (despues === "promocionada") info = { type: "promocionada", subjectName: s.name, promedio: subjectPromedio(s) };
    else if (despues === "aprobada" && antes !== "promocionada") info = { type: "aprobada", subjectName: s.name };
    if (info) { setCelebrate(info); setReplay(info); }
  };
  const setGrade = (s, k, v) => {
    const antes = deriveEstado(s), sig = { ...s, grades: { ...(s.grades || {}), [k]: v } };
    set((st) => { const sb = st.subjects.find((x) => x.id === s.id); sb.grades = { ...(sb.grades || {}), [k]: v }; });
    festejo(sig, antes, deriveEstado(sig));
  };
  const setEval = (s, patch) => set((st) => { const sb = st.subjects.find((x) => x.id === s.id); sb.eval = { ...evDe(sb), ...patch }; });
  const setPromoManual = (s) => {
    const v = !s.promoManual, antes = deriveEstado(s);
    set((st) => { st.subjects.find((x) => x.id === s.id).promoManual = v; });
    festejo({ ...s, promoManual: v }, antes, deriveEstado({ ...s, promoManual: v }));
    if (v) toast(`${s.name} marcada como promocionada`);
  };

  const { ok, de, conds } = resumenPromo(subjects);
  const cursando = subjects.filter((s) => !isSubjectDone(s) || deriveEstado(s) === "promocionada");
  const todasNotas = subjects.flatMap((s) => Object.entries(s.grades || {}).filter(([, v]) => v != null && v !== "").map(([, v]) => Number(v)));
  const promGral = todasNotas.length ? todasNotas.reduce((a, b) => a + b, 0) / todasNotas.length : null;
  const mensaje = !de ? "Cargá tus materias para ver cómo venís." : ok === de ? "Todas van para promoción. Mantené el ritmo en los parciales que vienen."
    : ok > 0 ? `Vas para promocionar ${ok} ${ok === 1 ? "materia" : "materias"}. Mirá abajo cuáles necesitan más atención.`
    : "Por ahora ninguna llega a promoción. Mirá abajo qué nota necesitás en cada una.";
  const orden = [...subjects].sort((a, b) => isSubjectDone(a) - isSubjectDone(b));
  const conTemas = subjects.filter((s) => (s.lists?.temas || []).length > 0);
  const abrir = (id) => onOpenSubject && onOpenSubject(id);
  const tarjeta = (s) => <NotasMateria key={s.id} s={s} onGrade={(k, v) => setGrade(s, k, v)} onEval={(p) => setEval(s, p)} onPromoManual={() => setPromoManual(s)} onOpen={() => abrir(s.id)} />;

  /* horas de estudio de la semana (sesiones del modo estudiar) */
  const semana = (() => {
    const hoy = new Date(), lun = new Date(hoy); lun.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
    return ["L", "M", "X", "J", "V", "S", "D"].map((l, i) => {
      const d = new Date(lun); d.setDate(lun.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const min = subjects.reduce((a, s) => a + (s.lists?.sesiones || []).filter((x) => x.fecha === iso).reduce((b, x) => b + (x.min || 0), 0), 0);
      return { l, h: min / 60, hoy: iso === todayLocal() };
    });
  })();
  const totalH = semana.reduce((a, d) => a + d.h, 0), maxH = Math.max(1, ...semana.map((d) => d.h));
  const fin = subjects.length - cursando.length;

  const festejoEl = <Celebration info={celebrate} onClose={(rep) => { setCelebrate(null); if (rep) setTimeout(() => setCelebrate(replay), 50); }} />;

  if (!subjects.length) return (
    <div className={pc ? "pgp" : "pg"}>
      <div className="pg-tit"><span>{cuatri()}</span><h1>Progreso</h1></div>
      <div className="pg-vacio"><Hubby pose="idle" size={92} /><b>Todavía no tenés materias</b><span>Cargalas en Materias y acá vas a ver tus notas y si llegás a promocionar.</span></div>
    </div>
  );

  if (pc) return (
    <div className="pgp">
      <div className="pgp-cab">
        <div className="pg-tit"><span>{cuatri()}</span><h1>Progreso</h1></div>
        <span className="msj">{mensaje}</span>
      </div>
      <div className="pgp-stats">
        {[["¿LLEGÁS A PROMOCIONAR?", `${ok}/${de}`, "materias van para promoción", true], ["PROMEDIO", promGral != null ? fmt(promGral) : "—", `${todasNotas.length} notas cargadas`], ["ESTUDIO", `${fmt(totalH)} h`, "esta semana, solo sesiones medidas"], ["MATERIAS", String(cursando.length), `${fin} finalizada${fin === 1 ? "" : "s"}`]].map(([k, v, sub, hi]) => (
          <div key={k} className={`st${hi ? " hi" : ""}`}><small>{k}</small><b>{v}</b><span>{sub}</span></div>
        ))}
      </div>
      <section className="pgp-notas">
        <div className="h"><b>Notas y condición</b><span>Escribí tus notas. Configurá cómo se promociona cada materia.</span></div>
        <div className="grid">{orden.map(tarjeta)}</div>
      </section>
      <div className="pgp-dos">
        <section className="pgp-caja">
          <div className="h"><b>Temario por materia</b><div className="ley"><span><i style={{ background: "var(--acc)" }} />Estudiado</span><span><i style={{ background: "color-mix(in oklch, var(--acc) 35%, #FFFFFF)" }} />Resumido</span></div></div>
          {conTemas.map((s) => <Avance key={s.id} s={s} pc onOpen={() => abrir(s.id)} />)}
          {!conTemas.length && <span className="vacio">Cuando cargues temas en tus materias, vas a ver tu avance acá.</span>}
        </section>
        <section className="pgp-caja">
          <div className="h"><b>Horas de estudio</b><span>esta semana · sesiones medidas</span></div>
          <div className="pgp-barras">
            {semana.map((d) => (
              <div key={d.l}><small>{d.h ? fmt(d.h) : ""}</small><i style={{ height: `${Math.max(4, d.h / maxH * 140)}px`, background: d.hoy ? "var(--acc)" : d.h ? "#16141C" : "rgba(22,20,28,.08)" }} /><span>{d.l}</span></div>
            ))}
          </div>
        </section>
      </div>
      {festejoEl}
    </div>
  );

  return (
    <div className="pg">
      <div className="pg-manchas" aria-hidden="true"><i /><i /></div>
      <div className="pg-tit pg-sube"><span>{cuatri()}</span><h1>Progreso</h1></div>
      <div className="pg-hero pg-sube" style={{ animationDelay: ".05s" }}>
        <span className="l">¿Llegás a promocionar?</span>
        <div className="n"><b>{ok}</b><span>{`de ${de} ${de === 1 ? "materia" : "materias"}`}</span></div>
        <span className="m">{mensaje}</span>
        <div className="chips"><span>{promGral != null ? `Promedio ${fmt(promGral)}` : "Sin notas todavía"}</span><span>{`${todasNotas.length} ${todasNotas.length === 1 ? "nota cargada" : "notas cargadas"}`}</span></div>
      </div>
      <div className="pg-filas">
        {cursando.map((s, i) => (
          <div key={s.id} className="pg-fila" onClick={() => abrir(s.id)} role="button" tabIndex={0}>
            <div className="a"><span className="nom"><span className="pt" style={{ background: s.color }} /><span>{s.name}</span></span><span className={`pg-estado ${conds[i].k}`}>{conds[i].l}</span></div>
            <span className="h">{conds[i].hint}</span>
          </div>
        ))}
      </div>
      <div className="pg-sec"><b>Notas y condición</b><span>tocá una nota para editar</span></div>
      <div className="pg-lista">{orden.map(tarjeta)}</div>
      {conTemas.length > 0 && (
        <>
          <div className="pg-sec"><b>Avance por materia</b><span>tocá para ver detalle</span></div>
          <div className="pg-ley"><span><i style={{ background: "color-mix(in oklch, var(--acc) 35%, #FFFFFF)" }} />Resumido</span><span><i style={{ background: "var(--acc)" }} />Estudiado</span></div>
          <div className="pg-lista">{conTemas.map((s) => <Avance key={s.id} s={s} onOpen={() => abrir(s.id)} />)}</div>
        </>
      )}
      {festejoEl}
    </div>
  );
};

export { Notas };
