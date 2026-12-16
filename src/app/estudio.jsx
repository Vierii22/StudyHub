import React from 'react';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, todayLocal } from './store.jsx';
import { duracionTxt } from './inicioLogic.js';
import { parsearTarjetas, nuevaTarjeta, paraHoy, misErrores, responder, mezclar, armarSimulacro, notaDe, proximoParcial, promptTarjetas } from './estudioLogic.js';

/* ============================================================
   ESTUDIO / MODO PARCIAL (diseño: Estudio Hub y Modo Parcial)
   Adentro de una materia: cuenta regresiva del parcial, repaso de
   tarjetas, "mis errores", mazos, simulacro con reloj y cómo vas
   con el temario. NO gasta IA: para armar tarjetas se copia un
   pedido, se pega en otra IA y se trae la respuesta.
   Nada se borra solo (el diseño proponía vencer tarjetas: es una
   decisión pendiente). La lógica está en estudioLogic.js.
   ============================================================ */

const SEG_POR_PREGUNTA = 90;
const claveSesion = (id) => `sh_estudio_${id}`;
const leerSesion = (id) => { try { return JSON.parse(localStorage.getItem(claveSesion(id))); } catch { return null; } };
const guardarSesion = (id, s) => { try { s ? localStorage.setItem(claveSesion(id), JSON.stringify(s)) : localStorage.removeItem(claveSesion(id)); } catch {} };
const fechaLarga = (iso) => new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "short" });
const faltanTxt = (d) => d === 0 ? "es hoy" : d === 1 ? "es mañana" : `en ${d} días`;

/* todo lo que se guarda va adentro de la materia */
const useListas = (subjectId) => {
  const [data, set] = useStore();
  const subject = (data.subjects || []).find((s) => s.id === subjectId);
  const cambiar = (fn) => set((st) => {
    const s = st.subjects.find((x) => x.id === subjectId);
    if (!s) return;
    const L = { ...(s.lists || {}) };
    fn(L);
    s.lists = L;
  });
  return { data, subject, cambiar };
};

/* la tarjeta de entrada, arriba en la materia */
const EstudioEntrada = ({ subjectId, onAbrir }) => {
  const { data, subject } = useListas(subjectId);
  if (!subject) return null;
  const hoy = todayLocal();
  const tarjetas = subject.lists?.tarjetas || [];
  const parcial = proximoParcial(subject, data.events, hoy);
  const cerca = parcial && parcial.dias <= 21;
  const n = paraHoy(tarjetas, hoy).length;
  return (
    <button type="button" className={`es-entrada${cerca ? " cerca" : ""}`} onClick={onAbrir}>
      <span className="tx">
        <small>{cerca ? `Modo parcial · ${parcial.titulo} ${faltanTxt(parcial.dias)}` : "Estudiar"}</small>
        <b>{!tarjetas.length ? "Armá tus tarjetas de repaso" : n ? `${n} ${n === 1 ? "tarjeta" : "tarjetas"} para hoy` : "Al día con las tarjetas"}</b>
      </span>
      <span className="ir">{tarjetas.length ? "Estudiar" : "Empezar"} <Icon name="chevR" size={13} /></span>
    </button>
  );
};

