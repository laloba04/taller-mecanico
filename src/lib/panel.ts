/**
 * Panel: límites del mes actual en hora de España, aviso del listado de
 * órdenes listas y facturación del mes. Los importes se suman con `calculos.ts`
 * (vía `totalEntregadas`, D10). La fecha actual se recibe como parámetro para
 * poder probar los bordes del mes.
 */
import { totalEntregadas, type OrdenParaTotal, type TotalEntregadas } from "./historial";

export const ZONA_HORARIA = "Europe/Madrid";

const partesFecha = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONA_HORARIA,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

const nombreMes = new Intl.DateTimeFormat("es-ES", {
  timeZone: ZONA_HORARIA,
  month: "long",
  year: "numeric",
});

type FechaLocal = { anio: number; mes: number; dia: number; hora: number; minuto: number; segundo: number };

/** Fecha y hora de pared en España para un instante (mes de 1 a 12). */
function fechaLocal(instante: number): FechaLocal {
  const partes: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const parte of partesFecha.formatToParts(new Date(instante))) {
    partes[parte.type] = Number(parte.value);
  }
  return {
    anio: partes.year ?? Number.NaN,
    mes: partes.month ?? Number.NaN,
    dia: partes.day ?? Number.NaN,
    hora: partes.hour ?? Number.NaN,
    minuto: partes.minute ?? Number.NaN,
    segundo: partes.second ?? Number.NaN,
  };
}

/** Diferencia en ms entre la hora de España y UTC en un instante (+1 h o +2 h). */
function desfase(instante: number): number {
  const l = fechaLocal(instante);
  const comoUtc = Date.UTC(l.anio, l.mes - 1, l.dia, l.hora, l.minuto, l.segundo);
  return comoUtc - Math.floor(instante / 1000) * 1000;
}

/**
 * Instante de las 00:00 del día 1 del mes indicado en España. `mesIndice`
 * empieza en 0 y puede desbordar (12 → enero del año siguiente).
 */
function inicioMesEspana(anio: number, mesIndice: number): Date {
  const medianocheUtc = Date.UTC(anio, mesIndice, 1);
  // Se corrige dos veces por si el desfase de la aproximación no es el final.
  let instante = medianocheUtc - desfase(medianocheUtc);
  instante = medianocheUtc - desfase(instante);
  return new Date(instante);
}

export type MesFacturacion = {
  /** 00:00 del día 1 en España (incluido). */
  inicio: Date;
  /** 00:00 del día 1 del mes siguiente en España (excluido). */
  fin: Date;
  /** Nombre del mes para mostrar, p. ej. "diciembre de 2026". */
  etiqueta: string;
};

/** Mes al que pertenece `ahora` en hora de España. Lanza RangeError si la fecha no es válida. */
export function mesActual(ahora: Date): MesFacturacion {
  const instante = ahora.getTime();
  if (Number.isNaN(instante)) throw new RangeError("Fecha no válida.");
  const { anio, mes } = fechaLocal(instante);
  const inicio = inicioMesEspana(anio, mes - 1);
  return { inicio, fin: inicioMesEspana(anio, mes), etiqueta: nombreMes.format(inicio) };
}

/** True si la fecha ISO cae dentro del mes (inicio incluido, fin excluido). */
export function estaEnMes(iso: string | null | undefined, mes: MesFacturacion): boolean {
  if (!iso) return false;
  const valor = Date.parse(iso);
  return !Number.isNaN(valor) && valor >= mes.inicio.getTime() && valor < mes.fin.getTime();
}

/** Máximo de órdenes listas que se muestran en el panel (las más antiguas). */
export const LIMITE_LISTAS = 50;

/** Aviso si el listado de listas no muestra todas; null si se muestran todas. */
export function avisoListas(mostradas: number, total: number): string | null {
  return total > mostradas ? `Se muestran las ${mostradas} más antiguas de ${total}.` : null;
}

export type OrdenFacturable = OrdenParaTotal & { fecha_entrega?: string | null };

export type FacturacionMes = TotalEntregadas & {
  /** La BD tiene más entregadas del mes que las filas recibidas: el total puede quedarse corto. */
  incompleto: boolean;
};

/**
 * Total con IVA de las entregadas cuya `fecha_entrega` cae en el mes.
 * `totalEnBD` es el recuento exacto de la consulta; si supera las filas
 * recibidas, el resultado se marca como incompleto.
 */
export function facturacionMes(
  filas: readonly OrdenFacturable[],
  mes: MesFacturacion,
  totalEnBD: number,
): FacturacionMes {
  const delMes = filas.filter((o) => o.estado === "entregado" && estaEnMes(o.fecha_entrega, mes));
  return { ...totalEntregadas(delMes), incompleto: totalEnBD > filas.length };
}
