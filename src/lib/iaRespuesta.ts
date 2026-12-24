import { z } from "zod";
import { cantidadACentesimas } from "./calculos";
import { CANTIDAD_MAXIMA_CENTESIMAS, DESCRIPCION_LINEA_MAXIMA, TIPOS_LINEA } from "./ordenes";

/**
 * Respuesta del borrador con IA (D16): la validan el servidor (lo que devuelve Groq) y el
 * navegador (lo que devuelve `/api/ia/borrador`). Sin el prompt ni la llamada a Groq, que
 * están en `ia.ts` y solo se usan en el servidor.
 */

export const MAX_REVISIONES_IA = 5;
export const MAX_LINEAS_IA = 8;

const textoIA = z.string().trim().min(1).max(DESCRIPCION_LINEA_MAXIMA);

/** Cantidad en unidades u horas: > 0, máximo 2 decimales y dentro del límite de las líneas. */
const cantidadIA = z
  .number()
  .positive()
  .refine((valor) => {
    const centesimas = cantidadACentesimas(valor);
    return centesimas !== null && centesimas >= 1 && centesimas <= CANTIDAD_MAXIMA_CENTESIMAS;
  });

export const esquemaLineaIA = z.strictObject({
  tipo: z.enum(TIPOS_LINEA),
  descripcion: textoIA,
  cantidad: cantidadIA,
});

/** Respuesta de la IA (y de la ruta en caso de éxito). */
export const esquemaBorradorIA = z.strictObject({
  revisiones: z.array(textoIA).max(MAX_REVISIONES_IA),
  lineas: z.array(esquemaLineaIA).max(MAX_LINEAS_IA),
});

export type LineaIA = z.infer<typeof esquemaLineaIA>;
export type BorradorIA = z.infer<typeof esquemaBorradorIA>;

/** Texto de la cantidad para el formulario de línea (1.5 → "1,5"). */
export function cantidadParaFormulario(cantidad: number): string {
  return String(cantidad).replace(".", ",");
}
