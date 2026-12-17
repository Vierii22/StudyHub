import React from 'react';
import { Icon } from './icons.jsx';
import { getAllTasks, todayLocal, toast } from './store.jsx';
import { HubbyOrb } from './hubbyOrb.jsx';
import { CaptureBar } from './coach.jsx';
import { eventosDelDia } from './calendario.jsx';
import { armarDia, conHuecos, ahoraYSigue, sinHora, resumenDia, racha, avisoRacha, hhmm, duracionTxt, CATEGORIAS } from './inicioLogic.js';

/* ============================================================
   INICIO (diseño FacuDeck: "Simple" + anotar Aurora + ahora en Pila)
   Prototipo: diseno/Pantalla Inicio.dc.html (modo 2, anotar 4, ahora 9).
   Arriba Hubby grande (se toca para hablar) y la frase del día;
   anotar; lo que pasa ahora; "Tu día" en tarjetas con huecos
   libres y una regla de horas; lo que quedó sin hora.
   En PC las dos primeras partes van lado a lado.
   La cuenta del día está en inicioLogic.js (`npm run test-inicio`).
   ============================================================ */

const ahoraDecimal = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
const saludoDe = (h) => h < 12 ? "Buen día" : h < 20 ? "Buenas tardes" : "Buenas noches";

/* el reloj de la pantalla: se actualiza solo cada medio minuto */
const useAhora = () => {
  const [t, setT] = React.useState(ahoraDecimal);
  React.useEffect(() => { const iv = setInterval(() => setT(ahoraDecimal()), 30000); return () => clearInterval(iv); }, []);
  return t;
};

const proximoExamen = (data, hoy) => (data.events || [])
  .filter((e) => e.date >= hoy && (e.kind === "parcial" || /parcial|final|examen|recuperatorio|coloquio/i.test(e.title || "")))
  .sort((a, b) => a.date.localeCompare(b.date))
  .map((e) => ({ ...e, dias: Math.round((new Date(e.date + "T12:00") - new Date(hoy + "T12:00")) / 864e5) }))
  .find((e) => e.dias <= 30) || null;

const Tilde = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>;

const Tarjeta = ({ it, ahora, color, materia, onAbrir, onTildar, refEl }) => {
  if (it.libre) {
    return (
      <div ref={refEl} className="ini-card libre">
        <Icon name="mug" size={20} />
        <span className="lbl">LIBRE</span>
        <span className="dur">{duracionTxt(it.e - it.s)}</span>
        <span className="desde">desde {hhmm(it.s)}</span>
      </div>
    );
  }
  const pasada = it.hecha || it.e <= ahora;
  const viva = !pasada && it.s <= ahora;
  const avance = viva ? Math.min(1, Math.max(0.03, (ahora - it.s) / (it.e - it.s))) : 0;
  return (
    <div ref={refEl} className={`ini-card${viva ? " viva" : ""}${pasada ? " pasada" : ""}${onAbrir ? " abre" : ""}`} onClick={onAbrir || undefined}>
      <div className="top">
        <span className="hora">{hhmm(it.s)}</span>
        {it.esTarea ? (
          <button type="button" className={`ini-check${it.hecha ? " on" : ""}`} aria-label={it.hecha ? `Desmarcar ${it.titulo}` : `Marcar ${it.titulo} como hecha`}
            onClick={(e) => { e.stopPropagation(); onTildar(it.id); }}>
            {it.hecha && <Tilde />}
          </button>
        ) : viva ? <span className="ini-ahora">AHORA</span> : pasada ? <span className="ini-check on mudo"><Tilde /></span> : null}
      </div>
      <span className="tag"><i style={{ background: color }} />{CATEGORIAS[it.cat]} · {duracionTxt(it.e - it.s)}</span>
      <span className="titulo">{it.titulo}</span>
      <span className="sub">{materia || it.sub}</span>
      {viva && (
        <span className="avance">
          <span className="barra"><i style={{ width: `${avance * 100}%` }} /></span>
          <small>quedan {Math.max(1, Math.ceil((it.e - ahora) * 60))} min</small>
        </span>
      )}
    </div>
  );
};

