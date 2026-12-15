-- ============================================================
-- Topes de IA por mes (FacuDeck, 2026-11).
-- 1) Plan de cada alumno (gratis / pase / pro). Solo lo escribe el
--    servidor (después, el aviso de pago). El alumno solo puede LEER el suyo.
-- 2) Usos de IA por alumno, por mes y por tipo (chat, voz, simulacro…).
-- 3) Usos totales del mes de toda la app: el "tope de gasto" para no
--    perder plata en los meses gratis.
-- Correr UNA VEZ en Supabase → SQL Editor. Se puede volver a correr sin romper nada.
-- Mientras la variable IA_TOPES_ACTIVOS no esté en "1" en Vercel, el servidor
-- NO usa nada de esto (se comporta igual que antes).
-- ============================================================

create table if not exists public.suscripciones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'gratis' check (plan in ('gratis', 'pase', 'pro')),
  vence timestamptz,                -- null = no vence (solo para 'gratis')
  actualizado timestamptz not null default now()
);
alter table public.suscripciones enable row level security;
drop policy if exists "leer mi plan" on public.suscripciones;
create policy "leer mi plan" on public.suscripciones for select using (auth.uid() = user_id);
-- Sin políticas de insert/update/delete: el navegador no puede cambiarse el plan.

create table if not exists public.ia_uso_mensual (
  user_id uuid not null references auth.users(id) on delete cascade,
  mes text not null,                -- 'AAAA-MM' en hora de Argentina
  tipo text not null,               -- 'chat' | 'voz' | 'simulacro' | 'mazo' | 'pdf'
  usos int not null default 0,
  primary key (user_id, mes, tipo)
);
alter table public.ia_uso_mensual enable row level security;
drop policy if exists "leer mis usos" on public.ia_uso_mensual;
create policy "leer mis usos" on public.ia_uso_mensual for select using (auth.uid() = user_id);

create table if not exists public.ia_uso_global (
  mes text primary key,
  usos int not null default 0
);
alter table public.ia_uso_global enable row level security;   -- sin políticas: solo el servidor

-- Plan vigente de un alumno ('gratis' si no tiene o si se le venció).
create or replace function public.plan_vigente(p_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select plan from suscripciones where user_id = p_user_id and plan <> 'gratis' and (vence is null or vence > now())),
    'gratis');
$$;

-- Cuenta un uso si hay cupo. Todo en una operación (dos pedidos a la vez no pasan los dos).
-- p_max = -1 → sin tope para el alumno. p_max_global = 0 → sin tope global.
-- Devuelve {"ok": true/false, "motivo": null|"tope_usuario"|"tope_global", "usos": n, "plan": "..."}
create or replace function public.usar_cuota_ia(p_user_id uuid, p_tipo text, p_max int, p_max_global int)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_mes text := to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM');
  v_usos int; v_global int;
begin
  insert into ia_uso_global (mes) values (v_mes) on conflict (mes) do nothing;
  select usos into v_global from ia_uso_global where mes = v_mes for update;
  if p_max_global > 0 and v_global >= p_max_global then
    return json_build_object('ok', false, 'motivo', 'tope_global', 'usos', null);
  end if;

  insert into ia_uso_mensual (user_id, mes, tipo) values (p_user_id, v_mes, p_tipo) on conflict do nothing;
  select usos into v_usos from ia_uso_mensual where user_id = p_user_id and mes = v_mes and tipo = p_tipo for update;
  if p_max >= 0 and v_usos >= p_max then
    return json_build_object('ok', false, 'motivo', 'tope_usuario', 'usos', v_usos);
  end if;

  update ia_uso_mensual set usos = usos + 1 where user_id = p_user_id and mes = v_mes and tipo = p_tipo;
  update ia_uso_global set usos = usos + 1 where mes = v_mes;
  return json_build_object('ok', true, 'motivo', null, 'usos', v_usos + 1);
end;
$$;

revoke all on function public.plan_vigente(uuid) from public, anon, authenticated;
revoke all on function public.usar_cuota_ia(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.plan_vigente(uuid) to service_role;
grant execute on function public.usar_cuota_ia(uuid, text, int, int) to service_role;

-- Para mirar el gasto del mes (correr a mano cuando quieras):
--   select * from ia_uso_global order by mes desc;
--   select tipo, sum(usos) from ia_uso_mensual where mes = to_char(now(), 'YYYY-MM') group by tipo;
