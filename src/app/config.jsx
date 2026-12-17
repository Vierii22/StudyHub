import React from 'react';
import '../ajustes.css';
import { Icon } from './icons.jsx';
import { Store, useStore, toast, ACCENTS } from './store.jsx';
import { useInstallState, promptInstall } from './pwaInstall.js';
import { InstallSheet } from './installSheet.jsx';
import { usePushNotifications } from './pushNotifications.js';
import { supabase } from '../supabase.js';
import { BorrarCuenta } from './borrarCuenta.jsx';
import { SupabaseStorage } from '../storage.js';

/* ============================================================
   PERFIL Y AJUSTES — port de diseno/Pantalla Mas Hub.dc.html
   (celu) y PC Ajustes. Una sola lista por secciones, con las
   mismas funciones que la Configuración vieja: perfil, carrera,
   cuenta y contraseña, color, avisos, instalar, tutorial, salir
   y borrar. Lo del diseño que la app todavía no tiene (FacuDeck
   Pro, tono del asistente, exportar datos) no está.
   ============================================================ */

const Chev = ({ abierto }) => (
  <svg className={"aj-chev" + (abierto ? " abierto" : "")} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
);
const Candado = () => (
  <svg className="aj-candado" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

/* fila de lista: título, subtítulo y lo que va a la derecha; si tiene children, se despliega */
const Fila = ({ titulo, sub, ini, der, onClick, abierto, flecha = !!onClick, children }) => {
  const cuerpo = (
    <>
      {ini}
      <span className="aj-fila-txt"><b>{titulo}</b>{sub && <span>{sub}</span>}</span>
      {der}
      {flecha && <Chev abierto={abierto} />}
    </>
  );
  return (
    <div className="aj-fila-wrap">
      {onClick
        ? <button type="button" className="aj-fila" onClick={onClick} aria-expanded={children ? !!abierto : undefined}>{cuerpo}</button>
        : <div className="aj-fila">{cuerpo}</div>}
      {children && abierto && <div className="aj-desplegado">{children}</div>}
    </div>
  );
};

const Interruptor = ({ on, onChange, label }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={"aj-switch" + (on ? " on" : "")} onClick={() => onChange(!on)}><i /></button>
);

const Avatar = ({ p, grande }) => (
  <span className={"aj-avatar" + (grande ? " grande" : "")}>{p.photo ? <img src={p.photo} alt="" /> : <span>{p.initial || "?"}</span>}</span>
);

const ConfigSection = ({ onLogout, onNav }) => {
  const [data, set] = useStore();
  const p = data.profile || {};
  const [abierta, setAbierta] = React.useState(null);
  const toggle = (k) => setAbierta(a => a === k ? null : k);

  const [userEmail, setUserEmail] = React.useState(p.email || "");
  const [newPwd, setNewPwd] = React.useState("");
  const [confPwd, setConfPwd] = React.useState("");
  const [pwdLoading, setPwdLoad] = React.useState(false);

  const inst = useInstallState();
  const [installOpen, setInstallOpen] = React.useState(false);
  const push = usePushNotifications();

  React.useEffect(() => {
    supabase?.auth.getUser().then(({ data: u }) => { if (u?.user?.email) setUserEmail(u.user.email); });
  }, []);

  const up = (k, v) => set(s => { s.profile[k] = v; });

  const changePwd = async () => {
    if (newPwd.length < 8) return toast("La contraseña necesita al menos 8 caracteres");
    if (newPwd !== confPwd) return toast("Las contraseñas no coinciden");
    setPwdLoad(true);
    const { error } = await supabase.auth.updateUser({ password: newPwd });
    setPwdLoad(false);
    if (error) toast("No se pudo cambiar: " + error.message);
    else { setNewPwd(""); setConfPwd(""); setAbierta(null); toast("Contraseña actualizada"); }
  };

  const deleteAllData = async () => {
    if (!window.confirm("¿Borrar TODOS tus datos? Tus materias, tareas y notas se van y no se pueden recuperar.")) return;
    Store.reset();
    if (SupabaseStorage) SupabaseStorage.removeItem("sh_data");
    toast("Datos borrados");
  };

  const handlePhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) { toast("La foto es muy pesada (máx. 500 KB)"); return; }
    const reader = new FileReader();
    reader.onload = ev => { set(s => { s.profile.photo = ev.target.result; }); toast("Foto actualizada"); };
    reader.readAsDataURL(file);
  };

  const instalar = async () => {
    if (inst.canPrompt) {
      const r = await promptInstall();
      if (r === "accepted") { toast("¡Listo! Buscala en tu pantalla de inicio"); return; }
      if (r === "dismissed") return;
    }
    setInstallOpen(true);
  };

  const anio = p.year ? `${p.year}.º año` : "";
  const subPerfil = [p.career, anio].filter(Boolean).join(" · ") || "Tocá para completar tu perfil";
  const colorId = data.settings?.color || ACCENTS[0][0];
  const colorNom = (ACCENTS.find(a => a[0] === colorId) || ACCENTS[0])[1];
  const nMat = (data.subjects || []).length;

  const pushSub = push.status === "subscribed" ? "Te avisamos lo de mañana, aunque no abras la app"
    : push.status === "denied" ? "Las bloqueaste: activalas en los permisos del navegador para este sitio"
    : "Un aviso con lo de mañana, sin abrir la app";

  return (
    <div className="page aj">
      <button type="button" className="aj-volver" onClick={() => onNav?.("dashboard")}><Icon name="chevL" size={14} />Inicio</button>
      <h1 className="aj-titulo">Perfil y ajustes</h1>

      {/* perfil */}
      <div className="aj-grupo">
        <Fila titulo={p.name || "Tu nombre"} sub={subPerfil} ini={<Avatar p={p} />} abierto={abierta === "perfil"} onClick={() => toggle("perfil")}>
          <div className="aj-form">
            <div className="aj-foto-fila">
              <Avatar p={p} grande />
              <label className="aj-boton">
                <Icon name="camera" size={15} />Cambiar foto
                <input type="file" accept="image/*" onChange={handlePhoto} />
              </label>
            </div>
            <label className="aj-campo">Nombre
              <input className="aj-input" value={p.name || ""} onChange={e => { const v = e.target.value; up("name", v); up("initial", v.trim()[0]?.toUpperCase() || p.initial); }} />
            </label>
          </div>
        </Fila>
      </div>

      {/* carrera */}
      <span className="aj-rotulo">TU CARRERA</span>
      <div className="aj-grupo">
        <Fila titulo="Mi facultad y carrera" sub={[p.career, p.uni].filter(Boolean).join(" · ") || "Sin completar"} abierto={abierta === "carrera"} onClick={() => toggle("carrera")}>
          <div className="aj-form">
            <label className="aj-campo">Carrera<input className="aj-input" value={p.career || ""} onChange={e => up("career", e.target.value)} /></label>
            <label className="aj-campo">Universidad o instituto<input className="aj-input" value={p.uni || ""} onChange={e => up("uni", e.target.value)} /></label>
            <span className="aj-campo">Año que cursás</span>
            <div className="aj-pills">
              {[["1", "1.º"], ["2", "2.º"], ["3", "3.º"], ["4", "4.º"], ["5", "5.º+"]].map(([v, l]) => (
                <button key={v} type="button" className={"aj-pill" + (String(p.year) === v ? " on" : "")} onClick={() => up("year", v)}>{l}</button>
              ))}
            </div>
          </div>
        </Fila>
        <Fila titulo="Materias" sub={nMat ? `${nMat} ${nMat === 1 ? "cargada" : "cargadas"}` : "Todavía no cargaste ninguna"} onClick={() => onNav?.("facultad")} />
        <Fila titulo="Correlativas" sub="Qué podés cursar y qué te traba" onClick={() => onNav?.("correlatividades")} />
        <Fila titulo="Finales y condición" sub="Regulares, promocionadas y finales" onClick={() => onNav?.("finales")} />
        <Fila titulo="Ayuda" sub="Preguntas frecuentes y soporte" onClick={() => onNav?.("ayuda")} />
        <Fila titulo="Ocio" sub="Pelis, series y juegos para cuando descansás" onClick={() => onNav?.("ocio")} />
      </div>

      {/* cuenta */}
      <span className="aj-rotulo">CUENTA</span>
      <div className="aj-grupo">
        <Fila titulo="Mail de la cuenta" sub={userEmail || "—"} der={<Candado />} />
        <Fila titulo="Cambiar contraseña" abierto={abierta === "pwd"} onClick={() => toggle("pwd")}>
          <div className="aj-form">
            <input className="aj-input" type="password" autoComplete="new-password" placeholder="Nueva contraseña (mín. 8)" value={newPwd} onChange={e => setNewPwd(e.target.value)} />
            <input className="aj-input" type="password" autoComplete="new-password" placeholder="Repetila" value={confPwd} onChange={e => setConfPwd(e.target.value)} />
            <button type="button" className="aj-cta" onClick={changePwd} disabled={pwdLoading}>{pwdLoading ? "Guardando…" : "Guardar contraseña"}</button>
          </div>
        </Fila>
      </div>

      {/* apariencia */}
      <span className="aj-rotulo">APARIENCIA</span>
      <div className="aj-grupo aj-caja">
        <div className="aj-caja-cab"><b>Color de la app</b><span>{colorNom}</span></div>
        <div className="aj-colores">
          {ACCENTS.map(([id, nombre, hex]) => {
            const on = colorId === id;
            return <button key={id} type="button" title={nombre} aria-label={nombre} aria-pressed={on} className={"aj-color" + (on ? " on" : "")}
              style={{ background: hex, "--c": hex }} onClick={() => set(s => { s.settings.color = id; })} />;
          })}
        </div>
        <p className="aj-nota">Cada materia tiene su propio color. Lo cambiás desde adentro de la materia.</p>
      </div>

      {/* avisos */}
      {push.status !== "unsupported" && push.status !== "checking" && (
        <>
          <span className="aj-rotulo">NOTIFICACIONES</span>
          <div className="aj-grupo">
            <Fila titulo="Avisos en este dispositivo" sub={pushSub}
              der={push.status === "denied" ? null : <Interruptor label="Avisos" on={push.status === "subscribed"} onChange={v => v ? push.enable() : push.disable()} />} />
          </div>
        </>
      )}

      {/* acciones */}
      <div className="aj-acciones">
        {!inst.standalone && <button type="button" className="aj-accion" onClick={instalar}><Icon name="download" size={16} />Descargar FacuDeck</button>}
        <button type="button" className="aj-accion" onClick={() => window.dispatchEvent(new CustomEvent("sh:open-tutorial"))}>Ver cómo funciona la app</button>
        <button type="button" className="aj-accion" onClick={() => onNav?.("ayuda")}>Ayuda</button>
        <button type="button" className="aj-salir" onClick={onLogout}>Cerrar sesión</button>
      </div>

      <div className="aj-peligro">
        <BorrarCuenta />
        <button type="button" className="link-peligro" onClick={deleteAllData}>Borrar todos mis datos (sin borrar la cuenta)</button>
      </div>

      <div className="aj-pie"><img src="/assets/logo.png" alt="" width="20" height="20" />FacuDeck · versión 2.0</div>

      {installOpen && <InstallSheet context="app" onClose={() => setInstallOpen(false)} />}
    </div>
  );
};

export { ConfigSection };
