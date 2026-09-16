import React from 'react';

import { Icon } from './icons.jsx';
import { toast } from './store.jsx';
import { useInstallState, installMethod, promptInstall } from './pwaInstall.js';

/* ============================================================
   PANTALLA "INSTALAR LA APP"
   Una sola, que se adapta a dónde está parado el usuario (ver
   installMethod en pwaInstall.js): botón de un toque donde el
   navegador lo permite, y pasos con los MISMOS íconos que tiene
   que buscar donde no (iPhone), o "abrila en Safari/Chrome" si
   entró desde Instagram, TikTok, la app de Google, etc.
   No importa nada de ui.jsx a propósito: ui.jsx la importa a ella
   (menú y header), y así no queda un import circular.
   ============================================================ */

const Paso = ({ n, icon, title, sub }) => (
  <div className="inst-step">
    <span className="inst-step-n">{n}</span>
    <div className="inst-step-body">
      <div className="inst-step-title">{title}</div>
      {sub && <div className="inst-step-sub">{sub}</div>}
    </div>
    {icon && <span className="inst-step-ic" aria-hidden="true"><Icon name={icon} size={21} /></span>}
  </div>
);

/* símbolo del navegador dentro del texto (··· ⋮ ≡): como caracter se ve
   como una rayita en esta tipografía, así que va el ícono */
const G = ({ name }) => <span className="inst-glyph"><Icon name={name} size={15} /></span>;

const Pasos = ({ children }) => <div className="inst-steps">{children}</div>;

const Nota = ({ children }) => <div className="inst-note">{children}</div>;

const QRCelu = () => (
  <div className="inst-qr">
    <img src="/assets/qr-instalar.svg" alt="Código QR para abrir studyhub.com.ar/instalar" width="118" height="118" />
    <div>
      <div className="inst-qr-title">¿La querés en el celu?</div>
      <div className="inst-qr-sub">Apuntá la cámara al código y seguí los pasos desde ahí.</div>
    </div>
  </div>
);

/* link con botón de copiar — afuera de InstallSheet para que no se
   re-monte en cada render (perdería la selección del input) */
const LinkCopiable = ({ link, os }) => {
  const inputRef = React.useRef(null);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast(os === "ios" ? "Link copiado — pegalo en Safari" : "Link copiado — pegalo en Chrome");
    } catch {
      /* algunos navegadores internos bloquean el portapapeles: seleccionamos el link */
      try { inputRef.current?.select(); document.execCommand("copy"); toast("Link copiado"); }
      catch { toast("Mantené apretado el link para copiarlo"); }
    }
  };
  return (
    <div className="inst-link">
      <input ref={inputRef} readOnly value={link} onFocus={e => e.target.select()} aria-label="Link de StudyHub" />
      <button type="button" onClick={copiar}><Icon name="copy" size={15} /> Copiar</button>
    </div>
  );
};

