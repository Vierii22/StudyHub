import React from 'react';

import { Icon } from './icons.jsx';
import { SupabaseStorage, DOMAIN_MAP } from '../storage.js';

/* ============================================================
   STORE — persistencia Supabase + localStorage + realtime
   Todos los componentes escriben via Store.set(fn).
   La sincronización con la nube es transparente.
   ============================================================ */
const COLORS = ["#D9551F","#C68A2E","#7E8A4F","#5F7470","#9C4A2E","#A98A5C"];
/* paleta vieja (violeta/cian/rosa/etc.) — se reemplaza siempre por la cálida, ver migración abajo */
const OLD_COLORS = ["#8b6dff","#3ecf9a","#e8639b","#4ec5e8","#e8b04e","#f0764e","#6d8bff","#c264e8"];
const hashColor = (str) => COLORS[[...String(str || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const warmColor = (color, seed) => (!color || OLD_COLORS.includes(color)) ? hashColor(seed) : color;
const PRIO   = { alta: "#B8461A", media: "#C68A2E", baja: "#7E8A4F" };

/* ── esquema de evaluación / notas del cuatrimestre ──────── */
/* aprobaModo: "ambos" = cada parcial ≥ 4 por separado · "promedio" = el promedio de los parciales ≥ 4 (se puede compensar) */
const DEFAULT_EVAL = { parciales: 2, coloquio: false, final: true, aprobaModo: "ambos", promo: { on: true, mode: "promedio", threshold: 7 }, promedioOn: true };
const PASSING = 4; /* nota mínima para aprobar (escala 1-10) */

/* nota efectiva de un parcial: si tiene recuperatorio cargado (clave "pNr"), ese reemplaza al original */
function parcialGrade(g, i) {
  const r = g["p" + i + "r"], p = g["p" + i];
  const v = (r != null && r !== "") ? r : p;
  return (v != null && v !== "") ? Number(v) : null;
}

/* nota promedio de lo cargado (parciales con recuperatorio + coloquio + final configurados) */
function subjectPromedio(s) {
  const ev = s.eval || DEFAULT_EVAL, g = s.grades || {};
  const parc = Array.from({ length: ev.parciales || 0 }, (_, i) => parcialGrade(g, i + 1)).filter(v => v != null);
  const extra = [...(ev.coloquio ? [g.coloquio] : []), ...(ev.final ? [g.final] : [])].filter(v => v != null && v !== "").map(Number);
  const vals = [...parc, ...extra];
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

/* estado derivado de la materia: cursando | regular | recuperar | aprobada | promocionada */
function deriveEstado(s) {
  if (s.promoManual) return "promocionada";
  const ev = s.eval || DEFAULT_EVAL, g = s.grades || {};
  const promo = ev.promo || {};
  const n = ev.parciales || 0;
  const aprobaModo = ev.aprobaModo || "ambos";
  const parcialVals = Array.from({ length: n }, (_, i) => parcialGrade(g, i + 1)).filter(v => v != null);
  const allParciales = n > 0 && parcialVals.length === n;
  const avg = parcialVals.length ? parcialVals.reduce((a, b) => a + b, 0) / parcialVals.length : null;
  const anyFail = parcialVals.some(v => v < PASSING);
  /* ¿aprobó la cursada (regularizó)? según modo: los 2 sí o sí, o promediando */
  const cursadaOK = allParciales && (aprobaModo === "promedio" ? avg >= PASSING : parcialVals.every(v => v >= PASSING));

  /* Promocionar exige no tener ningún parcial desaprobado (vale la nota del
     recuperatorio si lo rindió). Antes, "promediando", un 10-10-1 daba
     promedio 7 y cargar ese 1 disparaba el festejo de "¡Promocionada!". */
  if (promo.on && promo.mode !== "manual" && cursadaOK && !anyFail) {
    const thr = promo.threshold ?? 7;
    const meets = promo.mode === "parciales" ? parcialVals.every(v => v >= thr) : avg >= thr;
    if (meets) return "promocionada";
  }

  const finalVal = ev.final ? g.final : (ev.coloquio ? g.coloquio : null);
  if (finalVal != null && finalVal !== "") return Number(finalVal) >= PASSING ? "aprobada" : "recuperar";

  if (allParciales) return cursadaOK ? "regular" : "recuperar";
  /* si falta rendir algún parcial: en modo "ambos" un desaprobado ya manda a recuperar;
     en modo "promedio" se espera a tener todos para juzgar por promedio */
  if (anyFail && aprobaModo === "ambos") return "recuperar";
  return "cursando";
}

/* materia "terminada": aprobada o promocionada (se apaga y sale de los selectores) */
function isSubjectDone(s) {
  const e = deriveEstado(s);
  return e === "aprobada" || e === "promocionada";
}

/* ── Mapa de correlatividades (Fase 10, BETA) ──────────────
   Estado base de cada materia del plan: aprobada | regularizada
   (falta final) | cursando | no_cursada. El estado que se ve en
   el mapa para las "no_cursada" se deriva: disponible o bloqueada
   con el motivo (qué correlativa falta y por qué).
   ────────────────────────────────────────────────────────── */
function planSubjectMeets(subj, req) {
  if (!subj) return false;
  if (req === "final") return subj.base === "aprobada";
  return subj.base === "aprobada" || subj.base === "regularizada"; /* "regular" */
}

function deriveCourseStatus(subject, allSubjects) {
  if (subject.base && subject.base !== "no_cursada") return { status: subject.base, reason: null };

  const byId = (id) => allSubjects.find(s => s.id === id);
  const cursar = subject.correlativas?.cursar || [];
  const missing = cursar
    .filter(c => !planSubjectMeets(byId(c.id), c.req))
    .map(c => {
      const other = byId(c.id);
      const name = other ? other.name : "(materia eliminada)";
      const reqLabel = c.req === "final" ? "con final aprobado" : "regularizada o aprobada";
      const tipoLabel = c.tipo === "debil" ? " (débil)" : "";
      return `${name} ${reqLabel}${tipoLabel}`;
    });

  /* las débiles no bloquean, sólo se avisan */
  const blockingMissing = cursar
    .filter(c => c.tipo !== "debil" && !planSubjectMeets(byId(c.id), c.req));

  if (blockingMissing.length === 0) return { status: "disponible", reason: missing.length ? `Podés cursarla, pero te falta (débil): ${missing.join(", ")}` : null };
  return { status: "bloqueada", reason: `Te falta: ${missing.join(", ")}` };
}

/* SEED vacío — sólo estructura, sin datos de demo */
const SEED = {
  profile: { name: "", initial: "", role: "uni", uni: "", career: "", year: "1", email: "", photo: null, hubby: false },
  subjects: [],
  tasks: [],
  events: [],
  recurringEvents: [], /* eventos que se repiten (ej: "todos los miércoles") — UNA serie, no N eventos sueltos */
  inbox: [],             /* bandeja "lo que se me ocurre": {id, t, created, done} — se vacía ordenándola, no borrándola */
  ocio: { pelis: [], series: [], juegos: [] },
  plan: { subjects: [] }, /* mapa de correlatividades — BETA (Fase 10) */
  taskCalendarMap: {},   /* { taskId: eventId } — sync bidireccional */
  settings: { tutorialDone: false },
};

/* Datos de funciones eliminadas (cocina, finanzas, diario, misiones, "mi
   espacio", pomodoro, widgets del inicio, racha, registro de energía). Ya no
   se usan ni se sincronizan: applyMigrations los borra de cada dispositivo. */
const DEAD_FIELDS = ["missions", "journal", "journalDraft", "morning", "kitchen", "shopping", "finance", "home",
  "space", "pomoLog", "dashWidgets", "dashSpans", "dashNote", "widgetConfig", "bgImages", "streak", "dashV", "spaceIconsV"];
const DEAD_SETTINGS = ["glow", "anim", "sounds", "accent", "uiScale"];

/* ── helpers ────────────────────────────────────────────── */
const uid = () => Math.random().toString(36).slice(2, 9);

/* fecha local "YYYY-MM-DD" (para contadores que se reinician a medianoche) */
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/* slider 1–100 → zoom 0.72–1.22 (40 ≈ 0.92) */

/* lee desde SupabaseStorage (con fallback a localStorage puro) */
function _rawGet(key) {
  try {
    return (SupabaseStorage || localStorage).getItem(key);
  } catch { return null; }
}

/* aplica migraciones estructurales al blob de datos */
function applyMigrations(data) {
  if (!data) data = JSON.parse(JSON.stringify(SEED));

  /* ── backfill campos críticos (nunca deben ser undefined) ── */
  if (!data.profile)  data.profile  = { ...SEED.profile };
  else                data.profile  = { ...SEED.profile, ...data.profile };
  if (!Array.isArray(data.subjects))  data.subjects  = [];
  if (!Array.isArray(data.tasks))     data.tasks     = [];
  if (!Array.isArray(data.events))    data.events    = [];
  if (!Array.isArray(data.recurringEvents)) data.recurringEvents = [];
  if (!Array.isArray(data.inbox))     data.inbox     = [];

  /* backfill de claves nuevas */
  if (!data.settings)    data.settings    = { ...SEED.settings };
  else                   data.settings    = { ...SEED.settings, ...data.settings };

  /* funciones eliminadas: sus datos se van de este dispositivo también */
  for (const k of DEAD_FIELDS) delete data[k];
  for (const k of DEAD_SETTINGS) delete data.settings[k];

  /* migración de Ocio: array plano viejo {title,type,status,score,note} → {pelis,series,juegos} */
  if (Array.isArray(data.ocio)) {
    const buckets = { pelis: [], series: [], juegos: [] };
    const STATUS_MAP = {
      pelis:  { pendiente: "quiero_ver", progreso: "viendo",  completado: "visto" },
      series: { pendiente: "quiero_ver", progreso: "viendo",  completado: "visto" },
      juegos: { pendiente: "a_jugar",    progreso: "jugando", completado: "terminado" },
    };
    data.ocio.forEach(o => {
      const bucket = o.type === "Juego" ? "juegos" : o.type === "Serie" ? "series" : "pelis";
      buckets[bucket].push({
        id: o.id || uid(), title: o.title || "", year: o.year || "", platform: o.platform || "",
        status: STATUS_MAP[bucket][o.status] || (bucket === "juegos" ? "a_jugar" : "quiero_ver"),
        rating: o.rating != null ? o.rating : Math.min(10, Math.round((o.score || 0) * 2)),
        progress: o.progress || 0, hours: o.hours || 0, cover: o.cover || null,
        notes: Array.isArray(o.notes) ? o.notes : (o.note ? [{ date: new Date().toISOString().slice(0, 10), tag: "General", text: o.note }] : []),
      });
    });
    data.ocio = buckets;
  }
  if (!data.ocio || typeof data.ocio !== "object") data.ocio = { pelis: [], series: [], juegos: [] };
  ["pelis", "series", "juegos"].forEach(k => {
    data.ocio[k] = Array.isArray(data.ocio[k]) ? data.ocio[k] : [];
    data.ocio[k].forEach(i => { i.rating = Math.max(0, Math.min(10, i.rating || 0)); });
  });

  /* backfill plan de correlatividades (Fase 10, BETA) */
  if (!data.plan || typeof data.plan !== "object") data.plan = { subjects: [] };
  if (!Array.isArray(data.plan.subjects)) data.plan.subjects = [];

  /* backfill materias: campos nuevos */
  if (Array.isArray(data.subjects)) {
    data.subjects = data.subjects.map(s => ({
      ...s,
      color: warmColor(s.color, s.id || s.name),
      photo: s.photo ?? null,
      profs: Array.isArray(s.profs) ? s.profs : (s.prof ? [s.prof] : []),
      files: Array.isArray(s.files) ? s.files : [],
      eval: s.eval || { ...DEFAULT_EVAL },
      grades: s.grades || {},
      promoManual: s.promoManual || false,
      schedule: Array.isArray(s.schedule) ? s.schedule : [],
      commission: s.commission ?? "",
      year: s.year ?? "",
      studyPlan: Array.isArray(s.studyPlan) ? s.studyPlan : [],
    }));

    /* migración: temario plano → UNIDADES (cada tema pertenece a una unidad).
       Los temas ya cargados caen en una "Unidad 1" automática; después el
       usuario los reorganiza a mano. Idempotente: corre en cada carga. */
    data.subjects.forEach(s => {
      if (!s.lists || typeof s.lists !== "object") return;
      const temas = Array.isArray(s.lists.temas) ? s.lists.temas : [];
      let unidades = Array.isArray(s.lists.unidades) ? s.lists.unidades : [];
      if (unidades.length === 0 && temas.length > 0) {
        unidades = [{ id: uid(), name: "Unidad 1", collapsed: false }];
      }
      if (unidades.length > 0) {
        const validIds = new Set(unidades.map(u => u.id));
        temas.forEach(t => { if (!t.unidadId || !validIds.has(t.unidadId)) t.unidadId = unidades[0].id; });
      }
      s.lists.unidades = unidades;
      s.lists.temas = temas;
    });
  }

  /* backfill eventos: kind (evento|clase|estudio|parcial|entrega), hora, materia vinculada */
  if (Array.isArray(data.events)) {
    data.events = data.events.map(e => ({
      kind: /parcial|final|examen/i.test(e.title || "") ? "parcial" : /entrega|\btp\b/i.test(e.title || "") ? "entrega" : "evento",
      time: "",
      subjectId: null,
      ...e,
      color: warmColor(e.color, e.id || e.title),
    }));
  }

  /* mapa tarea → evento del calendario (sync bidireccional) */
  if (!data.taskCalendarMap) data.taskCalendarMap = {};

  return data;
}

/* ── store singleton ────────────────────────────────────── */
function makeStore() {
  let raw;
  try { raw = _rawGet("sh_data"); } catch { raw = null; }
  let data = raw ? applyMigrations(JSON.parse(raw)) : applyMigrations(null);

  const subs = new Set();

  /* Snapshot de un dominio para detectar cambios */
  const _snap = (domainKey) => {
    const fields = DOMAIN_MAP[domainKey];
    if (!fields) return "";
    return JSON.stringify(fields.reduce((acc, f) => { acc[f] = data[f]; return acc; }, {}));
  };

  const persist = (changedDomains = null) => {
    try {
      /* localStorage: siempre el blob completo (lectura rápida al arrancar) */
      localStorage.setItem("sh_data", JSON.stringify(data));

      /* Supabase: solo los dominios que cambiaron */
      if (!SupabaseStorage) return;
      const toUpload = changedDomains || Object.keys(DOMAIN_MAP);
      for (const dk of toUpload) {
        const fields = DOMAIN_MAP[dk];
        if (!fields) continue;
        const domainData = fields.reduce((acc, f) => { acc[f] = data[f]; return acc; }, {});
        SupabaseStorage.setItem(dk, JSON.stringify(domainData));
      }
    } catch {
      toast("⚠️ Almacenamiento lleno — probá con archivos más chicos");
    }
  };

  const notify = () => subs.forEach(s => s());

  return {
    get: () => data,
    set: (fn) => {
      /* Snapshot antes de la mutación para detectar qué dominio cambió */
      const before = {};
      for (const dk of Object.keys(DOMAIN_MAP)) before[dk] = _snap(dk);

      fn(data);

      const changed = Object.keys(DOMAIN_MAP).filter(dk => _snap(dk) !== before[dk]);
      persist(changed.length ? changed : null);
      notify();
    },
    sub: (f)  => { subs.add(f); return () => subs.delete(f); },
    reset: () => {
      data = applyMigrations(null);
      persist(); notify();
    },
    /* reemplaza el blob completo desde la nube (legacy sh_data) */
    _replace: (incoming) => {
      const next = applyMigrations(typeof incoming === "string" ? JSON.parse(incoming) : incoming);
      const nextJson = JSON.stringify(next);
      if (nextJson === JSON.stringify(data)) return;
      data = next;
      notify();
    },
    /* merge parcial de un dominio (realtime de clave granular) */
    _mergeDomain: (domainKey, incoming) => {
      const fields = DOMAIN_MAP[domainKey];
      if (!fields) return;
      const parsed = typeof incoming === "string" ? JSON.parse(incoming) : incoming;
      let changed = false;
      for (const f of fields) {
        if (!(f in parsed)) continue;
        if (JSON.stringify(parsed[f]) !== JSON.stringify(data[f])) changed = true;
        data[f] = parsed[f];
      }
      if (!changed) return;
      /* actualizar localStorage sin subir a Supabase (ya vino de la nube) */
      try { localStorage.setItem("sh_data", JSON.stringify(data)); } catch {}
      notify();
    },
  };
}

const Store = makeStore();

function useStore() {
  const [, force] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => Store.sub(force), []);
  return [Store.get(), Store.set];
}

/* ── realtime & auth sync ───────────────────────────────── */
window.addEventListener("sh:storage-sync", (e) => {
  if (!e.detail || e.detail.value == null) return;
  const { key, value } = e.detail;
  if (key === "sh_data") {
    /* legacy: blob completo */
    Store._replace(value);
  } else if (DOMAIN_MAP[key]) {
    /* granular: solo el dominio que cambió */
    Store._mergeDomain(key, value);
  }
});

/* cuando el usuario se loguea y el sync inicial termina */
window.addEventListener("sh:user-synced", () => {
  const raw = _rawGet("sh_data");
  if (raw) {
    try { Store._replace(JSON.parse(raw)); } catch {}
  }
});

/* ── toasts ─────────────────────────────────────────────── */
let toastFn = () => {};
const toast = (msg) => toastFn(msg);

function ToastHost() {
  const [items, setItems] = React.useState([]);
  React.useEffect(() => {
    toastFn = (msg) => {
      const id = uid();
      setItems(x => [...x, { id, msg }]);
      setTimeout(() => setItems(x => x.filter(i => i.id !== id)), 2800);
    };
  }, []);
  return (
    <div className="toast-wrap">
      {items.map(i => (
        <div className="toast" key={i.id}>
          <span className="ok"><Icon name="check" size={17} /></span>{i.msg}
        </div>
      ))}
    </div>
  );
}

/* ── CHAT STORE — mensajes globales, sobreviven navegación ── */
const _chatSubs = new Set();
const _chatState = {
  msgs:    [],   /* [{role, content, me, displayTime}] */
  draft:   "",
  typing:  false,
};
const _chatSnap  = () => ({ ..._chatState, msgs: [..._chatState.msgs] });
const _chatNotify = () => _chatSubs.forEach(fn => fn(_chatSnap()));

const ChatStore = {
  get: _chatSnap,
  sub(fn) { _chatSubs.add(fn); fn(_chatSnap()); return () => _chatSubs.delete(fn); },
  addMsg(msg)      { _chatState.msgs = [..._chatState.msgs, msg]; _chatNotify(); },
  setMsgs(msgs)    { _chatState.msgs = msgs; _chatNotify(); },
  setDraft(v)      { _chatState.draft = v; _chatNotify(); },
  setTyping(v)     { _chatState.typing = v; _chatNotify(); },
  clear()          { _chatState.msgs = []; _chatState.draft = ""; _chatState.typing = false; _chatNotify(); },
};

function useChatStore() {
  const [s, set] = React.useState(() => ChatStore.get());
  React.useEffect(() => ChatStore.sub(set), []);
  return s;
}


/* Todas las tareas: globales + las de materia que aún no están en data.tasks */
const getAllTasks = (data) => {
  const global = data.tasks || [];
  const globalIds = new Set(global.map(t => t.id));
  const subjectTasks = [];
  for (const s of (data.subjects || [])) {
    const items = s.lists?.tareas || [];
    for (const item of items) {
      if (item.id && !globalIds.has(item.id) && item.t) {
        subjectTasks.push({
          ...item,
          subject: s.id,
          status: item.status || (item.done ? "lista" : "pendiente"),
        });
      }
    }
  }
  return [...global, ...subjectTasks];
};


/* ── horario semanal de una materia ──────────────────────────
   El editor de horarios guarda { day: "lun", from, to }. Este mapa
   pasa esa etiqueta al número de día de JS (0=domingo). Lo usan el
   calendario (para dibujar las clases) y el dashboard (para avisarte
   si tuviste clase y no anotaste qué se dio). */
const DIA_A_DOW = { lun: 1, mar: 2, "mié": 3, mie: 3, jue: 4, vie: 5, "sáb": 6, sab: 6, dom: 0 };

/* Fechas (ISO local) en que esa materia tuvo clase entre dos fechas. */
function subjectClassDates(subject, desde, hasta) {
  const filas = (subject?.schedule || []).filter(r => r && DIA_A_DOW[r.day] !== undefined);
  if (!filas.length) return [];
  const dows = new Set(filas.map(r => DIA_A_DOW[r.day]));
  const out = [];
  const d = new Date(desde), end = new Date(hasta);
  let guard = 0;
  while (d <= end && guard < 400) {
    if (dows.has(d.getDay())) {
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    }
    d.setDate(d.getDate() + 1); guard++;
  }
  return out;
}

export {
  Store, useStore, uid, toast, ToastHost,
  COLORS, PRIO,
  getAllTasks, todayLocal,
  DEFAULT_EVAL, PASSING, subjectPromedio, deriveEstado, deriveCourseStatus, isSubjectDone,
  DIA_A_DOW, subjectClassDates,
  ChatStore, useChatStore,
};