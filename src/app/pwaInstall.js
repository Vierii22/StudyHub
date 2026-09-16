import React from 'react';

/* ============================================================
   INSTALAR LA APP
   Qué se puede y qué no, según dónde estás:
   - Android (Chrome, Edge, Samsung) y compu (Chrome, Edge): el
     navegador avisa que se puede instalar ('beforeinstallprompt') y
     con UN toque se abre su diálogo nativo.
   - iPhone: Apple no deja que ninguna página muestre un botón de
     instalar. Solo se puede a mano, desde Compartir → "Agregar a
     pantalla de inicio" (Safari, o Chrome/Edge/Firefox desde iOS 16.4).
   - Adentro de Instagram, TikTok, la app de Google, etc.: esos
     navegadores internos NO instalan nada, ni en Android ni en
     iPhone. Hay que abrir el link en el navegador de verdad.
   detectDevice() decide cuál de esos casos es; InstallSheet
   (installSheet.jsx) muestra lo que corresponde a cada uno.
   ============================================================ */

/* navegadores internos de apps — ahí no se puede instalar */
const IN_APP = [
  ["Instagram", /Instagram/i],
  ["Facebook", /FBAN|FBAV|FB_IAB|FBIOS|FB4A/],
  ["TikTok", /BytedanceWebview|musical_ly|TikTok/i],
  ["Snapchat", /Snapchat/i],
  ["LinkedIn", /LinkedInApp/i],
  ["X", /Twitter/i],
  ["Line", /\bLine\//],
  ["Pinterest", /Pinterest/i],
  ["la app de Google", /\bGSA\//],
];

/* pura (sin window) para poder probarla con user agents reales */
function detectDevice(ua = "", maxTouchPoints = 0) {
  /* el iPad desde iPadOS 13 se hace pasar por Mac: lo delata la pantalla táctil */
  const ipadDesktop = /Macintosh/.test(ua) && maxTouchPoints > 1;
  const ios = /iPhone|iPad|iPod/.test(ua) || ipadDesktop;
  const android = !ios && /Android/i.test(ua);
  const os = ios ? "ios" : android ? "android" : "desktop";

  let browser = "other";
  if (ios) {
    if (/CriOS\//.test(ua)) browser = "chrome";
    else if (/EdgiOS\//.test(ua)) browser = "edge";
    else if (/FxiOS\//.test(ua)) browser = "firefox";
    else if (/OPiOS|OPT\//.test(ua)) browser = "opera";
    else if (/Version\/[\d.]+.*Safari\//.test(ua)) browser = "safari";
  } else if (android) {
    if (/SamsungBrowser\//.test(ua)) browser = "samsung";
    else if (/EdgA\//.test(ua)) browser = "edge";
    else if (/OPR\//.test(ua)) browser = "opera";
    else if (/Firefox\//.test(ua)) browser = "firefox";
    else if (/MiuiBrowser|HuaweiBrowser|HeyTapBrowser|UCBrowser|YaBrowser/.test(ua)) browser = "other";
    else if (/Chrome\//.test(ua)) browser = "chrome";
  } else {
    if (/Edg\//.test(ua)) browser = "edge";
    else if (/OPR\//.test(ua)) browser = "opera";
    else if (/Firefox\//.test(ua)) browser = "firefox";
    else if (/Chrome\//.test(ua)) browser = "chrome";
    else if (/Version\/[\d.]+.*Safari\//.test(ua)) browser = "safari";
  }

  let inApp = null;
  for (const [name, re] of IN_APP) if (re.test(ua)) { inApp = name; break; }
  /* sin nombre reconocible pero igual es un navegador interno:
     en iPhone no dice "Safari/", en Android trae la marca "; wv)" */
  if (!inApp && ios && !/Safari\//.test(ua)) inApp = "esta app";
  if (!inApp && android && /; wv\)/.test(ua)) inApp = "esta app";

  const m = ua.match(/OS (\d+)_(\d+)/);
  const iosVersion = ios && m ? [Number(m[1]), Number(m[2])] : null;

  return { os, browser, inApp, iosVersion };
}

/* qué pantalla de instalación mostrar — también pura */
function installMethod(d, { standalone = false, canPrompt = false } = {}) {
  if (standalone) return "installed";
  if (canPrompt) return "prompt";
  if (d.inApp) return d.os === "android" ? "open-chrome" : "open-safari";
  if (d.os === "ios") {
    if (d.browser === "safari") return "ios-safari";
    /* Chrome/Edge/Firefox en iPhone pueden agregar a inicio desde iOS 16.4 */
    const v = d.iosVersion || [0, 0];
    const alcanza = v[0] > 16 || (v[0] === 16 && v[1] >= 4);
    if (["chrome", "edge", "firefox", "opera"].includes(d.browser) && alcanza) return "ios-share";
    return "open-safari";
  }
  if (d.os === "android") {
    if (d.browser === "samsung") return "android-samsung";
    if (d.browser === "firefox") return "android-firefox";
    if (["chrome", "edge", "opera"].includes(d.browser)) return "android-menu";
    return "open-chrome"; /* navegadores de marca (Xiaomi, Huawei, UC…): mejor en Chrome */
  }
  if (d.browser === "safari") return "mac-safari";
  if (["chrome", "edge"].includes(d.browser)) return "desktop-menu";
  return "desktop-other";
}

function isStandalone() {
  if (typeof window === "undefined") return false;
  const mq = (q) => { try { return window.matchMedia(q).matches; } catch { return false; } };
  return mq("(display-mode: standalone)") || mq("(display-mode: fullscreen)") || mq("(display-mode: minimal-ui)") ||
    mq("(display-mode: window-controls-overlay)") || window.navigator.standalone === true;
}

/* El aviso 'beforeinstallprompt' llega UNA vez por carga y puede llegar
   antes de que React monte (en la landing, en el login): lo atrapa un
   script chiquito en index.html y lo deja en window.__shInstallPrompt.
   Antes lo escuchaba este hook, que recién se monta adentro de la app
   ya logueada — el aviso casi siempre se perdía y el botón "Instalar"
   de Android terminaba mostrando instrucciones en vez del diálogo. */
function useInstallState() {
  const [, rerender] = React.useReducer(x => x + 1, 0);
  React.useEffect(() => {
    const on = () => rerender();
    window.addEventListener("sh:install-change", on);
    let mql = null;
    try { mql = window.matchMedia("(display-mode: standalone)"); mql.addEventListener?.("change", on); } catch {}
    return () => { window.removeEventListener("sh:install-change", on); mql?.removeEventListener?.("change", on); };
  }, []);
  const device = React.useMemo(() => detectDevice(navigator.userAgent, navigator.maxTouchPoints || 0), []);
  return {
    device,
    standalone: isStandalone(),
    canPrompt: !!window.__shInstallPrompt,
    justInstalled: !!window.__shJustInstalled,
  };
}

/* abre el diálogo nativo. Devuelve "accepted" | "dismissed" | "unavailable".
   Cada aviso sirve para un solo prompt(): lo soltamos antes de usarlo. */
async function promptInstall() {
  const e = window.__shInstallPrompt;
  if (!e) return "unavailable";
  window.__shInstallPrompt = null;
  window.dispatchEvent(new Event("sh:install-change"));
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    return outcome;
  } catch { return "unavailable"; }
}

/* /instalar y /descargar abren directo la pantalla de instalación
   (link para compartir: studyhub.com.ar/instalar) */
const isInstallRoute = () => typeof window !== "undefined" && /^\/(instalar|descargar)\/?$/i.test(window.location.pathname);

export { detectDevice, installMethod, isStandalone, useInstallState, promptInstall, isInstallRoute };
