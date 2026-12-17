import React from 'react';
import '../materias.css';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, todayLocal, COLORS } from './store.jsx';
import { deriveEstado, subjectPromedio } from './notasLogic.js';

/* ============================================================
   MIS MATERIAS — igual al boceto:
   · celu: diseno/Pantalla Materias Hub.dc.html (tarjetas de color en pila,
     Plan de estudio y Correlativas arriba, buscar, filtros, Nueva materia).
   · PC: diseno/PC Materias.dc.html (encabezado con buscar y filtros, la
     semana del plan de estudio y la grilla de tarjetas).
   ============================================================ */

const EASE = "cubic-bezier(.22,1,.36,1)";
const TONES = [16, 26, 36, 46, 58];
const DN = [["lun", "Lun"], ["mar", "Mar"], ["mie", "Mié"], ["jue", "Jue"], ["vie", "Vie"]];
const DIAS_ABR = { lun: "Lun", mar: "Mar", mie: "Mié", "mié": "Mié", jue: "Jue", vie: "Vie", sab: "Sáb", "sáb": "Sáb", dom: "Dom" };
const WD = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];
const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fechaCorta = (iso) => new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
const yLista = (xs) => xs.length > 1 ? xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1] : xs[0] || "";
const horaTxt = (f) => { if (typeof f === "number") { const m = Math.round(f * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; } return /^\d/.test(f || "") ? f : ""; };

const diasDe = (s) => yLista([...new Set((s.schedule || []).map((r) => DIAS_ABR[String(r?.day || "").toLowerCase()]).filter(Boolean))]);

/* lo que hace falta de cada materia para la tarjeta */
const infoMateria = (s, data, hoy) => {
  const estado = deriveEstado(s);
  const fin = estado === "aprobada" || estado === "promocionada";
  const ts = s.lists?.temas || [];
  const prog = fin ? 100 : ts.length ? Math.round(ts.filter((t) => t.estudiado).length / ts.length * 100) : 0;
  const prox = [
    ...(data.events || []).filter((e) => e.subjectId === s.id && e.date >= hoy && (e.kind === "parcial" || e.kind === "entrega" || /parcial|final|tp|entrega|recuperatorio/i.test(e.title || ""))).map((e) => ({ t: e.title.replace(new RegExp(`\\s*·\\s*${s.name}$`), ""), date: e.date })),
    ...(s.lists?.fechas || []).filter((f) => f.date >= hoy && !f.eventId).map((f) => ({ t: f.t, date: f.date })),
  ].sort((a, b) => a.date.localeCompare(b.date))[0];
  const prom = fin ? subjectPromedio(s) : null;
  return {
    s, fin, prog, dias: diasDe(s),
    estado: fin ? (estado === "promocionada" ? "Promocionada" : "Finalizada") : "Cursando",
    next: fin ? (prom != null ? `Nota final · ${prom}` : "Aprobada") : prox ? `${prox.t} · ${fechaCorta(prox.date)}` : "Sin parcial cargado",
  };
};

/* el plan de estudio de esta semana (lun a dom), de lo que armaste en cada materia */
const usePlanSemana = (data, set) => {
  const hoy = new Date();
  const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
  const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(lunes); d.setDate(lunes.getDate() + i); return d; });
  const items = (iso) => {
    const out = [];
    (data.subjects || []).forEach((s) => (s.studyPlan || []).forEach((p) => {
      if (p.date !== iso) return;
      const tema = (s.lists?.temas || []).find((t) => t.id === p.temaId);
      if (!tema) return;
      out.push({ id: p.id, sid: s.id, t: tema.t, m: s.name, c: s.color, h: horaTxt(p.franja), hecho: !!p.hecho });
    }));
    return out.sort((a, b) => (a.h || "99").localeCompare(b.h || "99"));
  };
  const toggle = (it) => set((st) => {
    const p = (st.subjects.find((x) => x.id === it.sid)?.studyPlan || []).find((x) => x.id === it.id);
    if (p) p.hecho = !p.hecho;
  });
  const examenDe = (iso) => (data.events || []).find((e) => e.date === iso && e.kind === "parcial");
  return { dias, items, toggle, examenDe, hoyIso: isoDe(hoy) };
};

