import { z } from "zod";
import { esquemaBorradorIA, type BorradorIA } from "./iaRespuesta";

/** Ruta que genera el borrador (solo en servidor). */
export const RUTA_BORRADOR_IA = "/api/ia/borrador";

export const MENSAJE_SESION_CADUCADA = "Tu sesión ha caducado. Vuelve a iniciar sesión.";
export const MENSAJE_ERROR_GENERICO = "No se pudo obtener el borrador. Inténtalo de nuevo.";
export const MENSAJE_SIN_CONEXION =
  "No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";

export type ResultadoBorradorCliente =
  | { tipo: "ok"; borrador: BorradorIA }
  | { tipo: "sesion_caducada" }
  | { tipo: "error"; mensaje: string };

/** Lo que se usa de `Response` (así los tests pueden simular un `opaqueredirect`). */
export type RespuestaHttp = Pick<Response, "type" | "status" | "ok" | "headers" | "json">;

const esquemaError = z.object({ error: z.string().trim().min(1).max(300) });

function esJson(respuesta: RespuestaHttp): boolean {
  const tipo = respuesta.headers.get("content-type") ?? "";
  return /^application\/json\s*(;|$)/i.test(tipo);
}

/**
 * Interpreta la respuesta de `POST /api/ia/borrador` pedida con `redirect: "manual"`.
 *
 * - Redirección (el middleware manda a /login) o 401 → sesión caducada.
 * - Si no es JSON (p. ej. el HTML de una página), error genérico: nunca se lee como JSON.
 * - Error con JSON → el mensaje de la ruta. Éxito → borrador validado con Zod.
 */
export async function leerRespuestaBorrador(
  respuesta: RespuestaHttp,
): Promise<ResultadoBorradorCliente> {
  if (
    respuesta.type === "opaqueredirect" ||
    respuesta.status === 401 ||
    (respuesta.status >= 300 && respuesta.status < 400)
  ) {
    return { tipo: "sesion_caducada" };
  }
  if (!esJson(respuesta)) return { tipo: "error", mensaje: MENSAJE_ERROR_GENERICO };

  let cuerpo: unknown;
  try {
    cuerpo = await respuesta.json();
  } catch {
    return { tipo: "error", mensaje: MENSAJE_ERROR_GENERICO };
  }

  if (!respuesta.ok) {
    const error = esquemaError.safeParse(cuerpo);
    return { tipo: "error", mensaje: error.success ? error.data.error : MENSAJE_ERROR_GENERICO };
  }

  const borrador = esquemaBorradorIA.safeParse(cuerpo);
  if (!borrador.success) return { tipo: "error", mensaje: MENSAJE_ERROR_GENERICO };
  return { tipo: "ok", borrador: borrador.data };
}

/** Pide el borrador de la orden. Nunca lanza. */
export async function pedirBorrador(
  ordenId: string,
  fetchCliente: typeof fetch = fetch,
): Promise<ResultadoBorradorCliente> {
  let respuesta: Response;
  try {
    respuesta = await fetchCliente(RUTA_BORRADOR_IA, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ orden_id: ordenId }),
      redirect: "manual",
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    return { tipo: "error", mensaje: MENSAJE_SIN_CONEXION };
  }
  return leerRespuestaBorrador(respuesta);
}
