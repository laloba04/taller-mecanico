# Arquitectura

Describe lo que existe hoy en el código (fases 0–6). Lo que aún no está hecho se indica al final.

## Visión general

Aplicación Next.js 15 (App Router) con Supabase como base de datos y autenticación. Las páginas leen desde Server Components y las escrituras pasan por Server Actions. La única ruta de API es la que genera el PDF de una orden (`/api/ordenes/{id}/{tipo}`).

```mermaid
flowchart LR
  N[Navegador] --> M[src/middleware.ts<br/>refresca sesión y protege rutas]
  M --> P[Server Components<br/>lectura]
  M --> A[Server Actions<br/>validación con Zod]
  M --> C["/auth/confirm<br/>confirma el email"]
  M --> R["/api/ordenes/{id}/{tipo}<br/>PDF (Route Handler)"]
  P --> S[src/lib/supabase/server.ts]
  A --> S
  C --> S
  R --> S
  S --> DB[(Supabase<br/>Postgres con RLS y triggers)]
  S --> AU[Supabase Auth]
  M --> AU
```

## Carpetas

| Carpeta | Contenido |
|---|---|
| `src/app/(auth)/login` | Inicio de sesión y registro |
| `src/app/auth/confirm` | Route handler que confirma el email del registro |
| `src/app/api/ordenes/[id]/[tipo]` | Route handler que genera el PDF de presupuesto o factura proforma |
| `src/app/(app)` | Zona con sesión: `clientes`, `vehiculos`, `ordenes`, `historial` y `panel` |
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
| `documentos.ts` | Contenido del PDF: tipo permitido según el estado, filas, desglose y nombre del archivo |
| `historial.ts` | Búsqueda por matrícula, orden de las órdenes y total de las entregadas |
| `panel.ts` | Límites del mes en hora de España, aviso del listado de listas y facturación del mes |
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

## Panel

`/panel` es la página a la que se llega tras iniciar sesión. Es un Server Component sin JavaScript de cliente.

1. `mesActual` (`src/lib/panel.ts`) calcula el mes en curso en hora de España (`Europe/Madrid`), no en UTC: inicio a las 00:00 del día 1 (incluido) y fin a las 00:00 del día 1 del mes siguiente (excluido), con su nombre («diciembre de 2026»). La fecha actual se pasa como parámetro, así que los tests prueban los bordes del mes en invierno, en verano y en el cambio de año.
2. Tres consultas en paralelo, todas limitadas por la RLS a los datos del usuario:
   - **Órdenes abiertas:** recuento exacto en la base de datos (`count: "exact", head: true`) de las no entregadas, sin descargar filas.
   - **Listas para entregar:** las órdenes en estado `listo`, de la más antigua a la más reciente por fecha de entrada, con su recuento exacto. Solo se descargan las `LIMITE_LISTAS` (50) más antiguas; si hay más, `avisoListas` añade «Se muestran las N más antiguas de M».
   - **Facturado en el mes:** las entregadas con `fecha_entrega` dentro del mes, con su recuento exacto.
3. `facturacionMes` (`panel.ts`) suma con IVA las entregadas del mes usando `totalEntregadas` (`historial.ts`, que calcula con `calculos.ts`). Las que tienen datos no válidos no suman y se avisa. Si el recuento de la base de datos supera las filas recibidas (por el tope de filas de Supabase), se avisa de que el total puede estar incompleto. Si la suma no cabe en un entero seguro, la cifra es «—» y se explica.
4. La cifra de listas enlaza a `/ordenes?estado=listo`. Las otras dos no enlazan: el listado no tiene un filtro de «no entregadas» ni por mes.
5. Debajo, las órdenes listas con `ListaResponsive` (entrada con enlace a la orden, matrícula, cliente y total).
6. Si alguna consulta falla se muestra un mensaje genérico, sin detalles de la base de datos.

## PDF de presupuesto y factura

`GET /api/ordenes/{id}/{tipo}` (`src/app/api/ordenes/[id]/[tipo]/route.ts`) devuelve el PDF de una orden. Se genera solo en el servidor (`runtime = "nodejs"`) con `@react-pdf/renderer`; el navegador no carga la librería. La ficha de la orden enlaza a «Descargar presupuesto (PDF)» o «Descargar factura (PDF)» según el estado.

1. **Sesión:** la ruta no es pública. Sin sesión, el middleware redirige a `/login` como cualquier otra.
2. **Validación:** `esquemaPeticionDocumento` (Zod) exige un uuid y `presupuesto` o `factura`. Si no, 400 sin consultar.
3. **Solo órdenes del usuario:** una sola consulta con `crearClienteServidor` (sesión del usuario, sin service role) lee la orden con su vehículo, cliente y líneas (ordenadas como en la ficha). La RLS solo devuelve filas propias: si no hay fila, porque no existe o es de otro usuario, responde 404 «Orden no encontrada.» sin más detalle. Si la consulta falla, 500 con un mensaje genérico.
4. **Tipo según el estado:** `prepararDocumento` (`src/lib/documentos.ts`) solo permite el presupuesto en órdenes no entregadas y la factura en las entregadas. Si no corresponde, 409 con un mensaje claro y sin PDF.
5. **Importes:** salen de `totalesOrdenSeguros` e `importeLineaSeguro` (`calculos.ts`), las mismas funciones que la ficha, y se formatean con `formatEuro`. Si algún importe no se puede calcular (o la factura no tiene fecha de entrega válida), 422 y no se genera el PDF.
6. **Contenido:** encabezado neutro «Taller mecánico», tipo y referencia (8 primeros caracteres del id), fechas (del presupuesto y de entrada; de entrada y de entrega en la factura), cliente (nombre, teléfono, email), vehículo (matrícula, marca y modelo, año, kilómetros), descripción, líneas y desglose (piezas, mano de obra, base imponible, IVA con su % y total). La factura sale como «Factura proforma» con el aviso «Documento sin validez fiscal» (`AVISO_SIN_VALIDEZ_FISCAL`), porque no hay datos fiscales ni numeración correlativa: ver [`problemas.md`](problemas.md).
7. **Respuesta:** `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="factura-1234BCD-2026-12-23.pdf"` (fecha de entrega en la factura y de emisión en el presupuesto, en hora de España) y `Cache-Control: no-store, private`, porque son datos privados.
8. **Fuente:** Helvetica, estándar de PDF (no se incrusta ni se descarga). Su codificación WinAnsi cubre acentos, ñ, ü, «», — y €. Sin corte de palabras con guion, para no partir emails ni modelos.

## Calidad

- `npm run check` ejecuta lint, tipos, tests (Vitest) y build.
- GitHub Actions (`.github/workflows/ci.yml`) repite esos pasos en cada push y pull request, y pasa Gitleaks sobre todo el historial.
- Las reglas están en [`DIRECTRICES.md`](../DIRECTRICES.md) y los fallos que detectó Testing, en [`agentes.md`](agentes.md).

## Aún no existe

- Borrador con IA y despliegue en Vercel (fases 7–8).
- Rutas públicas para clientes, emails y búsqueda de casos parecidos: [`plan-fases-9-12.md`](plan-fases-9-12.md).
