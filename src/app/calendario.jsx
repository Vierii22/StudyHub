import React from 'react';

import { Icon } from './icons.jsx';
import { useStore, uid, toast, COLORS, isSubjectDone, DIA_A_DOW } from './store.jsx';
import '../cal.css';
import { Btn, Modal, Field, Seg, DatePicker } from './ui.jsx';
import { cleanupPastEvents, syncEventToTask } from './syncEngine.js';

/* helper: convierte "YYYY-MM-DD" → { year, month (0-indexed), day } */
const parseDate = (dateStr) => {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  return { year: y, month: m - 1, day: d };
};

/* obtiene el "day" de un evento (día del mes) */
const evDay  = (e) => e.date ? parseDate(e.date)?.day   : (e.day  || 0);
const evMonth= (e) => e.date ? parseDate(e.date)?.month : (new Date().getMonth());
const evYear = (e) => e.date ? parseDate(e.date)?.year  : (new Date().getFullYear());

/* parser .ics */
function parseICS(text) {
  const events = [];
  const lines  = text.replace(/\r\n|\r/g, "\n").split("\n");
  let ev = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "BEGIN:VEVENT")  { ev = {}; continue; }
    if (line === "END:VEVENT" && ev) {
      const dtRaw = ev["DTSTART"] || ev["DTSTART;VALUE=DATE"] || "";
      let date = "";
      if (dtRaw) {
        const d = dtRaw.replace(/T.*/, "").replace(/-/g, "");
        if (d.length === 8) date = d.slice(0,4) + "-" + d.slice(4,6) + "-" + d.slice(6,8);
      }
      if (ev["SUMMARY"] && date) {
        events.push({
          id:      uid(),
          title:   ev["SUMMARY"].replace(/\\,/g, ",").replace(/\\n/g, " "),
          date,
          day:     parseInt(date.slice(8,10)),
          desc:    (ev["DESCRIPTION"] || "").slice(0, 100),
          color:   COLORS[events.length % COLORS.length],
          fromICS: true,
        });
      }
      ev = null; continue;
    }
    if (!ev) continue;
    const sep = line.indexOf(":");
    if (sep === -1) continue;
    const key = line.slice(0, sep).split(";")[0];
    ev[key] = line.slice(sep + 1);
  }
  return events;
}

function exportToICS(events) {
  const toD = (s) => (s || "").replace(/-/g, "");
  let out = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//FacuDeck//v3//ES","CALSCALE:GREGORIAN","METHOD:PUBLISH"];
  for (const ev of events) {
    const d = ev.date ? toD(ev.date) : "";
    if (!d) continue;
    out.push("BEGIN:VEVENT");
    out.push("UID:" + ev.id + "@studyhub");
    out.push("DTSTART;VALUE=DATE:" + d);
    out.push("DTEND;VALUE=DATE:"   + d);
    out.push("SUMMARY:" + (ev.title || "").replace(/,/g, "\\,"));
    if (ev.desc) out.push("DESCRIPTION:" + ev.desc.replace(/,/g, "\\,"));
    out.push("END:VEVENT");
  }
  out.push("END:VCALENDAR");
  return out.join("\r\n");
}

const MONTHS_ES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const DOW_ES    = ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];

/* helper: retorna "YYYY-MM-DD" de hoy en hora LOCAL (no UTC) */
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* ============================================================
   CALENDARIO — Semana · Mes · Año (DESIGN.md punto 6)
   Fuentes de eventos: data.events (manuales + import .ics),
   bloques "Estudiar · materia" derivados de subject.studyPlan,
   series que se repiten (data.recurringEvents) y las CLASES
   derivadas de subject.schedule (el horario semanal de cada
   materia) — ver deriveClassEvents más abajo.
   ============================================================ */

const WEEKDAYS = [{ lbl: "Lun", dow: 1 }, { lbl: "Mar", dow: 2 }, { lbl: "Mié", dow: 3 }, { lbl: "Jue", dow: 4 }, { lbl: "Vie", dow: 5 }, { lbl: "Sáb", dow: 6 }, { lbl: "Dom", dow: 0 }];
const isoLocal = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

/* ---------- modal de evento (con hora, tipo, materia y repetición) ----------
   Tres modos, según qué se pasa:
   · series  → editando la SERIE de un evento que se repite (editar/borrar
     acá afecta TODAS sus ocurrencias — es una sola tarea, no N sueltas).
   · event   → editando UN evento puntual ya guardado (y acá también se le
     puede activar la repetición: se convierte en serie al guardar).
   · ninguno → evento nuevo (fechas sueltas y/o repetición semanal). */
