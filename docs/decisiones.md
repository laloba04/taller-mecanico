# Decisiones técnicas

Decisiones que ya están en el código, con el motivo que consta en los comentarios, las directrices o el historial de git.

## La seguridad de los datos la da la RLS
- **Decisión:** cada tabla tiene `user_id` y políticas que solo permiten acceder a las filas propias. La app no usa la service role key.
- **Detalle:** las políticas usan `(select auth.uid()) = user_id`, que equivale a `auth.uid() = user_id` pero se evalúa una sola vez por consulta (recomendación de Supabase).
- **Dónde:** `supabase/migrations/20261124000000_esquema_inicial.sql`, `.claude/agents/develop.md`.

## Claves foráneas con `user_id`
- **Decisión:** las relaciones entre tablas usan `(x_id, user_id)` en lugar de solo `x_id`.
- **Motivo:** impide enlazar filas de otro usuario.
- **Dónde:** `20261124000000_esquema_inicial.sql`.

## Dinero en céntimos enteros
- **Decisión:** los importes se guardan y calculan en céntimos, solo en `calculos.ts`, con `BigInt`. Cada línea se redondea al céntimo y los ,5 van hacia arriba. El IVA se calcula sobre la base imponible.
- **Motivo:** evitar errores de coma flotante y pérdida de precisión.
- **Dónde:** `src/lib/calculos.ts`, D10, commit `9385c47`.

## Los estados se controlan en la app y en la base de datos
- **Decisión:** `estados.ts` define las transiciones y un trigger las vuelve a comprobar. También es la base de datos la que pone `fecha_entrega`.
- **Motivo:** que no se puedan saltar estados ni cambiar una orden entregada aunque no se pase por la app.
- **Dónde:** `src/lib/estados.ts`, `20261125000000_transiciones_orden.sql`, D11, commit `ff6e7c0`.

## Cambios simultáneos en una orden
- **Decisión:** control de concurrencia optimista. Al editar el IVA o la descripción, el `update` exige que `updated_at` sea el que vio el usuario. Al avanzar el estado, exige que la orden siga en el estado que vio. Si no, se pide recargar la página.
- **Por qué `updated_at` y no una columna de versión:** ya existe y un trigger lo cambia en cada modificación, así que no hace falta una migración. Se envía como texto exacto, porque `Date` perdería los microsegundos.
- **Motivo:** que dos cambios a la vez no se pisen.
- **Dónde:** `src/app/(app)/ordenes/actions.ts`, `src/app/(app)/ordenes/FormularioOrden.tsx`.

## Matrícula siempre normalizada
- **Decisión:** se guarda y se busca en mayúsculas y sin espacios, guiones ni puntos. La base de datos lo refuerza con una restricción.
- **Motivo:** que `1234 bcd` y `1234-BCD` sean el mismo vehículo.
- **Dónde:** `src/lib/matricula.ts`, D12, commit `b127764`.

## El middleware no toca `/auth/*` (retirada)
- **Decisión:** esas rutas salían del middleware antes de crear el cliente de Supabase.
- **Motivo:** refrescar ahí la sesión podía borrar la cookie que necesitaba la confirmación del email. Ver [`problemas.md`](problemas.md).
- **Dónde:** commit `64f1092`. Se retiró en la fase 8 con el registro: ya no hay rutas `/auth/*` y la única pública es `/login`.

## `/auth/confirm` acepta dos formatos de enlace (retirada)
- **Decisión:** admitía `token_hash` + `type` y también `code` (PKCE), con prioridad para el primero.
- **Motivo:** `token_hash` no depende de cookies; `code` es lo que envía la plantilla de correo por defecto de Supabase.
- **Dónde:** la ruta y `src/lib/confirmacion.ts` se eliminaron en la fase 8 con el registro.

## Los errores internos no llegan al usuario
- **Decisión:** los códigos de error se traducen a mensajes fijos en español. El botón de la demo usa un único mensaje para cualquier fallo.
- **Dónde:** `src/lib/busqueda.ts` (`mensajeErrorBD`), `src/lib/auth.ts` (`mensajeErrorAuth`), `src/lib/demo.ts`, D17.

## Carpetas de build separadas
- **Decisión:** `next dev` escribe en `.next-dev` y `next build` en `.next`.
- **Motivo:** que `npm run check` no rompa el servidor de desarrollo en marcha.
- **Dónde:** `next.config.ts`, commit `4a50917`.

## Tarjetas en móvil, tabla en escritorio
- **Decisión:** todos los listados usan `ListaResponsive`.
- **Motivo:** la app está pensada para usarse en el móvil.
- **Dónde:** `src/components/ListaResponsive.tsx`, D14, commit `5f6295c`.

## Un agente programa y otro revisa
- **Decisión:** Develop implementa y Testing comprueba las directrices sin poder editar archivos. El orquestador reparte las tareas y hace los commits.
- **Dónde:** `CLAUDE.md`, `.claude/agents/`, commit `042c1b5`.

## Facturación del panel
- **Decisión:** «Facturado» en el panel es la suma con IVA de las órdenes entregadas cuya `fecha_entrega` cae en el mes actual, calculado en hora de España (`Europe/Madrid`), no en UTC. Las órdenes con datos no válidos no suman y se avisa.
- **Motivo:** decidido por el usuario el 2026-12-23. Una entrega el día 1 a las 00:30 hora española es de ese mes.
- **Dónde:** `src/lib/panel.ts` (`mesActual`, `facturacionMes`), `src/app/(app)/panel/page.tsx`.

