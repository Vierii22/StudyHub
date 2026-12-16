import React from 'react';

import { Icon } from './icons.jsx';
import { useStore, isSubjectDone, subjectClassDates, todayLocal, toast } from './store.jsx';
import { Inicio } from './inicio.jsx';
import { Hubby } from './ui.jsx';
import { usePushNotifications } from './pushNotifications.js';
import { InboxCard } from './inbox.jsx';
import { useInstallState, promptInstall } from './pwaInstall.js';
import { InstallSheet } from './installSheet.jsx';

/* recordatorio para activar las notificaciones push (hasta que las activás o lo cerrás) —
   reemplaza al viejo aviso de "conectá el bot de Telegram", dado de baja */
/* Instalá la app — para quien usa StudyHub desde el navegador del celu.
   Va ANTES que el aviso de notificaciones (en su lugar, no los dos juntos):
   en iPhone las notificaciones directamente no existen sin instalarla. */
const InstallReminder = ({ fallback = null }) => {
  const inst = useInstallState();
  const [gone, setGone] = React.useState(() => { try { return localStorage.getItem("sh_install_reminder") === "off"; } catch { return false; } });
  const [sheet, setSheet] = React.useState(false);
  const movil = inst.device.os === "ios" || inst.device.os === "android";
  const aplica = movil && !inst.standalone && !gone;

  const abrir = async () => {
    if (inst.canPrompt) {
      const r = await promptInstall();
      if (r === "accepted") { toast("¡Listo! Ya está en tu pantalla de inicio"); return; }
      if (r === "dismissed") return;
    }
    setSheet(true);
  };
  /* guardado por dispositivo (localStorage): instalar es de ESTE celu, no de la cuenta */
  const dismiss = (e) => { e.stopPropagation(); try { localStorage.setItem("sh_install_reminder", "off"); } catch {} setGone(true); };

  return (
    <>
      {aplica ? (
        <div className="bot-reminder" onClick={abrir}>
          <Hubby pose="saluda" size={42} className="bot-reminder-hubby" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="bot-reminder-title">Instalá StudyHub en tu celu</div>
            <div className="bot-reminder-sub">{inst.device.os === "ios" ? "Queda como app y te pueden llegar los avisos." : "Un toque y queda en tu pantalla de inicio."}</div>
          </div>
          <span className="bot-reminder-cta">Instalar</span>
          <span className="bot-reminder-x" onClick={dismiss} title="Ahora no"><Icon name="x" size={15} /></span>
        </div>
      ) : fallback}
      {sheet && <InstallSheet context="app" onClose={() => setSheet(false)} />}
    </>
  );
};

const NotifyReminder = () => {
  const { status, enable } = usePushNotifications();
  const [gone, setGone] = React.useState(() => { try { return localStorage.getItem("sh_notif_reminder") === "off"; } catch { return false; } });
  if (status !== "unsubscribed" || gone) return null;
  const dismiss = (e) => { e.stopPropagation(); try { localStorage.setItem("sh_notif_reminder", "off"); } catch {} setGone(true); };
  return (
    <div className="bot-reminder" onClick={enable}>
      <Hubby pose="saluda" size={42} className="bot-reminder-hubby" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="bot-reminder-title">Activá las notificaciones</div>
        <div className="bot-reminder-sub">Un aviso con lo de mañana, aunque no tengas la app abierta.</div>
      </div>
      <span className="bot-reminder-cta">Activar</span>
      <span className="bot-reminder-x" onClick={dismiss} title="Ahora no"><Icon name="x" size={15} /></span>
    </div>
  );
};

/* Te avisa si tuviste clase y no anotaste qué se dio.
   Cruza el horario semanal de cada materia con el diario de clases:
   si hubo clase en los últimos días y no hay entrada de ese día,
   te lo recuerda. Así no dependés de acordarte vos. */
const DIAS_PARA_AVISAR = 7;

const ClaseSinAnotar = ({ onOpenSubject }) => {
  const [data] = useStore();
  const [gone, setGone] = React.useState(null); /* clave de la clase descartada en esta sesión */

  const pendiente = React.useMemo(() => {
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const desde = new Date(hoy); desde.setDate(desde.getDate() - DIAS_PARA_AVISAR);
    const hoyISO = todayLocal();
    let ultima = null;
    for (const s of (data.subjects || [])) {
      if (isSubjectDone(s)) continue;
      const anotadas = new Set(((s.lists?.clases) || []).map(c => c.date));
      for (const iso of subjectClassDates(s, desde, hoy)) {
        if (iso === hoyISO) continue;              /* la de hoy todavía puede estar en curso */
        if (anotadas.has(iso)) continue;           /* ya la anotaste */
        if (!ultima || iso > ultima.iso) ultima = { iso, subject: s };
      }
    }
    return ultima;
  }, [data.subjects]);

  if (!pendiente) return null;
  const clave = pendiente.subject.id + pendiente.iso;
  if (gone === clave) return null;

  const d = new Date(pendiente.iso + "T12:00:00");
  const cuando = d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
  const dismiss = (e) => { e.stopPropagation(); setGone(clave); };

  return (
    <div className="bot-reminder" onClick={() => onOpenSubject && onOpenSubject(pendiente.subject.id)}>
      <Hubby pose="idea" size={42} className="bot-reminder-hubby" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="bot-reminder-title">¿Qué viste en {pendiente.subject.name}?</div>
        <div className="bot-reminder-sub">Tuviste clase el {cuando} y no anotaste nada todavía.</div>
      </div>
      <span className="bot-reminder-cta">Anotar</span>
      <span className="bot-reminder-x" onClick={dismiss} title="Ahora no"><Icon name="x" size={15} /></span>
    </div>
  );
};

/* ============================================================
   DASHBOARD: el Inicio (inicio.jsx) con los avisos de siempre:
   instalar la app / activar notificaciones, clase sin anotar y bandeja.
   ============================================================ */
const esCompacto = () => typeof window !== "undefined" && window.innerWidth <= 960;

const Dashboard = ({ onNav, onOpenSubject, onMenu }) => {
  const [data, set] = useStore();
  const [compacto, setCompacto] = React.useState(esCompacto);
  React.useEffect(() => {
    const f = () => setCompacto(esCompacto());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const celu = typeof window !== "undefined" && window.innerWidth <= 768;

  return (
    <div className="page page-cozy">
      <Inicio
        data={data} set={set} onNav={onNav} onOpenSubject={onOpenSubject}
        onMenu={celu ? onMenu : null}
        compacto={compacto}
        /* "Se me ocurre" salió del Inicio (decisión 15/12: abajo de "Tu día" va solo el anotador).
           Solo se muestra si alguien ya tiene cosas ahí, para que las pueda ordenar. */
        bandeja={(data.inbox || []).length > 0 ? <InboxCard /> : null}
        avisos={<>
          {celu ? <InstallReminder fallback={<NotifyReminder />} /> : <NotifyReminder />}
          <ClaseSinAnotar onOpenSubject={onOpenSubject} />
        </>}
      />
    </div>
  );
};

export { Dashboard };