/* regla de horas con lo del día marcado; tocar un bloque lleva a su tarjeta */
const Regla = ({ items, ahora, colorDe, onIr }) => {
  const desde = Math.min(8, ...items.map((i) => Math.floor(i.s)), Math.floor(ahora));
  const hasta = Math.max(22, ...items.map((i) => Math.ceil(i.e)), Math.ceil(ahora));
  const pos = (h) => ((h - desde) / (hasta - desde)) * 100;
  const horas = []; for (let h = desde; h <= hasta; h += hasta - desde > 12 ? 3 : 2) horas.push(h);
  return (
    <div className="ini-regla" aria-label="Línea del día">
      <div className="pista">
        {items.map((i) => (
          <button key={i.id} type="button" className="seg-b" title={`${hhmm(i.s)} ${i.titulo}`} aria-label={`${hhmm(i.s)} ${i.titulo}`}
            style={{ left: `${pos(i.s)}%`, width: `${Math.max(1.5, pos(i.e) - pos(i.s))}%`, background: colorDe(i) }}
            onClick={() => onIr(i.id)} />
        ))}
        <span className="aguja" style={{ left: `${pos(ahora)}%` }}><b>{hhmm(ahora)}</b></span>
      </div>
      <div className="horas">{horas.map((h) => <span key={h} style={{ left: `${pos(h)}%` }}>{h}</span>)}</div>
    </div>
  );
};

/* PC: la columna de la derecha con la lista (como "PC Sin Hora" del diseño) */
const SinHoraLista = ({ lista, onNav, onTildar, materiaDe, hoy }) => (
  <section className="ini-sh">
    <div className="ini-sh-cab">
      <b>Sin hora</b>
      <small>{lista.length ? `${lista.length} ${lista.length === 1 ? "cosa" : "cosas"} sin hora` : "Todo tiene su hora"}</small>
      {lista.length > 0 && <button type="button" className="ini-sh-plan" onClick={() => onNav("armar-hoy")}>Planificar <Icon name="chevR" size={12} /></button>}
    </div>
    {lista.length ? (
      <ul>
        {lista.slice(0, 7).map((t) => {
          const m = materiaDe(t.subject);
          const atrasada = t.dueDate && t.dueDate < hoy;
          return (
            <li key={t.id}>
              <button type="button" className="ck" aria-label={`Marcar hecha: ${t.t}`} onClick={() => onTildar(t.id)} style={m?.color ? { borderColor: m.color } : null} />
              <span className="tx"><b>{t.t}</b>{(m || t.dur) && <small>{[m?.name, Number(t.dur) > 0 ? duracionTxt(Number(t.dur)) : ""].filter(Boolean).join(" · ")}</small>}</span>
              {atrasada && <span className="tarde">Atrasada</span>}
            </li>
          );
        })}
      </ul>
    ) : <p className="ini-sh-vacio">Lo que anotes sin hora aparece acá para que le busques un lugar.</p>}
    <button type="button" className="ini-sh-todas" onClick={() => onNav("tareas")}>Ver todas en Tareas →</button>
  </section>
);

const SinHora = ({ lista, onNav }) => {
  if (!lista.length) return null;
  return (
    <button type="button" className="ini-sinhora" onClick={() => onNav("armar-hoy")}>
      <span className="abanico" aria-hidden="true"><i /><i /><i /><b>{lista.length}</b></span>
      <span className="tx">
        <b>Sin hora todavía</b>
        <small>{lista.slice(0, 3).map((t) => t.t).join(" · ")}</small>
      </span>
      <span className="ir">Planificar <Icon name="chevR" size={12} /></span>
    </button>
  );
};

