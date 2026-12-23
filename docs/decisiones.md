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

## El middleware no toca `/auth/*`
- **Decisión:** esas rutas salen del middleware antes de crear el cliente de Supabase.
- **Motivo:** refrescar ahí la sesión podía borrar la cookie que necesita la confirmación del email. Ver [`problemas.md`](problemas.md).
- **Dónde:** `src/middleware.ts`, `src/lib/rutas.ts`, commit `64f1092`.

## `/auth/confirm` acepta dos formatos de enlace
- **Decisión:** admite `token_hash` + `type` y también `code` (PKCE), con prioridad para el primero.
- **Motivo:** `token_hash` no depende de cookies; `code` es lo que envía la plantilla de correo por defecto de Supabase.
- **Dónde:** `src/lib/confirmacion.ts`, `src/app/auth/confirm/route.ts`.

## Los errores internos no llegan al usuario
- **Decisión:** los códigos de error se traducen a mensajes fijos en español. En la confirmación de email, el servidor registra solo el tipo de fallo, sin tokens ni datos personales.
- **Dónde:** `src/lib/busqueda.ts` (`mensajeErrorBD`), `src/lib/confirmacion.ts`, D17.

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