/* hoja / ventana para crear una materia: nombre y días de cursada */
const NuevaMateria = ({ pc, onClose }) => {
  const [data, set] = useStore();
  const [nombre, setNombre] = React.useState("");
  const [dias, setDias] = React.useState([]);
  const ok = nombre.trim().length > 1;
  const crear = () => {
    if (!ok) return;
    const n = (data.subjects || []).length;
    set((s) => {
      s.subjects = [...(s.subjects || []), {
        id: uid(), name: nombre.trim(), color: COLORS[n % COLORS.length], prof: "", profs: [], next: "", link: "", pct: 0,
        board: null, boardMode: false, showDots: true, files: [], photo: null,
        schedule: DN.filter(([k]) => dias.includes(k)).map(([k]) => ({ day: k, from: "", to: "" })),
      }];
    });
    toast(`${nombre.trim()} · lista`);
    onClose();
  };
  const cuerpo = (
    <>
      <input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") crear(); }} placeholder="Nombre (ej: Química)" className="mh-in" />
      <div className="mh-dias-box">
        <span>Días de cursada</span>
        <div className="mh-dias">{DN.map(([k, l]) => <button key={k} type="button" className={dias.includes(k) ? "on" : ""} onClick={() => setDias((d) => d.includes(k) ? d.filter((x) => x !== k) : [...d, k])}>{l}</button>)}</div>
      </div>
      <button type="button" className={`mh-crear${ok ? " ok" : ""}`} onClick={crear}>Crear materia</button>
    </>
  );
  return (
    <>
      <div className="mh-velo" onClick={onClose} />
      {pc ? (
        <div className="mh-modal" role="dialog">
          <div className="mh-modal-cab"><b>Nueva materia</b><button type="button" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={15} /></button></div>
          {cuerpo}
        </div>
      ) : (
        <div className="mh-hoja" role="dialog"><span className="asa" /><b className="tit">Nueva materia</b>{cuerpo}</div>
      )}
    </>
  );
};

const Check = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>;

