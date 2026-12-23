import { esquemaPeticionDocumento, prepararDocumento, type OrdenDocumento } from "@/lib/documentos";
import { crearClienteServidor } from "@/lib/supabase/server";
import { renderizarDocumento } from "./DocumentoPdf";

/**
 * GET /api/ordenes/{id}/{presupuesto|factura} → PDF de la orden.
 *
 * - Sin sesión, el middleware redirige a /login (la ruta no es pública).
 * - La orden se lee con la sesión del usuario: la RLS solo devuelve sus filas.
 *   Si no hay fila (no existe o es de otro usuario) se responde 404 sin más.
 * - El PDF se genera aquí, en el servidor; el navegador solo lo descarga.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS_PRIVADAS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
} as const;

function error(estado: number, mensaje: string): Response {
  return new Response(mensaje, {
    status: estado,
    headers: { ...CABECERAS_PRIVADAS, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ id: string; tipo: string }> },
): Promise<Response> {
  const peticion = esquemaPeticionDocumento.safeParse(await params);
  if (!peticion.success) {
    return error(400, "Petición no válida: revisa la orden y el tipo de documento.");
  }
  const { id, tipo } = peticion.data;

  const supabase = await crearClienteServidor();
  const { data, error: errorBD } = await supabase
    .from("ordenes")
    .select(
      "id, estado, descripcion, iva_porcentaje, fecha_entrada, fecha_entrega, vehiculos(matricula, marca, modelo, anio, kilometros, clientes(nombre, telefono, email)), lineas_orden(tipo, descripcion, cantidad, precio_unitario_centimos, created_at, id)",
    )
    .eq("id", id)
    .order("created_at", { referencedTable: "lineas_orden" })
    .order("id", { referencedTable: "lineas_orden" })
    .maybeSingle();

  if (errorBD) return error(500, "No se pudo cargar la orden. Inténtalo de nuevo.");
  if (!data) return error(404, "Orden no encontrada.");

  const orden: OrdenDocumento = data;
  const resultado = prepararDocumento(orden, tipo, new Date());
  if (!resultado.ok) {
    return error(resultado.error === "tipo_no_permitido" ? 409 : 422, resultado.mensaje);
  }

  let pdf: Buffer;
  try {
    pdf = await renderizarDocumento(resultado.datos);
  } catch {
    return error(500, "No se pudo generar el PDF. Inténtalo de nuevo.");
  }

  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      ...CABECERAS_PRIVADAS,
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${resultado.datos.nombreArchivo}"`,
      "Content-Length": String(pdf.length),
    },
  });
}
