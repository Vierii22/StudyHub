import React from 'react';

import { Icon } from './icons.jsx';
import { Store, useStore, toast, ACCENTS } from './store.jsx';
import { Btn, MonoLabel, PageHead, Field, Toggle } from './ui.jsx';
import { useInstallState, promptInstall } from './pwaInstall.js';
import { InstallSheet } from './installSheet.jsx';
import { usePushNotifications } from './pushNotifications.js';
import { supabase } from '../supabase.js';
import { BorrarCuenta } from './borrarCuenta.jsx';
import { SupabaseStorage } from '../storage.js';

/* ============================================================
   CONFIGURACIÓN — sección de página completa
   Con auth Supabase real: notificaciones, password, borrar datos
   ============================================================ */

const CONFIG_TABS = [
  ["perfil",    "Perfil",     "user"  ],
  ["cuenta",    "Cuenta",     "gear"  ],
  ["acerca",    "Acerca de",  "info"  ],
];

const ConfigRow = ({ label, sub, children }) => (
  <div className="row between" style={{ padding: "15px 0", borderBottom: "1px solid var(--line)", gap: 20 }}>
    <div><div style={{ fontSize: 14, fontWeight: 500 }}>{label}</div>{sub && <div className="small" style={{ marginTop: 3, fontSize: 12 }}>{sub}</div>}</div>
    <div style={{ flex: "0 0 auto" }}>{children}</div>
  </div>
);

/* ── PWA INSTALL BUTTON ── mismo mecanismo que el menú (☰) y la landing ── */
const InstallPWA = () => {
  const inst = useInstallState();
  const [installOpen, setInstallOpen] = React.useState(false);

  const install = async () => {
    if (inst.canPrompt) {
      const r = await promptInstall();
      if (r === "accepted") { toast("¡App instalada! Buscala en tu pantalla de inicio."); return; }
      if (r === "dismissed") return;
    }
    setInstallOpen(true);
  };

  if (inst.standalone) return (
    <div className="card card-2" style={{ marginTop: 16, textAlign: "center", padding: "18px 22px" }}>
      <div style={{ color: "var(--green)", marginBottom: 6 }}><Icon name="check" size={22} /></div>
      <div style={{ fontWeight: 600, fontSize: 14 }}>StudyHub instalada</div>
      <div className="small" style={{ marginTop: 4 }}>Podés abrirla desde el escritorio o el dock de tu dispositivo.</div>
    </div>
  );

  return (
    <div className="card card-2" style={{ marginTop: 16, padding: "16px 20px" }}>
      <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: "var(--field)", color: "var(--org)", display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name="home" size={20} /></span>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Instalar como app</div>
            <div className="small" style={{ marginTop: 3 }}>Sin browser, con ícono propio, como app nativa.</div>
          </div>
        </div>
        <Btn variant="primary" icon="download" onClick={install}>Instalar</Btn>
      </div>
      {installOpen && <InstallSheet context="app" onClose={() => setInstallOpen(false)} />}
    </div>
  );
};