/* ---------- una sesión: repaso, errores o simulacro ---------- */
const Sesion = ({ subjectId, inicial, fechaParcial, onSalir }) => {
  const { subject, cambiar } = useListas(subjectId);
  const [s, setS] = React.useState(inicial);
  const [vuelta, setVuelta] = React.useState(false);
  const esSim = s.tipo === "simulacro";
  const porId = new Map((subject?.lists?.tarjetas || []).map((c) => [c.id, c]));
  const ids = s.ids.filter((id) => porId.has(id));
  const carta = porId.get(ids[s.i]);
  const termino = !carta || s.fin;

  const [resta, setResta] = React.useState(() => esSim ? Math.max(0, Math.round((s.hasta - Date.now()) / 1000)) : 0);
  React.useEffect(() => {
    if (!esSim || termino) return;
    const iv = setInterval(() => {
      const r = Math.max(0, Math.round((s.hasta - Date.now()) / 1000));
      setResta(r);
      if (!r) setS((x) => ({ ...x, fin: true }));
    }, 500);
    return () => clearInterval(iv);
  }, [esSim, termino, s.hasta]);

  React.useEffect(() => { if (!esSim) guardarSesion(subjectId, termino ? null : s); }, [s, termino]);

  /* al terminar un simulacro queda anotado una sola vez */
  const anotado = React.useRef(false);
  React.useEffect(() => {
    if (!esSim || !termino || anotado.current) return;
    anotado.current = true;
    cambiar((L) => { L.simulacros = [...(L.simulacros || []), { id: uid(), fecha: todayLocal(), bien: s.bien, total: s.total }].slice(-20); });
  }, [esSim, termino]);

  const contestar = (sabia) => {
    cambiar((L) => { L.tarjetas = (L.tarjetas || []).map((c) => c.id === carta.id ? responder(c, sabia, todayLocal(), fechaParcial) : c); });
    setVuelta(false);
    setS((x) => {
      /* en el repaso, la que no sabías vuelve al final (hasta dos veces) */
      const repetir = !esSim && !sabia && x.ids.filter((id) => id === carta.id).length < 3;
      return { ...x, ids: repetir ? [...x.ids, carta.id] : x.ids, i: x.i + 1, bien: x.bien + (sabia ? 1 : 0), respondidas: (x.respondidas || 0) + 1 };
    });
  };

  if (termino) {
    const total = esSim ? s.total : (s.respondidas || 0);
    return (
      <div className="es-fin">
        <span className="grande">{esSim ? String(notaDe(s.bien, s.total)).replace(".", ",") : total}</span>
        <b>{esSim ? `${s.bien} de ${s.total} bien` : total === 1 ? "tarjeta repasada" : "tarjetas repasadas"}</b>
        <p>{esSim ? (s.bien === s.total ? "Impecable." : "Las que fallaste quedaron en “Mis errores”.") : "Las que te costaron vuelven antes. Seguí mañana."}</p>
        <button type="button" className="es-btn" onClick={onSalir}>Listo</button>
      </div>
    );
  }

  const mm = String(Math.floor(resta / 60)).padStart(2, "0"), ss = String(resta % 60).padStart(2, "0");
  return (
    <div className="es-sesion">
      <div className="es-barra"><i style={{ width: `${(s.i / ids.length) * 100}%` }} /></div>
      <div className="es-info"><span>{esSim ? `Pregunta ${s.i + 1} de ${s.total}` : `${s.i + 1} de ${ids.length}`}</span>{esSim && <span className={resta < 60 ? "urgente" : ""}>{mm}:{ss}</span>}</div>
      <button type="button" className={`es-carta${vuelta ? " vuelta" : ""}`} onClick={() => setVuelta(!vuelta)}>
        {vuelta && <em className="es-carta-q">{carta.q}</em>}
        <small>{vuelta ? "Respuesta" : "Pregunta"}</small>
        <span>{vuelta ? carta.a : carta.q}</span>
        {!vuelta && <em>Tocá para dar vuelta</em>}
      </button>
      <div className="es-respuestas">
        {vuelta ? (
          <>
            <button type="button" className="es-btn claro" onClick={() => contestar(false)}>No la sabía</button>
            <button type="button" className="es-btn" onClick={() => contestar(true)}>La sabía</button>
          </>
        ) : <button type="button" className="es-btn" onClick={() => setVuelta(true)}>Ver respuesta</button>}
      </div>
    </div>
  );
};