const EventModal = ({ day, month, year, event, series, onClose }) => {
  const [data, set] = useStore();
  const isSeries = !!series;
  const source = series || event;
  const defaultDate = event?.date ||
    (day && month != null && year ? `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` : todayISO());
  const [f, setF] = React.useState({
    title: source?.title || "", time: source?.time || "", color: source?.color || COLORS[0],
    desc: source?.desc || "", kind: source?.kind || "evento", subjectId: source?.subjectId || null,
    important: source?.important || false, date: event?.date || defaultDate,
  });
  const [syncTask, setSyncTask] = React.useState(false);
  const up = (k, v) => setF(x => ({ ...x, [k]: v }));

  /* eventos NUEVOS: se pueden elegir varias fechas sueltas a la vez (una por día, sin repetición) */
  const [dates, setDates] = React.useState(source ? [] : [defaultDate]);
  const addDate    = (iso) => { if (iso) setDates(ds => ds.includes(iso) ? ds : [...ds, iso].sort()); };
  const removeDate = (iso) => setDates(ds => ds.filter(d => d !== iso));
  const fmtChip    = (iso) => { const p = parseDate(iso); return p ? `${p.day} ${MONTHS_ES[p.month].slice(0, 3).toLowerCase()}` : iso; };

  /* repetir semanalmente: "todos los martes/jueves…" — UNA serie, no fechas sueltas */
  const defaultHasta = (() => { const d = new Date(defaultDate + "T00:00:00"); d.setMonth(d.getMonth() + 4); return isoLocal(d); })(); /* ≈ fin de cuatrimestre */
  const [repDows, setRepDows] = React.useState(series?.dows || []);
  const [repFrom, setRepFrom] = React.useState(series?.from || defaultDate);
  const [repTo,   setRepTo]   = React.useState(series?.until || defaultHasta);
  const toggleDow = (dow) => setRepDows(ds => ds.includes(dow) ? ds.filter(x => x !== dow) : [...ds, dow]);
  /* cuántas fechas caerían con la selección actual (para el preview en vivo) */
  const weeklyDates = () => {
    if (!repDows.length || !repTo) return [];
    const from = repFrom || defaultDate;
    if (repTo < from) return [];
    const wanted = new Set(repDows);
    const out = [];
    const d = new Date(from + "T00:00:00"), end = new Date(repTo + "T00:00:00");
    let guard = 0;
    while (d <= end && guard < 800) { if (wanted.has(d.getDay())) out.push(isoLocal(d)); d.setDate(d.getDate() + 1); guard++; }
    return out;
  };

  const existingTaskId = event && !series && Object.keys(data.taskCalendarMap || {}).find(k => data.taskCalendarMap[k] === event.id);
  const hasLinkedTask = !!existingTaskId;

  const save = () => {
    if (!f.title.trim()) return toast("Poné un título");

    /* si hay días de semana marcados, esto es (o se convierte en) UNA serie que se repite */
    if (repDows.length > 0) {
      if (!repFrom || !repTo) return toast("Completá 'desde' y 'hasta'");
      if (repTo < repFrom) return toast("La fecha 'hasta' es anterior a 'desde'");
      const seriesId = series?.id || uid();
      const rec = { id: seriesId, title: f.title.trim(), time: f.time, kind: f.kind || "evento", color: f.color, subjectId: f.subjectId, desc: f.desc, important: f.important, dows: repDows, from: repFrom, until: repTo };
      set(s => {
        if (!s.recurringEvents) s.recurringEvents = [];
        const idx = s.recurringEvents.findIndex(r => r.id === seriesId);
        if (idx >= 0) s.recurringEvents[idx] = rec; else s.recurringEvents.push(rec);
        /* si veníamos de un evento puntual, se convierte: se borra el evento suelto original */
        if (event && !series) {
          s.events = s.events.filter(e => e.id !== event.id);
          if (existingTaskId) { s.tasks = (s.tasks || []).filter(t => t.id !== existingTaskId); if (s.taskCalendarMap) delete s.taskCalendarMap[existingTaskId]; }
        }
      });
      toast(series ? "Repetición actualizada — se edita en todas las fechas" : "Listo, se repite cada semana ✓");
      onClose();
      return;
    }

    /* estábamos editando una serie y se sacaron todos los días: no tiene sentido, avisamos */
    if (isSeries) return toast("Elegí al menos un día, o usá \"Eliminar\" para borrar la repetición");

    /* edición de un evento puntual ya guardado (sin repetición) */
    if (event) {
      if (!f.date) return toast("Elegí una fecha");
      const ev = { ...f, id: event.id, day: parseInt(f.date.slice(8, 10)) };
      set(s => Object.assign(s.events.find(e => e.id === event.id), ev));
      toast("Evento guardado");
      onClose();
      return;
    }

    /* nuevo, sin repetición: una o varias fechas sueltas → un evento por día */
    const ds = dates.length ? dates : (f.date ? [f.date] : []);
    if (!ds.length) return toast("Elegí al menos una fecha");
    const created = ds.map(date => ({ ...f, date, id: uid(), day: parseInt(date.slice(8, 10)) }));
    set(s => { if (!s.events) s.events = []; s.events.push(...created); });
    if (syncTask) created.forEach(ev => syncEventToTask(ev, data, set));
    toast(created.length === 1 ? "Evento guardado" : `${created.length} eventos creados ✓`);
    onClose();
  };

  const del = () => {
    if (isSeries) {
      set(s => { s.recurringEvents = (s.recurringEvents || []).filter(r => r.id !== series.id); });
      toast("Repetición eliminada (todas las fechas)");
      onClose();
      return;
    }
    if (event) {
      set(s => {
        s.events = s.events.filter(e => e.id !== event.id);
        if (existingTaskId) { s.tasks = (s.tasks || []).filter(t => t.id !== existingTaskId); if (s.taskCalendarMap) delete s.taskCalendarMap[existingTaskId]; }
      });
      toast("Evento eliminado");
    }
    onClose();
  };

  /* panel "¿se repite?" — reutilizado al crear y al editar un evento suelto */
  const RepeatPanel = ({ optional }) => (
    <div className="rep-panel">
      <div className="rep-title"><Icon name="refresh" size={15} /> <span style={{ flex: 1 }}>{optional ? "¿Se repite? Tocá los días" : "Se repite estos días"}</span>{optional && <span className="rep-opt">opcional</span>}</div>
      <div className="rep-days">
        {WEEKDAYS.map(w => (
          <button type="button" key={w.dow} className={`rep-day${repDows.includes(w.dow) ? " on" : ""}`} onClick={() => toggleDow(w.dow)}>{w.lbl}</button>
        ))}
      </div>
      {repDows.length > 0 && (
        <>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14 }}>
            <Field label="Desde"><DatePicker value={repFrom} onChange={setRepFrom} allowClear={false} /></Field>
            <Field label="Hasta"><DatePicker value={repTo} onChange={setRepTo} allowClear={false} placeholder="Fecha final" /></Field>
          </div>
          {(() => { const n = weeklyDates().length; return (
            <div className="rep-hint">{n > 0 ? `Se repite en ${n} fecha${n !== 1 ? "s" : ""} — es UNA sola, editable de una` : "Elegí un rango de fechas válido"}</div>
          ); })()}
        </>
      )}
    </div>
  );

  return (
    <Modal title={isSeries ? "Editar repetición" : event ? "Editar evento" : "Nuevo evento"} icon="calendar" onClose={onClose}
      footer={<><span className="link" style={{ color: source ? "var(--org-deep)" : "var(--tx-3)" }} onClick={del}>{isSeries ? "Eliminar repetición" : event ? "Eliminar" : "Cancelar"}</span><Btn variant="primary" onClick={save}>Guardar evento</Btn></>}>
      <div style={{ display: "grid", gap: 14 }}>
        <Field label="Título *"><input className="input" value={f.title} onChange={e => up("title", e.target.value)} autoFocus /></Field>

        {isSeries ? (
          <RepeatPanel />
        ) : event ? (
          <>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
              <Field label="Fecha"><input className="input" type="date" value={f.date || ""} onChange={e => up("date", e.target.value)} disabled={repDows.length > 0} /></Field>
              <Field label="Hora"><input className="input" type="time" value={f.time || ""} onChange={e => up("time", e.target.value)} /></Field>
              <Field label="Color"><div className="swatches">{COLORS.map(c => <div key={c} className={`swatch${f.color === c ? " sel" : ""}`} style={{ background: c }} onClick={() => up("color", c)} />)}</div></Field>
            </div>
            <RepeatPanel optional />
          </>
        ) : (
          <>
            {repDows.length === 0 && (
              <Field label="Fechas" hint={dates.length > 1 ? `${dates.length} días` : "podés elegir varias"}>
                <input className="input" type="date" value="" onChange={e => { addDate(e.target.value); e.target.value = ""; }} />
                {dates.length > 0 && (
                  <div className="date-chips">
                    {dates.map(d => (
                      <span key={d} className="date-chip">
                        {fmtChip(d)}
                        <button type="button" title="Quitar" onClick={() => removeDate(d)}><Icon name="x" size={12} /></button>
                      </span>
                    ))}
                  </div>
                )}
              </Field>
            )}
            <RepeatPanel optional />
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <Field label="Hora"><input className="input" type="time" value={f.time || ""} onChange={e => up("time", e.target.value)} /></Field>
              <Field label="Color"><div className="swatches">{COLORS.map(c => <div key={c} className={`swatch${f.color === c ? " sel" : ""}`} style={{ background: c }} onClick={() => up("color", c)} />)}</div></Field>
            </div>
          </>
        )}

        <Field label="Tipo">
          <Seg opts={[{ id: "evento", label: "Evento" }, { id: "clase", label: "Clase" }, { id: "estudio", label: "Estudiar" }, { id: "parcial", label: "Parcial" }, { id: "entrega", label: "Entrega" }]}
            value={f.kind || "evento"} onChange={v => up("kind", v)} />
        </Field>
        <div className="row" style={{ gap: 10, padding: "10px 14px", borderRadius: 10, background: f.important ? "var(--org-soft)" : "var(--field)", cursor: "pointer", transition: "background .15s", border: "1px solid " + (f.important ? "var(--org-line)" : "transparent") }} onClick={() => up("important", !f.important)}>
          <div className={`cbox${f.important ? " on" : ""}`} style={{ flexShrink: 0 }}>{f.important && <Icon name="check" size={13} color="#fff" />}</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}><Icon name="star" size={13} color="var(--org)" /> Destacar el día</div>
            <div className="mono" style={{ fontSize: 10, marginTop: 2, color: "var(--tx-3)" }}>Para parciales o finales importantes — el día se resalta con borde naranja</div>
          </div>
        </div>
        {data.subjects?.length > 0 && (
          <Field label="Materia" hint="opcional">
            <select className="input" value={f.subjectId || ""} onChange={e => up("subjectId", e.target.value || null)}>
              <option value="">— sin materia —</option>
              {data.subjects.filter(s => !isSubjectDone(s) || s.id === f.subjectId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Descripción"><textarea className="input" rows={2} value={f.desc} onChange={e => up("desc", e.target.value)} /></Field>
        {!event && !series && repDows.length === 0 && (
          <div className="row" style={{ gap: 10, padding: "10px 14px", borderRadius: 10, background: syncTask ? "var(--field)" : "var(--field)", cursor: "pointer", transition: "background .15s" }} onClick={() => setSyncTask(v => !v)}>
            <div className={`cbox${syncTask ? " on" : ""}`} style={{ flexShrink: 0 }}>{syncTask && <Icon name="check" size={13} color="#fff" />}</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>Agregar también a Tareas</div>
              <div className="mono" style={{ fontSize: 10, marginTop: 2, color: "var(--tx-3)" }}>{dates.length > 1 ? "Se crea una tarea por cada fecha elegida" : "Se crea una tarea vinculada a este evento"}</div>
            </div>
          </div>
        )}
        {event && !series && hasLinkedTask && (
          <div className="mono" style={{ fontSize: 11, color: "var(--org-deep)", background: "var(--field)", padding: "8px 12px", borderRadius: 8 }}>
            ✓ Este evento tiene una tarea vinculada
          </div>
        )}
      </div>
    </Modal>
  );
};

/* ---------- helpers de fecha ---------- */
const startOfWeek = (d) => { const x = new Date(d); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const subjOf = (e, subjects) => e.subjectId && (subjects || []).find(s => s.id === e.subjectId);

/* ---------- orden dentro de un día ---------- */
const timeNum = (e) => { if (!e.time) return 9000; const [h, m] = e.time.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
/* orden dentro de un día: por 'order' manual si existe, si no por hora */
const sortDay = (evs) => [...evs].sort((a, b) => {
  const ao = a.order != null ? a.order : 10000 + timeNum(a);
  const bo = b.order != null ? b.order : 10000 + timeNum(b);
  return ao - bo;
});

const FILTROS = [["todo", "Todo"], ["clase", "Clases"], ["parcial", "Parciales"], ["entrega", "Entregas"], ["estudio", "Estudio"], ["otro", "Otros"]];
const TIPO_L = { clase: "Clase", parcial: "Parcial", entrega: "Entrega", estudio: "Estudio", otro: "Evento" };
const tipoDe = (e) => ["clase", "parcial", "entrega", "estudio"].includes(e.kind) ? e.kind : "otro";
const colorEv = (e, subjects) => subjOf(e, subjects)?.color || e.color || "var(--org)";
const fechaIso = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/* desliza la pantalla hasta que el día elegido quede a la vista (solo hacia abajo) */
function verDiaEn(el) {
  if (!el) return;
  let p = el.parentElement;
  while (p && p !== document.body) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) break;
    p = p.parentElement;
  }
  const caja = p && p !== document.body ? p.getBoundingClientRect() : { top: 0, height: window.innerHeight };
  const r = el.getBoundingClientRect();
  const meta = caja.top + caja.height * 0.42;
  const d = r.top - meta;
  if (d <= 8) return;
  const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto";
  if (p && p !== document.body) p.scrollBy({ top: d, behavior: suave }); else window.scrollBy({ top: d, behavior: suave });
}

/* ---------- grilla del mes (celu: números con puntitos · PC: cada día con sus eventos) ---------- */
const MesGrilla = ({ viewDate, events, subjects, sel, onSel, pc }) => {
  const vYear = viewDate.getFullYear(), vMonth = viewDate.getMonth();
  const hoy = todayISO();
  const daysInMonth = new Date(vYear, vMonth + 1, 0).getDate();
  const offset = (new Date(vYear, vMonth, 1).getDay() + 6) % 7;
  const porDia = {};
  events.filter(e => evMonth(e) === vMonth && evYear(e) === vYear).forEach(e => (porDia[evDay(e)] ||= []).push(e));
  const celdas = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (celdas.length % 7) celdas.push(null);
  return (
    <div className={`cl-mes${pc ? " pc" : ""}`}>
      <div className="dows">{["L", "M", "X", "J", "V", "S", "D"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grilla" style={pc ? { gridTemplateRows: `repeat(${celdas.length / 7},minmax(84px,1fr))` } : undefined}>
        {celdas.map((d, i) => {
          if (!d) return <span key={"b" + i} className="vacia" />;
          const iso = fechaIso(vYear, vMonth, d);
          const evs = sortDay(porDia[d] || []);
          const aro = evs.find(e => e.kind === "parcial" || e.important);
          const label = `${d}: ${evs.length ? evs.map(e => e.title).join(", ") : "sin eventos"}`;
          if (pc) {
            const ver = evs.slice(0, 3);
            return (
              <button key={d} type="button" className={`dia${iso === sel ? " sel" : ""}${iso === hoy ? " hoy" : ""}`} onClick={() => onSel(iso)} aria-label={label}>
                <span className="num">{d}</span>
                {ver.map(e => {
                  const t = tipoDe(e), c = colorEv(e, subjects);
                  return <span key={e.id} className={`ch ${t}`} style={{ "--c": c }}>{e.time && <b>{e.time}</b>}{e.title}</span>;
                })}
                {evs.length > 3 && <span className="mas">+{evs.length - 3} más</span>}
              </button>
            );
          }
          const puntos = [...new Map(evs.filter(e => e !== aro && e.kind !== "clase").map(e => [colorEv(e, subjects), e])).values()].slice(0, 3);
          return (
            <button key={d} type="button" className={`dia${iso === sel ? " sel" : ""}${iso === hoy ? " hoy" : ""}`} onClick={() => onSel(iso)} aria-pressed={iso === sel} aria-label={label}>
              <span className="num" style={aro && iso !== hoy ? { boxShadow: `inset 0 0 0 2px ${colorEv(aro, subjects)}` } : undefined}>{d}</span>
              <span className="pts">{puntos.map(e => <i key={e.id} style={{ background: colorEv(e, subjects) }} />)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ---------- semana en el celu: tira de 7 días ---------- */
const SemanaTira = ({ viewDate, events, subjects, sel, onSel }) => {
  const start = startOfWeek(viewDate), hoy = todayISO();
  return (
    <div className="cl-tira">
      {Array.from({ length: 7 }, (_, i) => {
        const d = addDays(start, i), iso = isoOf(d);
        const evs = events.filter(e => e.date === iso);
        const puntos = [...new Map(evs.filter(e => e.kind !== "clase").map(e => [colorEv(e, subjects), e])).values()].slice(0, 3);
        return (
          <button key={iso} type="button" className={`dia${iso === sel ? " sel" : ""}${iso === hoy ? " hoy" : ""}`} onClick={() => onSel(iso)}>
            <small>{["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"][i]}</small>
            <span className="num">{d.getDate()}</span>
            <em>{evs.length || ""}</em>
            <span className="pts">{puntos.map(e => <i key={e.id} style={{ background: colorEv(e, subjects) }} />)}</span>
          </button>
        );
      })}
    </div>
  );
};

/* ---------- semana en la PC: grilla por horas (como el boceto) ---------- */
const SemanaHoras = ({ viewDate, events, subjects, sel, onSel, onEvent }) => {
  const start = startOfWeek(viewDate), hoy = todayISO();
  const dias = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const H0 = 7, H1 = 23, PX = 46;
  const aMin = (t) => { const [h, m] = (t || "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
  const conHora = [], sinHora = {};
  dias.forEach((d, i) => events.filter(e => e.date === isoOf(d)).forEach(e => { if (e.time) conHora.push({ e, i }); else (sinHora[i] ||= []).push(e); }));
  const algunoSin = Object.keys(sinHora).length > 0;
  const cuerpo = React.useRef(null);
  React.useEffect(() => { if (cuerpo.current) cuerpo.current.scrollTop = PX * 1.5; }, []);
  return (
    <div className="cl-sem">
      <div className="cab">
        <span />
        {dias.map((d, i) => {
          const iso = isoOf(d);
          return <button key={iso} type="button" className={`${iso === hoy ? "hoy" : ""}${iso === sel ? " sel" : ""}`} onClick={() => onSel(iso)}><small>{["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"][i]}</small><b>{d.getDate()}</b></button>;
        })}
      </div>
      {algunoSin && (
        <div className="sin">
          <small>Sin hora</small>
          {dias.map((d, i) => <div key={i}>{(sinHora[i] || []).map(e => <button key={e.id} type="button" className={`b ${tipoDe(e)}`} style={{ "--c": colorEv(e, subjects) }} onClick={() => onEvent(e)}>{e.title}</button>)}</div>)}
        </div>
      )}
      <div className="cuerpo" ref={cuerpo}>
        <div className="lienzo" style={{ height: (H1 - H0) * PX + 20 }}>
          {Array.from({ length: H1 - H0 + 1 }, (_, i) => <div key={i} className="linea" style={{ top: 10 + i * PX }}><span>{String(H0 + i).padStart(2, "0")}:00</span><i /></div>)}
          {conHora.map(({ e, i }) => {
            const ini = Math.max(H0 * 60, aMin(e.time)), fin = e.end ? aMin(e.end) : ini + 60;
            const top = 10 + (ini / 60 - H0) * PX + 2, alto = Math.max(((Math.min(fin, H1 * 60) - ini) / 60) * PX - 4, 26);
            return (
              <button key={e.id} type="button" className={`b ${tipoDe(e)}`} onClick={() => onEvent(e)}
                style={{ "--c": colorEv(e, subjects), top, height: alto, left: `calc(56px + (100% - 56px) * ${i} / 7 + 3px)`, width: "calc((100% - 56px) / 7 - 6px)" }}>
                <b>{e.title}</b><small>{e.time}{e.end ? " – " + e.end : ""}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ---------- lo de un día (abajo en el celu, a la derecha en la PC) ---------- */
const Agenda = React.forwardRef(({ iso, events, subjects, onEvent, onNew, pc }, ref) => {
  const hoy = todayISO();
  const delDia = sortDay(events.filter(e => e.date === iso));
  const fecha = new Date(iso + "T12:00");
  const largo = fecha.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const titulo = iso === hoy ? "Hoy" : fecha.toLocaleDateString("es-AR", { weekday: "long", day: "numeric" });
  return (
    <div className={`cl-agenda${pc ? " pc" : ""}`} ref={ref}>
      <div className="cab">
        {pc ? <div className="t"><small>{iso === hoy ? largo : `${delDia.length} ${delDia.length === 1 ? "evento" : "eventos"}`}</small><b>{titulo}</b></div>
          : <><b>{titulo}</b><span>{delDia.length ? `${delDia.length} ${delDia.length === 1 ? "evento" : "eventos"}` : ""}</span></>}
      </div>
      <div className="lista">
        {delDia.map((e, i) => {
          const sj = subjOf(e, subjects), t = tipoDe(e);
          return (
            <button key={e.id} type="button" className="ev" style={{ animationDelay: `${i * 0.04}s` }} onClick={() => onEvent(e)}>
              <span className="hora">{e.time || "—"}</span>
              <span className="barra" style={{ background: colorEv(e, subjects) }} />
              <span className="tx"><b>{e.title}</b><small>{sj ? sj.name : "Sin materia"}</small></span>
              <span className={`tipo ${t}`} style={{ "--c": colorEv(e, subjects) }}>{TIPO_L[t]}</span>
            </button>
          );
        })}
        {!delDia.length && <span className="libre">Día libre.</span>}
      </div>
      {pc && <button type="button" className="nuevo" onClick={() => onNew(iso)}><Icon name="plus" size={16} />Agregar algo este día</button>}
    </div>
  );
});

/* ---------- vista AÑO ---------- */
const MiniMonth = ({ year, month, events, onOpen, actual }) => {
  const hoy = todayISO();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const delMes = events.filter(e => evMonth(e) === month && evYear(e) === year);
  return (
    <button type="button" className={`mini${actual ? " on" : ""}`} onClick={() => onOpen(month)}>
      <b>{MONTHS_ES[month]}</b>
      <span className="g">
        {Array.from({ length: offset }).map((_, i) => <i key={"b" + i} />)}
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(d => {
          const iso = fechaIso(year, month, d), evs = delMes.filter(e => evDay(e) === d);
          const k = iso === hoy ? "hoy" : evs.some(e => e.kind === "parcial" || e.important) ? "par" : evs.some(e => e.kind === "entrega") ? "ent" : "";
          return <i key={d} className={k}>{d}</i>;
        })}
      </span>
    </button>
  );
};

const YearView = ({ year, events, onOpenMonth, mesActual }) => (
  <div className="cl-anio">
    {Array.from({ length: 12 }, (_, m) => <MiniMonth key={m} year={year} month={m} events={events} onOpen={onOpenMonth} actual={m === mesActual} />)}
  </div>
);

/* ---------- bloques "Estudiar · materia" derivados del planificador (Fase 5) ----------
   El planificador ahora ubica por HORA real (antes eran 3 franjas fijas
   Mañana/Tarde/Noche). p.franja es un número de hora (9, 14, 21…) desde
   ese cambio; los planes viejos con "m"/"t"/"n" siguen andando mapeados
   a una hora representativa, para no perder lo ya ubicado. */
const FRANJA_TIME_LEGACY = { m: "09:00", t: "15:00", n: "20:00" };
const hhmm = (h) => { const m = Math.round(h * 60); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const horaAtime = (franja) => typeof franja === "number" ? hhmm(franja) : (FRANJA_TIME_LEGACY[franja] || "");
function deriveStudyEvents(subjects) {
  const out = [];
  (subjects || []).forEach(s => {
    (s.studyPlan || []).forEach(p => {
      const tema = (s.lists?.temas || []).find(t => t.id === p.temaId);
      if (!tema) return;
      out.push({ id: `study-${p.id}`, title: `Estudiar · ${tema.t}`, date: p.date, time: horaAtime(p.franja), kind: "estudio", color: s.color, subjectId: s.id, studyPlanSubjectId: s.id });
    });
  });
  return out;
}

/* ---------- eventos que SE REPITEN (ej: "todos los miércoles") ----------
   Se guarda UNA sola serie (título/hora/tipo/color + días de semana + rango
   de fechas); acá se expande en ocurrencias sólo para MOSTRARLAS en el
   calendario — no son eventos independientes. Editar cualquier ocurrencia
   edita la serie entera (mismo patrón que "Estudiar · materia" arriba). */
function deriveRecurringEvents(list) {
  const out = [];
  (list || []).forEach(rec => {
    const wanted = new Set(rec.dows || []);
    if (!wanted.size || !rec.from || !rec.until) return;
    const d = new Date(rec.from + "T00:00:00"), end = new Date(rec.until + "T00:00:00");
    let guard = 0;
    while (d <= end && guard < 800) {
      if (wanted.has(d.getDay())) {
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        out.push({
          id: `rec-${rec.id}-${iso}`, title: rec.title, date: iso, day: d.getDate(),
          time: rec.time || "", kind: rec.kind || "evento", color: rec.color,
          subjectId: rec.subjectId, desc: rec.desc, important: rec.important,
          recurringId: rec.id,
        });
      }
      d.setDate(d.getDate() + 1); guard++;
    }
  });
  return out;
}

/* ---------- CLASES derivadas del horario de cada materia ----------
   Cada materia tiene su horario fijo (Facultad → editar materia →
   "Horario semanal": día + desde/hasta). Acá lo expandimos a eventos
   del calendario, así las clases aparecen solas sin que el usuario
   las cargue una por una. No son eventos guardados: se derivan del
   horario, igual que "Estudiar · tema". Si cambia el horario de la
   materia, cambian todas las clases. */
const CLASES_DIAS_ATRAS = 45;
const CLASES_DIAS_ADELANTE = 150;

function deriveClassEvents(subjects) {
  const out = [];
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const desde = new Date(hoy); desde.setDate(desde.getDate() - CLASES_DIAS_ATRAS);
  const hasta = new Date(hoy); hasta.setDate(hasta.getDate() + CLASES_DIAS_ADELANTE);

  (subjects || []).forEach(s => {
    if (isSubjectDone && isSubjectDone(s)) return; /* materia terminada: no más clases */
    const filas = (s.schedule || []).filter(r => r && r.day && DIA_A_DOW[r.day] !== undefined);
    if (!filas.length) return;
    const porDow = {};
    filas.forEach(r => { (porDow[DIA_A_DOW[r.day]] = porDow[DIA_A_DOW[r.day]] || []).push(r); });

    const d = new Date(desde);
    let guard = 0;
    while (d <= hasta && guard < 400) {
      const filasHoy = porDow[d.getDay()];
      if (filasHoy) {
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        filasHoy.forEach((r, k) => {
          out.push({
            id: `clase-${s.id}-${iso}-${k}`,
            title: s.name,
            date: iso,
            day: d.getDate(),
            time: r.from || "",
            timeTo: r.to || "",
            kind: "clase",
            color: s.color,
            subjectId: s.id,
            classSubjectId: s.id, /* marca: es una clase derivada del horario */
          });
        });
      }
      d.setDate(d.getDate() + 1); guard++;
    }
  });
  return out;
}

/* ---------- pantalla principal ---------- */
/* "Ver ›" de Anotar: deja el día guardado para que el Calendario abra ahí */
const IR_KEY = "sh_cal_ir";
const leerIr = () => { try { const v = sessionStorage.getItem(IR_KEY); return /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : null; } catch { return null; } };

const Calendario = ({ onOpenSubjectPlanner }) => {
  const [data, set] = useStore();
  const [modal, setModal] = React.useState(null);
  const [irA] = React.useState(leerIr);
  React.useEffect(() => { try { sessionStorage.removeItem(IR_KEY); } catch {} }, []);
  const [diaSel, setDiaSel] = React.useState(irA); /* día elegido en la vista Mes */
  const [filtro, setFiltro] = React.useState("todo");
  const [vista, setVista] = React.useState("mes");
  const [viewDate, setView] = React.useState(() => irA ? new Date(irA + "T12:00") : new Date());
  const icsRef = React.useRef();
  const [pc, setPc] = React.useState(() => window.innerWidth > 960);
  React.useEffect(() => { const f = () => setPc(window.innerWidth > 960); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);

  React.useEffect(() => {
    cleanupPastEvents(set);
    const iv = setInterval(() => cleanupPastEvents(set), 1000 * 60 * 60);
    return () => clearInterval(iv);
  }, [set]);

  const events = [...(data.events || []), ...deriveStudyEvents(data.subjects), ...deriveRecurringEvents(data.recurringEvents), ...deriveClassEvents(data.subjects)];
  const onEventClick = (ev) => {
    if (ev.studyPlanSubjectId) { onOpenSubjectPlanner && onOpenSubjectPlanner(ev.studyPlanSubjectId); return; }
    /* Clase derivada del horario: no es un evento guardado, así que no se
       edita acá — te lleva a la materia (donde está el horario y el diario). */
    if (ev.classSubjectId) { onOpenSubjectPlanner && onOpenSubjectPlanner(ev.classSubjectId); return; }
    if (ev.recurringId) {
      const series = (data.recurringEvents || []).find(r => r.id === ev.recurringId);
      if (series) { setModal({ series }); return; }
    }
    setModal({ event: ev });
  };
  const today = new Date();
  const filtrados = filtro === "todo" ? events : events.filter(e => tipoDe(e) === filtro);
  const nuevoEn = (iso) => setModal({ day: parseInt(iso.slice(8, 10)), month: parseInt(iso.slice(5, 7)) - 1, year: parseInt(iso.slice(0, 4)) });

  const prev = () => setView(d => vista === "año" ? new Date(d.getFullYear() - 1, 0, 1) : vista === "semana" ? addDays(d, -7) : new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const next = () => setView(d => vista === "año" ? new Date(d.getFullYear() + 1, 0, 1) : vista === "semana" ? addDays(d, 7) : new Date(d.getFullYear(), d.getMonth() + 1, 1));
  const irHoy = () => { setView(new Date()); setDiaSel(todayISO()); };

  const importICS = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const parsed = parseICS(ev.target.result);
      if (!parsed.length) { toast("No se encontraron eventos en el archivo"); return; }
      set(s => { s.events = [...(s.events || []), ...parsed]; });
      toast(`${parsed.length} evento${parsed.length !== 1 ? "s" : ""} importado${parsed.length !== 1 ? "s" : ""} ✓`);
    };
    reader.readAsText(file);
    e.target.value = "";
  };
  const doExport = () => {
    const blob = new Blob([exportToICS(events)], { type: "text/calendar" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "facudeck-eventos.ics"; a.click();
    toast("Calendario exportado ✓");
  };

  /* día elegido: el que tocaste si está a la vista; si no, hoy (si está a la vista) o el primero */
  const hoyIso = todayISO();
  const enVista = (iso) => vista === "semana" ? (iso >= isoOf(startOfWeek(viewDate)) && iso <= isoOf(addDays(startOfWeek(viewDate), 6))) : iso.slice(0, 7) === fechaIso(viewDate.getFullYear(), viewDate.getMonth(), 1).slice(0, 7);
  const sel = diaSel && enVista(diaSel) ? diaSel : enVista(hoyIso) ? hoyIso : vista === "semana" ? isoOf(startOfWeek(viewDate)) : fechaIso(viewDate.getFullYear(), viewDate.getMonth(), 1);
  const agendaRef = React.useRef(null);
  const elegir = (iso) => { setDiaSel(iso); if (!pc) setTimeout(() => verDiaEn(agendaRef.current), 40); };
  React.useEffect(() => { if (irA && !pc) setTimeout(() => verDiaEn(agendaRef.current), 350); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const MES = (m) => MONTHS_ES[m];
  const titulo = vista === "año" ? String(viewDate.getFullYear())
    : vista === "semana" ? `Semana del ${startOfWeek(viewDate).getDate()}`
    : MES(viewDate.getMonth());
  const parcialesMes = events.filter(e => e.kind === "parcial" && evMonth(e) === viewDate.getMonth() && evYear(e) === viewDate.getFullYear()).length;
  const resumen = vista === "año" ? "Tocá un mes para verlo"
    : `${vista === "semana" ? MES(startOfWeek(viewDate).getMonth()) + " " : ""}${viewDate.getFullYear()} · ${parcialesMes} ${parcialesMes === 1 ? "parcial" : "parciales"} este mes`;
  const nuevoHoy = () => nuevoEn(sel);

  const flechas = (
    <div className="cl-flechas">
      <button type="button" onClick={prev} aria-label="Anterior"><Icon name="chevL" size={18} /></button>
      <button type="button" onClick={next} aria-label="Siguiente"><Icon name="chevR" size={18} /></button>
    </div>
  );
  const vistas = (
    <div className="cl-vistas" role="tablist">
      {[["mes", "Mes"], ["semana", "Semana"], ["año", "Año"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={vista === k} className={vista === k ? "on" : ""} onClick={() => setVista(k)}>{l}</button>)}
    </div>
  );
  const filtros = vista !== "año" && (
    <div className="cl-filtros" role="group" aria-label="Filtrar">
      {FILTROS.map(([id, l]) => <button key={id} type="button" className={filtro === id ? "on" : ""} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{id !== "todo" && <i className={`m ${id}`} />}{l}</button>)}
    </div>
  );
  const ics = (
    <>
      <input ref={icsRef} type="file" accept=".ics,text/calendar" style={{ display: "none" }} onChange={importICS} />
      <button type="button" className="cl-ics" onClick={() => icsRef.current?.click()} title="Traer eventos de otro calendario (.ics)"><Icon name="upload" size={15} /></button>
      <button type="button" className="cl-ics" onClick={doExport} title="Llevar tus eventos a otro calendario (.ics)"><Icon name="download" size={15} /></button>
    </>
  );
  const modalEl = modal && <EventModal day={modal.day} month={modal.month} year={modal.year} event={modal.event} series={modal.series} onClose={() => setModal(null)} />;

  if (pc) return (
    <div className="cl pc">
      <div className="cl-main">
        <div className="cl-cab">
          <div className="t"><small>{resumen}</small><h1>{titulo}</h1></div>
          <div className="der">
            {vistas}
            <button type="button" className="cl-hoy" onClick={irHoy}>Hoy</button>
            {flechas}
            {ics}
          </div>
        </div>
        {filtros}
        {vista === "mes" && <MesGrilla pc viewDate={viewDate} events={filtrados} subjects={data.subjects} sel={sel} onSel={setDiaSel} />}
        {vista === "semana" && <SemanaHoras viewDate={viewDate} events={filtrados} subjects={data.subjects} sel={sel} onSel={setDiaSel} onEvent={onEventClick} />}
        {vista === "año" && <YearView year={viewDate.getFullYear()} events={events} mesActual={new Date().getFullYear() === viewDate.getFullYear() ? new Date().getMonth() : -1} onOpenMonth={(m) => { setView(new Date(viewDate.getFullYear(), m, 1)); setVista("mes"); }} />}
      </div>
      <aside className="cl-aside">
        <Agenda pc iso={sel} events={filtrados} subjects={data.subjects} onEvent={onEventClick} onNew={nuevoEn} />
      </aside>
      {modalEl}
    </div>
  );

  return (
    <div className="cl">
      <div className="cl-manchas" aria-hidden="true"><i /><i /></div>
      <div className="cl-arriba">
        {ics}
        <button type="button" className="cl-mas" onClick={nuevoHoy} aria-label="Agregar algo al calendario"><Icon name="plus" size={20} /></button>
      </div>
      <div className="cl-cab">
        <div className="t"><small>{resumen}</small><h1>{titulo}</h1></div>
        {vista !== "año" && flechas}
      </div>
      {vistas}
      {filtros}
      {vista === "mes" && <MesGrilla viewDate={viewDate} events={filtrados} subjects={data.subjects} sel={sel} onSel={elegir} />}
      {vista === "semana" && <SemanaTira viewDate={viewDate} events={filtrados} subjects={data.subjects} sel={sel} onSel={elegir} />}
      {vista === "año" && <YearView year={viewDate.getFullYear()} events={events} mesActual={new Date().getFullYear() === viewDate.getFullYear() ? new Date().getMonth() : -1} onOpenMonth={(m) => { setView(new Date(viewDate.getFullYear(), m, 1)); setVista("mes"); }} />}
      {vista !== "año" && <Agenda ref={agendaRef} iso={sel} events={filtrados} subjects={data.subjects} onEvent={onEventClick} onNew={nuevoEn} />}
      {modalEl}
    </div>
  );
};

/* Todo lo que el calendario muestra un día puntual: eventos guardados,
   bloques de estudio, repetidos y clases. Sin los eventos que son copia de
   una tarea (esa tarea ya se muestra como tarea). Lo usa "Planear mañana". */
function eventosDelDia(iso, data) {
  const deTareas = new Set(Object.values(data.taskCalendarMap || {}));
  return [
    ...(data.events || []).filter(e => !e.taskId && !deTareas.has(e.id)),
    ...deriveStudyEvents(data.subjects),
    ...deriveRecurringEvents(data.recurringEvents),
    ...deriveClassEvents(data.subjects),
  ].filter(e => e.date === iso);
}

export { Calendario, eventosDelDia };
