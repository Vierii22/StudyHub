import React from 'react';
import '../planificar.css';
import { Icon } from './icons.jsx';
import { useStore, uid, toast, getAllTasks, todayLocal } from './store.jsx';
import { syncTaskToCalendar, formatDateToDue } from './syncEngine.js';
import { eventosDelDia } from './calendario.jsx';
import { aHora, armarDia } from './inicioLogic.js';

/* ============================================================
   PLANIFICAR — igual al boceto:
   · celu: diseno/Pantalla Planificar.dc.html (lista del día entero,
     de 00 a 24, con cada hueco libre; las tareas sin hora arriba en
     una bandeja: se arrastran a un hueco, o se tocan y se elige hora).
   · PC: diseno/PC Planificar.dc.html (Sin hora a la izquierda y la
     agenda por horas a la derecha: se arrastra, se toca un horario
     libre para agregar, se estira el borde de abajo para la duración).
   Hoy / Mañana. Hasta 4 cosas a la misma hora. De a 15 minutos.
   El dato es la tarea real (fecha + franja + dur) y se copia al Calendario.
   ============================================================ */

const Q = 0.25, E = 1e-6, MAXL = 4;
const fmt = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };
const durLab = (d) => { const h = Math.floor(d + E), m = Math.round((d - h) * 60); return [h ? h + " h" : "", m ? m + " min" : ""].filter(Boolean).join(" "); };
const qz = (h) => Math.round(h / Q) * Q;
const ov = (a, s, d) => s < a.s + a.d - E && a.s < s + d - E;
const fits = (items, s, d) => [s, ...items.filter((b) => b.s > s && b.s < s + d).map((b) => b.s)]
  .every((p) => items.filter((b) => b.s <= p + E && p < b.s + b.d - E).length < MAXL);
const layout = (items) => {
  const l = [...items].sort((a, b) => a.s - b.s || b.d - a.d), end = Array(MAXL).fill(-1);
  l.forEach((b) => { let k = end.findIndex((x) => x <= b.s + E); if (k < 0) k = MAXL - 1; b.lane = k; end[k] = b.s + b.d; });
  let cl = [], ce = -1;
  const flush = () => { const n = Math.max(...cl.map((c) => c.lane)) + 1; cl.forEach((c) => { c.n = n; }); cl = []; };
  l.forEach((b) => { if (cl.length && b.s >= ce - E) { flush(); ce = -1; } cl.push(b); ce = Math.max(ce, b.s + b.d); });
  if (cl.length) flush();
  return l;
};
const DURS = [[0.25, "15 min"], [0.5, "30 min"], [0.75, "45 min"], [1, "1 h"], [1.5, "1 h 30"], [2, "2 h"]];
const DUR_TAREA = 0.5;
const isoMas = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ahoraH = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const GRIS = "rgba(22,20,28,0.3)";

/* la tarea real, viva donde viva (lista general o adentro de una materia) */
const tocarTarea = (s, id, patch) => {
  const t = (s.tasks || []).find((x) => x.id === id) || (s.subjects || []).flatMap((m) => m.lists?.tareas || []).find((x) => x.id === id);
  if (t) Object.assign(t, patch);
};