/* ---------- traer tarjetas hechas con otra IA ---------- */
const Importar = ({ subject, parcial, onCrear }) => {
  const [texto, setTexto] = React.useState("");
  const [nombre, setNombre] = React.useState(parcial ? parcial.titulo : "Mazo " + ((subject.lists?.mazos || []).length + 1));
  const prompt = promptTarjetas(subject, parcial);
  const leidas = parsearTarjetas(texto);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(prompt); toast("Pedido copiado ✓"); }
    catch { toast("No pude copiar: seleccionalo y copialo a mano"); }
  };
  return (
    <div className="es-bloque">
      <p className="es-sub">1. Copiá este pedido y pegalo en ChatGPT, Gemini o Claude. 2. Pegá acá la respuesta.</p>
      <pre className="es-prompt">{prompt}</pre>
      <button type="button" className="es-btn claro" onClick={copiar}><Icon name="copy" size={14} /> Copiar pedido</button>
      <textarea className="input es-area" rows={7} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"Pegá la respuesta acá.\nP: pregunta\nR: respuesta"} aria-label="Respuesta de la otra IA" />
      {texto.trim() && !leidas.length && <p className="es-error">No encontré tarjetas. Tienen que venir como “P: …” y “R: …”.</p>}
      {leidas.length > 0 && (
        <>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} aria-label="Nombre del mazo" />
          <button type="button" className="es-btn" onClick={() => onCrear(nombre.trim() || "Mazo", leidas)}>Crear {leidas.length} {leidas.length === 1 ? "tarjeta" : "tarjetas"}</button>
        </>
      )}
    </div>
  );
};

/* ---------- un mazo: ver, agregar y borrar tarjetas ---------- */
const Mazo = ({ mazo, tarjetas, onAgregar, onBorrarTarjeta, onBorrarMazo, onEstudiar }) => {
  const [q, setQ] = React.useState("");
  const [a, setA] = React.useState("");
  const agregar = (e) => {
    e.preventDefault();
    if (!q.trim() || !a.trim()) return;
    onAgregar([{ q, a }]); setQ(""); setA("");
  };
  return (
    <div className="es-bloque">
      {tarjetas.length > 0 && <button type="button" className="es-btn" onClick={onEstudiar}>Repasar este mazo ({tarjetas.length})</button>}
      <form className="es-nueva" onSubmit={agregar}>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pregunta" aria-label="Pregunta" />
        <textarea className="input" rows={2} value={a} onChange={(e) => setA(e.target.value)} placeholder="Respuesta" aria-label="Respuesta" />
        <button type="submit" className="es-btn claro" disabled={!q.trim() || !a.trim()}><Icon name="plus" size={14} /> Agregar tarjeta</button>
      </form>
      {tarjetas.map((c) => (
        <div key={c.id} className="es-item">
          <div><b>{c.q}</b><span>{c.a}</span></div>
          <button type="button" onClick={() => onBorrarTarjeta(c.id)} aria-label={`Borrar tarjeta: ${c.q}`}><Icon name="trash" size={15} /></button>
        </div>
      ))}
      <button type="button" className="link-peligro" onClick={onBorrarMazo}>Borrar este mazo ({mazo.nombre})</button>
    </div>
  );
};

/* ---------- cómo vas con cada tema ---------- */
const Temario = ({ subject, cambiar }) => {
  const temas = subject.lists?.temas || [];
  if (!temas.length) return <p className="es-sub">Esta materia todavía no tiene temario: cargalo en la materia y acá marcás cómo vas con cada tema.</p>;
  const up = (id, patch) => cambiar((L) => { L.temas = (L.temas || []).map((t) => t.id === id ? { ...t, ...patch } : t); });
  return (
    <div className="es-temas">
      {temas.map((t) => (
        <div key={t.id} className="es-tema">
          <span>{t.t}</span>
          <button type="button" aria-pressed={!!t.resumido} className={t.resumido ? "on" : ""} onClick={() => up(t.id, { resumido: !t.resumido })}>Resumido</button>
          <button type="button" aria-pressed={!!t.estudiado} className={t.estudiado ? "on" : ""} onClick={() => up(t.id, { estudiado: !t.estudiado })}>Estudiado</button>
          <button type="button" className={t.repasos ? "on" : ""} onClick={() => up(t.id, { repasos: (t.repasos || 0) + 1 })} aria-label={`Sumar un repaso a ${t.t}`}>+ repaso{t.repasos ? ` (${t.repasos})` : ""}</button>
        </div>
      ))}
    </div>
  );
};

