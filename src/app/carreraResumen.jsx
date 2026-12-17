import React from 'react';
import { proximasACursar, seTraban } from './planes.js';

/* ============================================================
   CORRELATIVAS — las dos pestañas del boceto (diseno/Pantalla Extras,
   k=correl): "Qué podés cursar" y "Qué te traba".
   Lo de "qué podés rendir" vive en Finales.
   La cuenta está en planes.js (`npm run test-planes`).
   ============================================================ */
const ESTADO = { ya: "Podés cursarla", regularizando: "Si regularizás lo que cursás", aprobando: "Si aprobás lo que cursás", lejos: "Todavía no" };

const PodesCursar = ({ materias }) => {
  const [todas, setTodas] = React.useState(false);
  const porId = new Map(materias.map((m) => [m.id, m]));
  const todasProx = proximasACursar(materias);
  /* como en el boceto: materias de este año y el que viene (según hasta dónde llegaste) */
  const anioAl = Math.max(1, ...materias.filter((m) => m.base && m.base !== "no_cursada").map((m) => Number(m.year) || 1));
  const cerca = (m) => m.estado !== "lejos" && (Number(m.year) || 1) <= anioAl + 1;
  const proximas = todas ? todasProx : todasProx.filter(cerca);
  const lejos = todasProx.length - todasProx.filter(cerca).length;
  return (
    <>
      <p className="cx-intro">Según lo que ya aprobaste y lo que estás cursando. "Aprobada" = correlativa fuerte: tenés que tener el final.</p>
      {!proximas.length && <p className="cx-vacio">Todavía no hay materias habilitadas. Marcá en el mapa lo que ya aprobaste.</p>}
      <div className="cx-lista">
        {proximas.map((m) => {
          const reqs = (porId.get(m.id)?.correlativas?.cursar || []).filter((c) => c.tipo !== "debil" && porId.has(c.id));
          const hint = m.estado === "ya" ? (reqs.length ? "Cumplís todas las correlativas." : "No pide correlativas.")
            : m.estado === "regularizando" ? "Se habilita cuando regularices lo que estás cursando."
            : m.estado === "aprobando" ? 'Las marcadas "aprobada" tenés que aprobarlas (final o promoción); las otras alcanza con regularizarlas.'
            : "Te falta cursar " + m.falta.filter((f) => f.base === "no_cursada").map((f) => f.name).join(", ") + ".";
          return (
            <div key={m.id} className="cx-card">
              <div className="cab"><b>{m.name}</b><span className={`cx-badge ${m.estado}`}>{ESTADO[m.estado]}</span></div>
              {reqs.length > 0 && (
                <div className="reqs">
                  {reqs.map((c) => {
                    const r = porId.get(c.id);
                    const ok = c.req === "final" ? r.base === "aprobada" : r.base === "aprobada" || r.base === "regularizada";
                    const enCamino = !ok && (r.base === "cursando" || r.base === "regularizada");
                    return <span key={c.id + c.req} className={ok ? "ok" : enCamino ? "cur" : "no"}>{ok ? "✓ " : enCamino ? "⏳ " : "✗ "}{r.name}{c.req === "final" ? " · aprobada" : ""}</span>;
                  })}
                </div>
              )}
              <span className="hint">{hint}</span>
            </div>
          );
        })}
      </div>
      {lejos > 0 && <button type="button" className="cx-mas" onClick={() => setTodas(!todas)}>{todas ? "Ver solo las cercanas" : `Ver las ${lejos} que faltan`}</button>}
    </>
  );
};

const QueTeTraba = ({ materias }) => {
  const [elegida, setElegida] = React.useState(null);
  const enCurso = materias.filter((m) => m.base === "cursando" || m.base === "regularizada");
  const sel = enCurso.find((m) => m.id === elegida) || enCurso[0] || null;
  const traba = sel ? seTraban(materias, sel.id) : [];
  if (!sel) return <p className="cx-vacio">Marcá en el mapa qué estás cursando y te digo qué se traba si no la sacás.</p>;
  return (
    <>
      <p className="cx-intro">Elegí una materia que estás cursando y mirá qué se te traba si no la aprobás.</p>
      <div className="cx-chips">
        {enCurso.map((m) => <button key={m.id} type="button" className={m.id === sel.id ? "on" : ""} onClick={() => setElegida(m.id)}>{m.name}</button>)}
      </div>
      <div className="cx-traba">
        <b className="tit">{traba.length ? `Si no aprobás ${sel.name}, se te traban ${traba.length} ${traba.length === 1 ? "materia" : "materias"}` : `${sel.name} no traba ninguna otra materia`}</b>
        {traba.length > 0 && (
          <div className="lista">
            {traba.map((t) => (
              <div key={t.id} style={{ paddingLeft: Math.min(3, t.nivel - 1) * 18 }}>
                <i className={t.nivel === 1 ? "dir" : ""} />
                <div><b>{t.name}</b><small>{t.nivel === 1 ? "La pide directamente" : `Depende de ${t.via}`}</small></div>
              </div>
            ))}
          </div>
        )}
        <span className="pie">{traba.length ? "Tené esto en cuenta antes de decidir cuánto estudiar para cada final." : "Podés recursarla sin que se te atrase lo demás."}</span>
      </div>
    </>
  );
};

const CarreraResumen = ({ materias, tab }) => tab === "traba" ? <QueTeTraba materias={materias} /> : <PodesCursar materias={materias} />;

export { CarreraResumen };
