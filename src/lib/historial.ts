/**
 * Historial por matrícula: interpretar la búsqueda, ordenar las órdenes y
 * sumar lo facturado. Los importes se calculan en `calculos.ts` (D10).
 */
import { sumarCentimos, totalesOrdenSeguros, type LineaCalculo } from "./calculos";
import type { EstadoOrden } from "./estados";
import { esMatriculaValida, normalizarMatricula } from "./matricula";

/** Longitud máxima del texto buscado que se devuelve para mostrarlo en la página. */
const LONGITUD_MAXIMA_TEXTO = 100;

export type BusquedaMatricula =
  | { tipo: "vacia" }
  | { tipo: "invalida"; texto: string }
  | { tipo: "valida"; matricula: string; texto: string };

/**
 * Interpreta `?matricula=` (D12): sin texto → "vacia"; si tras normalizar no
 * es una matrícula válida → "invalida" (no se consulta); si lo es → "valida"
 * con la matrícula normalizada. `texto` es lo escrito, recortado.
 */
export function interpretarBusquedaMatricula(valor: unknown): BusquedaMatricula {
  const primero = Array.isArray(valor) ? valor[0] : valor;
  if (typeof primero !== "string") return { tipo: "vacia" };
  const texto = primero.trim().slice(0, LONGITUD_MAXIMA_TEXTO);
  const matricula = normalizarMatricula(texto);
  if (matricula === "") return { tipo: "vacia" };
  if (!esMatriculaValida(matricula)) return { tipo: "invalida", texto };
  return { tipo: "valida", matricula, texto };
}

/** Enlace al historial de una matrícula (se normaliza). */
export function hrefHistorial(matricula: string): string {
  return `/historial?${new URLSearchParams({ matricula: normalizarMatricula(matricula) })}`;
}

function instante(iso: string): number {
  const valor = Date.parse(iso);
  return Number.isNaN(valor) ? Number.NEGATIVE_INFINITY : valor;
}

/**
 * Órdenes de la más reciente a la más antigua por fecha de entrada y, a igual
 * fecha, por fecha de creación. Las fechas no válidas van al final. No modifica
 * la lista recibida.
 */
export function ordenarHistorial<T extends { fecha_entrada: string; created_at: string }>(
  ordenes: readonly T[],
): T[] {
  const comparar = (a: number, b: number) => (a === b ? 0 : a > b ? -1 : 1);
  return [...ordenes].sort(
    (a, b) =>
      comparar(instante(a.fecha_entrada), instante(b.fecha_entrada)) ||
      comparar(instante(a.created_at), instante(b.created_at)),
  );
}

export type OrdenParaTotal = {
  estado: EstadoOrden;
  iva_porcentaje: number;
  lineas_orden: readonly LineaCalculo[];
};

export type TotalEntregadas = {
  /** Suma con IVA en céntimos, o null si no cabe en un entero seguro. */
  total: number | null;
  /** Número de órdenes entregadas. */
  ordenes: number;
  /** Entregadas cuyo total no se pudo calcular (datos no válidos); no suman. */
  sinCalcular: number;
};

/** Total acumulado (con IVA) de las órdenes entregadas. */
export function totalEntregadas(ordenes: readonly OrdenParaTotal[]): TotalEntregadas {
  const entregadas = ordenes.filter((o) => o.estado === "entregado");
  const importes: number[] = [];
  let sinCalcular = 0;
  for (const orden of entregadas) {
    const totales = totalesOrdenSeguros(orden.lineas_orden, orden.iva_porcentaje);
    if (totales) importes.push(totales.total);
    else sinCalcular += 1;
  }
  let total: number | null;
  try {
    total = sumarCentimos(importes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    total = null;
  }
  return { total, ordenes: entregadas.length, sinCalcular };
}