## Borrador con IA desde la ficha de la orden
- **Decisión:** el borrador se pide desde la ficha de una orden ya creada (y no entregada), no en el alta. El navegador solo envía el id de la orden; la ruta la carga en el servidor con la sesión del usuario y la RLS.
- **Motivo:** así el cliente no puede mandar a la IA textos o datos que no sean los de su orden, y una orden de otro usuario da 404 como en el resto de la app.
- **Sin precios:** la IA propone qué comprobar y qué piezas y mano de obra hacen falta, con cantidades, pero no precios: los pone el taller. «Usar» rellena el formulario de línea con el precio vacío y no se guarda nada hasta que el usuario pulsa «Añadir línea» (D16).
- **Datos que se envían a Groq:** solo marca, modelo, año y descripción de la orden. Nunca cliente, teléfono, email, matrícula, kilómetros ni ids. La descripción va delimitada como datos, separada de las instrucciones, y la ficha avisa de que no se escriban datos personales en ella.
- **Respuesta:** `json_schema` con `strict: true` y, aun así, validación completa con Zod; si algo no cuadra se rechaza entera (502), no se recorta.
- **Dónde:** `src/lib/ia.ts`, `src/app/api/ia/borrador/route.ts`, `src/app/(app)/ordenes/BorradorIA.tsx`, `docs/arquitectura.md`.

## Tablas internas sin políticas (excepción a D08)
- **Decisión:** los contadores del límite de IA (`privado.uso_ia` y `privado.uso_ia_global`) tienen RLS activado y ninguna política. Es una excepción a D08 aceptada por el usuario el 2026-12-24, solo para tablas nombradas una a una en la directriz.
- **Motivo:** si el usuario pudiera escribir en su contador, podría ponerlo a 0 y saltarse el límite. Por eso solo los modifica `public.consumir_llamada_ia()`, que es `security definer` y toma el usuario de `auth.uid()`.
- **Condiciones:** fuera de `public` (en `privado`, que la API no publica), RLS activado, sin políticas y sin ningún permiso para `anon` ni `authenticated`. Se comprueba en la base que un usuario normal no puede leerlas, modificarlas ni borrarlas. Una tabla nueva solo entra en la excepción si se añade a la lista de D08.
- **Dónde:** `supabase/migrations/20261224100547_limite_ia.sql`, [`DIRECTRICES.md`](../DIRECTRICES.md) (D08).

## Fechas de entrega del demo
- **Decisión:** al restaurar los datos demo, las órdenes entregadas quedan con la fecha de entrega de la restauración. No se desactiva ningún trigger.
- **Motivo:** decidido por el usuario el 2026-12-24. El trigger `ordenes_validar_estado` pone `fecha_entrega` al entregar y no deja fijarla a mano; desactivarlo abriría una puerta a saltarse las reglas de estados. Como la restauración es diaria, el panel siempre muestra facturación del mes.
- **Dónde:** `supabase/migrations/20261224101112_datos_demo.sql`.

## Trigger en `auth.users` para proteger al demo
- **Decisión:** un trigger `before update` en `auth.users` rechaza los cambios de contraseña, email, teléfono y metadatos (`raw_user_meta_data`) del usuario demo, cuya contraseña será pública.
- **Por qué no otras opciones (documentación de Supabase):**
  - *Require reauthentication when changing password*: no se pide si la sesión se creó en las últimas 24 horas, que es el caso de un visitante que acaba de entrar; además, el código se envía al email del demo, que no es un buzón real.
  - *Require current password when changing password*: la contraseña actual es pública, así que no protege nada.
  - *Auth Hooks*: ninguno se ejecuta antes de modificar un usuario, así que no pueden bloquear el cambio.
  - La página *User Management › Using triggers* presenta los triggers en `auth.users` como la forma admitida de reaccionar a cambios, y avisa de que el error de un trigger hace fallar la operación de Auth, que es el efecto que se busca.
- **Detalle:** el inicio de sesión sigue funcionando porque solo se bloquean esas columnas. El administrador puede hacer cambios desde el editor SQL con `set local app.permitir_cambio_demo = 'on'`.
- **Dónde:** `supabase/migrations/20261224101144_proteger_usuario_demo.sql`.

## Registro cerrado
- **Decisión:** la app no permite crear cuentas. Se eliminó la acción de servidor `registrarse`, no solo su pestaña, y con ella la confirmación de email, que no tenía otro uso (no hay recuperación de contraseña ni invitaciones).
- **Motivo:** decidido por el usuario el 2026-12-28, antes de publicar la app. Una Server Action se puede llamar aunque la interfaz no la muestre.
- **Límite:** la clave anon es pública, así que el alta directa contra Supabase Auth solo se cierra desactivando «Allow new users to sign up» en el proyecto.
- **Dónde:** `src/app/(auth)/login/`, `src/lib/auth.ts`, `src/lib/rutas.ts`.

## La demo se abre desde el servidor
- **Decisión:** el botón «Probar la demo» llama a una Server Action sin credenciales en la petición. El servidor lee `DEMO_EMAIL` y `DEMO_PASSWORD`; la página solo decide si muestra el botón.
- **Motivo:** se entra con un clic y la contraseña no aparece en el HTML, en el JavaScript ni en las respuestas. Si faltan las variables, no hay botón y el resto del login funciona igual.
- **Sin logs:** los fallos no se registran, para no arriesgarse a escribir las credenciales. A cambio, si la demo falla, hay que mirar los registros de Auth en Supabase.
- **Dónde:** `src/lib/demo.ts`, `src/app/(auth)/login/actions.ts` (`entrarEnDemo`), `src/app/(auth)/login/AccesoDemo.tsx`.
