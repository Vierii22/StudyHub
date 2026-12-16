import React from 'react';

import ReactDOM from 'react-dom/client';
import { Icon } from './icons.jsx';
import { Store, useStore, toast, ToastHost, ACCENTS } from './store.jsx';
import { Header, HubbyChatFab, MobileMenu } from './ui.jsx';
import { Bienvenida } from './bienvenida.jsx';
import { Acceso } from './acceso.jsx';
import { Dashboard } from './dashboard2.jsx';
import { FeedbackWidget } from './feedback.jsx';
import { BottomNav, SideNav } from './navbar.jsx';
import { Palette } from './palette.jsx';
import { Tutorial } from './tutorial.jsx';
import { supabase } from '../supabase.js';
import { InstallSheet } from './installSheet.jsx';
import { isInstallRoute, isStandalone } from './pwaInstall.js';

/* ============================================================
   APP ROOT — auth Supabase + router + tema + zoom + acento
   ============================================================ */
const { useState, useEffect, useRef } = React;

/* Cada sección se baja recién cuando se entra (antes todo venía en un solo paquete de 716 KB). */
const lazyNamed = (loader, name) => React.lazy(() => loader().then(m => ({ default: m[name] })));
const Facultad         = lazyNamed(() => import('./facultad.jsx'), 'Facultad');
const SubjectView      = lazyNamed(() => import('./facultad2.jsx'), 'SubjectView');
const Tareas           = lazyNamed(() => import('./tareas.jsx'), 'Tareas');
const Calendario       = lazyNamed(() => import('./calendario.jsx'), 'Calendario');
const WeekPlanner      = lazyNamed(() => import('./weekplanner.jsx'), 'WeekPlanner');
const PlanDia          = lazyNamed(() => import('./planDia.jsx'), 'PlanDia');
const ChatIA           = lazyNamed(() => import('./chat.jsx'), 'ChatIA');
const Ocio             = lazyNamed(() => import('./ocio.jsx'), 'Ocio');
const Notas            = lazyNamed(() => import('./notas.jsx'), 'Notas');
const Correlatividades = lazyNamed(() => import('./correlatividades.jsx'), 'Correlatividades');
const ConfigSection    = lazyNamed(() => import('./config.jsx'), 'ConfigSection');
const Finales          = lazyNamed(() => import('./finales.jsx'), 'Finales');
const Ayuda            = lazyNamed(() => import('./ayuda.jsx'), 'Ayuda');

/* ¿ya hay perfil guardado en este dispositivo? */
const hasLocalProfile = () => {
  try { return !!JSON.parse(localStorage.getItem("sh_data"))?.profile?.name; } catch { return false; }
};

/* pantalla de carga mientras se verifica la sesión */
function LoadingScreen() {
  /* mismo look que la entrada (acceso.css): la F de FacuDeck sobre el cielo de color */
  return (
    <div className="ac-root ac-cargando" role="status" aria-label="Cargando FacuDeck">
      <div className="ac-cielo" aria-hidden="true"><i className="ac-b1" /><i className="ac-b2" /><i className="ac-b3" /></div>
      <div className="ac-cargando-centro">
        <span className="ac-marca grande"><img src="/assets/logo.png" alt="" width="52" height="52" /><span className="ac-wordmark">Facu<span>Deck</span></span></span>
        <span className="ac-cargando-barra"><i /></span>
      </div>
    </div>
  );
}

