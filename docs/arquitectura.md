# Arquitectura

Describe lo que existe hoy en el código (fases 0–4 y el historial de la fase 5). Lo que aún no está hecho se indica al final.

## Visión general

Aplicación Next.js 15 (App Router) con Supabase como base de datos y autenticación. No hay una API propia: las páginas leen desde Server Components y las escrituras pasan por Server Actions.

```mermaid
flowchart LR
  N[Navegador] --> M[src/middleware.ts<br/>refresca sesión y protege rutas]
  M --> P[Server Components<br/>lectura]
  M --> A[Server Actions<br/>validación con Zod]
  M --> C["/auth/confirm<br/>confirma el email"]
  P --> S[src/lib/supabase/server.ts]
  A --> S
  C --> S
  S --> DB[(Supabase<br/>Postgres con RLS y triggers)]
  S --> AU[Supabase Auth]
  M --> AU
```

## Carpetas

| Carpeta | Contenido |
|---|---|
| `src/app/(auth)/login` | Inicio de sesión y registro |
| `src/app/auth/confirm` | Route handler que confirma el email del registro |
| `src/app/(app)` | Zona con sesión: `clientes`, `vehiculos`, `ordenes`, `historial` y `panel` (este último, provisional) |
| `src/components` | Componentes compartidos (`ListaResponsive`, `Buscador`, `BotonEliminar`…) |
| `src/lib` | Lógica sin interfaz, con sus tests al lado |
| `src/lib/supabase` | Clientes de servidor y navegador, configuración y tipos |
| `supabase/migrations` | Esquema, RLS y triggers en SQL versionado |

El cliente de navegador (`src/lib/supabase/client.ts`) está definido, pero ninguna pantalla lo usa todavía.

## Sesión y rutas

1. El middleware deja pasar `/auth/*` sin tocar la sesión.
2. En el resto de rutas llama a `getUser()`, que refresca el token.
3. Sin sesión, redirige a `/login?siguiente=…`. Con sesión, `/login` redirige a `/panel`.
4. `src/app/(app)/layout.tsx` vuelve a comprobar el usuario, como segunda defensa.

`destinoSeguro` (`src/lib/rutas.ts`) solo acepta rutas internas en `siguiente`, para evitar redirecciones abiertas.

El registro envía un correo cuyo enlace vuelve a `/auth/confirm`, que acepta `token_hash` + `type` o `code` (PKCE).

## Cómo se guarda un dato

1. El formulario (componente de cliente) envía la Server Action.
2. La acción valida con Zod. Si falla, devuelve los errores por campo y los valores escritos.
3. Se escribe con el cliente de servidor, que usa la sesión del usuario: la RLS decide qué filas puede tocar.
4. Si la base de datos rechaza la operación, `mensajeErrorBD` (`src/lib/busqueda.ts`) traduce el código a un mensaje en español, sin mostrar el original.
5. Se revalidan las páginas afectadas y, si procede, se redirige.

## Modelo de datos

```mermaid
erDiagram
  clientes ||--o{ vehiculos : tiene
  vehiculos ||--o{ ordenes : recibe
  ordenes ||--o{ lineas_orden : contiene
  clientes {
    uuid id PK
    uuid user_id FK
    text nombre
    text telefono
    text email
    text notas
  }
  vehiculos {
    uuid id PK
    uuid user_id FK
    uuid cliente_id FK
    text matricula
    text marca
    text modelo
    int anio
    int kilometros
  }
  ordenes {
    uuid id PK
    uuid user_id FK
    uuid vehiculo_id FK
    text estado
    text descripcion
    int iva_porcentaje
    timestamptz fecha_entrada
    timestamptz fecha_entrega
  }
  lineas_orden {
    uuid id PK
    uuid user_id FK
    uuid orden_id FK
    text tipo
    text descripcion
    numeric cantidad
    int precio_unitario_centimos
  }
```

- Todas las tablas tienen `user_id`, RLS y políticas de select, insert, update y delete para `authenticated`.
- Las claves foráneas entre tablas incluyen `user_id`: no se puede enlazar una fila con otra de otro usuario.
- Los borrados van en cascada: cliente → vehículos → órdenes → líneas.
- La matrícula es única por usuario y solo admite `A-Z` y `0-9`.

### Triggers

| Trigger | Qué hace |
|---|---|
| `ordenes_actualizar_updated_at` | Actualiza `updated_at` |
| `ordenes_validar_estado` | Obliga a empezar en `recibido` y a avanzar de uno en uno, pone `fecha_entrega` al entregar y bloquea descripción, IVA y vehículo de una orden entregada |
| `lineas_orden_bloquear_entregada` | Impide añadir, cambiar o borrar líneas de una orden entregada |

## Lógica de negocio (`src/lib`)

| Archivo | Responsabilidad |
|---|---|
| `calculos.ts` | Importes, IVA y totales en céntimos |
| `estados.ts` | Estados de la orden y sus transiciones |
| `matricula.ts` | Normalizar y validar matrículas |
| `historial.ts` | Búsqueda por matrícula, orden de las órdenes y total de las entregadas |
| `ordenes.ts`, `clientes.ts`, `vehiculos.ts`, `auth.ts` | Esquemas de validación y utilidades de cada parte |
| `formularios.ts` | Tipos y conversiones comunes de formularios |
| `busqueda.ts` | Escapado de búsquedas y traducción de errores de base de datos |
| `formato.ts` | Euros, cantidades y fechas en español |
| `rutas.ts`, `navegacion.ts`, `confirmacion.ts` | Rutas públicas, menú y confirmación de email |

## Historial por matrícula

`/historial?matricula=…` es un Server Component con un formulario GET (`Buscador` con `parametro="matricula"`), así que funciona sin JavaScript.

1. `interpretarBusquedaMatricula` (`src/lib/historial.ts`) normaliza la entrada con `normalizarMatricula`: `1234 bcd` y `1234-BCD` buscan `1234BCD`. Si está vacía muestra una ayuda; si no es válida, un error, y no consulta.
2. Una sola consulta pide el vehículo por matrícula exacta (`eq`), con su cliente y todas sus órdenes y líneas embebidas. La RLS limita el resultado a los datos del usuario; la matrícula es única por usuario.
3. `ordenarHistorial` ordena las órdenes de la más reciente a la más antigua (fecha de entrada y, a igualdad, de creación). El total de cada una sale de `totalesOrdenSeguros`.
4. `totalEntregadas` suma con `sumarCentimos` (`calculos.ts`, BigInt) los totales con IVA de las órdenes entregadas. Si alguna tiene datos no válidos no se suma y se avisa.
5. Si la consulta falla se muestra un mensaje genérico en la página, sin detalles de la base de datos.

La ficha del vehículo enlaza a su historial con «Ver historial» (`hrefHistorial`).

## Calidad

- `npm run check` ejecuta lint, tipos, tests (Vitest) y build.
- GitHub Actions (`.github/workflows/ci.yml`) repite esos pasos en cada push y pull request, y pasa Gitleaks sobre todo el historial.
- Las reglas están en [`DIRECTRICES.md`](../DIRECTRICES.md) y los fallos que detectó Testing, en [`agentes.md`](agentes.md).

## Aún no existe

- Panel: su página solo muestra un texto provisional (fase 5).
- PDF, borrador con IA y despliegue en Vercel (fases 6–8).
- Rutas públicas para clientes, emails y búsqueda de casos parecidos: [`plan-fases-9-12.md`](plan-fases-9-12.md).
