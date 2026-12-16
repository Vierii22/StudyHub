import React from 'react';
import { Icon } from './icons.jsx';
import { PageHead } from './ui.jsx';

/* ============================================================
   AYUDA (diseño: Pantalla Extras → Ayuda). Las respuestas tienen
   que describir lo que la app hace HOY: si cambia una función,
   actualizar acá y en help-content.js (lo que sabe Hubby).
   ============================================================ */
const PREGUNTAS = [
  ["¿Cómo anoto algo rápido?", "En el Inicio, escribí en el anotador, por ejemplo “TP de álgebra mañana” o “parcial de física el 24 a las 18”. La app entiende la materia, el día y la hora, te muestra qué entendió y lo guarda con la flecha. Si te equivocaste, tocá “Deshacer”."],
  ["¿Qué hace el asistente?", "Es el asistente con IA: te explica cómo usar la app y te ayuda a organizarte. Antes de cambiar algo te lo muestra para que lo apruebes. Como toda IA, puede equivocarse: revisá lo que importa."],
  ["¿Cómo sé si llego a promocionar?", "Cargá tus notas en Progreso y fijate el esquema de cada materia (cuántos parciales y con cuánto se promociona). La app calcula qué nota te falta."],
  ["¿Cómo cargo mi carrera?", "En Correlativas, botón “Mi carrera”. Si tu plan todavía no está, podés cargar las materias y sus correlativas a mano."],
  ["¿Cómo la instalo en el celu?", "En el menú, “Instalar la app”. En Android se instala con un toque; en iPhone te muestra los pasos desde Safari. Los avisos solo llegan con la app instalada."],
  ["Cambié de celu, ¿qué hago?", "Entrá con tu mismo mail y todo vuelve a aparecer."],
  ["¿Mis datos son míos?", "Tus materias, tareas y notas solo las ves vos. Podés borrar tu cuenta y todo lo que subiste desde Configuración → Cuenta."],
];

const Ayuda = () => {
  const [abierta, setAbierta] = React.useState(0);
  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <PageHead title="Ayuda" meta="Preguntas frecuentes" />
      {PREGUNTAS.map(([q, a], i) => {
        const on = abierta === i + 1;
        return (
          <div key={q} className="ayuda-item">
            <button type="button" aria-expanded={on} onClick={() => setAbierta(on ? 0 : i + 1)}>
              <span>{q}</span>
              <Icon name="chevron" size={16} style={{ transform: on ? "rotate(180deg)" : "none", flex: "0 0 auto" }} />
            </button>
            {on && <p>{a}</p>}
          </div>
        );
      })}
      <div className="ayuda-contacto">
        <b>¿No encontraste lo que buscabas?</b>
        <span>Escribinos y lo vemos.</span>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.dispatchEvent(new CustomEvent("sh:open-feedback"))}>Escribir un mensaje</button>
      </div>
    </div>
  );
};

export { Ayuda };
