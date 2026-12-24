-- Datos de demostración del usuario demo@taller.example y su restauración nocturna.
--
-- privado.restaurar_datos_demo() borra y vuelve a crear SOLO los datos del
-- usuario demo. Si no existe el usuario demo, no hace nada. No se puede
-- ejecutar desde la app ni con la clave anon: está en el esquema privado (la
-- API no lo publica) y no tiene permiso de ejecución para public, anon ni
-- authenticated. La ejecuta pg_cron cada noche.
--
-- Respeta los triggers de public.ordenes y public.lineas_orden: inserta las
-- órdenes en 'recibido', añade las líneas y luego avanza el estado paso a
-- paso. Las órdenes entregadas quedan con la fecha de la restauración, así
-- que el panel siempre muestra facturación del mes en curso.

create function privado.restaurar_datos_demo()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  demo uuid;
  ahora timestamptz := pg_catalog.now();
  -- clientes
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  c4 uuid := gen_random_uuid(); c5 uuid := gen_random_uuid(); c6 uuid := gen_random_uuid();
  -- vehículos
  v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid(); v3 uuid := gen_random_uuid();
  v4 uuid := gen_random_uuid(); v5 uuid := gen_random_uuid(); v6 uuid := gen_random_uuid();
  v7 uuid := gen_random_uuid(); v8 uuid := gen_random_uuid();
  -- órdenes
  o1 uuid := gen_random_uuid();  o2 uuid := gen_random_uuid();  o3 uuid := gen_random_uuid();
  o4 uuid := gen_random_uuid();  o5 uuid := gen_random_uuid();  o6 uuid := gen_random_uuid();
  o7 uuid := gen_random_uuid();  o8 uuid := gen_random_uuid();  o9 uuid := gen_random_uuid();
  o10 uuid := gen_random_uuid(); o11 uuid := gen_random_uuid(); o12 uuid := gen_random_uuid();
  o13 uuid := gen_random_uuid(); o14 uuid := gen_random_uuid(); o15 uuid := gen_random_uuid();