const Inicio = ({ data, set, onNav, onOpenSubject, onMenu, avisos, bandeja, compacto }) => {
  const ahora = useAhora();
  const hoy = todayLocal();
  const p = data.profile || {};
  const materias = data.subjects || [];
  const todas = getAllTasks(data);

  const { conHora, todoElDia } = armarDia({ eventos: eventosDelDia(hoy, data), tareas: todas, iso: hoy });
  const tarjetas = conHuecos(conHora, ahora);
  const { enCurso, sigue } = ahoraYSigue(conHora, ahora);
  const deHoy = todas.filter((t) => t.dueDate === hoy && !t.done);
  const pendientesSinHora = sinHora(todas, hoy);
  const resumen = resumenDia({ conHora, todoElDia, pendientesHoy: deHoy.length, hayMaterias: materias.length > 0 });
  const examen = proximoExamen(data, hoy);
  const dias = racha(todas, hoy);
  const aviso = avisoRacha(todas, hoy);

  /* el día que sumás uno a la racha, un aviso chico arriba (una vez por día) que se va solo */
  const [rachaVer, setRachaVer] = React.useState(false);
  React.useEffect(() => {
    if (!aviso) return;
    try { if (localStorage.getItem("sh_racha_aviso") === hoy) return; localStorage.setItem("sh_racha_aviso", hoy); } catch { return; }
    const a = setTimeout(() => setRachaVer(true), 1200);
    const b = setTimeout(() => setRachaVer(false), 6800);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [!!aviso, hoy]); // eslint-disable-line react-hooks/exhaustive-deps
  const noche = ahora >= 19;

  const subjectDe = (id) => materias.find((s) => s.id === id);
  const colorDe = (it) => subjectDe(it.subjectId)?.color || it.color
    || (it.cat === "entrega" || it.cat === "parcial" ? "var(--ink)" : it.cat === "tarea" ? "color-mix(in srgb, var(--acc) 60%, #fff)" : "#C9C8D1");

  const tildar = (id) => {
    const t = todas.find((x) => x.id === id);
    if (!t) return;
    const hecha = !t.done;
    /* la tarea vive en la lista general o adentro de una materia */
    set((s) => {
      const real = (s.tasks || []).find((x) => x.id === id) || (s.subjects || []).flatMap((m) => m.lists?.tareas || []).find((x) => x.id === id);
      if (real) Object.assign(real, { done: hecha, status: hecha ? "lista" : "pendiente", completedAt: hecha ? todayLocal() : null });
    });
    if (hecha) toast("✓ Hecha");
  };

  /* el carrusel arranca en lo que pasa ahora (o en lo que sigue) */
  const pistaRef = React.useRef(null);
  const refs = React.useRef({});
  const irA = React.useCallback((id, suave = true) => {
    const el = refs.current[id], pista = pistaRef.current;
    if (el && pista) pista.scrollTo({ left: Math.max(0, el.offsetLeft - 4), behavior: suave ? "smooth" : "auto" });
  }, []);
  const foco = (enCurso || sigue || {}).id;
  React.useEffect(() => { if (foco) irA(foco, false); }, [foco, irA]);

  const [globo, setGlobo] = React.useState(() => { try { return localStorage.getItem("sh_hubby_globo") !== "off"; } catch { return false; } });
  const hablar = () => { try { localStorage.setItem("sh_hubby_globo", "off"); } catch {} setGlobo(false); onNav("chat"); };

  const fecha = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const minutos = enCurso ? Math.max(1, Math.ceil((enCurso.e - ahora) * 60)) : 0;
  const materiaAhora = enCurso && subjectDe(enCurso.subjectId)?.name;

  return (
    <div className="ini">
      <div className="ini-manchas" aria-hidden="true"><i /><i /><i /></div>

      <div className="ini-grid">
        <section className="ini-hero">
          {aviso && (
            <button type="button" className={`ini-racha-aviso${rachaVer ? " ver" : ""}`} role="status" aria-hidden={!rachaVer} tabIndex={rachaVer ? 0 : -1}
              onClick={() => { setRachaVer(false); onNav("tareas"); }}>
              <span className="ic"><Icon name="fire" size={17} /></span>
              <span className="tx">
                <b>{aviso.record ? `Nueva mejor racha: ${aviso.dias} días` : `${aviso.dias} días seguidos`}</b>
                <small>{aviso.record ? "Superaste tu récord. Bien ahí." : "Sumaste uno más. Seguí así."}</small>
              </span>
            </button>
          )}
          {dias >= 2 && (
            <button type="button" className="ini-racha" title={`${dias} días seguidos terminando algo`} onClick={() => onNav("tareas")}>
              <Icon name="fire" size={14} /> {dias}
            </button>
          )}
          {onMenu && (
            <button type="button" className="ini-avatar" onClick={onMenu} aria-label="Abrir menú">
              {p.photo ? <img src={p.photo} alt="" /> : (p.initial || (p.name ? p.name[0] : "?"))}
            </button>
          )}
          <span className="ini-marca">Facu<b>Deck</b></span>
          <span className="ini-fecha">{fecha}</span>
          <h1 className="ini-saludo">{saludoDe(ahora)}{p.name ? `, ${p.name}` : ""}</h1>

          <div className="ini-asis">
          <button type="button" className="ini-hubby" onClick={hablar} aria-label="Hablar con el asistente">
            <span className="halo" /><span className="halo dos" />
            {globo && <span className="globo">¡Tocame y hablame!</span>}
            <span className="respira"><HubbyOrb pose={ahora >= 23 || ahora < 6 ? "duerme" : "idle"} size={compacto ? 176 : 70} /></span>
          </button>

          <p className="ini-resumen">{resumen}</p>
          <div className="ini-botones">
            {materias.length === 0 ? (
              <button type="button" className="ini-btn" onClick={() => onNav("facultad")}><Icon name="plus" size={15} /> Cargar mis materias</button>
            ) : (
              <button type="button" className="ini-btn" onClick={() => onNav(noche ? "manana" : "armar-hoy")}>
                <Icon name="sparkles" size={15} /> {noche ? "Ordenar mañana" : "Ordenar mi día"}
              </button>
            )}
            {!compacto && <button type="button" className="ini-btn claro" onClick={hablar}><Icon name="chat" size={15} /> Preguntale</button>}
          </div>
          </div>
          {examen && (
            <button type="button" className="ini-examen" onClick={() => onNav("calendario")}>
              <i />
              <span>{examen.title} {examen.dias === 0 ? "es hoy" : examen.dias === 1 ? "es mañana" : `en ${examen.dias} días`}</span>
              <small>· {new Date(examen.date + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric" })}</small>
            </button>
          )}
        </section>

        <div className="ini-lado">
          <CaptureBar data={data} onNav={onNav} />

          {enCurso && (
            <div className={`ini-pila${sigue ? " doble" : ""}`}>
              <div className="frente">
                <div className="tx">
                  <span className="lbl">AHORA</span>
                  <b>{enCurso.titulo}</b>
                  <small>{materiaAhora && materiaAhora !== enCurso.titulo ? materiaAhora + " · " : ""}hasta {hhmm(enCurso.e)}{sigue ? ` · después ${sigue.titulo}` : ""}</small>
                </div>
                <span className="min">{minutos < 100 ? minutos : Math.round(minutos / 60)}<small>{minutos < 100 ? "min" : "h"}</small></span>
              </div>
            </div>
          )}

          {!compacto && (
            <section className="ini-sigue">
              <span className="lbl"><i className={enCurso ? "vivo" : ""} />{enCurso ? "AHORA" : sigue ? "LO QUE SIGUE" : "HOY"}</span>
              {enCurso || sigue ? (
                <>
                  <b>{(enCurso || sigue).titulo}</b>
                  <small>{(() => { const it = enCurso || sigue; const m = subjectDe(it.subjectId)?.name; return [m && m !== it.titulo ? m : "", `${hhmm(it.s)} – ${hhmm(it.e)}`].filter(Boolean).join(" · "); })()}</small>
                  <span className="pie">{enCurso ? `Termina en ${minutos < 100 ? minutos + " min" : Math.round(minutos / 60) + " h"}${sigue ? ` · después ${sigue.titulo}` : ""}` : `Empieza a las ${hhmm(sigue.s)}`}</span>
                </>
              ) : (
                <>
                  <b>Nada más con hora</b>
                  <small>Elegí algo de "Sin hora" y ponele un horario.</small>
                </>
              )}
            </section>
          )}
          {!compacto && <><SinHoraLista lista={pendientesSinHora} onNav={onNav} onTildar={tildar} materiaDe={subjectDe} hoy={hoy} />{bandeja}</>}
        </div>

        <section className="ini-dia">
          <div className="ini-dia-cab">
            <h2>Tu día</h2>
            <button type="button" className="ini-link" onClick={() => onNav("planner")}>Ver la semana <Icon name="chevR" size={13} /></button>
          </div>

          {todoElDia.map((e) => (
            <div key={e.id} className="ini-todo-dia">
              <span className="chip">TODO EL DÍA</span>
              <b>{e.titulo}</b>
              <small>{CATEGORIAS[e.cat]} para hoy</small>
            </div>
          ))}

          {tarjetas.length ? (
            <>
              <div className="ini-pista" ref={pistaRef}>
                {tarjetas.map((it) => {
                  const m = !it.libre && subjectDe(it.subjectId);
                  return (
                    <Tarjeta key={it.id} refEl={(el) => { refs.current[it.id] = el; }} it={it} ahora={ahora}
                      color={it.libre ? null : colorDe(it)} materia={m && m.name !== it.titulo ? m.name : ""}
                      onTildar={tildar} onAbrir={m && onOpenSubject ? () => onOpenSubject(m.id) : null} />
                  );
                })}
              </div>
              <Regla items={conHora} ahora={ahora} colorDe={colorDe} onIr={irA} />
            </>
          ) : (
            <div className="ini-vacio">
              <b>Nada con hora hoy</b>
              <span>Ponele hora a una tarea y aparece acá.</span>
              <button type="button" className="ini-btn claro" onClick={() => onNav("armar-hoy")}><Icon name="clock" size={15} /> Planificar el día</button>
            </div>
          )}
        </section>

        <div className="ini-pie">
          {compacto && <><SinHora lista={pendientesSinHora} onNav={onNav} />{bandeja}</>}
          {avisos}
        </div>
      </div>
    </div>
  );
};

export { Inicio };
