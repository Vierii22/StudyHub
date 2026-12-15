import React from 'react';

import { Icon } from './icons.jsx';
import { Store, useStore, uid, toast, COLORS, DEFAULT_EVAL, deriveEstado, subjectPromedio, isSubjectDone } from './store.jsx';
import { Btn, Chip, MonoLabel, PageHead, Empty, Modal, Field } from './ui.jsx';
import { supabase } from '../supabase.js';
import { FILES_BUCKET, FILE_MAX_MB, uploadToStorage, signedUrlFor } from './storageFiles.js';

/* ============================================================
   FACULTAD — grid de materias + vista interna (pizarrón / widgets)
   ============================================================ */
const SWATCH_COLORS = COLORS;

/* ---------- helpers de archivos ---------- */
const fmtBytes = (b) => b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(0) + " KB" : (b / 1048576).toFixed(1) + " MB";
const fileIcon = (type = "", name = "") => {
  const n = (type + " " + name).toLowerCase();
  if (n.includes("image") || /\.(png|jpe?g|gif|webp|svg)$/.test(n)) return "image";
  if (n.includes("pdf")) return "fileText";
  if (/\.(ppt|pptx|key)/.test(n)) return "layers";
  if (/\.(doc|docx|txt|md)/.test(n)) return "fileText";
  return "file";
};
const downloadFile = async (f) => {
  /* Archivo en Storage: pedimos un link firmado al momento (vence en 1h).
     Los archivos viejos tienen guardada una URL pública — si todavía no
     migraron, la usamos como respaldo. */
  if (f.path) {
    try {
      window.open(await signedUrlFor(f.path), "_blank", "noopener");
      return;
    } catch {
      if (f.url) { window.open(f.url, "_blank", "noopener"); return; }
      toast("No se pudo abrir el archivo.");
      return;
    }
  }
  if (f.url) { window.open(f.url, "_blank", "noopener"); return; }
  const a = document.createElement("a");
  a.href = f.data; a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
};