/* ── el cerebro, igual para celu y PC ── */
const usePlan = (day) => {
  const [data, set] = useStore();
  const [, tick] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => { const iv = setInterval(tick, 60000); return () => clearInterval(iv); }, []);
  const nowH = ahoraH();
  const iso = isoMas(day);
  const hoy = todayLocal();
  const materias = data.subjects || [];
  const mat = (id) => materias.find((m) => m.id === id) || null;
  const colorDe = (id) => mat(id)?.color || GRIS;

  const pend = getAllTasks(data).filter((t) => !t.done);
  const durDe = (t) => (Number(t.dur) > 0 ? Number(t.dur) : DUR_TAREA);
  const fijos = armarDia({ eventos: eventosDelDia(iso, data), tareas: [], iso }).conHora
    .map((c) => ({ id: c.id, t: c.titulo, s: c.s, d: Math.max(Q, c.e - c.s), cls: true, cat: c.cat, sub: c.sub, subjectId: c.subjectId, color: c.color }));
  const puestas = pend.filter((t) => t.dueDate === iso && aHora(t.franja) != null)
    .map((t) => ({ id: t.id, t: t.t, s: aHora(t.franja), d: durDe(t), subjectId: t.subject || null }));
  const sin = pend.filter((t) => {
    if (aHora(t.franja) != null && t.dueDate) return false;
    if (!t.dueDate) return true;
    if (t.dueDate === iso) return true;
    return day === 0 && t.dueDate < hoy; /* atrasadas: aparecen en Hoy */
  }).map((t) => ({ id: t.id, t: t.t, d: durDe(t), subjectId: t.subject || null, sinDia: !t.dueDate, atrasada: !!t.dueDate && t.dueDate < hoy }));

  const items = (excl) => [...fijos, ...puestas.filter((x) => x.id !== excl)].map((b) => ({ s: b.s, d: b.d }));
  const todas = () => getAllTasks(data);
  const guardar = (id, patch) => {
    set((s) => tocarTarea(s, id, patch));
    const t = todas().find((x) => x.id === id);
    if (t) syncTaskToCalendar({ ...t, ...patch }, data, set);
  };
  const desde = () => Math.max(day === 0 ? Math.ceil(nowH / Q) * Q : 8, 8);
  const nextFree = (d, excl) => { const its = items(excl); for (let s = desde(); s + d <= 24 + E; s += Q) if (!its.some((b) => ov(b, s, d))) return s; return null; };

  const place = (id, s0) => {
    const t = todas().find((x) => x.id === id); if (!t) return false;
    const d = durDe(t), s = Math.max(0, Math.min(qz(s0), 24 - d));
    if (!fits(items(id), s, d)) { toast("Ya hay 4 cosas a esa hora"); return false; }
    guardar(id, { dueDate: iso, due: formatDateToDue(iso), franja: s, ...(Number(t.dur) > 0 ? {} : { dur: d }) });
    toast(`${t.t} · ${fmt(s)}`);
    return true;
  };
  const setDur = (id, d) => {
    const b = puestas.find((x) => x.id === id); if (!b) return;
    if (b.s + d > 24 + E) return;
    if (!fits(items(id), b.s, d)) return toast("Ya hay 4 cosas a esa hora");
    guardar(id, { dur: d });
  };
  const setStart = (id, s) => {
    const b = puestas.find((x) => x.id === id); if (!b) return;
    if (s < 0 || s + b.d > 24 + E) return;
    if (!fits(items(id), s, b.d)) return toast("Ya hay 4 cosas a esa hora");
    guardar(id, { franja: s });
  };
  const quitar = (id) => { guardar(id, { franja: null }); toast("Volvió a Sin hora"); };

  /* "leer cap. 3 30 min" → título + duración + materia si se nombra */
  const nueva = (raw, h = null, dFija = null) => {
    const txt = (raw || "").trim(); if (!txt) return null;
    const n = norm(txt);
    const du = n.match(/\b(\d+(?:[.,]\d)?)\s*(h|hs|horas?|min|minutos?)\b/);
    const d = dFija || (du ? Math.max(Q, Math.round((/^m/.test(du[2]) ? parseFloat(du[1]) / 60 : parseFloat(du[1].replace(",", "."))) / Q) * Q) : DUR_TAREA);
    let titulo = dFija ? txt : txt.replace(/\b\d+(?:[.,]\d)?\s*(h|hs|horas?|min|minutos?)\b/gi, "").replace(/\s+/g, " ").trim();
    if (!titulo) titulo = txt;
    titulo = titulo[0].toUpperCase() + titulo.slice(1);
    const m = materias.find((x) => { const w = norm(x.name).split(/\s+/).filter((p) => p.length > 3); return w.some((p) => n.includes(p)); });
    if (h != null && !fits(items(), h, d)) { toast("Ya hay 4 cosas a esa hora"); return null; }
    const id = uid();
    const t = { id, t: titulo, due: formatDateToDue(iso), dueDate: iso, desc: "", subject: m ? m.id : null, prio: "media", status: "pendiente", done: false, franja: h, dur: d };
    set((s) => { s.tasks = [...(s.tasks || []), t]; });
    syncTaskToCalendar(t, data, set);
    toast(h != null ? `${titulo} · ${fmt(h)}` : `${titulo} · ${durLab(d)} · ahora ubicala en tu día`);
    return id;
  };

  const autoAll = () => {
    const ocup = items(); let n = 0; const cambios = [];
    sin.forEach((t) => {
      for (let s = desde(); s + t.d <= 22 + E; s += Q) {
        if (!ocup.some((b) => ov(b, s, t.d))) { ocup.push({ s, d: t.d }); cambios.push([t.id, s, t.d]); n++; break; }
      }
    });
    if (cambios.length) {
      set((s) => cambios.forEach(([id, h, d]) => tocarTarea(s, id, { dueDate: iso, due: formatDateToDue(iso), franja: h, dur: d })));
      cambios.forEach(([id, h, d]) => { const t = todas().find((x) => x.id === id); if (t) syncTaskToCalendar({ ...t, dueDate: iso, due: formatDateToDue(iso), franja: h, dur: d }, data, set); });
    }
    toast(n ? `Listo: ${n} ${n === 1 ? "tarea" : "tareas"} en tus huecos libres` : "No encontré huecos libres");
  };

  const subDe = (t) => [t.atrasada ? "Atrasada" : t.sinDia ? "Sin día" : null, mat(t.subjectId)?.name, durLab(t.d)].filter(Boolean).join(" · ");
  return { iso, nowH, fijos, puestas, sin, items, place, setDur, setStart, quitar, nueva, autoAll, nextFree, mat, colorDe, subDe };
};