/* ════════ CELU ════════ */
const MateriasCelu = ({ lista, filtro, setFiltro, q, setQ, onOpen, onNav, resumen, plan, cursando }) => {
  const [buscar, setBuscar] = React.useState(false);
  const [nueva, setNueva] = React.useState(false);
  const [planAbierto, setPlanAbierto] = React.useState(false);
  const [diaPlan, setDiaPlan] = React.useState(() => (new Date().getDay() + 6) % 7);
  const [visto, setVisto] = React.useState(false);
  React.useEffect(() => { const t = requestAnimationFrame(() => setVisto(true)); return () => cancelAnimationFrame(t); }, []);
  const hoyItems = plan.items(plan.hoyIso);
  const hoy = new Date();
  const diaSel = plan.dias[diaPlan];
  const itemsSel = plan.items(isoDe(diaSel));

  return (
    <div className="mh">
      <div className="mh-manchas" aria-hidden="true"><i /><i /><i /></div>
      <div className="mh-cab mh-sube">
        <div className="tit"><span>{resumen}</span><h1>Mis materias</h1></div>
        <div className="btns">
          <button type="button" className={`mh-buscar${buscar ? " on" : ""}`} onClick={() => { setBuscar(!buscar); if (buscar) setQ(""); }} aria-label="Buscar materia"><Icon name="search" size={18} /></button>
          <button type="button" className="mh-mas" onClick={() => setNueva(true)} aria-label="Nueva materia"><Icon name="plus" size={19} /></button>
        </div>
      </div>
      <div className="mh-buscador" style={{ maxHeight: buscar ? 70 : 0, opacity: buscar ? 1 : 0 }}>
        <div><Icon name="search" size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar materia" tabIndex={buscar ? 0 : -1} /></div>
      </div>
      <div className="mh-filtros mh-sube" style={{ animationDelay: ".06s" }}>
        <div>{[["todas", "Todas"], ["cursando", "Cursando"], ["finalizada", "Finalizadas"]].map(([k, l]) => <button key={k} type="button" className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{l}</button>)}</div>
      </div>

      <div className="mh-fila mh-sube" style={{ animationDelay: ".1s" }} onClick={() => setPlanAbierto(true)} role="button" tabIndex={0}>
        <div className="cal"><span>{WD[hoy.getDay()]}</span><b>{hoy.getDate()}</b></div>
        <div className="tx"><b>Plan de estudio</b><small>{hoyItems.length ? `Hoy: ${yLista(hoyItems.map((x) => x.t))}` : "Hoy no tenés nada para estudiar"}</small></div>
        <span className="ir"><Icon name="chevR" size={15} /></span>
      </div>
      <div className="mh-fila mh-sube" style={{ animationDelay: ".12s", marginTop: 10 }} onClick={() => onNav("correlatividades")} role="button" tabIndex={0}>
        <div className="ic"><Icon name="space" size={20} /></div>
        <div className="tx"><b>Correlativas</b><small>Qué podés cursar y qué te traba</small></div>
        <span className="ir"><Icon name="chevR" size={15} /></span>
      </div>

      <div className="mh-pila">
        {lista.map((m, i) => {
          const last = i === lista.length - 1;
          const col = m.s.color || "var(--acc)";
          return (
            <div key={m.s.id} className="mh-wrap" style={{ zIndex: i + 1, marginTop: i ? -28 : 0, opacity: visto ? 1 : 0, transform: visto ? "none" : "translateY(50px)", transition: `opacity .5s ${i * 0.07}s, transform .7s ${EASE} ${i * 0.07}s` }}>
              <div className="mh-cara" onClick={() => onOpen(m.s.id)} role="button" tabIndex={0}
                style={{ paddingBottom: last ? 18 : 46, background: m.fin ? "#F7F6F9" : `color-mix(in oklch, ${col} ${TONES[i % TONES.length] + 8}%, #FFFFFF)`, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.7)${i ? ", 0 -10px 24px -14px rgba(40,30,60,0.4)" : ""}` }}>
                <div className="arriba">
                  <span className="est"><span className="punto" style={{ background: m.fin ? "#16141C" : col }} />{m.estado}{m.dias ? ` · ${m.dias}` : ""}</span>
                  <span className="flecha"><Icon name="arrowR" size={15} /></span>
                </div>
                <span className="nom">{m.s.name}</span>
                <div className="prog"><div><i style={{ width: `${m.prog}%` }} /></div><span>{m.prog}%</span></div>
                <span className="chip">{m.next}</span>
              </div>
            </div>
          );
        })}
        {!lista.length && <span className="mh-vacio">{q ? "No encontramos materias con ese nombre." : cursando === 0 ? "Todavía no cargaste materias. Tocá + para agregar la primera." : "No hay materias acá."}</span>}
      </div>

      {nueva && <NuevaMateria onClose={() => setNueva(false)} />}

      {planAbierto && (
        <>
          <div className="mh-velo" onClick={() => setPlanAbierto(false)} />
          <div className="mh-plan" role="dialog">
            <div className="cab">
              <div><span>{diaSel.toLocaleDateString("es-AR", { month: "long" }).replace(/^./, (c) => c.toUpperCase())} · esta semana</span><b>Plan de estudio</b></div>
              <button type="button" onClick={() => setPlanAbierto(false)} aria-label="Cerrar"><Icon name="x" size={15} /></button>
            </div>
            <div className="dias">
              {plan.dias.map((d, i) => {
                const tiene = plan.items(isoDe(d)).length > 0, on = diaPlan === i;
                return (
                  <button key={i} type="button" className={on ? "on" : ""} onClick={() => setDiaPlan(i)}>
                    <small>{WD[d.getDay()]}</small><b>{d.getDate()}</b><i style={{ background: tiene ? (on ? "#FFFFFF" : "var(--acc)") : "transparent" }} />
                  </button>
                );
              })}
            </div>
            <div className="lista">
              <span className="dia">{diaSel.toLocaleDateString("es-AR", { weekday: "long", day: "numeric" }).replace(/^./, (c) => c.toUpperCase())}</span>
              {itemsSel.map((it) => (
                <div key={it.id} className={`it${it.hecho ? " hecho" : ""}`} onClick={() => plan.toggle(it)} role="button" tabIndex={0}>
                  <span className="h">{it.h || "—"}</span>
                  <span className="barra" style={{ background: it.c }} />
                  <div className="tx"><b>{it.t}</b><small>{it.m}</small></div>
                  <span className="ck">{it.hecho && <Check />}</span>
                </div>
              ))}
              {!itemsSel.length && <span className="libre">Día libre. Nada para estudiar.</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/* ════════ PC ════════ */
const MateriasPC = ({ lista, filtro, setFiltro, q, setQ, onOpen, onNav, resumen, plan, cursando }) => {
  const [nueva, setNueva] = React.useState(false);
  const todos = plan.dias.flatMap((d) => plan.items(isoDe(d)));
  return (
    <div className="mp">
      <header className="mp-cab">
        <div className="tit"><span>{resumen}</span><h1>Materias</h1></div>
        <div className="acc">
          <div className="mp-buscar"><Icon name="search" size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar materia" /></div>
          <div className="mp-filtros">{[["todas", "Todas"], ["cursando", "Cursando"], ["finalizada", "Finalizadas"]].map(([k, l]) => <button key={k} type="button" className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{l}</button>)}</div>
          <button type="button" className="mp-claro" onClick={() => onNav("correlatividades")}><Icon name="space" size={16} />Correlativas</button>
          <button type="button" className="mp-negro" onClick={() => setNueva(true)}><Icon name="plus" size={16} /><span>Nueva materia</span></button>
        </div>
      </header>

      <section className="mp-plan">
        <div className="cab"><div><b>Plan de estudio</b><span>Esta semana · lo que armaste en cada materia</span></div><small>{`${todos.filter((x) => x.hecho).length} de ${todos.length} hechos`}</small></div>
        <div className="sem">
          {plan.dias.map((d, i) => {
            const iso = isoDe(d), its = plan.items(iso), hoy = iso === plan.hoyIso, ex = plan.examenDe(iso);
            return (
              <div key={i} className={`dia${hoy ? " hoy" : ""}`}>
                <div className="num"><small>{WD[d.getDay()]}</small><b>{d.getDate()}</b></div>
                {ex && <span className="tag">{ex.title}</span>}
                {its.map((it) => (
                  <div key={it.id} className={`it${it.hecho ? " hecho" : ""}`} style={{ "--c": it.c }} onClick={() => plan.toggle(it)} role="button" tabIndex={0}>
                    <span className="fila"><small>{it.h}</small><span className="ck">{it.hecho && <Check />}</span></span>
                    <b>{it.t}</b>
                    <span className="mat"><i />{it.m}</span>
                  </div>
                ))}
                {!its.length && <span className="libre">Libre</span>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="mp-grid">
        {lista.map((m, i) => {
          const col = m.s.color || "var(--acc)";
          const meta = m.fin ? m.next : [m.dias, m.s.prof].filter(Boolean).join(" · ") || "Sin días cargados";
          return (
            <article key={m.s.id} className="mp-card" onClick={() => onOpen(m.s.id)} role="button" tabIndex={0}
              style={{ background: m.fin ? "#FFFFFF" : `color-mix(in oklch, ${col} 24%, #FFFFFF)`, animationDelay: `${Math.min(i, 6) * 0.03}s` }}>
              <div className="arriba"><span className="badge">{m.estado}</span><span className="flecha"><Icon name="arrowR" size={15} /></span></div>
              <span className="nom">{m.s.name}</span>
              <span className="meta">{meta}</span>
              <div className="prog"><div><i style={{ width: `${m.prog}%` }} /></div><span>{m.prog}%</span></div>
              <span className="prox">{m.fin ? m.estado === "Promocionada" ? "Promocionada" : "Aprobada" : m.next}</span>
            </article>
          );
        })}
      </div>
      {!lista.length && <div className="mp-vacio">{q ? "No hay materias con ese nombre." : cursando === 0 ? "Todavía no cargaste materias." : "No hay materias acá."}</div>}
      {nueva && <NuevaMateria pc onClose={() => setNueva(false)} />}
    </div>
  );
};

const esPC = () => typeof window !== "undefined" && window.innerWidth > 960;
const Materias = ({ onOpenSubject, onNav }) => {
  const [data, set] = useStore();
  const [filtro, setFiltro] = React.useState("todas");
  const [q, setQ] = React.useState("");
  const [pc, setPc] = React.useState(esPC);
  React.useEffect(() => { const f = () => setPc(esPC()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const hoy = todayLocal();
  const todas = (data.subjects || []).map((s) => infoMateria(s, data, hoy));
  const cur = todas.filter((m) => !m.fin).length, fin = todas.length - cur;
  const qq = q.trim().toLowerCase();
  const lista = todas.filter((m) => filtro === "todas" || (filtro === "cursando" ? !m.fin : m.fin)).filter((m) => !qq || m.s.name.toLowerCase().includes(qq))
    .sort((a, b) => a.fin - b.fin);
  const resumen = `${cur} cursando · ${fin} ${fin === 1 ? "finalizada" : "finalizadas"}`;
  const plan = usePlanSemana(data, set);
  const props = { lista, filtro, setFiltro, q, setQ, onOpen: onOpenSubject, onNav, resumen, plan, cursando: todas.length };
  return pc ? <MateriasPC {...props} /> : <MateriasCelu {...props} />;
};

export { Materias };
