# Taller mecánico

App web para gestionar un taller: clientes, vehículos, órdenes de trabajo (estados, piezas, mano de obra, IVA), historial por matrícula, panel, PDF de presupuesto/factura y borrador de orden con IA. Cada usuario solo ve sus datos (RLS).

## Stack
Next.js 15 (App Router, TS estricto) · Tailwind 4 · Supabase (`@supabase/ssr`) · Zod · Vitest · @react-pdf/renderer · Groq · Vercel.

## Comandos
- `npm run dev` — desarrollo (http://localhost:3000)
- `npm run lint` — ESLint (0 errores, 0 avisos)
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Vitest
- `npm run build` — build de producción
- `npm run check` — los cuatro anteriores en orden

## Estructura
- `src/app/` rutas (`(auth)/login`, `(app)/panel`, `clientes`, `vehiculos`, `ordenes`, `historial`, `api/`)
- `src/components/` UI reutilizable
- `src/lib/` lógica pura y testeable (`calculos.ts`, `estados.ts`, `matricula.ts`, `formato.ts`, `ia.ts`)
- `src/lib/supabase/` clientes servidor/navegador
- `supabase/migrations/` SQL versionado (esquema + RLS)
- Tests: `*.test.ts(x)` junto al archivo que prueban

## Equipo de agentes
- **Orquestador (sesión principal):** sigue el plan, reparte tareas, registra y hace commits. No programa funcionalidades.
- **develop** (`.claude/agents/develop.md`): implementa + tests.
- **testing** (`.claude/agents/testing.md`): verifica `DIRECTRICES.md` y ejecuta `npm run check`. No edita.

Flujo por tarea: develop → testing → (si RECHAZADO) informe a develop → repetir → APROBADO → anotar fallos en `docs/agentes.md` → commit convencional (`feat:`, `fix:`, `test:`, `chore:`, `docs:`), uno por funcionalidad.
Nada está terminado sin `npm run check` en verde y veredicto APROBADO.

## Reglas
- Secretos solo en `.env.local` (los agentes no lo leen ni lo editan) y en Vercel. `.env.example` sin valores.
- Parar al final de cada fase para revisión del usuario. Pedir permiso antes de crear recursos externos.
- Supabase: usar el proyecto existente `taller-mecanico` del usuario.
- En las tareas de seguridad, el paso Ataca lo hace Maria: el orquestador prepara la lista de pruebas y espera sus resultados. Nunca crear cuentas externas (SonarQube Cloud, Snyk, API de Anthropic) ni configurar secretos: pedírmelo a mí.

## Plan por fases
0. Base y agentes ✅
1. Supabase (esquema + RLS) + CI en GitHub ✅
2. Auth + layout móvil ✅
3. Clientes y vehículos ✅
4. Órdenes de trabajo (estados, líneas, IVA, total) ✅
5. Historial por matrícula + panel ✅
6. PDF presupuesto/factura ✅
7. Borrador de orden con IA (Groq) ✅
8. Datos demo + Vercel público + README final. **Antes de publicar el usuario demo hace falta un límite de llamadas a la IA por usuario** (`/api/ia/borrador`), para que nadie gaste la cuota de Groq.
9. Solicitudes de presupuesto
10. Seguimiento público + aviso por email
11. Casos parecidos con IA
12. DevSecOps

Detalle de las fases 9–12 en docs/plan-fases-9-12.md. No se empiezan hasta tener la fase 8 desplegada.

Estado actual: Fase 7 terminada (borrador con IA en la ficha de la orden; las 11 pruebas manuales en `docs/pruebas-manuales.md`, la 1 cubierta con test automático y la 10 y la 11 hechas por el usuario). Limitación abierta: la prompt injection puede cambiar el contenido del borrador aunque Zod lo dé por válido (ver `docs/problemas.md`). Orden de prueba de la Fase 7: `bc1fe042`. **Fase 8, parte A terminada** (la fase 8 completa no: falta la parte B, Vercel y README final). Tareas 1 a 5 (cierre de sesión local, límite de IA, datos demo con pg_cron y protección del usuario demo; las tres migraciones aplicadas y comprobadas, ver `docs/pruebas-manuales.md`). Tarea 6 hecha: sin registro en la app y botón «Probar la demo» en el login (`DEMO_EMAIL` y `DEMO_PASSWORD`, solo en el servidor). Altas de usuarios desactivadas en Supabase. Las 21 pruebas de la parte A están cerradas (la 16, cubierta con test automático). **Siguiente: parte B, sin empezar; nada de Vercel hasta que el usuario lo pida.** Las órdenes `65fb58a4` (cuenta A) y `48f5b8d9` (cuenta B) son órdenes de prueba de aislamiento: no entregarlas ni borrarlas. Si la app no carga datos, comprobar si Supabase ha pausado el proyecto por inactividad y pedir al usuario que lo reactive. Nota: `next dev` usa `.next-dev` y `next build` usa `.next`.
