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
5. Historial por matrícula + panel
6. PDF presupuesto/factura
7. Borrador de orden con IA (Groq)
8. Datos demo + Vercel público + README final
9. Solicitudes de presupuesto
10. Seguimiento público + aviso por email
11. Casos parecidos con IA
12. DevSecOps

Detalle de las fases 9–12 en docs/plan-fases-9-12.md. No se empiezan hasta tener la fase 8 desplegada.

Estado actual: Fase 4 terminada (órdenes con estados, líneas, IVA y total; CI en verde y pruebas manuales en `docs/pruebas-manuales.md`). Corregidos los desplegables y la actualización perdida al editar una orden (`docs/problemas.md`), sin nada pendiente de la Fase 4. **Fase 5 (historial por matrícula + panel) empezada.** Historial por matrícula y panel hechos (facturación = entregado en el mes actual, hora de España); faltan las pruebas manuales de la Fase 5 antes de marcarla. Si la app no carga datos, comprobar si Supabase ha pausado el proyecto por inactividad y pedir al usuario que lo reactive. Nota: `next dev` usa `.next-dev` y `next build` usa `.next`.
