-- Límite diario de llamadas a la IA (borrador de orden).
--
-- 10 llamadas al día para el usuario demo, 20 para el resto y 80 entre todos.
-- El día se cuenta en hora de Madrid.
--
-- Excepción a D08 (DIRECTRICES.md): privado.uso_ia y privado.uso_ia_global son
-- tablas internas. Tienen RLS activado y NINGUNA política a propósito: si los
-- usuarios pudieran escribir en ellas, podrían poner su contador a 0. Están
-- fuera de public (la API no publica el esquema privado), sin permisos para
-- anon ni authenticated, y solo las modifica public.consumir_llamada_ia(),
-- que es security definer.

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

create table privado.uso_ia (
  user_id uuid not null references auth.users (id) on delete cascade,
  dia date not null,
  llamadas int not null default 0,
  constraint uso_ia_pkey primary key (user_id, dia),
  constraint uso_ia_llamadas_positivas check (llamadas >= 0)
);

create table privado.uso_ia_global (
  dia date not null,
  llamadas int not null default 0,
  constraint uso_ia_global_pkey primary key (dia),
  constraint uso_ia_global_llamadas_positivas check (llamadas >= 0)
);

alter table privado.uso_ia enable row level security;
alter table privado.uso_ia_global enable row level security;

revoke all on table privado.uso_ia from public, anon, authenticated;
revoke all on table privado.uso_ia_global from public, anon, authenticated;

-- Consume una llamada del usuario actual si cabe en los dos límites.
-- Devuelve 'ok', 'limite_usuario', 'limite_global' o 'sin_sesion'.
-- Atómica: el "for update" sobre la fila global del día pone en fila las
-- llamadas simultáneas; los dos contadores se suben en la misma transacción
-- y, si no caben, no se sube ninguno.
create function public.consumir_llamada_ia()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hoy date := (pg_catalog.now() at time zone 'Europe/Madrid')::date;
  es_demo boolean;
  limite int;
  usadas_global int;
  usadas int;
begin
  if uid is null then
    return 'sin_sesion';
  end if;

  select pg_catalog.lower(u.email) = 'demo@taller.example'
    into es_demo
    from auth.users u
   where u.id = uid;

  limite := case when coalesce(es_demo, false) then 10 else 20 end;

  insert into privado.uso_ia_global (dia) values (hoy)
    on conflict (dia) do nothing;

  select g.llamadas into usadas_global
    from privado.uso_ia_global g
   where g.dia = hoy
     for update;

  if usadas_global >= 80 then
    return 'limite_global';
  end if;

  insert into privado.uso_ia (user_id, dia) values (uid, hoy)
    on conflict (user_id, dia) do nothing;

  select u.llamadas into usadas
    from privado.uso_ia u
   where u.user_id = uid and u.dia = hoy
     for update;

  if usadas >= limite then
    return 'limite_usuario';
  end if;

  update privado.uso_ia
     set llamadas = llamadas + 1
   where user_id = uid and dia = hoy;

  update privado.uso_ia_global
     set llamadas = llamadas + 1
   where dia = hoy;

  return 'ok';
end;
$$;

revoke execute on function public.consumir_llamada_ia() from public, anon;
grant execute on function public.consumir_llamada_ia() to authenticated;