/* ---------- concentrarme: pomodoro 25/5 (o 50/10) que suma a "tu semana" ----------
   No hace falta dejar la pantalla prendida: el reloj se guarda con la hora de fin
   (si salís o bloqueás el celu, al volver sigue donde iba) y, con permiso, queda
   una notificación con la hora en que termina. Al terminar avisa con otra. */
const MODOS = [[25, 5], [50, 10]];
const TAG_FOCO = "facudeck-foco";
const swListo = () => Promise.race([navigator.serviceWorker?.ready, new Promise((r) => setTimeout(() => r(null), 1500))]);
const avisarFoco = async (title, body, extra = {}) => {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reg = await swListo();
    if (!reg) return;
    await reg.showNotification(title, { body, tag: TAG_FOCO, icon: "/assets/icon-192.png", badge: "/assets/icon-192.png", data: { url: location.pathname + location.search }, ...extra });
  } catch {}
};
const sacarAvisoFoco = async () => {
  try { const reg = await swListo(); if (reg) (await reg.getNotifications({ tag: TAG_FOCO })).forEach((n) => n.close()); } catch {}
};
const horaFin = (ms) => new Date(ms).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
const claveFoco = (id) => `sh_foco_${id || "general"}`;
const leerFoco = (id) => { try { const f = JSON.parse(localStorage.getItem(claveFoco(id)) || "null"); return f && f.hasta ? f : null; } catch { return null; } };