const fechaCorta = (iso) => { const s = new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "short", day: "numeric" }).replace(".", ""); return s[0].toUpperCase() + s.slice(1); };
const fechaLarga = (iso) => { const s = new Date(iso + "T12:00").toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" }); return s[0].toUpperCase() + s.slice(1); };
const softDe = (c) => `color-mix(in oklch, ${c} 18%, #FFFFFF)`;

/* ════════════════ CELU ════════════════ */
const PlanCelu = ({ day, setDay, onBack }) => {
  const P = usePlan(day);
  const { nowH } = P;
  const [sel, setSel] = React.useState(null);
  const [sheet, setSheet] = React.useState(null); /* {t} nuevo · {t, task} poner · {edit} */
  const [sinTxt, setSinTxt] = React.useState("");
  const [sinF, setSinF] = React.useState(false);
  const [newTxt, setNewTxt] = React.useState("");
  const [newDur, setNewDur] = React.useState(1);
  const [ghost, setGhost] = React.useState(null);
  const [fp, setFp] = React.useState(null);
  const pd = React.useRef(null);
  const noClick = React.useRef(false);
  const listaRef = React.useRef(null);
  const rootRef = React.useRef(null);

  React.useEffect(() => { setSel(null); setSheet(null); }, [day]);

  /* arranca parado en "ahora" (hoy) o en las 7 (mañana) */
  React.useEffect(() => {
    const L = listaRef.current; if (!L) return;
    const sc = L;
    const m = day === 0 ? L.querySelector("[data-now]") : [...L.querySelectorAll("[data-h]")].find((x) => +x.getAttribute("data-h") >= 7 - E);
    if (m && sc) sc.scrollTop = Math.max(0, m.offsetTop - 14);
  }, [day]);

  const selT = sel && P.sin.find((t) => t.id === sel);
  const nx = selT ? P.nextFree(selT.d) : null;

  /* arrastrar: desde la bandeja (hacia abajo) o desde el agarre de una tarea puesta */
  React.useEffect(() => {
    const mv = (e) => {
      const p = pd.current; if (!p) return;
      const dx = e.clientX - p.x0, dy = e.clientY - p.y0;
      if (!p.started) {
        if (Math.hypot(dx, dy) < 8) return;
        if (p.from === "sin" && Math.abs(dx) > Math.abs(dy)) { pd.current = null; return; } /* era deslizar la bandeja */
        p.started = true;
      }
      if (e.cancelable) e.preventDefault();
      const L = listaRef.current, root = rootRef.current; if (!L || !root) return;
      { const r = L.getBoundingClientRect(); if (e.clientY > r.bottom - 150) L.scrollTop += 9; else if (e.clientY < r.top + 40 && e.clientY > r.top) L.scrollTop -= 9; }
      const el = document.elementFromPoint(e.clientX, e.clientY), row = el && el.closest && el.closest("[data-h]");
      let g = null;
      if (row && L.contains(row) && !row.classList.contains("pasado")) {
        let s0 = +row.getAttribute("data-h");
        const ga = row.getAttribute("data-a"), gb = row.getAttribute("data-b");
        if (ga != null && gb != null) {
          const rr = row.getBoundingClientRect(), fr = Math.max(0, Math.min(1, (e.clientY - rr.top) / (rr.height || 1)));
          s0 = qz(+ga + fr * (+gb - +ga)); s0 = Math.max(+ga, Math.min(s0, Math.max(+ga, +gb - p.d)));
        }
        s0 = Math.max(0, Math.min(s0, 24 - p.d));
        g = { s: s0 };
      }
      setGhost(g);
      const rr = root.getBoundingClientRect();
      setFp({ x: e.clientX - rr.left, y: e.clientY - rr.top, l: g ? `${p.t} · ${fmt(g.s)}` : p.t, out: !g && p.from === "block" });
    };
    const up = () => {
      const p = pd.current; pd.current = null;
      if (!p || !p.started) return;
      noClick.current = true; setTimeout(() => { noClick.current = false; }, 80);
      setGhost((g) => {
        if (g) P.place(p.id, g.s);
        else if (p.from === "block") P.quitar(p.id);
        return null;
      });
      setFp(null);
    };
    window.addEventListener("pointermove", mv, { passive: false });
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  });

  const arrastrando = !!(pd.current && pd.current.started);
  const tgt = ghost ? ghost.s : null;

  /* las filas: huecos libres y lo que tiene hora, de 00 a 24 */
  const filas = (() => {
    const all = [...P.fijos, ...P.puestas].sort((a, b) => a.s - b.s);
    const busy = []; all.forEach((b) => { const e = b.s + b.d, l = busy[busy.length - 1]; if (l && b.s <= l[1] + E) l[1] = Math.max(l[1], e); else busy.push([b.s, e]); });
    const free = []; let c = 0; busy.forEach(([bs, be]) => { if (bs - c >= Q - E) free.push([c, bs]); c = Math.max(c, be); }); if (24 - c >= Q - E) free.push([c, 24]);
    const nowQ = Math.ceil(nowH / Q) * Q, rows = [];
    free.forEach(([a, b]) => {
      if (day === 0 && a < nowH && nowH < b) { if (nowH - a >= Q - E) rows.push({ k: a, g: [a, Math.min(nowQ, b), true] }); if (b - nowQ >= Q - E) rows.push({ k: nowQ, g: [nowQ, b, false] }); }
      else rows.push({ k: a, g: [a, b, day === 0 && b <= nowH + E] });
    });
    all.forEach((b) => rows.push({ k: b.s, it: b, past: day === 0 && b.s + b.d <= nowH + E }));
    rows.sort((x, y) => x.k - y.k || (x.g ? -1 : 1));
    const out = []; let nowDone = day !== 0;
    rows.forEach((r) => {
      const past = r.g ? r.g[2] : r.past;
      if (!nowDone && !past) { out.push({ now: true }); nowDone = true; }
      out.push(r);
    });
    if (!nowDone) out.push({ now: true });
    return out;
  })();

  const abrirHueco = (a, past) => {
    if (noClick.current || past) return;
    if (selT) setSheet({ t: a, task: selT.id }); else { setSheet({ t: a }); setNewTxt(""); }
  };
  const shiftSheet = (dq) => setSheet((sh) => {
    if (!sh || sh.edit) return sh;
    const d = sh.task ? (P.sin.find((t) => t.id === sh.task)?.d || Q) : Q;
    return { ...sh, t: Math.max(0, Math.min(sh.t + dq, 24 - d)) };
  });
  const poner = (id, s) => { if (P.place(id, s)) { setSel(null); setSheet(null); } };
  const addSin = () => { if (P.nueva(sinTxt)) setSinTxt(""); };
  const addNew = () => { if (!sheet || sheet.edit || !newTxt.trim()) return; if (P.nueva(newTxt, sheet.t, Math.min(newDur, 24 - sheet.t))) { setSheet(null); setNewTxt(""); } };
  const edT = sheet && sheet.edit && P.puestas.find((t) => t.id === sheet.edit);

  const subTitle = `${fechaCorta(P.iso)} · ${P.sin.length ? P.sin.length + " sin hora" : "todo ubicado"}`;

  return (
    <div className="pp" ref={rootRef}>
      <div className="pp-manchas" aria-hidden="true"><i /><i /></div>
      <div className="pp-cab">
        <div className="pp-fila">
          {onBack && <button type="button" className="pp-atras pp-press" onClick={onBack} aria-label="Volver"><Icon name="chevL" size={18} /></button>}
          <div className="pp-tit"><h1>Planificar</h1><span key={"d" + day}>{subTitle}</span></div>
          <div className="pp-dias">
            <span className="ind" style={{ transform: `translateX(${day * 72}px)` }} />
            {["Hoy", "Mañana"].map((l, d) => <button key={l} type="button" className={day === d ? "on" : ""} onClick={() => setDay(d)}>{l}</button>)}
          </div>
        </div>
        {selT && <span className="pp-hint" key={"h" + selT.id}>Tocá un horario para «{selT.t}»</span>}
        <div className={`pp-add${sinF ? " foco" : ""}`}>
          <Icon name="plus" size={17} />
          <input value={sinTxt} onChange={(e) => setSinTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addSin(); }}
            onFocus={() => setSinF(true)} onBlur={() => setTimeout(() => setSinF(false), 200)}
            placeholder={day === 0 ? "Agregar algo para hoy… ej: leer cap. 3 30 min" : "Agregar algo para mañana…"} />
          <button type="button" className={`pp-press${sinTxt.trim() ? " listo" : ""}`} onClick={addSin}>Agregar</button>
        </div>
        <div className="pp-tray">
          {P.sin.length > 1 && !selT && (
            <button type="button" className="pp-auto pp-press" onClick={P.autoAll}>
              <span className="ic"><Icon name="sparkles" size={15} /></span>
              <span className="tx"><b>Acomodar todo</b><small>en los huecos libres</small></span>
            </button>
          )}
          {P.sin.map((t) => (
            <div key={t.id} className={`pp-sin${sel === t.id ? " sel" : ""}${arrastrando && pd.current?.id === t.id ? " fuera" : ""}`}
              style={{ "--c": P.colorDe(t.subjectId) }}
              onClick={() => { if (!noClick.current) setSel(sel === t.id ? null : t.id); }}
              onPointerDown={(e) => { pd.current = { id: t.id, t: t.t, d: t.d, from: "sin", x0: e.clientX, y0: e.clientY, started: false }; }}>
              <span className="tx"><b>{t.t}</b><small>{P.subDe(t)}</small></span>
            </div>
          ))}
          {!P.sin.length && <span className="pp-vacio"><Icon name="check" size={15} /> Todo tiene su horario</span>}
        </div>
        {selT && (
          <div className="pp-selbar">
            {nx != null && <button type="button" className="pp-press negro" onClick={() => poner(selT.id, nx)}>En el próximo hueco · {fmt(nx)}</button>}
            <button type="button" className="pp-press" onClick={() => setSheet({ t: nx != null ? nx : (day === 0 ? Math.max(8, Math.ceil(nowH / Q) * Q) : 8), task: selT.id })}>Otra hora…</button>
            <button type="button" className="pp-press" onClick={() => setSel(null)}>Cancelar</button>
          </div>
        )}
      </div>

      <div className="pp-lista" ref={listaRef}>
        {filas.map((f, i) => {
          if (f.now) return <div key="now" data-now="1" className="pp-now"><span>{fmt(nowH)}</span><i /></div>;
          if (f.g) {
            const [a, b, past] = f.g;
            const on = !past && tgt != null && tgt >= a - E && tgt < b - E;
            return (
              <div key={"g" + a} data-h={a} data-a={a} data-b={b} onClick={() => abrirHueco(a, past)}
                className={`pp-gap pp-press${past ? " pasado" : ""}${!past && (selT || on) ? " marca" : ""}${on ? " sobre" : ""}`}
                style={arrastrando && !past ? { minHeight: Math.min(260, Math.max(56, (b - a) * 48)), alignItems: "flex-start", paddingTop: 12 } : { minHeight: Math.min(84, 58 + (b - a) * 6), alignItems: "center" }}>
                {on && <div className="pp-linea" style={{ top: `${Math.max(0, Math.min(1, (tgt - a) / (b - a))) * 100}%` }}><span>{fmt(tgt)}</span></div>}
                <div className="pp-h"><b>{fmt(a)}</b><small>{fmt(b)}</small></div>
                <span className="pp-libre"><b>Libre</b><small>{durLab(b - a)}</small></span>
                {!past && <span className={`pp-cta${selT ? " acc" : ""}`}>{selT ? "Elegir hora" : "+ Agregar"}</span>}
              </div>
            );
          }
          const b = f.it, past = f.past, task = !b.cls;
          const c = P.colorDe(b.subjectId);
          const sub = b.cls ? [b.cat === "clase" ? "Clase" : b.cat === "parcial" ? "Parcial" : b.cat === "estudio" ? "Estudio" : "Evento", b.sub].filter(Boolean).join(" · ") : (P.mat(b.subjectId)?.name || "Tarea");
          return (
            <div key={"i" + b.id + i} data-h={b.s}
              className={`pp-item${b.cls ? " fijo" : ""}${past ? " pasado" : ""}${arrastrando && pd.current?.id === b.id ? " fuera" : ""}${tgt === b.s ? " sobre" : ""}`}
              style={{ "--c": c, "--soft": softDe(c) }}
              onClick={() => { if (!noClick.current && task) setSheet({ edit: b.id }); }}>
              {task && (
                <span className="agarre" title="Arrastrar" onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => { pd.current = { id: b.id, t: b.t, d: b.d, from: "block", x0: e.clientX, y0: e.clientY, started: false }; }}>
                  <Icon name="dotsV" size={14} />
                </span>
              )}
              <div className="pp-h"><b>{fmt(b.s)}</b><small>{fmt(b.s + b.d)}</small></div>
              <span className="barra" />
              <div className="tx"><b>{b.t}</b><small>{sub}</small></div>
              <span className="dur">{durLab(b.d)}</span>
              <button type="button" className="mas pp-press" title="Agregar a la misma hora" aria-label="Agregar a la misma hora"
                onClick={(e) => { e.stopPropagation(); if (selT) setSheet({ t: b.s, task: selT.id }); else { setSheet({ t: b.s }); setNewTxt(""); } }}>
                <Icon name="plus" size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {fp && <div className="pp-float" style={{ left: fp.x, top: fp.y }}>{fp.out ? "Soltá para sacarle la hora" : fp.l}</div>}

      {sheet && (
        <>
          <div className="pp-velo" onClick={() => setSheet(null)} />
          <div className="pp-hoja" role="dialog">
            <span className="asa" />
            <div className="pp-hoja-cab">
              <span>{edT ? "EDITAR" : sheet.task ? "PONER A LAS " + fmt(sheet.t) : "AGREGAR A LAS " + fmt(sheet.t)}</span>
              <b>{edT ? edT.t : sheet.task ? (P.sin.find((t) => t.id === sheet.task)?.t || "") : "¿Qué vas a hacer?"}</b>
            </div>
            {!sheet.edit && (
              <>
                <div className="pp-campo">
                  <small>¿A qué hora?</small>
                  <div className="pp-paso"><button type="button" className="pp-press" onClick={() => shiftSheet(-Q)}>−</button><b key={sheet.t}>{fmt(sheet.t)}</b><button type="button" className="pp-press" onClick={() => shiftSheet(Q)}>+</button></div>
                  <small className="nota">De a 15 minutos. Podés poner la hora que quieras, aunque haya otra cosa.</small>
                </div>
                {sheet.task && <button type="button" className="pp-grande pp-press" onClick={() => poner(sheet.task, sheet.t)}>Poner a las {fmt(sheet.t)}</button>}
              </>
            )}
            {!sheet.edit && !sheet.task && (
              <>
                {P.sin.length > 0 && (
                  <div className="pp-elegir">
                    {P.sin.map((t) => (
                      <button key={t.id} type="button" className="pp-press" onClick={() => poner(t.id, sheet.t)}>
                        <span className="barrita" style={{ background: P.colorDe(t.subjectId) }} />
                        <b>{t.t}</b><small>{durLab(t.d)}</small>
                      </button>
                    ))}
                  </div>
                )}
                <div className="pp-nuevo"><Icon name="pen" size={16} /><input value={newTxt} onChange={(e) => setNewTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addNew(); }} placeholder={P.sin.length ? "O anotá algo nuevo" : "Anotá qué vas a hacer"} /></div>
                <small className="pp-etq">Cuánto te lleva</small>
                <div className="pp-durs">{DURS.map(([d, l]) => <button key={d} type="button" className={newDur === d ? "on" : ""} onClick={() => setNewDur(d)}>{l}</button>)}</div>
                <button type="button" className={`pp-grande pp-press${newTxt.trim() ? "" : " apagado"}`} onClick={addNew}>Agregar a las {fmt(sheet.t)}</button>
              </>
            )}
            {edT && (
              <>
                <div className="pp-campo">
                  <small>Empieza</small>
                  <div className="pp-paso"><button type="button" className="pp-press" onClick={() => P.setStart(edT.id, edT.s - Q)}>−</button><b key={edT.s + "-" + edT.d}>{fmt(edT.s)} – {fmt(edT.s + edT.d)}</b><button type="button" className="pp-press" onClick={() => P.setStart(edT.id, edT.s + Q)}>+</button></div>
                </div>
                <div className="pp-campo">
                  <small>Dura</small>
                  <div className="pp-durs">{DURS.map(([d, l]) => <button key={d} type="button" className={Math.abs(edT.d - d) < E ? "on" : ""} onClick={() => P.setDur(edT.id, d)}>{l}</button>)}</div>
                </div>
                <div className="pp-acciones">
                  <button type="button" className="pp-press" onClick={() => { P.quitar(edT.id); setSheet(null); }}>Sacar la hora</button>
                  <button type="button" className="pp-press negro" onClick={() => setSheet(null)}>Listo</button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
};

/* ════════════════ PC ════════════════ */
const H0 = 7, H1 = 24, PXH = 64, TOP = 12, LAB = 64;
const PlanPC = ({ day, setDay, onBack }) => {
  const P = usePlan(day);
  const { nowH } = P;
  const [ghost, setGhost] = React.useState(null);
  const [hover, setHover] = React.useState(null);
  const [pop, setPop] = React.useState(null); /* {t} */
  const [popTxt, setPopTxt] = React.useState("");
  const [popDur, setPopDur] = React.useState(1);
  const [rz, setRz] = React.useState(null); /* {id, d} mientras se estira */
  const drag = React.useRef(null);
  const gridRef = React.useRef(null);
  const scRef = React.useRef(null);
  const popIn = React.useRef(null);
  const noClick = React.useRef(false);

  React.useEffect(() => { setPop(null); const sc = scRef.current; if (sc) sc.scrollTop = (Math.max(8, Math.floor(day === 0 ? nowH - 1 : 8)) - H0) * PXH; }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (pop && popIn.current) popIn.current.focus(); }, [pop]);

  const top = (h) => TOP + (h - H0) * PXH;
  const yToH = (clientY) => { const g = gridRef.current; if (!g) return null; const r = g.getBoundingClientRect(); return H0 + (clientY - r.top - TOP) / PXH; };
  const all = layout([...P.fijos.map((b) => ({ ...b })), ...P.puestas.map((b) => ({ ...b, d: rz && rz.id === b.id ? rz.d : b.d }))]);

  const dragStart = (id, d, block) => (e) => {
    let off = 0;
    if (block) { const r = e.currentTarget.getBoundingClientRect(); off = qz((e.clientY - r.top) / PXH); }
    drag.current = { id, d, off };
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", id); } catch { /* */ }
  };
  const dragEnd = () => { drag.current = null; setGhost(null); };
  const gridOver = (e) => {
    const p = drag.current; if (!p) return;
    e.preventDefault();
    const h = yToH(e.clientY); if (h == null) return;
    const s = Math.max(H0, Math.min(qz(h - p.off), H1 - p.d));
    if (!ghost || ghost.s !== s) setGhost({ s, d: p.d, ok: fits(P.items(p.id), s, p.d) });
  };
  const gridDrop = (e) => { e.preventDefault(); const p = drag.current; const g = ghost; drag.current = null; setGhost(null); if (p && g) P.place(p.id, g.s); };
  const listOver = (e) => { if (drag.current && P.puestas.some((b) => b.id === drag.current.id)) e.preventDefault(); };
  const listDrop = (e) => { e.preventDefault(); const p = drag.current; drag.current = null; setGhost(null); if (p && P.puestas.some((b) => b.id === p.id)) P.quitar(p.id); };

  const gridClick = (e) => {
    if (noClick.current) return;
    const h = yToH(e.clientY); if (h == null) return;
    const s = Math.floor(h / Q) * Q; if (s < H0 || s >= H1) return;
    if (!fits(P.items(), s, Q)) return toast("Ya hay 4 cosas a esa hora");
    setPop({ t: s }); setPopTxt("");
  };
  const gridMove = (e) => {
    if (drag.current || rz || pop) return;
    if (e.target.closest && e.target.closest(".pl-bloque")) { if (hover != null) setHover(null); return; }
    const h = yToH(e.clientY); if (h == null) return;
    const s = Math.floor(h / Q) * Q;
    const libre = s >= H0 && s < H1 && !P.items().some((b) => ov(b, s, Q));
    const v = libre ? s : null; if (v !== hover) setHover(v);
  };

  /* estirar la duración desde el borde de abajo */
  React.useEffect(() => {
    if (!rz) return;
    const mv = (e) => {
      const nd = Math.min(H1 - rz.s, Math.max(Q, qz(rz.d0 + (e.clientY - rz.y0) / PXH)));
      if (nd !== rz.d && fits(rz.others, rz.s, nd)) setRz((r) => ({ ...r, d: nd }));
    };
    const up = () => { P.setDur(rz.id, rz.d); setRz(null); noClick.current = true; setTimeout(() => { noClick.current = false; }, 80); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
  });

  const addPop = () => { if (!pop || !popTxt.trim()) return; if (P.nueva(popTxt, pop.t, Math.min(popDur, H1 - pop.t))) { setPop(null); setPopTxt(""); } };
  const cls = P.fijos.filter((b) => b.cat === "clase");
  const busyH = (() => { const iv = [...P.fijos, ...P.puestas].map((b) => [Math.max(8, b.s), Math.min(24, b.s + b.d)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]); let t = 0, c = 0; iv.forEach(([a, b]) => { if (b <= c) return; t += b - Math.max(a, c); c = b; }); return t; })();
  const popUp = pop && pop.t > 17;

  const lines = [];
  for (let i = 0; i < (H1 - H0) * 4; i++) {
    const h = H0 + i / 4, full = i % 4 === 0;
    lines.push(<div key={i} className={`pl-l ${full ? "full" : i % 2 ? "q" : "m"}`} style={{ top: top(h) }}>{full && <span>{fmt(h)}</span>}</div>);
  }

  return (
    <div className="pl">
      <div className="pl-izq" onDragOver={listOver} onDrop={listDrop}>
        <div className="pl-cab">
          {onBack && <button type="button" className="pl-volver" onClick={onBack}><Icon name="chevL" size={14} /> Inicio</button>}
          <span className="fecha">{fechaLarga(P.iso)}</span>
          <h1>Planificar</h1>
          <div className="pl-dias">{["Hoy", "Mañana"].map((l, d) => <button key={l} type="button" className={day === d ? "on" : ""} onClick={() => setDay(d)}>{l}</button>)}</div>
          <span className="ayuda">Arrastrá una tarea a la agenda, tocá un horario libre y elegí qué hacés, o usá el botón de cada tarea para ponerla en el próximo hueco. Podés tener hasta 4 cosas a la vez.</span>
        </div>
        <div className="pl-sin">
          <div className="pl-sin-cab"><b>Sin hora</b><span>{P.sin.length}</span></div>
          {P.sin.length > 1 && <button type="button" className="pl-auto" onClick={P.autoAll}><Icon name="sparkles" size={14} /> Acomodar todo en los huecos libres</button>}
          {P.sin.map((t) => {
            const nx = P.nextFree(t.d);
            return (
              <div key={t.id} className="pl-tarea" draggable onDragStart={dragStart(t.id, t.d, false)} onDragEnd={dragEnd}>
                <span className="punto" style={{ background: P.colorDe(t.subjectId) }} />
                <span className="tx"><b>{t.t}</b><small>{P.subDe(t)}</small></span>
                {nx != null && <button type="button" title="Poner en el próximo hueco libre" onClick={() => P.place(t.id, nx)}>{fmt(nx)}<Icon name="chevR" size={12} /></button>}
              </div>
            );
          })}
          {!P.sin.length && <span className="pl-vacio">No queda nada sin hora para este día. Si arrastrás acá una tarea de la agenda, le sacás la hora.</span>}
        </div>
      </div>
      <div className="pl-der">
        <div className="pl-der-cab">
          <span>{`${cls.length} ${cls.length === 1 ? "clase" : "clases"} · ${P.puestas.length} con hora · ${durLab(Math.max(0, 16 - busyH)) || "0 h"} libres`}</span>
          {onBack && <button type="button" onClick={onBack}>Listo</button>}
        </div>
        <div className="pl-sc" ref={scRef}>
          <div className="pl-grid" ref={gridRef} style={{ height: TOP + (H1 - H0) * PXH + 16 }}
            onDragOver={gridOver} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setGhost(null); }} onDrop={gridDrop}
            onClick={gridClick} onMouseMove={gridMove} onMouseLeave={() => setHover(null)}>
            {lines}
            {hover != null && !pop && <div className="pl-hover" style={{ top: top(hover) + 1, height: Q * PXH - 2 }}><b>{fmt(hover)}</b><span>· tocá para agregar</span></div>}
            {all.map((b) => {
              const short = b.d < 0.5 + E, c = P.colorDe(b.subjectId), n = b.n || 1, lane = b.lane || 0;
              const inner = `(100% - ${LAB + 18}px)`;
              return (
                <div key={b.id} className={`pl-bloque${b.cls ? " fijo" : ""}${short ? " corto" : ""}`}
                  draggable={!b.cls} onDragStart={!b.cls ? dragStart(b.id, b.d, true) : undefined} onDragEnd={dragEnd}
                  onClick={(e) => e.stopPropagation()}
                  style={{ left: `calc(${LAB + 6}px + ${inner} / ${n} * ${lane})`, width: `calc(${inner} / ${n} - ${n > 1 ? 4 : 0}px)`, top: top(b.s) + 1, height: b.d * PXH - 2, "--c": c, "--soft": softDe(c) }}>
                  <span className="tx"><b>{b.t}</b><small>{`${fmt(b.s)} – ${fmt(b.s + b.d)}${b.cls ? " · " + (b.cat === "clase" ? "clase" : b.cat) : ""}`}</small></span>
                  {!b.cls && (
                    <>
                      <button type="button" title="Sacarle la hora" onClick={(e) => { e.stopPropagation(); P.quitar(b.id); }}>×</button>
                      <span className="estirar" title="Arrastrá para cambiar la duración" onMouseDown={(e) => e.preventDefault()}
                        onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setRz({ id: b.id, s: b.s, d0: b.d, d: b.d, y0: e.clientY, others: P.items(b.id) }); }}><i /></span>
                    </>
                  )}
                </div>
              );
            })}
            {ghost && <div className={`pl-ghost${ghost.ok ? "" : " no"}`} style={{ top: top(ghost.s) + 1, height: ghost.d * PXH - 2 }}><b>{`${fmt(ghost.s)} – ${fmt(ghost.s + ghost.d)}${ghost.ok ? "" : " · ya hay 4 cosas"}`}</b></div>}
            {day === 0 && nowH >= H0 && <div className="pl-now" style={{ top: top(nowH) }} />}
            {pop && (
              <div className="pl-pop" onClick={(e) => e.stopPropagation()} style={{ top: popUp ? top(pop.t) - 8 : top(pop.t + Q) + 8, transform: popUp ? "translateY(-100%)" : "none" }}>
                <div className="pl-pop-cab"><b>{fmt(pop.t)} · ¿Qué hacés?</b><button type="button" onClick={() => setPop(null)}>×</button></div>
                {P.sin.length > 0 && (
                  <div className="pl-pop-sin">
                    {P.sin.map((t) => (
                      <button key={t.id} type="button" onClick={() => { if (P.place(t.id, pop.t)) setPop(null); }}>
                        <span className="punto" style={{ background: P.colorDe(t.subjectId) }} /><b>{t.t}</b><small>{durLab(t.d)}</small>
                      </button>
                    ))}
                  </div>
                )}
                <div className="pl-pop-nuevo">
                  <input ref={popIn} value={popTxt} onChange={(e) => setPopTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addPop(); if (e.key === "Escape") setPop(null); }} placeholder={P.sin.length ? "O escribí algo nuevo y Enter" : "¿Qué vas a hacer? (Enter)"} />
                  <div className="pl-durs">{DURS.map(([d, l]) => <button key={d} type="button" className={popDur === d ? "on" : ""} onClick={() => setPopDur(d)}>{l}</button>)}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const esPC = () => typeof window !== "undefined" && window.innerWidth > 960;
const Planificar = ({ diaInicial = "hoy", onBack }) => {
  const [day, setDay] = React.useState(diaInicial === "manana" ? 1 : 0);
  const [pc, setPc] = React.useState(esPC);
  React.useEffect(() => { const f = () => setPc(esPC()); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return pc ? <PlanPC day={day} setDay={setDay} onBack={onBack} /> : <PlanCelu day={day} setDay={setDay} onBack={onBack} />;
};

export { Planificar, fits, layout, durLab };