begin
  select u.id into demo
    from auth.users u
   where pg_catalog.lower(u.email) = 'demo@taller.example';

  if demo is null then
    raise notice 'restaurar_datos_demo: no existe el usuario demo; no se hace nada';
    return;
  end if;

  -- 1. Borrar SOLO los datos del demo. Las líneas se borran en cascada con
  --    sus órdenes (el trigger de líneas lo permite porque la orden ya no existe).
  delete from public.ordenes   where user_id = demo;
  delete from public.vehiculos where user_id = demo;
  delete from public.clientes  where user_id = demo;

  -- 2. Clientes (inventados).
  insert into public.clientes (id, user_id, nombre, telefono, email, notas) values
    (c1, demo, 'Lucía Ferrer Gómez',     '600000001', 'lucia.ferrer@example.com',   'Prefiere que la llamen por la tarde.'),
    (c2, demo, 'Andrés Molina Ruiz',     '600000002', 'andres.molina@example.com',  null),
    (c3, demo, 'Reparto Ejemplo S.L.',   '600000003', 'flota@reparto.example.com',  'Empresa con dos vehículos de reparto.'),
    (c4, demo, 'Carmen Ortega Prieto',   '600000004', null,                         null),
    (c5, demo, 'Javier Navarro Sáez',    '600000005', 'javier.navarro@example.com', 'Cliente desde 2019.'),
    (c6, demo, 'Elena Castillo Marín',   '600000006', 'elena.castillo@example.com', null);

  -- 3. Vehículos (matrículas inventadas con letras aún no emitidas, que
  --    empiezan por Z; formato válido: ^[A-Z0-9]+$).
  insert into public.vehiculos (id, user_id, cliente_id, matricula, marca, modelo, anio, kilometros) values
    (v1, demo, c1, '4821ZKM', 'Seat',       'Ibiza',   2016, 118400),
    (v2, demo, c2, '7315ZBC', 'Renault',    'Clio',    2019,  64200),
    (v3, demo, c3, '2290ZFT', 'Volkswagen', 'Golf',    2014, 187900),
    (v4, demo, c3, '5567ZRD', 'Citroën',    'Berlingo',2020,  95300),
    (v5, demo, c4, '1043ZNP', 'Toyota',     'Corolla', 2022,  31800),
    (v6, demo, c5, '8876ZSX', 'Ford',       'Focus',   2012, 214500),
    (v7, demo, c5, '3419ZCV', 'Peugeot',    '308',     2017, 102700),
    (v8, demo, c6, '6652ZMB', 'Dacia',      'Sandero', 2021,  48900);

  -- 4. Órdenes, todas en 'recibido' (único estado permitido al crear).
  insert into public.ordenes (id, user_id, vehiculo_id, descripcion, iva_porcentaje, fecha_entrada) values
    -- quedarán en 'recibido'
    (o1,  demo, v2, 'Ruido metálico al frenar en la rueda delantera izquierda.',                21, ahora - interval '1 day'),
    (o2,  demo, v5, 'Revisión de los 30.000 km: aceite, filtros y niveles.',                     21, ahora - interval '2 days'),
    (o3,  demo, v8, 'El aire acondicionado no enfría.',                                          21, ahora - interval '1 day'),
    -- quedarán en 'en_reparacion'
    (o4,  demo, v3, 'Patina el embrague al acelerar en marchas largas.',                         21, ahora - interval '5 days'),
    (o5,  demo, v6, 'Cambio de correa de distribución y bomba de agua por kilometraje.',         21, ahora - interval '4 days'),
    (o6,  demo, v4, 'Testigo de batería encendido y arranque débil por las mañanas.',            21, ahora - interval '3 days'),
    -- quedarán en 'listo'
    (o7,  demo, v1, 'Preparar para la ITV: luces, escobillas y emisiones.',                      21, ahora - interval '6 days'),
    (o8,  demo, v7, 'Vibración en el volante a partir de 100 km/h.',                             21, ahora - interval '7 days'),
    -- quedarán en 'entregado'
    (o9,  demo, v2, 'Cambio de neumáticos delanteros y alineación.',                             21, ahora - interval '12 days'),
    (o10, demo, v3, 'Fuga de aceite bajo el motor.',                                             21, ahora - interval '15 days'),
    (o11, demo, v5, 'Cambio de pastillas y discos delanteros.',                                  21, ahora - interval '18 days'),
    (o12, demo, v6, 'Ruido en el escape y olor a gases en el habitáculo.',                       21, ahora - interval '20 days'),
    (o13, demo, v1, 'Amortiguadores traseros desgastados.',                                      21, ahora - interval '22 days'),
    (o14, demo, v4, 'Dirección dura al girar en parado.',                                        21, ahora - interval '25 days'),
    (o15, demo, v8, 'Sustitución de bombilla de cruce y reglaje de faros.',                      10, ahora - interval '10 days');

  -- 5. Líneas (antes de entregar: el trigger no deja añadirlas después).
  --    cantidad en unidades u horas; precio en céntimos, sin IVA.
  insert into public.lineas_orden (user_id, orden_id, tipo, descripcion, cantidad, precio_unitario_centimos) values
    (demo, o1,  'mano_obra', 'Diagnóstico del sistema de frenos',              0.50,  4000),
    (demo, o2,  'pieza',     'Aceite 5W30 (litros)',                           4.50,   950),
    (demo, o2,  'pieza',     'Filtro de aceite',                               1.00,  1290),
    (demo, o2,  'pieza',     'Filtro de aire',                                 1.00,  1650),
    (demo, o2,  'mano_obra', 'Revisión y cambio de filtros',                   1.00,  4000),
    (demo, o3,  'mano_obra', 'Diagnóstico de climatización',                   0.50,  4000),
    (demo, o4,  'pieza',     'Kit de embrague',                                1.00, 28950),
    (demo, o4,  'mano_obra', 'Sustitución de embrague',                        5.00,  4000),
    (demo, o5,  'pieza',     'Kit de distribución con bomba de agua',          1.00, 21400),
    (demo, o5,  'pieza',     'Anticongelante (litros)',                        5.00,   480),
    (demo, o5,  'mano_obra', 'Cambio de distribución',                         4.50,  4000),
    (demo, o6,  'pieza',     'Batería 70 Ah',                                  1.00, 11500),
    (demo, o6,  'mano_obra', 'Comprobación de carga y cambio de batería',      0.75,  4000),
    (demo, o7,  'pieza',     'Escobillas delanteras',                          2.00,  1450),
    (demo, o7,  'pieza',     'Bombilla H7',                                    2.00,   890),
    (demo, o7,  'mano_obra', 'Revisión pre-ITV',                               1.00,  4000),
    (demo, o8,  'mano_obra', 'Equilibrado de ruedas',                          4.00,  1200),
    (demo, o8,  'mano_obra', 'Revisión de rótulas y silentblocks',             1.00,  4000),
    (demo, o9,  'pieza',     'Neumático 205/55 R16',                           2.00,  8900),
    (demo, o9,  'mano_obra', 'Montaje, equilibrado y alineación',              1.00,  4500),
    (demo, o10, 'pieza',     'Junta del cárter',                               1.00,  2350),
    (demo, o10, 'pieza',     'Aceite 5W40 (litros)',                           5.00,   950),
    (demo, o10, 'mano_obra', 'Sustitución de junta y cambio de aceite',        2.00,  4000),
    (demo, o11, 'pieza',     'Juego de pastillas delanteras',                  1.00,  5400),
    (demo, o11, 'pieza',     'Disco de freno delantero',                       2.00,  4800),
    (demo, o11, 'mano_obra', 'Cambio de pastillas y discos',                   1.50,  4000),
    (demo, o12, 'pieza',     'Silencioso intermedio',                          1.00,  9800),
    (demo, o12, 'pieza',     'Abrazaderas de escape',                          2.00,   650),
    (demo, o12, 'mano_obra', 'Sustitución de tramo de escape',                 1.50,  4000),
    (demo, o13, 'pieza',     'Amortiguador trasero',                           2.00,  6700),
    (demo, o13, 'mano_obra', 'Sustitución de amortiguadores',                  2.00,  4000),
    (demo, o14, 'pieza',     'Líquido de dirección (litros)',                  1.00,  1500),
    (demo, o14, 'pieza',     'Bomba de dirección asistida',                    1.00, 18900),
    (demo, o14, 'mano_obra', 'Sustitución de bomba y purgado',                 2.50,  4000),
    (demo, o15, 'pieza',     'Bombilla H4',                                    1.00,   790),
    (demo, o15, 'mano_obra', 'Reglaje de faros',                               0.50,  4000);

  -- 6. Avanzar estados paso a paso (las únicas transiciones permitidas).
  update public.ordenes set estado = 'en_reparacion'
   where user_id = demo
     and id in (o4, o5, o6, o7, o8, o9, o10, o11, o12, o13, o14, o15);

  update public.ordenes set estado = 'listo'
   where user_id = demo
     and id in (o7, o8, o9, o10, o11, o12, o13, o14, o15);

  update public.ordenes set estado = 'entregado'
   where user_id = demo
     and id in (o9, o10, o11, o12, o13, o14, o15);
end;
$$;

revoke execute on function privado.restaurar_datos_demo() from public, anon, authenticated;

-- Restauración nocturna con pg_cron (03:00 UTC).
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'restaurar-datos-demo',
  '0 3 * * *',
  $cron$select privado.restaurar_datos_demo()$cron$
);
