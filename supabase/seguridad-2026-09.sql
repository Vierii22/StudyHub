-- ============================================================
-- SEGURIDAD + LIMPIEZA (2026-09-18) — correr UNA VEZ en
-- Supabase -> SQL Editor -> pegar todo -> Run.
-- Se puede correr de nuevo sin romper nada (todo es "si no existe").
--
-- 1. Registro de ataques (tabla security_events)
-- 2. Límites a la tabla feedback (tamaño y cantidad)
-- 3. RLS automático para toda tabla nueva ("ninguna tabla pública
--    por defecto")
-- 4. Borrar las 13 tablas muertas (reemplaza a limpieza.sql)
-- ============================================================


-- ── 1. REGISTRO DE SEGURIDAD ─────────────────────────────────
-- Lo escribe solo el servidor (api/_seguridad.js, con service_role):
-- intentos sin sesión, sin secreto, límites superados, pedidos
-- gigantes. RLS activo y SIN políticas: desde el navegador nadie la
-- lee ni la escribe. Se consulta con `npm run seguridad`.
create table if not exists security_events (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  tipo       text not null check (char_length(tipo) <= 60),
  ruta       text check (char_length(ruta) <= 120),
  metodo     text check (char_length(metodo) <= 10),
  ip         text check (char_length(ip) <= 64),
  pais       text check (char_length(pais) <= 8),
  agente     text check (char_length(agente) <= 200),
  detalle    jsonb not null default '{}'::jsonb
);
create index if not exists security_events_fecha on security_events (created_at desc);
alter table security_events enable row level security;


-- ── 2. FEEDBACK: tamaño y cantidad ───────────────────────────
-- Verificado el 2026-09-18: un usuario logueado podía guardar un
-- mensaje de 500.000 caracteres y mandar cientos seguidos (llenar la
-- base). Ahora: mensaje hasta 4000 caracteres y máximo 10 por hora.
alter table feedback drop constraint if exists feedback_tamanos;
alter table feedback add constraint feedback_tamanos check (
  char_length(message) between 1 and 4000
  and (contact is null or char_length(contact) <= 200)
  and (section is null or char_length(section) <= 60)
);

create or replace function feedback_limite_por_hora()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and (
    select count(*) from feedback
     where user_id = auth.uid() and created_at > now() - interval '1 hour'
  ) >= 10 then
    raise exception 'Demasiados envíos de feedback seguidos. Probá en un rato.';
  end if;
  return new;
end;
$$;
revoke all on function feedback_limite_por_hora() from public, anon, authenticated;

drop trigger if exists feedback_limite on feedback;
create trigger feedback_limite
  before insert on feedback
  for each row execute function feedback_limite_por_hora();


-- ── 3. RLS AUTOMÁTICO EN TABLAS NUEVAS ───────────────────────
-- En Supabase, una tabla creada por SQL nace SIN RLS: expuesta a
-- cualquiera con la clave pública hasta que alguien se acuerde de
-- activarlo. Esto lo activa solo en cada tabla nueva del esquema
-- public (sin políticas = cerrada hasta que se escriban).
create or replace function forzar_rls_en_tablas_nuevas()
returns event_trigger
language plpgsql
as $$
declare obj record;
begin
  for obj in
    select * from pg_event_trigger_ddl_commands()
     where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
       and schema_name = 'public'
  loop
    execute format('alter table %s enable row level security', obj.object_identity);
  end loop;
end;
$$;

do $$
begin
  drop event trigger if exists forzar_rls;
  create event trigger forzar_rls on ddl_command_end
    when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
    execute function forzar_rls_en_tablas_nuevas();
exception when insufficient_privilege then
  raise notice 'Tu plan de Supabase no deja crear el disparador: el resto se aplicó igual. Recordá activar RLS a mano en cada tabla nueva.';
end $$;


-- ── 4. TABLAS MUERTAS ────────────────────────────────────────
-- La app usa solo: app_data, push_subscriptions, feedback, ai_usage
-- y security_events. Estas 13 son restos del esquema original, del
-- bot de Telegram (dado de baja) y de una gamificación que nunca se
-- conectó. Hay copia de lo poco que tenían (1 fila de profiles, 7 de
-- telegram) en backups/ de la carpeta del proyecto, fuera de GitHub.
drop table if exists subjects        cascade;
drop table if exists tasks           cascade;
drop table if exists missions        cascade;
drop table if exists calendar_events cascade;
drop table if exists diary_entries   cascade;
drop table if exists energy_log      cascade;
drop table if exists kitchen         cascade;
drop table if exists finances        cascade;
drop table if exists casa            cascade;
drop table if exists ocio            cascade;
drop table if exists profiles        cascade;
drop table if exists telegram_links  cascade;
drop table if exists telegram_state  cascade;


-- ── Comprobación: deberían quedar exactamente estas 5 tablas ──
select table_name,
       (select relrowsecurity from pg_class where relname = table_name and relnamespace = 'public'::regnamespace) as rls_activo
  from information_schema.tables
 where table_schema = 'public' and table_type = 'BASE TABLE'
 order by table_name;
