import {
  ERRORES_BORRADOR,
  esquemaPeticionBorrador,
  pedirBorradorGroq,
  type ErrorBorrador,
} from "@/lib/ia";
import { crearClienteServidor } from "@/lib/supabase/server";

/**
 * POST /api/ia/borrador `{ orden_id }` → `{ revisiones, lineas }` (D16).
 *
 * - Sin sesión, el middleware redirige a /login (la ruta no es pública); aquí
 *   se vuelve a comprobar la sesión por si acaso (401).
 * - La orden se lee con la sesión del usuario: la RLS solo devuelve sus filas.
 *   Si no hay fila (no existe o es de otro usuario) se responde 404.
 * - Justo antes de llamar a Groq se consume una llamada del límite diario con
 *   la RPC `consumir_llamada_ia` (10 al día el demo, 20 el resto, 80 entre
 *   todos; ver `supabase/migrations/20261224100547_limite_ia.sql`). Los
 *   errores 400, 401, 404, 409 y 503 no consumen llamada. Si no se puede
 *   comprobar el límite, no se llama a Groq.
 * - A Groq solo van marca, modelo, año y descripción (ver `src/lib/ia.ts`).
 * - Solo es un borrador: no se guarda nada; el usuario decide qué usar.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cuerpo máximo admitido: `{ "orden_id": "<uuid>" }` ocupa unos 50 bytes. */
const TAMANO_MAXIMO_CUERPO = 1024;

const CABECERAS_PRIVADAS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
} as const;

function error(tipo: ErrorBorrador): Response {
  const { estado, mensaje } = ERRORES_BORRADOR[tipo];
  return Response.json({ error: mensaje }, { status: estado, headers: CABECERAS_PRIVADAS });
}

/** Cuerpo JSON de la petición, o null si no es JSON o es demasiado grande. */
async function leerCuerpo(peticion: Request): Promise<unknown> {
  const tipo = peticion.headers.get("content-type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(tipo)) return null;
  const texto = await peticion.text();
  if (texto.length > TAMANO_MAXIMO_CUERPO) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export async function POST(peticion: Request): Promise<Response> {
  const cuerpo = esquemaPeticionBorrador.safeParse(await leerCuerpo(peticion));
  if (!cuerpo.success) return error("peticion_no_valida");
  const { orden_id } = cuerpo.data;

  const supabase = await crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return error("sin_sesion");

  const { data: orden, error: errorBD } = await supabase
    .from("ordenes")
    .select("estado, descripcion, vehiculos(marca, modelo, anio)")
    .eq("id", orden_id)
    .maybeSingle();
  if (errorBD) return error("error_bd");
  if (!orden) return error("no_encontrada");
  if (orden.estado === "entregado") return error("entregada");
  const descripcion = orden.descripcion?.trim() ?? "";
  if (descripcion === "") return error("sin_descripcion");

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return error("sin_clave");

  // Atómica en la BD: cuenta aunque Groq falle después (se limita el gasto en Groq).
  const { data: limite, error: errorLimite } = await supabase.rpc("consumir_llamada_ia");
  if (errorLimite) return error("error_limite");
  if (limite === "limite_usuario") return error("limite_usuario");
  if (limite === "limite_global") return error("limite_global");
  if (limite !== "ok") return error("error_limite");

  const resultado = await pedirBorradorGroq(
    {
      marca: orden.vehiculos?.marca ?? null,
      modelo: orden.vehiculos?.modelo ?? null,
      anio: orden.vehiculos?.anio ?? null,
      descripcion,
    },
    { apiKey },
  );
  if (!resultado.ok) {
    // Aviso genérico: sin la clave, el prompt ni el texto de Groq.
    console.warn(`[ia/borrador] Groq: ${resultado.error}`);
    return error(resultado.error);
  }

  return Response.json(resultado.borrador, { status: 200, headers: CABECERAS_PRIVADAS });
}