/* Error Boundary — atrapa crashes de React y muestra pantalla de recuperación
   en vez de pantalla negra */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("[FacuDeck] Error capturado por boundary:", error, info);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ height: "100%", display: "grid", placeItems: "center", background: "var(--bg)", padding: 24 }}>
        <div style={{ textAlign: "center", maxWidth: 460 }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>💥</div>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 22, fontWeight: 700, marginBottom: 10 }}>
            Algo salió mal
          </div>
          <div style={{ fontSize: 14, color: "var(--tx-2)", marginBottom: 6, lineHeight: 1.6 }}>
            La app encontró un error inesperado. Tus datos están guardados — recargá la página para continuar.
          </div>
          <details style={{ marginBottom: 22, textAlign: "left", background: "var(--field)", borderRadius: 10, padding: "10px 14px", cursor: "pointer" }}>
            <summary style={{ fontSize: 12, color: "var(--tx-3)", fontFamily: "var(--font-mono)" }}>Ver detalle del error</summary>
            <pre style={{ fontSize: 11, color: "var(--org-deep)", marginTop: 8, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
              {this.state.error?.message || String(this.state.error)}
            </pre>
          </details>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              🔄 Recargar
            </button>
            <button className="btn btn-secondary" onClick={() => {
              localStorage.removeItem("sh_data");
              window.location.reload();
            }}>
              🗑️ Limpiar datos y recargar
            </button>
          </div>
          <div style={{ marginTop: 14, fontSize: 11, color: "var(--tx-3)" }}>
            "Limpiar datos" solo si el error persiste — se van a re-descargar de la nube.
          </div>
        </div>
      </div>
    );
  }
}

