import { supabase } from '../supabase.js';

/* ============================================================
   Llamada a /api/chat CON el token de sesión. El backend rechaza
   cualquier pedido sin token válido (antes cualquiera podía usar
   nuestra cuota de Gemini desde afuera).
   Vive acá y no en aiPrompt.js para que el prompt quede sin
   dependencias del navegador y se pueda testear en Node.
   ============================================================ */
/* tipo: 'chat' (Hubby, por defecto) | 'voz' | 'simulacro' | 'mazo' | 'pdf'.
   El servidor cuenta los usos por mes según el plan (api/_topes.js). */
export async function askAI({ systemPrompt, messages, tipo = 'chat' }) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('sin-sesion');

  const resp = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ systemPrompt, messages, tipo }),
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(json.error || 'error');
    err.motivo = json.motivo || null;   /* 'tope_usuario' | 'tope_global' | 'pro' | 'pronto' */
    err.cupo = json.max != null ? { usos: json.usos, max: json.max, plan: json.plan } : null;
    throw err;
  }
  return json;
}