const Foco = ({ minutosSemana, onSumar, clave, materia }) => {
  const [modo, setModo] = React.useState(() => leerFoco(clave)?.modo || 0);
  const [fase, setFase] = React.useState(() => { const f = leerFoco(clave); return f && f.tipo === "pausa" && f.hasta < Date.now() - 60000 ? null : f; }); /* { tipo: "foco" | "pausa", desde, hasta, modo } */
  const [ahora, setAhora] = React.useState(Date.now());
  const [permiso, setPermiso] = React.useState(() => ("Notification" in window ? Notification.permission : "nada"));
  React.useEffect(() => {
    try { if (fase) localStorage.setItem(claveFoco(clave), JSON.stringify({ ...fase, modo })); else localStorage.removeItem(claveFoco(clave)); } catch {}
  }, [fase, modo, clave]);
  React.useEffect(() => {
    if (!fase) return;
    const iv = setInterval(() => setAhora(Date.now()), 500);
    /* al volver a la app (después de bloquear el celu) se pone al día enseguida */
    const vis = () => { if (!document.hidden) setAhora(Date.now()); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", vis); };
  }, [fase]);
  const resta = fase ? Math.max(0, Math.round((fase.hasta - ahora) / 1000)) : 0;
  React.useEffect(() => {
    if (!fase || resta > 0) return;
    try { navigator.vibrate?.(300); } catch {}
    const ya = Date.now();
    if (fase.tipo === "foco") {
      onSumar(MODOS[modo][0]);
      /* el descanso arranca cuando terminó el bloque, aunque vuelvas más tarde */
      const hasta = fase.hasta + MODOS[modo][1] * 60000;
      if (hasta <= ya) { setFase(null); sacarAvisoFoco(); toast(`Sumaste ${MODOS[modo][0]} min de estudio`); return; }
      setFase({ tipo: "pausa", desde: fase.hasta, hasta });
      toast("¡Bien! Tomate un descanso");
      avisarFoco("¡Bien! Tomate un descanso", `Terminaste ${MODOS[modo][0]} min. Volvé a las ${horaFin(hasta)}.`, { renotify: true, vibrate: [200, 100, 200] });
    } else {
      setFase(null); toast("Terminó el descanso");
      avisarFoco("Terminó el descanso", "Cuando quieras, arrancá otro bloque.", { renotify: true, vibrate: [200, 100, 200] });
    }
  }, [resta, fase]);
  const empezar = async () => {
    const hasta = Date.now() + MODOS[modo][0] * 60000;
    setFase({ tipo: "foco", desde: Date.now(), hasta });
    let p = permiso;
    if (p === "default") { try { p = await Notification.requestPermission(); } catch {} setPermiso(p); }
    avisarFoco(materia ? `Concentrado · ${materia}` : "Concentrado", `Termina a las ${horaFin(hasta)}. Podés bloquear el celu.`, { silent: true, requireInteraction: true });
  };
  const cortar = () => {
    if (fase?.tipo === "foco") { const min = Math.floor((Date.now() - fase.desde) / 60000); if (min >= 1) onSumar(min); }
    setFase(null);
    sacarAvisoFoco();
  };
  const mm = String(Math.floor(resta / 60)).padStart(2, "0"), ss = String(resta % 60).padStart(2, "0");
  return (
    <div className={`es-foco${fase ? " corriendo" : ""}`}>
      <div className="es-foco-cab">
        <span><b>{fase ? (fase.tipo === "foco" ? "Concentrado" : "Descanso") : "Concentrarme"}</b><small>Esta semana: {minutosSemana ? duracionTxt(minutosSemana / 60) : "0 min"}</small></span>
        {!fase && (
          <span className="es-modos" role="group" aria-label="Duración">
            {MODOS.map(([f, p], i) => <button key={f} type="button" className={modo === i ? "on" : ""} aria-pressed={modo === i} onClick={() => setModo(i)}>{f}/{p}</button>)}
          </span>
        )}
      </div>
      {fase ? (
        <div className="es-foco-reloj">
          <span>{mm}:{ss}</span>
          <button type="button" className="es-btn claro" onClick={cortar}>{fase.tipo === "foco" ? "Cortar" : "Saltar descanso"}</button>
        </div>
      ) : (
        <button type="button" className="es-btn ancho" onClick={empezar}>Empezar {MODOS[modo][0]} min</button>
      )}
      {fase && (
        <small className="es-foco-nota">
          {permiso === "granted"
            ? `Termina a las ${horaFin(fase.hasta)}. Podés bloquear el celu: te aviso con una notificación.`
            : `Termina a las ${horaFin(fase.hasta)}. Podés salir o bloquear el celu: al volver sigue donde iba. Activá las notificaciones para que te avise.`}
        </small>
      )}
    </div>
  );
};

/* ---------- pantalla completa ---------- */
const Estudio = ({ subjectId, onCerrar, onPlanificar }) => {
  const { data, subject, cambiar } = useListas(subjectId);
  const [vista, setVista] = React.useState({ v: "home" });
  const [nombre, setNombre] = React.useState("");

  React.useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onCerrar]);

  if (!subject) return null;
  const hoy = todayLocal();
  const L = subject.lists || {};
  const mazos = L.mazos || [], tarjetas = L.tarjetas || [], simulacros = L.simulacros || [];
  const haceSemana = (() => { const d = new Date(hoy + "T12:00"); d.setDate(d.getDate() - 6); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const minutosSemana = (L.sesiones || []).filter((x) => x.fecha >= haceSemana).reduce((a, x) => a + (x.min || 0), 0);
  const sumarMinutos = (min) => cambiar((x) => { x.sesiones = [...(x.sesiones || []), { fecha: todayLocal(), min }].slice(-300); });
  const parcial = proximoParcial(subject, data.events, hoy);
  const deHoy = paraHoy(tarjetas, hoy), errores = misErrores(tarjetas);
  const temas = L.temas || [];
  const listos = temas.filter((t) => t.estudiado || t.repasos > 0).length;
  const guardada = leerSesion(subjectId);
  const hayGuardada = guardada && guardada.i < (guardada.ids || []).filter((id) => tarjetas.some((c) => c.id === id)).length;

  const empezar = (tipo, lista) => {
    if (!lista.length) return toast("No hay tarjetas para eso");
    const ids = (tipo === "simulacro" ? lista : mezclar(lista)).map((c) => c.id);
    setVista({ v: "sesion", n: uid(), s: { tipo, ids, i: 0, bien: 0, total: ids.length, ...(tipo === "simulacro" ? { hasta: Date.now() + ids.length * SEG_POR_PREGUNTA * 1000 } : {}) } });
  };
  const agregar = (mazoId, nuevas) => cambiar((x) => { x.tarjetas = [...(x.tarjetas || []), ...nuevas.map((c) => nuevaTarjeta(uid(), mazoId, c, hoy))]; });
  const crearMazo = (n, nuevas = []) => {
    const id = uid();
    cambiar((x) => { x.mazos = [...(x.mazos || []), { id, nombre: n, creado: hoy }]; x.tarjetas = [...(x.tarjetas || []), ...nuevas.map((c) => nuevaTarjeta(uid(), id, c, hoy))]; });
    return id;
  };
  const borrarMazo = (id) => {
    if (!window.confirm("¿Borrar el mazo y todas sus tarjetas? No se puede deshacer.")) return;
    cambiar((x) => { x.mazos = (x.mazos || []).filter((m) => m.id !== id); x.tarjetas = (x.tarjetas || []).filter((c) => c.mazoId !== id); });
    setVista({ v: "home" });
  };

  const mazo = vista.v === "mazo" ? mazos.find((m) => m.id === vista.id) : null;
  const titulo = vista.v === "importar" ? "Armar con otra IA" : mazo ? mazo.nombre : vista.v === "sesion" ? ({ simulacro: "Simulacro", errores: "Mis errores" }[vista.s.tipo] || "Repaso") : subject.name;

  return (
    <div className="es" role="dialog" aria-modal="true" aria-label={`Estudiar ${subject.name}`}>
      <div className="es-in">
        <div className="es-cab">
          <button type="button" className="es-volver" onClick={vista.v === "home" ? onCerrar : () => setVista({ v: "home" })} aria-label="Volver">
            <Icon name="chevL" size={18} />
          </button>
          <div><small>{parcial ? `${parcial.titulo} · ${faltanTxt(parcial.dias)}` : "Estudiar"}</small><b>{titulo}</b></div>
        </div>

        {vista.v === "sesion" && <Sesion key={vista.n} subjectId={subjectId} inicial={vista.s} fechaParcial={parcial?.fecha} onSalir={() => setVista({ v: "home" })} />}

        {vista.v === "importar" && <Importar subject={subject} parcial={parcial} onCrear={(n, nuevas) => { const id = crearMazo(n, nuevas); setVista({ v: "mazo", id }); toast(`${nuevas.length} tarjetas creadas ✓`); }} />}

        {mazo && (
          <Mazo mazo={mazo} tarjetas={tarjetas.filter((c) => c.mazoId === mazo.id)}
            onAgregar={(nuevas) => agregar(mazo.id, nuevas)}
            onBorrarTarjeta={(id) => cambiar((x) => { x.tarjetas = (x.tarjetas || []).filter((c) => c.id !== id); })}
            onBorrarMazo={() => borrarMazo(mazo.id)}
            onEstudiar={() => empezar("repaso", tarjetas.filter((c) => c.mazoId === mazo.id))} />
        )}

        {vista.v === "home" && (
          <>
            {parcial && (
              <div className="es-parcial">
                <div><b>{parcial.titulo}</b><small>{fechaLarga(parcial.fecha)}{temas.length ? ` · ${listos} de ${temas.length} temas estudiados` : ""}</small></div>
                <span className="dias">{parcial.dias}<small>{parcial.dias === 1 ? "día" : "días"}</small></span>
              </div>
            )}
            {!parcial && <p className="es-sub">No hay parcial con fecha. Cargalo en “Parciales y TPs” y te muestro la cuenta regresiva.</p>}

            <Foco minutosSemana={minutosSemana} onSumar={sumarMinutos} clave={subjectId} materia={subject?.name} />

            {hayGuardada && <button type="button" className="es-btn claro ancho" onClick={() => setVista({ v: "sesion", n: uid(), s: guardada })}>Seguí donde quedaste ({guardada.i} hechas)</button>}
            {tarjetas.length > 0 && (
              <button type="button" className="es-btn ancho" disabled={!deHoy.length} onClick={() => empezar("repaso", deHoy)}>
                {deHoy.length ? `Repasar ahora · ${deHoy.length} ${deHoy.length === 1 ? "tarjeta" : "tarjetas"}` : "Hoy no te queda ninguna"}
              </button>
            )}
            {errores.length > 0 && (
              <button type="button" className="es-fila" onClick={() => empezar("errores", errores)}>
                <span><b>Mis errores · {errores.length}</b><small>Se arma solo con las que más te costaron</small></span><Icon name="chevR" size={15} />
              </button>
            )}

            <h3 className="es-h">Mis mazos</h3>
            {mazos.map((m) => {
              const cs = tarjetas.filter((c) => c.mazoId === m.id);
              return (
                <button key={m.id} type="button" className="es-fila" onClick={() => setVista({ v: "mazo", id: m.id })}>
                  <span><b>{m.nombre}</b><small>{cs.length} {cs.length === 1 ? "tarjeta" : "tarjetas"} · {paraHoy(cs, hoy).length} para hoy</small></span><Icon name="chevR" size={15} />
                </button>
              );
            })}
            <button type="button" className="es-btn claro ancho" onClick={() => setVista({ v: "importar" })}><Icon name="sparkles" size={14} /> Armar tarjetas con otra IA</button>
            <form className="es-crear" onSubmit={(e) => { e.preventDefault(); if (!nombre.trim()) return; const id = crearMazo(nombre.trim()); setNombre(""); setVista({ v: "mazo", id }); }}>
              <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nuevo mazo a mano: nombre" aria-label="Nombre del mazo nuevo" />
              <button type="submit" className="es-btn claro" disabled={!nombre.trim()}>Crear</button>
            </form>

            {tarjetas.length >= 3 && (
              <>
                <h3 className="es-h">Simulacro</h3>
                <p className="es-sub">Con tus tarjetas, con reloj y nota al final.</p>
                <div className="es-opciones">
                  {[5, 10, 20].filter((n, i) => i === 0 || tarjetas.length >= n).map((n) => (
                    <button key={n} type="button" onClick={() => empezar("simulacro", armarSimulacro(tarjetas, n))}>{Math.min(n, tarjetas.length)} preguntas</button>
                  ))}
                </div>
                {simulacros.length > 0 && <p className="es-sub">Último: {simulacros.at(-1).bien} de {simulacros.at(-1).total} bien ({new Date(simulacros.at(-1).fecha + "T12:00").toLocaleDateString("es-AR", { day: "numeric", month: "short" })}).</p>}
              </>
            )}

            <h3 className="es-h">Cómo vas con el temario</h3>
            <Temario subject={subject} cambiar={cambiar} />
            {onPlanificar && temas.length > 0 && <button type="button" className="es-btn claro ancho" onClick={onPlanificar}><Icon name="calendar" size={14} /> Planificar qué tema estudio cada día</button>}
          </>
        )}
      </div>
    </div>
  );
};

export { Estudio, EstudioEntrada };