function InstallSheet({ onClose, context = "app" }) {
  const st = useInstallState();
  const [resultado, setResultado] = React.useState(null); /* "accepted" | "dismissed" tras el diálogo nativo */

  const d = st.device;
  const ua = navigator.userAgent;
  const equipo = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad" : "iPhone";
  const link = `${window.location.origin}/instalar`;
  /* Android: intent:// abre el link en Chrome desde el navegador interno de otra app */
  const intentChrome = `intent://${window.location.host}/instalar#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(link)};end`;

  const vista = resultado === "accepted" || st.justInstalled ? "ok" : installMethod(d, st);

  const instalar = async () => {
    const r = await promptInstall();
    if (r !== "unavailable") setResultado(r);
  };

  const cuentaIOS = context === "landing"
    ? "Después abrila desde el ícono y creá tu cuenta desde ahí."
    : "La primera vez que la abras desde el ícono, entrá con tu mail y contraseña.";

  let titulo = "Instalá StudyHub";
  let bajada = null;
  let cuerpo = null;
  let acciones = null;

  switch (vista) {
    case "ok":
      titulo = "¡Listo, ya la tenés!";
      bajada = "Buscá el ícono de StudyHub en tu pantalla de inicio. Puede tardar unos segundos en aparecer.";
      acciones = <button type="button" className="btn btn-primary inst-cta" onClick={onClose}><Icon name="check" size={17} /> Listo</button>;
      break;

    case "installed":
      titulo = "Ya la tenés instalada";
      bajada = "Estás usando StudyHub como app. No hace falta nada más.";
      acciones = <button type="button" className="btn btn-primary inst-cta" onClick={onClose}>Listo</button>;
      break;

    case "prompt":
      bajada = d.os === "desktop"
        ? "Queda como una app en tu compu, con su propia ventana."
        : "Queda en tu pantalla de inicio como cualquier app. Pesa casi nada y se actualiza sola.";
      acciones = <button type="button" className="btn btn-primary inst-cta" onClick={instalar}><Icon name="download" size={18} /> Instalar StudyHub</button>;
      if (d.os === "desktop") cuerpo = <QRCelu />;
      break;

    case "ios-safari":
      titulo = `Instalala en tu ${equipo}`;
      bajada = "Apple no deja instalar con un solo botón: son 3 toques desde Safari.";
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" icon="share" title={<>Tocá <b>Compartir</b></>} sub={<>El cuadrado con la flecha para arriba. Si no lo ves, tocá <G name="dotsH" /> primero.</>} />
            <Paso n="2" icon="plusSquare" title={<>Elegí <b>Agregar a pantalla de inicio</b></>} sub="Si no aparece, deslizá la lista para abajo." />
            <Paso n="3" icon="check" title={<>Tocá <b>Agregar</b></>} sub="Y queda el ícono de StudyHub, como cualquier app." />
          </Pasos>
          <Nota>{cuentaIOS}</Nota>
          <details className="inst-more">
            <summary>¿No te aparece «Agregar a pantalla de inicio»?</summary>
            <div className="inst-more-body">Pasa cuando el link se abrió adentro de otra app. Copiá el link y pegalo directo en Safari:<LinkCopiable link={link} os={d.os} /></div>
          </details>
        </>
      );
      break;

    case "ios-share": {
      const nombre = { chrome: "Chrome", edge: "Edge", firefox: "Firefox", opera: "Opera" }[d.browser] || "tu navegador";
      titulo = `Instalala en tu ${equipo}`;
      bajada = `Son 3 toques desde ${nombre}:`;
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" icon="share" title={<>Tocá <b>Compartir</b></>}
              sub={d.browser === "chrome" ? "Arriba a la derecha, en la barra de la dirección." : <>Está en el menú del navegador (<G name="dotsH" /> o <G name="menu" />).</>} />
            <Paso n="2" icon="plusSquare" title={<>Elegí <b>Agregar a pantalla de inicio</b></>} sub="Puede estar más abajo en la lista." />
            <Paso n="3" icon="check" title={<>Tocá <b>Agregar</b></>} />
          </Pasos>
          <Nota>{cuentaIOS}</Nota>
          <details className="inst-more">
            <summary>¿No te aparece la opción?</summary>
            <div className="inst-more-body">Abrila en Safari y hacelo desde ahí: copiá el link y pegalo.<LinkCopiable link={link} os={d.os} /></div>
          </details>
        </>
      );
      break;
    }

    case "open-safari":
      titulo = "Abrila en Safari";
      bajada = d.inApp
        ? `Desde ${d.inApp} no se puede instalar: en ${equipo} solo se puede desde Safari.`
        : `Desde este navegador no se puede instalar: en ${equipo} solo se puede desde Safari.`;
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" icon="dotsH" title={<>Tocá <G name="dotsH" /> o <b>Compartir</b></>} sub="Suele estar arriba o abajo a la derecha." />
            <Paso n="2" icon="compass" title={<>Elegí <b>Abrir en Safari</b></>} sub="Puede decir «Abrir en el navegador»." />
            <Paso n="3" icon="download" title={<>Ahí tocá <b>Descargar la app</b></>} />
          </Pasos>
          <Nota>¿No encontrás la opción? Copiá el link y pegalo en Safari:</Nota>
          <LinkCopiable link={link} os={d.os} />
        </>
      );
      break;

    case "open-chrome":
      titulo = "Abrila en Chrome";
      bajada = d.inApp ? `Desde ${d.inApp} no se puede instalar.` : "Este navegador no instala apps.";
      acciones = <a className="btn btn-primary inst-cta" href={intentChrome}><Icon name="compass" size={18} /> Abrir en Chrome</a>;
      cuerpo = (
        <>
          <Nota>Si no se abre: tocá <G name="dotsV" /> y elegí <b>Abrir en Chrome</b> (o «Abrir en el navegador»). También podés copiar el link:</Nota>
          <LinkCopiable link={link} os={d.os} />
        </>
      );
      break;

    case "android-menu": {
      const edge = d.browser === "edge";
      bajada = resultado === "dismissed"
        ? "Si cambiás de idea, se hace desde el menú del navegador:"
        : "Se hace desde el menú del navegador:";
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" icon={edge ? "dotsH" : "dotsV"} title={<>Tocá <G name={edge ? "dotsH" : "dotsV"} /></>} sub={edge ? "Abajo, en el medio." : "Arriba a la derecha."} />
            <Paso n="2" icon="download" title={<>Elegí <b>Instalar app</b></>} sub="Puede decir «Agregar a la pantalla principal»." />
            <Paso n="3" icon="check" title={<>Confirmá con <b>Instalar</b></>} />
          </Pasos>
          <Nota>Si en el menú dice <b>Abrir StudyHub</b>, ya la tenés: buscala en tu pantalla de inicio.</Nota>
        </>
      );
      break;
    }

    case "android-samsung":
      bajada = "Se hace desde el menú de Samsung Internet:";
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" icon="menu" title={<>Tocá <G name="menu" /></>} sub="Abajo a la derecha." />
            <Paso n="2" icon="plusSquare" title={<>Elegí <b>Agregar página a</b></>} />
            <Paso n="3" icon="home" title={<>Tocá <b>Pantalla de inicio</b></>} />
          </Pasos>
          <Nota>Si ves un ícono de descarga en la barra de la dirección, tocalo: es más rápido.</Nota>
        </>
      );
      break;

    case "android-firefox":
      bajada = "Se hace desde el menú de Firefox:";
      cuerpo = (
        <Pasos>
          <Paso n="1" icon="dotsV" title={<>Tocá <G name="dotsV" /></>} sub="Arriba o abajo a la derecha." />
          <Paso n="2" icon="download" title={<>Elegí <b>Instalar</b></>} sub="Puede decir «Agregar a la pantalla de inicio»." />
          <Paso n="3" icon="check" title="Confirmá" />
        </Pasos>
      );
      break;

    case "desktop-menu":
      titulo = "Instalala en la compu";
      bajada = "Se hace desde el navegador:";
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" icon="download" title={<>Tocá el ícono de <b>instalar</b></>} sub="A la derecha de la barra de la dirección." />
            <Paso n="2" icon="dotsV" title={<>O abrí el menú y buscá <b>Instalar StudyHub</b></>} />
          </Pasos>
          <QRCelu />
        </>
      );
      break;

    case "mac-safari":
      titulo = "Instalala en la Mac";
      bajada = "Se hace desde el menú de Safari (macOS Sonoma o más nuevo):";
      cuerpo = (
        <>
          <Pasos>
            <Paso n="1" title={<>Arriba de todo, tocá <b>Archivo</b></>} />
            <Paso n="2" icon="plusSquare" title={<>Elegí <b>Agregar al Dock</b></>} />
          </Pasos>
          <QRCelu />
        </>
      );
      break;

    default: /* desktop-other: Firefox u otros en la compu */
      titulo = "Usala en el celu";
      bajada = "Este navegador no instala apps en la compu. Podés seguir usándola desde acá, o instalarla en el celu:";
      cuerpo = <QRCelu />;
  }

  return (
    <div className="overlay inst-overlay" onClick={onClose}>
      <div className="modal inst-modal" role="dialog" aria-modal="true" aria-labelledby="inst-title" onClick={e => e.stopPropagation()}>
        <button type="button" className="icon-btn inst-x" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={18} /></button>
        <div className="inst-app">
          <img src="/assets/icon-192.png" alt="" className="inst-app-icon" />
          <div>
            <div className="inst-app-name">StudyHub</div>
            <div className="inst-app-domain">{window.location.host.replace(/^www\./, "")}</div>
          </div>
        </div>
        <h2 id="inst-title" className="inst-title">{titulo}</h2>
        {bajada && <p className="inst-lead">{bajada}</p>}
        {acciones && <div className="inst-actions">{acciones}</div>}
        {cuerpo}
      </div>
    </div>
  );
}

export { InstallSheet };