/* ---------- gestor de archivos de la materia ---------- */
const SubjectFiles = ({ files = [], onChange, accent = "#D9551F" }) => {
  const [over, setOver] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const add = async (fileList) => {
    const arr = Array.from(fileList || []);
    if (!arr.length) return;
    setBusy(true);
    const nuevos = [];
    for (const file of arr) {
      if (file.size > FILE_MAX_MB * 1048576) { toast(`"${file.name}" supera ${FILE_MAX_MB} MB`); continue; }
      const date = new Date().toLocaleDateString("es", { day: "numeric", month: "short" });
      try {
        const { path, url } = await uploadToStorage(file);
        nuevos.push({ id: uid(), name: file.name, type: file.type, size: file.size, path, url, date });
      } catch (e) {
        /* sin Storage disponible: guardamos en base64 solo si es chico */
        if (file.size <= 4 * 1048576) {
          try {
            const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
            nuevos.push({ id: uid(), name: file.name, type: file.type, size: file.size, data: dataUrl, date });
          } catch { toast(`No se pudo guardar "${file.name}"`); }
        } else {
          toast(`No se pudo subir "${file.name}" — falta el bucket "materiales" en Supabase`);
        }
      }
    }
    if (nuevos.length) onChange([...nuevos, ...(files || [])]);
    setBusy(false);
  };
  return (
    <div>
      <label
        onDragOver={e => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        style={{ display: "flex", alignItems: "center", gap: 13, padding: "16px 18px", borderRadius: "var(--r-lg)", border: "1.5px dashed " + (over ? accent : "var(--line-2)"), background: over ? accent + "12" : "var(--field)", cursor: busy ? "wait" : "pointer", opacity: busy ? 0.7 : 1, transition: "all .15s ease" }}>
        <span style={{ width: 40, height: 40, borderRadius: 11, background: accent + "22", color: accent, display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name={busy ? "clock" : "upload"} size={19} /></span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{busy ? "Subiendo…" : "Subir material"}</div>
          <div className="small" style={{ fontSize: 11.5 }}>Arrastrá o hacé click — PDF, videos, presentaciones… hasta {FILE_MAX_MB} MB</div>
        </div>
        <input type="file" multiple disabled={busy} style={{ display: "none" }} onChange={e => { add(e.target.files); e.target.value = ""; }} />
      </label>
      {files.length > 0 && (
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
          {files.map((f, i) => (
            <div key={f.id} className="file-row row" style={{ gap: 12, padding: "10px 13px", borderRadius: 12, background: "var(--card)", border: "1px solid var(--line)", boxShadow: "0 1.5px 0 var(--step)", animationDelay: `${i * 45}ms` }}>
              <span style={{ width: 36, height: 36, borderRadius: 10, background: accent + "1e", color: accent, display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name={fileIcon(f.type, f.name)} size={17} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</div>
                <div className="mono" style={{ fontSize: 10, marginTop: 2, color: "var(--tx-3)" }}>{fmtBytes(f.size)}{f.date ? " · " + f.date : ""}</div>
              </div>
              <div className="icon-btn" style={{ width: 32, height: 32 }} title="Descargar" onClick={() => downloadFile(f)}><Icon name="download" size={15} /></div>
              <div className="icon-btn" style={{ width: 32, height: 32 }} title="Eliminar" onClick={() => { if (f.path) supabase.storage.from(FILES_BUCKET).remove([f.path]).catch(() => {}); onChange(files.filter(x => x.id !== f.id)); }}><Icon name="trash" size={15} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ---------- pieza reutilizable: caja cálida (nunca oscura) ---------- */
const warmField = (active) => ({
  width: "100%", background: "var(--field)", color: "var(--tx-2)",
  border: "1.5px solid " + (active ? "var(--org)" : "var(--line)"),
  borderRadius: 10, padding: "10px 13px", fontFamily: "var(--font-body)", fontSize: 13.5,
});

const SectionHead = ({ icon, label }) => (
  <div className="row" style={{ gap: 9, marginBottom: 12 }}>
    <span style={{ width: 26, height: 26, borderRadius: 8, background: "var(--org)", color: "#fff", display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name={icon} size={14} /></span>
    <span style={{ fontWeight: 700, fontSize: 13.5, color: "var(--ink)" }}>{label}</span>
  </div>
);

/* ---------- horarios por día (distintos horarios por día) ---------- */
const DIAS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const ScheduleEditor = ({ rows = [], onChange }) => {
  const upd = (i, patch) => onChange(rows.map((r, j) => j === i ? { ...r, ...patch } : r));
  const add = () => onChange([...rows, { day: "lun", from: "18:00", to: "20:00" }]);
  const remove = (i) => onChange(rows.filter((_, j) => j !== i));
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {rows.map((r, i) => (
        <div key={i} className="row" style={{ gap: 8 }}>
          <select value={r.day} onChange={e => upd(i, { day: e.target.value })} style={{ ...warmField(false), flex: "0 0 90px" }}>
            {DIAS.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
          <input type="time" value={r.from} onChange={e => upd(i, { from: e.target.value })} style={warmField(false)} />
          <span style={{ color: "var(--tx-3)", flex: "0 0 auto" }}>—</span>
          <input type="time" value={r.to} onChange={e => upd(i, { to: e.target.value })} style={warmField(false)} />
          <span className="icon-btn" style={{ width: 32, height: 32, flex: "0 0 auto" }} onClick={() => remove(i)}><Icon name="trash" size={14} /></span>
        </div>
      ))}
      <button type="button" className="btn-soft" style={{ justifyContent: "center" }} onClick={add}><Icon name="plus" size={14} />Agregar horario</button>
    </div>
  );
};

/* ---------- temario inicial (con tirador para ordenar) ---------- */
const TemarioEditor = ({ items = [], onChange }) => {
  const [draft, setDraft] = React.useState("");
  const add = () => { const t = draft.trim(); if (!t) return; onChange([...items, { id: uid(), t, resumido: false, estudiado: false, repasos: 0 }]); setDraft(""); };
  const remove = (i) => onChange(items.filter((_, j) => j !== i));
  const move = (i, dir) => { const j = i + dir; if (j < 0 || j >= items.length) return; const arr = [...items]; [arr[i], arr[j]] = [arr[j], arr[i]]; onChange(arr); };
  return (
    <div>
      {items.length > 0 && (
        <div style={{ display: "grid", gap: 6, marginBottom: 10 }}>
          {items.map((it, i) => (
            <div key={it.id} className="row" style={{ gap: 8, alignItems: "center", background: "var(--field)", borderRadius: 9, padding: "8px 10px" }}>
              <span style={{ color: "var(--tx-3)", flex: "0 0 auto", display: "flex" }}><Icon name="dots" size={14} /></span>
              <span style={{ flex: 1, fontSize: 13.5, color: "var(--tx-2)" }}>{it.t}</span>
              <span onClick={() => move(i, -1)} style={{ cursor: "pointer", color: "var(--tx-3)", display: "flex" }}><Icon name="chevL" size={13} style={{ transform: "rotate(90deg)" }} /></span>
              <span onClick={() => move(i, 1)} style={{ cursor: "pointer", color: "var(--tx-3)", display: "flex" }}><Icon name="chevL" size={13} style={{ transform: "rotate(-90deg)" }} /></span>
              <span onClick={() => remove(i)} style={{ cursor: "pointer", color: "var(--tx-3)", display: "flex" }}><Icon name="x" size={14} /></span>
            </div>
          ))}
        </div>
      )}
      <form className="row" style={{ gap: 8 }} onSubmit={e => { e.preventDefault(); add(); }}>
        <input style={warmField(false)} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Agregar tema y enter…" />
        <span className="icon-btn" style={{ width: 38, height: 38, flex: "0 0 auto" }} onClick={add}><Icon name="plus" size={16} /></span>
      </form>
    </div>
  );
};

/* ---------- Modal nueva/editar materia (DESIGN.md punto 7) ---------- */
const SubjectModal = ({ subject, preset, onClose }) => {
  const [, set] = useStore();
  const [f, setF] = React.useState(subject
    ? { files: [], schedule: [], ...subject }
    : { name: "", year: "", commission: "", link: "", color: COLORS[0], files: [], schedule: [], lists: {}, ...(preset || {}) });
  const up = (k, v) => setF(x => ({ ...x, [k]: v }));
  const upList = (k, v) => setF(x => ({ ...x, lists: { ...(x.lists || {}), [k]: v } }));
  const save = () => {
    if (!f.name.trim()) return toast("Poné un nombre");
    set(s => {
      if (subject) Object.assign(s.subjects.find(x => x.id === subject.id), f);
      else s.subjects.push({ id: uid(), ...f, pct: 0, board: null, boardMode: false, showDots: true, lists: f.lists || {}, eval: { ...DEFAULT_EVAL }, grades: {}, promoManual: false });
    });
    toast(subject ? "Materia actualizada" : "Materia creada");
    onClose();
  };
  return (
    <Modal title={subject ? "Editar materia" : "Nueva materia"} icon="book" onClose={onClose} wide
      footer={<><span className="link" style={{ color: "var(--tx-3)" }} onClick={onClose}>Cancelar</span>
        <button className="btnC-crear" onClick={save}><span className="btnC-chip"><Icon name="plus" size={13} /></span>{subject ? "Guardar cambios" : "Crear materia"}</button></>}>
      <div style={{ display: "grid", gap: 22, maxHeight: "64vh", overflowY: "auto", paddingRight: 4 }}>

        <div>
          <SectionHead icon="book" label="Datos" />
          <div style={{ display: "grid", gap: 12 }}>
            <label>
              <div className="mono" style={{ marginBottom: 6, fontSize: 10 }}>NOMBRE *</div>
              <input style={warmField(true)} value={f.name} onChange={e => up("name", e.target.value)} placeholder="Ej: Álgebra" autoFocus />
            </label>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <label>
                <div className="mono" style={{ marginBottom: 6, fontSize: 10 }}>AÑO</div>
                <input style={warmField(false)} value={f.year} onChange={e => up("year", e.target.value)} placeholder="1°, 2°…" />
              </label>
              <label>
                <div className="mono" style={{ marginBottom: 6, fontSize: 10 }}>PRÓXIMO EVENTO</div>
                <input style={warmField(false)} value={f.next || ""} onChange={e => up("next", e.target.value)} placeholder="Parcial · lun 18hs" />
              </label>
            </div>
            <div>
              <div className="mono" style={{ marginBottom: 8, fontSize: 10 }}>COLOR DE LA MATERIA</div>
              <div className="swatches">{COLORS.map(c => <div key={c} className={`swatch${f.color === c ? " sel" : ""}`} style={{ background: c }} onClick={() => up("color", c)} />)}</div>
            </div>
          </div>
        </div>

        <div>
          <SectionHead icon="clock" label="Horarios" />
          <ScheduleEditor rows={f.schedule} onChange={v => up("schedule", v)} />
        </div>

        <div>
          <SectionHead icon="layers" label="Comisión y aula virtual" />
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <label>
              <div className="mono" style={{ marginBottom: 6, fontSize: 10 }}>COMISIÓN</div>
              <input style={warmField(false)} value={f.commission} onChange={e => up("commission", e.target.value)} placeholder="Ej: Comisión 4" />
            </label>
            <label>
              <div className="mono" style={{ marginBottom: 6, fontSize: 10 }}>AULA VIRTUAL</div>
              <input style={warmField(false)} value={f.link} onChange={e => up("link", e.target.value)} placeholder="https://classroom.google.com/…" />
            </label>
          </div>
        </div>

        <div>
          <SectionHead icon="list" label="Temario" />
          <TemarioEditor items={f.lists?.temas || []} onChange={v => upList("temas", v)} />
        </div>

        <div>
          <div className="row between" style={{ marginBottom: 9 }}><div className="mono" style={{ fontSize: 10 }}>ARCHIVOS</div>{f.files.length > 0 && <span className="mono mono-accent" style={{ fontSize: 10 }}>{f.files.length} archivo{f.files.length !== 1 ? "s" : ""}</span>}</div>
          <SubjectFiles files={f.files} onChange={v => up("files", v)} accent={f.color} />
        </div>
      </div>
    </Modal>
  );
};

/* ---------- Card de materia (grid, editorial) ---------- */
const DIAS_ABR = { lun: "Lun", mar: "Mar", mie: "Mié", mié: "Mié", jue: "Jue", vie: "Vie", sab: "Sáb", sáb: "Sáb", dom: "Dom" };
const diasDe = (s) => {
  const ds = [...new Set((s.schedule || []).map(r => DIAS_ABR[String(r?.day || "").toLowerCase()]).filter(Boolean))];
  return ds.length > 1 ? ds.slice(0, -1).join(", ") + " y " + ds[ds.length - 1] : ds[0] || "";
};

const SubjectGridCard = ({ s, idx, onOpen, onEdit, onDelete }) => {
  const num = String(idx + 1).padStart(2, "0");
  const estado = deriveEstado(s);
  const terminada = estado === "aprobada" || estado === "promocionada";
  const promedio = terminada ? subjectPromedio(s) : null;
  const ts = s.lists?.temas || [];
  const pct = terminada ? 100 : ts.length ? Math.round(ts.filter(t => t.estudiado).length / ts.length * 100) : 0;
  const dias = diasDe(s);
  const estadoTxt = terminada ? (estado === "promocionada" ? "Promocionada" : "Aprobada") : "Cursando";
  return (
    <div className={`subj-ed${terminada ? " subj-ed-done" : ""}`} onClick={onOpen} role="button" tabIndex={0}
      onKeyDown={e => { if (e.key === "Enter") onOpen(); }}>
      <div className="row between" style={{ marginBottom: 12, gap: 10 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "var(--tx-2)", whiteSpace: "nowrap", minWidth: 0 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: s.color, flex: "0 0 auto" }}></span>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{estadoTxt}{terminada && promedio != null ? ` · ${promedio}` : dias ? ` · ${dias}` : ""}</span>
        </span>
        <span style={{ width: 36, height: 36, borderRadius: 18, background: "var(--ink)", color: "var(--on-ink, #fff)", display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name="arrowR" size={15} /></span>
      </div>
      <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-.03em", color: "var(--ink)", lineHeight: 1.08, marginBottom: 12 }}>{s.name}</div>
      {(ts.length > 0 || terminada) && (
      <div className="row" style={{ gap: 10 }}>
        <div style={{ flex: 1, height: 5, borderRadius: 3, background: "var(--line)", overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: "var(--acc)", borderRadius: 3 }} /></div>
        <span style={{ fontSize: 13, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
      </div>
      )}
      <div style={{ fontSize: 13, color: "var(--tx-2)", fontWeight: 600, minHeight: 18, marginTop: 10 }}>
        {s.next || "Sin eventos próximos"}
      </div>
      <div className="row" style={{ gap: 4, borderTop: "1px solid var(--line)", paddingTop: 10, marginTop: 12 }}>
        <div className="icon-btn" style={{ width: 32, height: 32 }} title="Editar" onClick={e => { e.stopPropagation(); onEdit(); }}><Icon name="edit" size={14} /></div>
        <div className="icon-btn" style={{ width: 32, height: 32 }} title="Eliminar" onClick={e => { e.stopPropagation(); onDelete(); }}><Icon name="trash" size={14} /></div>
      </div>
    </div>
  );
};

const Facultad = ({ onOpenSubject, onNav }) => {
  const [data, set] = useStore();
  const [modal, setModal] = React.useState(null); // 'new' | subject
  const subjects = data.subjects || [];
  const activas     = subjects.filter(s => !isSubjectDone(s));
  const terminadas  = subjects.filter(s =>  isSubjectDone(s));
  const gridCols = { gridTemplateColumns: "repeat(auto-fill, minmax(300px,1fr))", gap: 16 };
  const delSubject = (s) => { set(st => st.subjects = st.subjects.filter(x => x.id !== s.id)); toast("Materia eliminada"); };

  return (
    <div className="page page-cozy">
      <PageHead title="Mis materias" meta={`${activas.length} en curso${terminadas.length ? ` · ${terminadas.length} terminada${terminadas.length !== 1 ? "s" : ""}` : ""}`}>
        <button className="btn-soft" onClick={() => onNav && onNav("correlatividades")}><Icon name="space" size={14} /> Correlativas: qué puedo cursar</button>
      </PageHead>
      <div className="grid" style={gridCols}>
        {activas.map((s, i) => (
          <SubjectGridCard key={s.id} s={s} idx={i}
            onOpen={() => onOpenSubject(s.id)}
            onEdit={() => setModal(s)}
            onDelete={() => delSubject(s)} />
        ))}
        <div className="subj-new" onClick={() => setModal("new")}>
          <span style={{ width: 44, height: 44, borderRadius: 12, background: "var(--card)", border: "1px solid var(--line)", display: "grid", placeItems: "center", color: "var(--org)", boxShadow: "0 2px 0 var(--step)" }}><Icon name="plus" size={20} /></span>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Nueva materia</span>
        </div>
      </div>

      {terminadas.length > 0 && (
        <div className="subj-done-sec">
          <div className="subj-done-head">
            <span className="mono" style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".1em", color: "var(--tx-3)" }}>TERMINADAS</span>
            <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
            <span className="mono" style={{ fontSize: 11, color: "var(--tx-3)" }}>{terminadas.length}</span>
          </div>
          <div className="grid" style={gridCols}>
            {terminadas.map((s, i) => (
              <SubjectGridCard key={s.id} s={s} idx={i}
                onOpen={() => onOpenSubject(s.id)}
                onEdit={() => setModal(s)}
                onDelete={() => delSubject(s)} />
            ))}
          </div>
        </div>
      )}

      {modal && <SubjectModal subject={modal === "new" ? null : modal} onClose={() => setModal(null)} />}
    </div>
  );
};

export { Facultad, SubjectModal, SubjectFiles, downloadFile, fmtBytes, fileIcon };