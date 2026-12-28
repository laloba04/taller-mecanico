# Arquitectura

Describe lo que existe hoy en el código (fases 0–7 y parte A de la fase 8). Lo que aún no está hecho se indica al final.

## Visión general

Aplicación Next.js 15 (App Router) con Supabase como base de datos y autenticación. Las páginas leen desde Server Components y las escrituras pasan por Server Actions. Hay dos rutas de API: la que genera el PDF de una orden (`/api/ordenes/{id}/{tipo}`) y la que pide a Groq el borrador con IA (`/api/ia/borrador`).

```mermaid
flowchart LR
  N[Navegador] --> M[src/middleware.ts<br/>refresca sesión y protege rutas]
  M --> P[Server Components<br/>lectura]
  M --> A[Server Actions<br/>validación con Zod]
  M --> R["/api/ordenes/{id}/{tipo}<br/>PDF (Route Handler)"]
  M --> IA["/api/ia/borrador<br/>borrador con IA (Route Handler)"]
  P --> S[src/lib/supabase/server.ts]
  A --> S
  R --> S
  IA --> S
  IA --> G[Groq<br/>solo marca, modelo, año y descripción]
  S --> DB[(Supabase<br/>Postgres con RLS y triggers)]
  S --> AU[Supabase Auth]
  M --> AU
```

## Carpetas

| Carpeta | Contenido |
|---|---|
| `src/app/(auth)/login` | Inicio de sesión y botón «Probar la demo» |
| `src/app/api/ordenes/[id]/[tipo]` | Route handler que genera el PDF de presupuesto o factura proforma |
| `src/app/api/ia/borrador` | Route handler que pide a Groq el borrador de una orden |
| `src/app/(app)` | Zona con sesión: `clientes`, `vehiculos`, `ordenes`, `historial` y `panel` |
| `src/components` | Componentes compartidos (`ListaResponsive`, `Buscador`, `BotonEliminar`…) |
| `src/lib` | Lógica sin interfaz, con sus tests al lado |
| `src/lib/supabase` | Clientes de servidor y navegador, configuración y tipos |
| `supabase/migrations` | Esquema, RLS y triggers en SQL versionado |

El cliente de navegador (`src/lib/supabase/client.ts`) está definido, pero ninguna pantalla lo usa todavía.

## Sesión y rutas

1. El middleware llama a `getUser()` en todas las rutas, y así refresca el token.
2. La única ruta pública es `/login`. Sin sesión, el resto redirige a `/login?siguiente=…`. Con sesión, `/login` redirige a `/panel`.
3. `src/app/(app)/layout.tsx` vuelve a comprobar el usuario, como segunda defensa.

`destinoSeguro` (`src/lib/rutas.ts`) solo acepta rutas internas en `siguiente`, para evitar redirecciones abiertas.

No hay registro: la app no tiene ninguna acción que cree cuentas, ni confirmación de email (`/auth/confirm` se retiró con él). Las cuentas las crea el administrador en Supabase. Quitarlo de la app no impide llamar directamente a Supabase Auth con la clave anon: para eso hay que desactivar las altas en el proyecto (prueba 21 de la fase 8 en [`pruebas-manuales.md`](pruebas-manuales.md)).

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

