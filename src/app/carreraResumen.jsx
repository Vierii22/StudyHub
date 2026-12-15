import React from 'react';
import { proximasACursar, paraRendir, seTraban } from './planes.js';

/* ============================================================
   RESUMEN DE CORRELATIVAS (arriba del mapa): lo que se pregunta
   cualquiera sin tener que leer flechas.
   "Podés cursar" · "Podés rendir" · "Qué te traba".
   La cuenta está en planes.js (`npm run test-planes`).
   ============================================================ */
const ESTADO = { ya: "Podés cursarla", regularizando: "Si regularizás lo que cursás", aprobando: "Si aprobás lo que te falta", lejos: "Todavía no" };

const Reqs = ({ falta }) => (
  <div className="cr-reqs">
    {falta.map((f) => <span key={f.id + f.req}>{f.name} · {f.req === "final" ? "aprobada" : "regular"}</span>)}
  </div>
);

const CarreraResumen = ({ materias }) => {
  const [tab, setTab] = React.useState("cursar");
  const [elegida, setElegida] = React.useState(null);
  const [todas, setTodas] = React.useState(false);
  if (!materias.length) return null;

  const proximas = proximasACursar(materias).filter((m) => m.estado !== "lejos");
  const rendir = paraRendir(materias);
  const enCurso = materias.filter((m) => m.base === "cursando" || m.base === "regularizada");
  const sel = enCurso.find((m) => m.id === elegida) || enCurso[0] || null;
  const traba = sel ? seTraban(materias, sel.id) : [];
  const visibles = todas ? proximas : proximas.slice(0, 6);
  const TABS = [["cursar", `Podés cursar · ${proximas.filter((m) => m.estado === "ya").length}`], ["rendir", `Podés rendir · ${rendir.filter((m) => m.puede).length}`], ["traba", "Qué te traba"]];

  return (
    <div className="cr">
      <div className="cr-tabs" role="tablist">
        {TABS.map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{l}</button>)}
      </div>

      {tab === "cursar" && (
        <>
          {!proximas.length && <p className="cr-vacio">Todavía no hay materias habilitadas. Marcá en el mapa lo que ya aprobaste.</p>}
          <div className="cr-lista">
            {visibles.map((m) => (
              <div key={m.id} className="cr-item">
                <div className="cr-cab"><b>{m.name}</b><span className={`cr-chip ${m.estado}`}>{ESTADO[m.estado]}</span></div>
                {m.falta.length > 0 && <Reqs falta={m.falta} />}
              </div>
            ))}
          </div>
          {proximas.length > 6 && <button type="button" className="cr-mas" onClick={() => setTodas(!todas)}>{todas ? "Ver menos" : `Ver las ${proximas.length}`}</button>}
        </>
      )}

      {tab === "rendir" && (
        <>
          {!rendir.length && <p className="cr-vacio">No tenés materias regulares esperando final.</p>}
          <div className="cr-lista">
            {rendir.map((m) => (
              <div key={m.id} className="cr-item">
                <div className="cr-cab"><b>{m.name}</b><span className={`cr-chip ${m.puede ? "ya" : "lejos"}`}>{m.puede ? "Podés rendirla" : "Todavía no"}</span></div>
                {m.falta.length > 0 && <Reqs falta={m.falta} />}
              </div>
            ))}
          </div>
        </>
      )}

      {tab === "traba" && (
        <>
          {!sel && <p className="cr-vacio">Marcá en el mapa qué estás cursando y te digo qué se traba si no la sacás.</p>}
          {sel && (
            <>
              <div className="cr-elegir">
                {enCurso.map((m) => <button key={m.id} type="button" className={m.id === sel.id ? "on" : ""} onClick={() => setElegida(m.id)}>{m.name}</button>)}
              </div>
              <b className="cr-titulo">{traba.length ? `Sin ${sel.name} se te traban ${traba.length} ${traba.length === 1 ? "materia" : "materias"}` : `${sel.name} no traba ninguna otra materia`}</b>
              {traba.map((t) => (
                <div key={t.id} className="cr-traba" style={{ paddingLeft: Math.min(3, t.nivel - 1) * 18 }}>
                  <i />
                  <div><b>{t.name}</b><small>{t.nivel === 1 ? "La pide directamente" : `Depende de ${t.via}`}</small></div>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
};

export { CarreraResumen };