function App() {
  /* auth: "loading" | "landing" | "login" | "confirm-email" | "onboarding" | "app" */
  const [auth, setAuth]   = useState("loading");
  const [pendingEmail, setPendingEmail] = useState(""); // email pendiente de confirmación
  const authRef = useRef("loading"); // ref para leer auth dentro de callbacks sin stale closure
  const loginPendingRef = useRef(false); /* entró recién por login y todavía no bajó su perfil de la nube */
  const [section, setSection] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get("section") || "dashboard";
  });
  const [openSubject, setOpenSubject] = useState(null);
  /* "Planear mañana" puede abrirse en hoy o mañana (el aviso de la mañana lleva a hoy) */
  const [diaPlan, setDiaPlan] = useState(() => new URLSearchParams(window.location.search).get("dia") === "hoy" ? "hoy" : "manana");
  const [autoPlanner, setAutoPlanner] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /* studyhub.com.ar/instalar (o /descargar): link para compartir que abre directo
     la pantalla de instalación, sin importar si hay sesión. Si ya se abrió como
     app instalada (iPhone puede arrancarla en esa misma dirección), no tiene
     sentido mostrarla: volvemos a "/". */
  const [installRoute, setInstallRoute] = useState(() => {
    if (!isInstallRoute()) return false;
    if (isStandalone()) { try { window.history.replaceState(null, "", "/"); } catch {} return false; }
    return true;
  });
  /* Después de iniciar sesión: si este dispositivo no tiene el perfil (celu
     nuevo, o la app recién instalada en iPhone, que no comparte datos con
     Safari), esperamos a que baje de la nube antes de decidir. Antes iba
     directo a la app vacía y se salteaba el onboarding a los que se habían
     registrado confirmando el mail en otro lado; y mandarlo derecho al
     onboarding le mostraría "¿Cómo te llamás?" a quien ya tiene cuenta. */
  const afterLogin = () => {
    if (hasLocalProfile()) { setAuth("app"); return; }
    loginPendingRef.current = true;
    setAuth("loading");
    /* por si el sync nunca avisa (sin conexión): no dejarlo en la pantalla de carga */
    setTimeout(() => {
      if (!loginPendingRef.current) return;
      loginPendingRef.current = false;
      setAuth(prev => prev === "loading" ? (hasLocalProfile() ? "app" : "onboarding") : prev);
    }, 8000);
  };
  const closeInstallRoute = () => {
    try { window.history.replaceState(null, "", "/"); } catch {}
    setInstallRoute(false);
  };
  const [data] = useStore();

  /* mantener ref sincronizado con el estado real */
  useEffect(() => { authRef.current = auth; }, [auth]);
  /* color de acento elegido en Ajustes → variable --acc (todo lo de acento sale de ahí) */
  const accentId = data?.settings?.color;
  useEffect(() => {
    const a = ACCENTS.find(x => x[0] === accentId) || ACCENTS[0];
    document.documentElement.style.setProperty('--acc', a[2]);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#F1F0F4');
  }, [accentId]);

  /* ── tocar una notificación con la app ya abierta: el service worker avisa
     a dónde ir (antes solo la traía al frente, sin cambiar de pantalla) ── */
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const alMensaje = (e) => {
      if (e.data?.tipo !== "abrir") return;
      try {
        const u = new URL(e.data.url, window.location.origin);
        setDiaPlan(u.searchParams.get("dia") === "hoy" ? "hoy" : "manana");
        setOpenSubject(null);
        setSection(u.searchParams.get("section") || "dashboard");
      } catch {}
    };
    navigator.serviceWorker.addEventListener("message", alMensaje);
    return () => navigator.serviceWorker.removeEventListener("message", alMensaje);
  }, []);

  /* ── Ctrl/Cmd+K → command palette ─────────────────── */
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen(o => !o);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  /* ── auth Supabase ─────────────────────────────────── */
  useEffect(() => {
    const sb = supabase;
    if (!sb) { setAuth("landing"); return; }

    const checkProfile = hasLocalProfile;

    /* check sesión inicial */
    sb.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setAuth(checkProfile() ? "app" : "onboarding");
      } else {
        setAuth("landing");
      }
    });

    /*
     * Fix para dispositivo nuevo: cuando localStorage está vacío al cargar,
     * getSession() resuelve antes que _initialSync() en storage.js termine.
     * Cuando storage.js termina el sync, dispara sh:user-synced y acá
     * corregimos el estado si el usuario ya tenía perfil en la nube.
     */
    const onSynced = () => {
      if (checkProfile()) {
        loginPendingRef.current = false;
        setAuth(prev => (prev === "loading" || prev === "onboarding") ? "app" : prev);
      } else if (loginPendingRef.current) {
        /* entró por login y en la nube tampoco hay perfil: es alguien nuevo */
        loginPendingRef.current = false;
        setAuth(prev => prev === "loading" ? "onboarding" : prev);
      }
    };
    window.addEventListener("sh:user-synced", onSynced);

    /* escuchar cambios de sesión */
    const { data: { subscription } } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        setAuth("landing");
        setSection("dashboard");
      }
      /* Cuando el usuario confirma el email, Supabase dispara SIGNED_IN.
         Si estábamos esperando confirmación → avanzar al onboarding. */
      if ((event === "SIGNED_IN" || event === "USER_UPDATED") && session) {
        if (authRef.current === "confirm-email") {
          setAuth(checkProfile() ? "app" : "onboarding");
        }
      }
    });

    return () => {
      subscription?.unsubscribe();
      window.removeEventListener("sh:user-synced", onSynced);
    };
  }, []);


  /* sección NO persistida — siempre arranca en dashboard al abrir la app */

  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const upd = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", upd);
    return () => window.removeEventListener("resize", upd);
  }, []);
  /* mantener la sección en la URL para que F5 no te devuelva al inicio */
  useEffect(() => {
    if (installRoute) return;
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("section", section);
      u.searchParams.delete("action");
      if (section === "manana") u.searchParams.set("dia", diaPlan); else u.searchParams.delete("dia");
      window.history.replaceState(null, "", u);
    } catch {}
  }, [section, installRoute, diaPlan]);

  const nav = (s) => {
    /* "armar-hoy" = Planear mañana abierto en el día de hoy */
    if (s === "armar-hoy" || s === "manana") { setDiaPlan(s === "armar-hoy" ? "hoy" : "manana"); s = "manana"; }
    if (document.startViewTransition) {
      document.startViewTransition(() => { setOpenSubject(null); setSection(s); });
    } else {
      setOpenSubject(null); setSection(s);
    }
  };
  const openSubjectPlanner = (id) => { setSection("facultad"); setOpenSubject(id); setAutoPlanner(true); };
  const logout    = ()     => {
    const sb = supabase;
    if (sb) sb.auth.signOut();
    /* storage.js limpia localStorage en SIGNED_OUT */
    Store.reset();
    toast("Sesión cerrada");
  };

  /* ── estados de carga / auth ───────────────────────── */
  const installOverlay = installRoute
    ? <InstallSheet context={["app", "onboarding", "confirm-email"].includes(auth) ? "app" : "landing"} onClose={closeInstallRoute} />
    : null;

  if (auth === "loading") return <><LoadingScreen />{installOverlay}<ToastHost /></>;

  if (auth === "landing" || auth === "login" || auth === "confirm-email") return (
    <>
      <Acceso
        key={auth === "confirm-email" ? "confirmar" : "acceso"}
        inicial={auth === "login" ? "login" : auth === "confirm-email" ? "confirmar" : "inicio"}
        emailInicial={pendingEmail}
        onEnter={afterLogin}
        onRegister={(email) => setPendingEmail(email)}
      />
      {installOverlay}
      <ToastHost />
    </>
  );

  if (auth === "onboarding") return (
    <>
      <Bienvenida onDone={() => setAuth("app")} />
      {installOverlay}
      <ToastHost />
    </>
  );

  /* ── renderizado de sección ────────────────────────── */
  const render = () => {
    if (section === "facultad" && openSubject)
      return <SubjectView subjectId={openSubject} onBack={() => setOpenSubject(null)} autoOpenPlanner={autoPlanner} onPlannerConsumed={() => setAutoPlanner(false)} onVerNotas={() => nav("notas")} />;
    switch (section) {
      case "dashboard":  return <Dashboard onNav={nav} onMenu={() => setMenuOpen(true)} onOpenSubject={(id) => { setSection("facultad"); setOpenSubject(id); }} />;
      case "facultad":   return <Facultad onOpenSubject={setOpenSubject} onNav={nav} />;
      case "correlatividades": return <Correlatividades />;
      case "finales":    return <Finales onNav={nav} onOpenSubject={(id) => { setSection("facultad"); setOpenSubject(id); }} />;
      case "ayuda":      return <Ayuda />;
      case "tareas":     return <Tareas   onOpenSubject={(id) => { setSection("facultad"); setOpenSubject(id); }} autoNew={new URLSearchParams(window.location.search).get("action") === "new"} />;
      case "calendario": return <Calendario onOpenSubjectPlanner={openSubjectPlanner} />;
      case "planner":    return <WeekPlanner onBack={() => nav("dashboard")} />;
      case "manana":     return <PlanDia key={diaPlan} diaInicial={diaPlan} onBack={() => nav("dashboard")} />;
      case "chat":       return <ChatIA />;
      case "ocio":       return <Ocio />;
      case "notas":      return <Notas onNav={nav} onOpenSubject={(id) => { setSection("facultad"); setOpenSubject(id); }} />;
      case "config":     return <ConfigSection onLogout={logout} onNav={nav} />;
      default: return <Dashboard onNav={nav} onMenu={() => setMenuOpen(true)} onOpenSubject={(id) => { setSection("facultad"); setOpenSubject(id); }} />;
    }
  };

  return (
    <div className={`app${isMobile ? " app-mobile" : ""}`}>
      {/* PC: barra lateral FacuDeck · celu: barra abajo (más abajo) */}
      {!isMobile && <SideNav section={section} openSubject={openSubject} onNav={nav} onOpenSubject={(id) => { setSection("facultad"); setOpenSubject(id); }} />}
      <div className="main">
        {isMobile && section !== "dashboard" && <Header
          profile={data.profile}
          onNav={nav}
          section={section}
          onMenu={() => setMenuOpen(true)}
        />}
        <div
          className="scroll"
          key={section + (openSubject || "")}
          style={{ paddingBottom: isMobile ? "110px" : undefined }}
        >
          <React.Suspense fallback={<div style={{ padding: 40, textAlign: "center", color: "var(--tx-3)", fontSize: 13 }}>Cargando…</div>}>
            {render()}
          </React.Suspense>
        </div>
      </div>
      {isMobile && <MobileMenu open={menuOpen} section={section} onNav={nav} onClose={() => setMenuOpen(false)} />}
      {paletteOpen && <Palette onNav={nav} onClose={() => setPaletteOpen(false)} />}
      {isMobile && <BottomNav section={section} onNav={nav} />}
      <FeedbackWidget section={section} />
      <Tutorial />
      {installOverlay}
      <ToastHost />
    </div>
  );
}

// Render moved to src/main.jsx
export { App, AppErrorBoundary };