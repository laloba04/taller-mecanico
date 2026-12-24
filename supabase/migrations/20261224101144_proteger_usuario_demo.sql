-- Protege al usuario demo (contraseña pública) frente a cambios de contraseña,
-- email, teléfono o metadatos (raw_user_meta_data) hechos directamente contra
-- Supabase Auth con su sesión.
--
-- Supabase no tiene un Auth Hook que se ejecute antes de modificar un usuario,
-- así que se usa un trigger before update en auth.users (mecanismo que la
-- documentación de Supabase presenta en "User Management > Using triggers").
-- El inicio de sesión sigue funcionando: solo se bloquean estas columnas.
--
-- Vía de escape para el administrador, desde el editor SQL:
--   begin; set local app.permitir_cambio_demo = 'on'; update auth.users ...; commit;

create function privado.proteger_usuario_demo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.lower(old.email) = 'demo@taller.example'
     and coalesce(pg_catalog.current_setting('app.permitir_cambio_demo', true), '') <> 'on'
     and (
          new.encrypted_password is distinct from old.encrypted_password
       or new.email is distinct from old.email
       or coalesce(new.email_change, '') is distinct from coalesce(old.email_change, '')
       or new.phone is distinct from old.phone
       or coalesce(new.phone_change, '') is distinct from coalesce(old.phone_change, '')
       or new.raw_user_meta_data is distinct from old.raw_user_meta_data
     ) then
    raise exception using
      errcode = 'P0001',
      message = 'usuario_demo_protegido';
  end if;
  return new;
end;
$$;

revoke execute on function privado.proteger_usuario_demo() from public, anon, authenticated;

create trigger proteger_usuario_demo
  before update on auth.users
  for each row
  execute function privado.proteger_usuario_demo();
