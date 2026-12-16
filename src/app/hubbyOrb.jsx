import React from 'react';
import '../inicio.css';

/* ============================================================
   HUBBY — la "bola" con ojitos del diseño FacuDeck.
   Port de diseno/Hubby.dc.html. Un solo componente para toda la app:
   el color sale de --acc (el que elige el alumno).
   Estilos y animaciones: ../inicio.css (.hb-*).
   ============================================================ */
const MIRADAS = [[0, 0], [-1, 0], [1, 0], [-0.7, -0.6], [0.7, -0.5], [0, 0.5], [-0.4, 0.3], [0.5, 0.2], [0, 0]];
const OJOS = { duerme: 'line', idea: 'arc', ok: 'arc', festeja: 'caret', animo: 'short', habla: 'tall' };
const GIRO = { ok: -7, saluda: 6, piensa: -5 };
/* nombres de pose que ya usaba la app (antes eran PNG) → ánimo del diseño */
const POSE = { idle: 'neutral', chat: 'neutral', saluda: 'saluda', pensando: 'piensa', idea: 'idea', vamos: 'animo', contento: 'ok', festejo: 'festeja', duerme: 'duerme' };

const HubbyOrb = ({ pose = "idle", size = 72, className = "", style, quieto = false }) => {
  const mood = POSE[pose] || pose;
  const [v, setV] = React.useState({ x: 0, y: 0, blink: false });
  const ref = React.useRef(null);
  const frozen = quieto || mood === 'duerme' || size < 40; /* chiquito: no vale la pena animar los ojos */

  React.useEffect(() => {
    if (frozen) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let t, tb, vivo = true;
    const loop = () => {
      t = setTimeout(() => {
        if (!vivo) return;
        if (document.visibilityState === "visible" && ref.current?.offsetParent !== null) {
          if (Math.random() < 0.3) {
            setV((s) => ({ ...s, blink: true }));
            tb = setTimeout(() => vivo && setV((s) => ({ ...s, blink: false })), 130);
          } else {
            let [x, y] = MIRADAS[Math.floor(Math.random() * MIRADAS.length)];
            if (mood === 'piensa') { x = -0.8 + Math.random() * 0.3; y = -0.8; }
            setV({ x, y, blink: false });
          }
        }
        loop();
      }, 1100 + Math.random() * 1500);
    };
    loop();
    return () => { vivo = false; clearTimeout(t); clearTimeout(tb); };
  }, [frozen, mood]);

  const duerme = mood === 'duerme';
  const lx = duerme ? 0 : v.x, ly = duerme ? 0.4 : v.y;
  const forma = OJOS[mood] || 'pill';
  const giroSpin = duerme ? 22 : mood === 'festeja' ? 4 : mood === 'habla' ? 6 : 10;
  const parpadeo = v.blink && ['pill', 'tall', 'short'].includes(forma) ? 0.12 : 1;
  const ojo = (lado) => (
    <span className={`hb-eye ${forma}`} style={{
      left: lado === 'L' ? '35%' : '65%',
      transform: `translate(-50%,-50%) translate(${lx * 4.5}cqw, ${ly * 2.6}cqw) scaleY(${parpadeo})${forma === 'caret' ? ' translateY(1.5cqw) rotate(45deg)' : ''}`,
    }} />
  );

  return (
    <span ref={ref} className={`hb hubby ${className}`} style={{ width: size, height: size, ...style }} role="img" aria-label="Asistente">
      <span className={`hb-float${mood === 'festeja' ? ' salta' : ''}`}>
        <span className={`hb-glow${mood === 'habla' ? ' habla' : ''}`} style={{ animationDuration: mood === 'habla' ? `${giroSpin}s, 1.6s` : `${giroSpin}s`, opacity: duerme ? 0.45 : 1 }} />
        <span className="hb-shine" />
        <span className="hb-visor" style={{ opacity: duerme ? 0.7 : 0.88, transform: `translate(${lx * 1.6}cqw, ${ly}cqw) rotate(${(GIRO[mood] || 0) + lx * 2}deg)` }}>
          <span className="hb-visor-luz" />
          {ojo('L')}{ojo('R')}
        </span>
        {mood === 'piensa' && <span className="hb-dots"><i /><i /><i /></span>}
      </span>
    </span>
  );
};

export { HubbyOrb };