/* ── NOTIFICACIONES PUSH — avisos aunque la app esté cerrada ── */
const NotificationsCard = () => {
  const { status, enable, disable } = usePushNotifications();
  if (status === "unsupported" || status === "checking") return null;

  if (status === "denied") return (
    <div className="card card-2" style={{ marginTop: 12, padding: "16px 20px" }}>
      <div className="row" style={{ gap: 12 }}>
        <span style={{ width: 40, height: 40, borderRadius: 11, background: "var(--field)", color: "var(--org)", display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name="bell" size={19} /></span>
        <div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>Notificaciones bloqueadas</div>
          <div className="small" style={{ marginTop: 3 }}>Las bloqueaste antes — activalas desde los permisos del navegador para este sitio.</div>
        </div>
      </div>
    </div>
  );

  if (status === "subscribed") return (
    <div className="card card-2" style={{ marginTop: 12, padding: "16px 20px" }}>
      <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: "var(--green-bg)", color: "#2f5e10", display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name="check" size={19} /></span>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Notificaciones activadas</div>
            <div className="small" style={{ marginTop: 3 }}>Te avisamos lo de mañana, aunque no tengas la app abierta.</div>
          </div>
        </div>
        <span className="link" style={{ color: "var(--tx-3)" }} onClick={disable}>Desactivar</span>
      </div>
    </div>
  );

  return (
    <div className="card card-2" style={{ marginTop: 12, padding: "16px 20px" }}>
      <div className="row between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: "var(--field)", color: "var(--org)", display: "grid", placeItems: "center", flex: "0 0 auto" }}><Icon name="bell" size={19} /></span>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Activar notificaciones</div>
            <div className="small" style={{ marginTop: 3 }}>Un aviso con lo de mañana, sin abrir la app.</div>
          </div>
        </div>
        <Btn variant="primary" icon="bell" onClick={enable}>Activar</Btn>
      </div>
    </div>
  );
};

const ROLES_CONFIG = [
  { id: "uni",  label: "Universidad",  emoji: "🎓" },
  { id: "work", label: "Trabajo",      emoji: "💼" },
];

const ConfigSection = ({ onLogout, initialTab, onNav }) => {
  const [data, set] = useStore();
  const [tab, setTab] = React.useState(initialTab || "perfil");

  /* ── Cuenta ── */
  const [userEmail, setUserEmail] = React.useState(data.profile?.email || "");
  const [newPwd,    setNewPwd]    = React.useState("");
  const [confPwd,   setConfPwd]   = React.useState("");
  const [pwdLoading, setPwdLoad]  = React.useState(false);

  const p  = data.profile;
  const upProfile  = (k, v) => set(s => s.profile[k] = v);

  /* cargar email real de Supabase */
  React.useEffect(() => {
    const sb = supabase;
    if (!sb) return;
    sb.auth.getUser().then(({ data: u }) => {
      if (u?.user?.email) setUserEmail(u.user.email);
    });
  }, []);

  /* cambiar contraseña */
  const changePwd = async () => {
    if (!newPwd) return toast("Ingresá la nueva contraseña");
    if (newPwd !== confPwd) return toast("Las contraseñas no coinciden");
    if (newPwd.length < 6)  return toast("Mínimo 6 caracteres");
    setPwdLoad(true);
    const { error } = await supabase.auth.updateUser({ password: newPwd });
    setPwdLoad(false);
    if (error) { toast("Error: " + error.message); } else { setNewPwd(""); setConfPwd(""); toast("Contraseña actualizada ✓"); }
  };

  /* borrar todos los datos */
  const deleteAllData = async () => {
    if (!window.confirm("¿Borrar TODOS tus datos? Esta acción no se puede deshacer.")) return;
    Store.reset();
    if (SupabaseStorage) SupabaseStorage.removeItem("sh_data");
    toast("Datos borrados");
  };

  /* foto de perfil */
  const handlePhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) { toast("Imagen muy grande (máx 500 KB)"); return; }
    const reader = new FileReader();
    reader.onload = ev => { set(s => { s.profile.photo = ev.target.result; }); toast("Foto actualizada ✓"); };
    reader.readAsDataURL(file);
  };

  return (
    <div className="page">
      <PageHead title="Configuración" meta="Todo se guarda en la nube automáticamente" />
      <div className="grid" style={{ gridTemplateColumns: "210px 1fr", alignItems: "start" }}>
        {/* sub-nav */}
        <div className="cfg-nav">
          {CONFIG_TABS.map(([id, label, icon]) => (
            <div key={id} onClick={() => setTab(id)} className="row cfg-tab" style={{ gap: 11, padding: "10px 13px", borderRadius: "var(--r)", cursor: "pointer", fontSize: 13.5, fontWeight: 600, color: tab === id ? "var(--org-deep)" : "var(--tx-2)", background: tab === id ? "var(--field)" : "transparent", border: "1px solid " + (tab === id ? "var(--org)" : "transparent"), whiteSpace: "nowrap" }}>
              <Icon name={icon} size={16} />{label}
            </div>
          ))}
          <div className="cfg-sep"></div>
          {onNav && (
            <div className="row cfg-tab" style={{ gap: 11, padding: "10px 13px", borderRadius: "var(--r)", cursor: "pointer", fontSize: 13.5, fontWeight: 600, color: "var(--tx-2)", whiteSpace: "nowrap" }} onClick={() => onNav("ayuda")}>
              <Icon name="info" size={16} />Ayuda
            </div>
          )}
          <div className="row cfg-tab" style={{ gap: 11, padding: "10px 13px", borderRadius: "var(--r)", cursor: "pointer", fontSize: 13.5, fontWeight: 600, color: "var(--org-deep)", whiteSpace: "nowrap" }} onClick={onLogout}>
            <Icon name="logout" size={16} />Cerrar sesión
          </div>
        </div>

        {/* contenido */}
        <div className="card" style={{ minHeight: 420 }}>

          {/* ── PERFIL ── */}
          {tab === "perfil" && <div className="fade-in" style={{ display: "grid", gap: 14 }}>
            {/* foto + nombre */}
            <div className="row" style={{ gap: 16, marginBottom: 4 }}>
              {p.photo
                ? <img src={p.photo} style={{ width: 58, height: 58, borderRadius: 16, objectFit: "cover" }} />
                : <div className="avatar" style={{ width: 58, height: 58, borderRadius: 16, fontSize: 24 }}>{p.initial || "?"}</div>}
              <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
                <Icon name="camera" size={15} /> Cambiar foto
                <input type="file" accept="image/*" style={{ display: "none" }} onChange={handlePhoto} />
              </label>
            </div>
            <div className="grid" style={{ gridTemplateColumns: "2fr 1fr", gap: 14 }}>
              <Field label="Nombre"><input className="input" value={p.name || ""} onChange={e => { upProfile("name", e.target.value); upProfile("initial", e.target.value[0]?.toUpperCase() || p.initial); }} /></Field>
              <Field label="Inicial avatar"><input className="input" value={p.initial || ""} maxLength={1} onChange={e => upProfile("initial", e.target.value.toUpperCase())} /></Field>
            </div>

            {/* color de acento de toda la app (diseño FacuDeck) */}
            <Field label="Color de la app">
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {ACCENTS.map(([id, nombre, hex]) => {
                  const on = (data.settings?.color || ACCENTS[0][0]) === id;
                  return (
                    <button key={id} type="button" title={nombre} aria-label={nombre} aria-pressed={on}
                      onClick={() => set(s => { s.settings.color = id; })}
                      style={{ width: 34, height: 34, borderRadius: 17, border: "none", background: hex, cursor: "pointer", boxShadow: on ? `0 0 0 3px var(--card), 0 0 0 5px ${hex}` : "none", transition: "box-shadow var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out)" }} />
                  );
                })}
              </div>
            </Field>

            {/* selector de rol — igual que en el onboarding */}
            <Field label="¿A qué te dedicás?">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
                {ROLES_CONFIG.map(r => (
                  <div
                    key={r.id}
                    onClick={() => upProfile("role", r.id)}
                    style={{
                      padding: "12px 10px",
                      borderRadius: 12,
                      border: `1.5px solid ${p.role === r.id ? "var(--org)" : "var(--line-2)"}`,
                      background: p.role === r.id ? "var(--field)" : "var(--field)",
                      cursor: "pointer",
                      textAlign: "center",
                      transition: "all .15s",
                    }}
                  >
                    <div style={{ fontSize: 22, marginBottom: 5 }}>{r.emoji}</div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: p.role === r.id ? "var(--org-deep)" : "var(--tx-2)" }}>{r.label}</div>
                  </div>
                ))}
              </div>
            </Field>

            {/* campos según rol */}
            {p.role === "work" ? (
              <Field label="¿En qué trabajás?">
                <textarea className="input" rows={3} value={p.career || ""} onChange={e => upProfile("career", e.target.value)} placeholder="Describí tu trabajo…" style={{ resize: "vertical" }} />
              </Field>
            ) : (
              <>
                <Field label="Facultad / Universidad">
                  <input className="input" value={p.uni || ""} onChange={e => upProfile("uni", e.target.value)} />
                </Field>
                <Field label="Carrera">
                  <input className="input" value={p.career || ""} onChange={e => upProfile("career", e.target.value)} />
                </Field>
              </>
            )}
          </div>}

          {/* ── CUENTA ── */}
          {tab === "cuenta" && <div className="fade-in">
            <ConfigRow label="Email">
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--tx-2)" }}>{userEmail || "—"}</span>
            </ConfigRow>

            <div style={{ padding: "16px 0", borderBottom: "1px solid var(--line)" }}>
              <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 12 }}>Cambiar contraseña</div>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input className="input" type="password" placeholder="Nueva contraseña" value={newPwd}  onChange={e => setNewPwd(e.target.value)}  />
                <input className="input" type="password" placeholder="Repetir"          value={confPwd} onChange={e => setConfPwd(e.target.value)} />
              </div>
              <Btn variant="secondary" style={{ marginTop: 12 }} onClick={changePwd} disabled={pwdLoading}>
                {pwdLoading ? "Actualizando…" : "Actualizar contraseña"}
              </Btn>
            </div>

            <div style={{ marginTop: 20, display: "flex", gap: 18, flexWrap: "wrap" }}>
              <span className="link" style={{ color: "var(--tx-3)", fontSize: 13 }} onClick={() => { set(s => { s.settings = {}; }); toast("Preferencias restablecidas"); }}>
                Restablecer preferencias
              </span>
              <span className="link" style={{ color: "var(--org-deep)", fontSize: 13 }} onClick={deleteAllData}>
                🗑 Borrar todos mis datos
              </span>
            </div>

            <BorrarCuenta />
          </div>}

          {/* ── ACERCA DE ── */}
          {tab === "acerca" && <div className="fade-in">
            <div className="row" style={{ gap: 14, alignItems: "center" }}>
              <img src="/assets/icon.png" alt="" className="tb-logo" style={{ width: 40, height: 40, borderRadius: 11 }} />
              <div>
                <div style={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 20 }}><span style={{ color: "var(--tx-2)", fontWeight: 500 }}>study</span>hub<span style={{ color: "var(--org)" }}>.</span></div>
                <div className="small" style={{ marginTop: 4, maxWidth: 420, textWrap: "pretty" }}>
                  Tu facultad, calendario, notas y progreso — todo en un solo lugar, con tu asistente.
                </div>
              </div>
            </div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(2,1fr)", marginTop: 18 }}>
              <div className="card card-2" style={{ textAlign: "center" }}><MonoLabel>Versión</MonoLabel><div className="h2" style={{ marginTop: 8 }}>2.0</div></div>
              <div className="card card-2" style={{ textAlign: "center" }}><MonoLabel>Materias</MonoLabel><div className="h2" style={{ marginTop: 8 }}>{data.subjects.length}</div></div>
            </div>

            {/* Instalar como app */}
            <InstallPWA />

            {/* Notificaciones push — reemplazo del bot de Telegram para los avisos */}
            <NotificationsCard />

            <button className="btn-soft" style={{ width: "100%", justifyContent: "center", marginTop: 12 }} onClick={() => window.dispatchEvent(new CustomEvent("sh:open-tutorial"))}>
              <Icon name="idea" size={15} /> Ver el tutorial de nuevo
            </button>

            <div className="small" style={{ marginTop: 18, textAlign: "center", color: "var(--tx-3)" }}>
              Tus datos se sincronizan en la nube.
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
};

export { ConfigSection, ConfigRow };