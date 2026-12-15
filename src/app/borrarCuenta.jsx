import React from 'react';
import { supabase } from '../supabase.js';

/* ============================================================
   BORRAR MI CUENTA (Configuración → Cuenta). Pide escribir BORRAR.
   El borrado lo hace el servidor (api/borrar-cuenta.js) con la sesión
   del alumno; recién cuando responde OK se limpia este dispositivo.
   ============================================================ */
const BorrarCuenta = () => {
  const [abierto, setAbierto] = React.useState(false);
  const [texto, setTexto] = React.useState("");
  const [ocupado, setOcupado] = React.useState(false);
  const [error, setError] = React.useState("");

  const borrar = async () => {
    if (texto !== "BORRAR" || ocupado) return;
    setOcupado(true); setError("");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw new Error("Volvé a iniciar sesión para borrar tu cuenta.");
      const r = await fetch("/api/borrar-cuenta", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirmar: "BORRAR" }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "No pudimos borrar la cuenta. Probá de nuevo en unos minutos.");
      /* la cuenta ya no existe: se limpia el dispositivo y se vuelve al inicio */
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      try { localStorage.clear(); } catch {}
      window.location.replace("/");
    } catch (e) {
      setError(e.message || "No pudimos borrar la cuenta.");
      setOcupado(false);
    }
  };

  return (
    <div className="borrar-cuenta">
      {!abierto ? (
        <button type="button" className="link-peligro" onClick={() => setAbierto(true)}>Borrar mi cuenta</button>
      ) : (
        <>
          <b>Borrar mi cuenta. Esto no se puede deshacer.</b>
          <ul>
            <li>Se borran tus materias, tareas, notas, calendario y archivos subidos.</li>
            <li>Se borra tu usuario: para volver vas a tener que registrarte de nuevo.</li>
          </ul>
          <label>
            <span>Escribí BORRAR para confirmar</span>
            <input className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="BORRAR" autoCapitalize="characters" autoComplete="off" />
          </label>
          {error && <p className="borrar-error">{error}</p>}
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="btn-borrar" disabled={texto !== "BORRAR" || ocupado} onClick={borrar}>{ocupado ? "Borrando…" : "Borrar para siempre"}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAbierto(false); setTexto(""); setError(""); }}>Mejor no</button>
          </div>
        </>
      )}
    </div>
  );
};

export { BorrarCuenta };