- Todas las tablas de `public` tienen `user_id`, RLS y políticas de select, insert, update y delete para `authenticated`. Las únicas excepciones son las tablas internas del límite de IA, en el esquema `privado` (ver [Esquema `privado`](#esquema-privado)).
- Las claves foráneas entre tablas incluyen `user_id`: no se puede enlazar una fila con otra de otro usuario.
- Los borrados van en cascada: cliente → vehículos → órdenes → líneas.
- La matrícula es única por usuario y solo admite `A-Z` y `0-9`.

### Triggers

| Trigger | Qué hace |
|---|---|
| `ordenes_actualizar_updated_at` | Actualiza `updated_at` |
| `ordenes_validar_estado` | Obliga a empezar en `recibido` y a avanzar de uno en uno, pone `fecha_entrega` al entregar y bloquea descripción, IVA y vehículo de una orden entregada |
| `lineas_orden_bloquear_entregada` | Impide añadir, cambiar o borrar líneas de una orden entregada |
| `proteger_usuario_demo` (en `auth.users`) | Impide cambiar la contraseña, el email, el teléfono o los metadatos del usuario demo (ver [Usuario demo](#usuario-demo)) |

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
| `ia.ts` | Borrador con IA: esquemas Zod, prompt, JSON Schema y llamada a Groq |
| `borradorCliente.ts` | Petición del navegador a `/api/ia/borrador` y lectura segura de la respuesta |
| `rutas.ts`, `navegacion.ts` | Rutas públicas y menú |
| `demo.ts` | Credenciales del usuario demo, leídas del entorno del servidor |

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

## Borrador con IA

La ficha de una orden no entregada tiene el botón «Proponer borrador con IA». Pide a Groq qué comprobar y qué piezas y mano de obra son probables. Es solo una sugerencia: no se guarda nada y no lleva precios.

1. **Petición:** el navegador (`src/lib/borradorCliente.ts`) hace `POST /api/ia/borrador` con `{ orden_id }` y nada más, con `redirect: "manual"`.
2. **Validación:** `esquemaPeticionBorrador` (Zod, `src/lib/ia.ts`) exige un JSON con un uuid y ninguna clave más; también se exige `Content-Type: application/json` y un cuerpo de menos de 1 KB. Si no, 400.
3. **Sesión:** la ruta no es pública: sin sesión, el middleware redirige a `/login`. La ruta vuelve a llamar a `getUser()` y responde 401 si no hay usuario.
4. **Solo órdenes del usuario:** la orden se lee en el servidor con `crearClienteServidor` (sin service role), con su vehículo (marca, modelo, año). Si la RLS no devuelve fila, 404 «Orden no encontrada.». Entregada → 409; sin descripción → 409 con otro mensaje.
5. **Clave:** si falta `GROQ_API_KEY` (solo en el servidor), 503 con un mensaje claro y sin llamar a nadie.
6. **Límite diario:** justo antes de llamar a Groq, la ruta consume una llamada con `supabase.rpc("consumir_llamada_ia")` (ver [Límite diario de IA](#límite-diario-de-ia)). Con `limite_usuario` o `limite_global` responde 429 con su mensaje; si la RPC falla o devuelve otra cosa, 500 «No se pudo comprobar el límite de uso.». En los dos casos no se llama a Groq. Los errores 400, 401, 404, 409 y 503 no consumen llamada.
7. **Llamada:** `pedirBorradorGroq` hace `fetch` a `https://api.groq.com/openai/v1/chat/completions` con el modelo `openai/gpt-oss-120b` (`MODELO_IA`), `response_format` `json_schema` con `strict: true` y un tiempo máximo de 15 s (`AbortSignal.timeout`, `TIEMPO_MAXIMO_IA_MS`).
8. **Datos que salen hacia Groq:** solo marca, modelo, año y la descripción de la orden. **Nunca** cliente, teléfono, email, matrícula, kilómetros ni ids (de la orden, del vehículo o del usuario). La ficha avisa de que no se escriban datos personales en la descripción.
9. **Delimitación:** las instrucciones van solo en el mensaje de sistema. La descripción va en el mensaje de usuario entre `<<<DESCRIPCION_DEL_TALLER>>>` y `<<<FIN_DESCRIPCION_DEL_TALLER>>>`; el sistema dice que ese texto es un dato y que no se siguen instrucciones que contenga. Las secuencias de tres o más `<` o `>` de la descripción se sustituyen por un espacio, para que no pueda cerrar el bloque.
10. **Validación de la respuesta:** el texto de `choices[0].message.content` se pasa por `JSON.parse` y por `esquemaBorradorIA` (Zod): `revisiones` (máx. 5 textos) y `lineas` (máx. 8, cada una con `tipo` `pieza` o `mano_obra`, `descripcion` y `cantidad`), con los límites de `src/lib/ordenes.ts` (`TIPOS_LINEA`, `DESCRIPCION_LINEA_MAXIMA`, cantidad > 0, máx. 2 decimales y ≤ 9.999,99). Si algo sobra o no cuadra, se rechaza la respuesta entera (no se recorta). El JSON Schema que se envía a Groq (`ESQUEMA_JSON_BORRADOR`) describe lo mismo, pero los límites se comprueban siempre con Zod.
11. **Códigos:** 400 petición no válida, 401 sin sesión, 404 orden no encontrada, 409 entregada o sin descripción, 429 límite diario de la app (de usuario o global) o límite de Groq, cada uno con su mensaje, 502 respuesta no válida o fallo de Groq (red u otro estado), 503 sin `GROQ_API_KEY`, 504 tiempo agotado, 500 si falla la consulta a la base de datos o la comprobación del límite. Los errores son JSON `{ error }` con mensajes fijos en español (`ERRORES_BORRADOR`), sin el texto de Groq ni trazas; el servidor solo registra el tipo de fallo, sin la clave ni el prompt. Todas las respuestas llevan `Cache-Control: no-store, private`.
12. **En la ficha:** `BorradorIA` muestra las revisiones y las líneas (con `ListaResponsive`) como texto. «Usar» copia tipo, descripción y cantidad al formulario «Añadir línea» con el precio vacío; la línea solo se guarda cuando el usuario pulsa «Añadir línea». La descripción de la orden no se toca.
13. **Sesión caducada en el navegador:** si la respuesta es una redirección (`opaqueredirect` o 3xx) o un 401, se muestra «Tu sesión ha caducado. Vuelve a iniciar sesión.» con enlace a `/login`. Antes de leer el cuerpo se comprueba que el `Content-Type` es JSON: el HTML de una página nunca se lee como JSON.

## Límite diario de IA

Limita el gasto en Groq. Migración: `supabase/migrations/20261224100547_limite_ia.sql`.

- **Límites:** 10 borradores al día para el usuario demo (`demo@taller.example`), 20 para el resto de usuarios y 80 entre todos. El día se cuenta en hora de Madrid (`now() at time zone 'Europe/Madrid'`).
- **Contadores:** `privado.uso_ia` (por usuario y día) y `privado.uso_ia_global` (por día).
- **RPC `public.consumir_llamada_ia()`:** única forma de tocar los contadores. Es `security definer`, la puede ejecutar `authenticated` (no `anon`) y toma el usuario de `auth.uid()`, nunca de un dato del cliente. Devuelve `ok`, `limite_usuario`, `limite_global` o `sin_sesion`.
- **Atómica:** bloquea con `for update` la fila global del día, así que las llamadas simultáneas van de una en una. Si caben los dos límites, suma 1 a los dos contadores en la misma transacción; si no, no suma nada.
- **Qué cuenta:** cada llamada cuenta aunque Groq falle después.
- El usuario no puede leer, modificar ni reiniciar los contadores (ni los suyos ni los de otros): solo puede llamar a la RPC.

## Esquema `privado`

- Lo crea la migración del límite de IA y lo usan las tres migraciones de la fase 8.
- La API de Supabase (PostgREST) solo publica `public` y `graphql_public`, así que lo que hay en `privado` no se puede ver ni llamar desde la app ni con la clave anon.
- `anon` y `authenticated` no tienen ningún permiso sobre el esquema (tampoco `usage`) ni sobre sus tablas y funciones.
- Contiene las tablas `uso_ia` y `uso_ia_global` (RLS activado y ninguna política: excepción nombrada en D08, [`DIRECTRICES.md`](../DIRECTRICES.md)), y las funciones `restaurar_datos_demo()` y `proteger_usuario_demo()`.

## Usuario demo

### Botón «Probar la demo»

- `credencialesDemo` (`src/lib/demo.ts`) lee `DEMO_EMAIL` y `DEMO_PASSWORD` en el servidor en cada llamada. Si falta alguna o está en blanco devuelve `null`.
- `/login` se renderiza en cada petición (`force-dynamic`) y solo usa ese resultado para decidir si muestra el botón y su aviso: los datos son ficticios, se restauran cada noche y no hay que escribir datos personales.
- El botón envía la Server Action `entrarEnDemo`, que ignora lo que mande el navegador, inicia la sesión con esas credenciales y redirige a `/panel`.
- Si faltan las variables no se llama a Supabase. Cualquier fallo devuelve el mismo mensaje fijo, sin email, contraseña ni mensaje original, y no se registra nada.
- Tras entrar, la sesión es la normal de Supabase: su cookie y el token sí identifican al usuario demo. Lo que no llega al navegador es la contraseña.

### Datos demo y restauración nocturna

Migración: `supabase/migrations/20261224101112_datos_demo.sql`.

- `privado.restaurar_datos_demo()` (`security definer`, propiedad de `postgres`, sin permiso de ejecución para `public`, `anon` ni `authenticated`) borra y vuelve a crear **solo** los datos del usuario demo.
- Busca al usuario demo por email. Si no existe, avisa con `raise notice` y no hace nada.
- Todos los `delete` van filtrados por el `user_id` del demo: órdenes (las líneas caen en cascada), vehículos y clientes.
- Crea 6 clientes, 8 vehículos y 15 órdenes, todo inventado (teléfonos `60000000X`, emails `@example.com`, matrículas con letras aún no emitidas que empiezan por Z). Reparto: 3 en `recibido`, 3 en `en_reparacion`, 2 en `listo` y 7 en `entregado`; todas al 21 % de IVA salvo una entregada al 10 %.
- Respeta los triggers: inserta las órdenes en `recibido`, añade las líneas y avanza el estado paso a paso. Las órdenes entregadas quedan con la fecha de la restauración, así que el panel siempre muestra facturación del mes. Las fechas de entrada van de hace 1 a hace 25 días.
- No toca el contador de IA del demo (es por día).
- `pg_cron` la ejecuta todos los días a las 03:00 UTC (tarea `restaurar-datos-demo`). La migración no la ejecuta: la primera carga se hace a mano.

### Protección del usuario demo

Migración: `supabase/migrations/20261224101144_proteger_usuario_demo.sql`.

- La contraseña del demo será pública. Con su sesión, cualquiera podría llamar directamente a Supabase Auth (`updateUser`) y cambiarla.
- El trigger `before update` `proteger_usuario_demo` en `auth.users` rechaza (`usuario_demo_protegido`) cualquier cambio del demo en `encrypted_password`, `email`, `email_change`, `phone`, `phone_change` y `raw_user_meta_data`. Auth devuelve error y no cambia nada.
- El inicio de sesión sigue funcionando: Auth solo actualiza columnas como `last_sign_in_at` y `updated_at`, que no se bloquean.
- Vía de escape del administrador, desde el editor SQL: `begin; set local app.permitir_cambio_demo = 'on'; update auth.users ...; commit;`.

## Calidad

- `npm run check` ejecuta lint, tipos, tests (Vitest) y build.
- GitHub Actions (`.github/workflows/ci.yml`) repite esos pasos en cada push y pull request, y pasa Gitleaks sobre todo el historial.
- Las reglas están en [`DIRECTRICES.md`](../DIRECTRICES.md) y los fallos que detectó Testing, en [`agentes.md`](agentes.md).

## Aún no existe

- Despliegue en Vercel y README final (fase 8).
- Rutas públicas para clientes, emails y búsqueda de casos parecidos: [`plan-fases-9-12.md`](plan-fases-9-12.md).
