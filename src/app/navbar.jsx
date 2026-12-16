import React from 'react';
import { Icon } from './icons.jsx';
import { Hubby } from './ui.jsx';
import { useStore, isSubjectDone } from './store.jsx';
import { useInstallState, promptInstall } from './pwaInstall.js';
import { InstallSheet } from './installSheet.jsx';

/* ============================================================
   NAVEGACIÓN FacuDeck
   - Celu: barra flotante abajo (5 destinos) + botón de Hubby aparte.
     La pestaña activa se vuelve una píldora oscura con su nombre.
   - PC: barra lateral (destinos + tus materias + Hubby + perfil).
   Prototipo: diseno/StudyHub App.dc.html (barra) y StudyHub PC.dc.html (lateral).
   ============================================================ */

const TABS = [
  { id: "dashboard",  icon: "home",     label: "Inicio" },
  { id: "facultad",   icon: "book",     label: "Materias" },
  { id: "tareas",     icon: "check",    label: "Tareas" },
  { id: "notas",      icon: "target",   label: "Progreso" },
  { id: "calendario", icon: "calendar", label: "Calendario" },
];

/* secciones que no están en la barra pero "pertenecen" a una pestaña */
const PADRE = { correlatividades: "notas", finales: "notas", planner: "dashboard", manana: "dashboard" };
const activoDe = (section) => PADRE[section] || section;

export function BottomNav({ section, onNav }) {
  /* la píldora se mueve primero y la pantalla cambia un instante después:
     así el gesto no se traba aunque la sección nueva tarde en armarse */
  const [pend, setPend] = React.useState(null);
  const tt = React.useRef(0);
  React.useEffect(() => { setPend(null); }, [section]);
  React.useEffect(() => () => clearTimeout(tt.current), []);
  const act = pend || activoDe(section);
  const ir = (id) => {
    if (id === act) { if (id !== section) onNav(id); return; }
    setPend(id);
    clearTimeout(tt.current);
    tt.current = setTimeout(() => onNav(id), 34);
  };
  return (
    <div className="fd-bottom" role="navigation" aria-label="Secciones">
      <nav className="fd-bar">
        {TABS.map((t) => {
          const on = act === t.id;
          return (
            <button key={t.id} className={`fd-tab${on ? " on" : ""}`} onClick={() => ir(t.id)} aria-label={t.label} aria-current={on ? "page" : undefined}>
              <Icon name={t.icon} size={20} />
              <span aria-hidden={!on}>{t.label}</span>
            </button>
          );
        })}
      </nav>
      {section !== "chat" && (
        <button className="fd-hubby" onClick={() => onNav("chat")} aria-label="Hablar con Hubby" title="Hablar con Hubby">
          <Hubby pose="chat" size={34} />
        </button>
      )}
    </div>
  );
}

const LADO = [
  { id: "dashboard",  icon: "home",     label: "Inicio" },
  { id: "armar-hoy",  icon: "clock",    label: "Planificar", activo: "manana" },
  { id: "tareas",     icon: "check",    label: "Tareas" },
  { id: "facultad",   icon: "book",     label: "Materias" },
  { id: "calendario", icon: "calendar", label: "Calendario" },
  { id: "notas",      icon: "target",   label: "Progreso" },
  { id: "correlatividades", icon: "space", label: "Correlativas" },
  { id: "finales",    icon: "flag",     label: "Finales" },
];

export function SideNav({ section, openSubject, onNav, onOpenSubject }) {
  const [data] = useStore();
  const inst = useInstallState();
  const [installOpen, setInstallOpen] = React.useState(false);
  const p = data.profile || {};
  const materias = (data.subjects || []).filter((s) => !isSubjectDone(s));
  const pendientes = (data.tasks || []).filter((t) => !t.done).length;
  const install = async () => { if (inst.canPrompt && (await promptInstall()) !== "unavailable") return; setInstallOpen(true); };
  return (
    <aside className="fd-side" aria-label="Menú">
      <div className="fd-brand" onClick={() => onNav("dashboard")}>
        <img src="/assets/icon.png" alt="" width="26" height="26" />
        <span className="tb-word"><span className="w1">study</span><span className="w2">hub</span><span className="w3">.</span></span>
      </div>
      <nav className="fd-side-nav">
        {LADO.map((it) => {
          const on = !openSubject && (section === it.id || section === it.activo) || (it.id === "facultad" && !!openSubject);
          return (
            <button key={it.id} className={`fd-side-item${on ? " on" : ""}`} onClick={() => onNav(it.id)}>
              <Icon name={it.icon} size={17} />
              <span>{it.label}</span>
              {it.id === "tareas" && pendientes > 0 && <b className="fd-badge">{pendientes}</b>}
            </button>
          );
        })}
      </nav>
      {materias.length > 0 && (
        <>
          <div className="fd-side-label">Materias</div>
          <div className="fd-side-mats">
            {materias.map((s) => (
              <button key={s.id} className={`fd-side-mat${openSubject === s.id ? " on" : ""}`} onClick={() => onOpenSubject(s.id)} title={s.name}>
                <span className="dot" style={{ background: s.color || "var(--org)" }} />
                <span className="nm">{s.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div style={{ flex: 1 }} />
      <button className="fd-side-item" onClick={() => onNav("ocio")}><Icon name="film" size={17} /><span>Ocio</span></button>
      {!inst.standalone && <button className="fd-side-item" onClick={install}><Icon name="download" size={17} /><span>Descargar app</span></button>}
      <button className="fd-side-card" onClick={() => onNav("chat")}>
        <Hubby pose="chat" size={30} />
        <span className="tx"><b>Hubby</b><small>Abrir chat</small></span>
      </button>
      <button className={`fd-side-card${section === "config" ? " on" : ""}`} onClick={() => onNav("config")}>
        {p.photo ? <img src={p.photo} alt="" className="av" /> : <span className="av">{p.initial || (p.name ? p.name[0] : "?")}</span>}
        <span className="tx"><b>{p.name || "Tu perfil"}</b><small>{p.career || "Ajustes"}</small></span>
        <Icon name="chevR" size={15} />
      </button>
      {installOpen && <InstallSheet context="app" onClose={() => setInstallOpen(false)} />}
    </aside>
  );
}
