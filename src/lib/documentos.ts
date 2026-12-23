/**
 * Datos del PDF de presupuesto o factura de una orden. Lógica pura: no lee la
 * base de datos ni genera el PDF (eso lo hace `src/app/api/ordenes/[id]/[tipo]`).
 *
 * Los importes salen de `calculos.ts` (`totalesOrdenSeguros`, `importeLineaSeguro`),
 * los mismos que muestra la ficha de la orden, y se formatean con `formatEuro`.
 */
import { z } from "zod";
import { importeLineaSeguro, totalesOrdenSeguros, type TotalesOrden } from "./calculos";
import { esEstado, type EstadoOrden } from "./estados";
import { formatCantidad, formatEuro, formatFecha } from "./formato";
import { esquemaId } from "./formularios";
import { normalizarMatricula } from "./matricula";
import { ETIQUETA_TIPO_LINEA } from "./ordenes";
import type { TipoLinea } from "./supabase/tipos";

export const TIPOS_DOCUMENTO = ["presupuesto", "factura"] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

/**
 * Aviso de la factura mientras no existan los datos fiscales del taller ni la
 * numeración correlativa (tarea 9.1 del plan). Entonces se quitará.
 */
export const AVISO_SIN_VALIDEZ_FISCAL = "Documento sin validez fiscal";

const TITULO: Readonly<Record<TipoDocumento, string>> = {
  presupuesto: "Presupuesto",
  factura: "Factura proforma",
};

const AVISO: Readonly<Record<TipoDocumento, string | null>> = {
  presupuesto: null,
  factura: AVISO_SIN_VALIDEZ_FISCAL,
};

/** Parámetros de la ruta del PDF, validados en el servidor. */
export const esquemaPeticionDocumento = z.object({
  id: esquemaId,
  tipo: z.enum(TIPOS_DOCUMENTO, { error: "Tipo de documento no válido." }),
});

/** Presupuesto mientras la orden no está entregada; factura cuando lo está. */
export function tipoDocumentoPermitido(estado: EstadoOrden): TipoDocumento {
  return estado === "entregado" ? "factura" : "presupuesto";
}

/** Ruta del Route Handler que descarga el PDF. */
export function rutaDocumento(id: string, tipo: TipoDocumento): string {
  return `/api/ordenes/${encodeURIComponent(id)}/${tipo}`;
}

/** Referencia corta de la orden (no es una numeración correlativa). */
export function referenciaOrden(id: string): string {
  return id.replace(/[^0-9a-zA-Z]/g, "").slice(0, 8).toUpperCase();
}

const partesFecha = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Madrid",
});

/** Fecha en hora de España como aaaa-mm-dd (para el nombre del archivo), o null si no es válida. */
export function fechaArchivo(valor: string | Date): string | null {
  const fecha = typeof valor === "string" ? new Date(valor) : valor;
  if (Number.isNaN(fecha.getTime())) return null;
  const partes = partesFecha.formatToParts(fecha);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((p) => p.type === tipo)?.value ?? "";
  return `${parte("year")}-${parte("month")}-${parte("day")}`;
}

/** `factura-1234BCD-2026-12-23.pdf`. Solo letras y dígitos en la parte variable. */
export function nombreArchivo(
  tipo: TipoDocumento,
  matricula: string | null,
  fecha: string,
  idOrden: string,
): string {
  const limpia = matricula ? normalizarMatricula(matricula).replace(/[^A-Z0-9]/g, "") : "";
  const identificador = limpia || referenciaOrden(idOrden);
  return `${tipo}-${identificador}-${fecha.replace(/[^0-9-]/g, "")}.pdf`;
}

export type OrdenDocumento = {
  id: string;
  estado: EstadoOrden;
  descripcion: string | null;
  iva_porcentaje: number;
  fecha_entrada: string;
  fecha_entrega: string | null;
  vehiculos: {
    matricula: string;
    marca: string | null;
    modelo: string | null;
    anio: number | null;
    kilometros: number | null;
    clientes: { nombre: string; telefono: string | null; email: string | null } | null;
  } | null;
  lineas_orden: {
    tipo: TipoLinea;
    descripcion: string;
    cantidad: number;
    precio_unitario_centimos: number;
  }[];
};

export type Dato = { etiqueta: string; valor: string };

export type FilaDocumento = {
  tipo: string;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  importe: string;
};

export type LineaDesglose = { etiqueta: string; importe: string; destacado: boolean };

export type DatosDocumento = {
  tipo: TipoDocumento;
  titulo: string;
  /** Aviso visible en la cabecera (la factura proforma), o null. */
  aviso: string | null;
  referencia: string;
  fechas: Dato[];
  cliente: Dato[];
  vehiculo: Dato[];
  descripcion: string | null;
  filas: FilaDocumento[];
  desglose: LineaDesglose[];
  /** Totales en céntimos, tal como los calcula `calculos.ts`. */
  totales: TotalesOrden;
  nombreArchivo: string;
};

export type ResultadoDocumento =
  | { ok: true; datos: DatosDocumento }
  | { ok: false; error: "tipo_no_permitido" | "datos_no_validos"; mensaje: string };

const MENSAJE_TIPO: Readonly<Record<TipoDocumento, string>> = {
  presupuesto: "La orden ya está entregada: descarga la factura en lugar del presupuesto.",
  factura: "La factura solo está disponible cuando la orden está entregada.",
};

const MENSAJE_DATOS =
  "No se puede generar el documento: los importes o las fechas de la orden no son válidos. Revisa sus líneas.";

const enteros = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });

function texto(valor: string | null | undefined): string | null {
  const limpio = valor?.trim();
  return limpio ? limpio : null;
}

function datos(lista: readonly [string, string | null][]): Dato[] {
  return lista.flatMap(([etiqueta, valor]) => (valor === null ? [] : [{ etiqueta, valor }]));
}

/** Lo mínimo de una orden para saber si se puede generar su documento. */
export type OrdenComprobable = Pick<OrdenDocumento, "estado" | "iva_porcentaje" | "fecha_entrega"> & {
  lineas_orden: readonly Pick<
    OrdenDocumento["lineas_orden"][number],
    "tipo" | "cantidad" | "precio_unitario_centimos"
  >[];
};

type Comprobacion =
  | { ok: true; totales: TotalesOrden; importes: number[]; fechaDocumento: string }
  | Extract<ResultadoDocumento, { ok: false }>;

/**
 * Única condición para generar el documento (la usan la ruta del PDF, vía
 * `prepararDocumento`, y la ficha de la orden, vía `documentoDisponible`):
 * estado válido, tipo acorde al estado, importes calculables con `calculos.ts`
 * y fecha del documento válida (en la factura, la fecha de entrega).
 */
function comprobarDocumento(
  orden: OrdenComprobable,
  tipo: TipoDocumento,
  ahora: Date,
): Comprobacion {
  if (!esEstado(orden.estado)) {
    return { ok: false, error: "datos_no_validos", mensaje: MENSAJE_DATOS };
  }
  if (tipoDocumentoPermitido(orden.estado) !== tipo) {
    return { ok: false, error: "tipo_no_permitido", mensaje: MENSAJE_TIPO[tipo] };
  }

  const totales = totalesOrdenSeguros(orden.lineas_orden, orden.iva_porcentaje);
  if (!totales) return { ok: false, error: "datos_no_validos", mensaje: MENSAJE_DATOS };

  const importes: number[] = [];
  for (const linea of orden.lineas_orden) {
    const importe = importeLineaSeguro(linea.cantidad, linea.precio_unitario_centimos);
    if (importe === null) return { ok: false, error: "datos_no_validos", mensaje: MENSAJE_DATOS };
    importes.push(importe);
  }

  const fechaDocumento =
    tipo === "factura"
      ? orden.fecha_entrega
        ? fechaArchivo(orden.fecha_entrega)
        : null
      : fechaArchivo(ahora);
  if (fechaDocumento === null) {
    return { ok: false, error: "datos_no_validos", mensaje: MENSAJE_DATOS };
  }

  return { ok: true, totales, importes, fechaDocumento };
}

/**
 * Documento que se puede descargar de la orden (presupuesto si no está
 * entregada, factura si lo está), o null si la ruta respondería con error
 * (p. ej. una orden entregada sin fecha de entrega válida → 422).
 */
export function documentoDisponible(orden: OrdenComprobable, ahora: Date): TipoDocumento | null {
  if (!esEstado(orden.estado)) return null;
  const tipo = tipoDocumentoPermitido(orden.estado);
  return comprobarDocumento(orden, tipo, ahora).ok ? tipo : null;
}

/**
 * Prepara el contenido del PDF. Devuelve un error (sin PDF) si el tipo no
 * corresponde al estado o si algún importe o fecha necesarios no son válidos.
 * `ahora` es la fecha de emisión del presupuesto.
 */
export function prepararDocumento(
  orden: OrdenDocumento,
  tipo: TipoDocumento,
  ahora: Date,
): ResultadoDocumento {
  const comprobacion = comprobarDocumento(orden, tipo, ahora);
  if (!comprobacion.ok) return comprobacion;
  const { totales, importes, fechaDocumento } = comprobacion;

  const filas: FilaDocumento[] = orden.lineas_orden.map((linea, i) => ({
    tipo: ETIQUETA_TIPO_LINEA[linea.tipo] ?? linea.tipo,
    descripcion: linea.descripcion,
    cantidad: formatCantidad(linea.cantidad),
    precioUnitario: formatEuro(linea.precio_unitario_centimos),
    importe: formatEuro(importes[i]),
  }));

  const fechas: Dato[] =
    tipo === "factura"
      ? [
          { etiqueta: "Fecha de entrada", valor: formatFecha(orden.fecha_entrada) },
          { etiqueta: "Fecha de entrega", valor: formatFecha(orden.fecha_entrega) },
        ]
      : [
          { etiqueta: "Fecha del presupuesto", valor: formatFecha(ahora.toISOString()) },
          { etiqueta: "Fecha de entrada", valor: formatFecha(orden.fecha_entrada) },
        ];

  const vehiculo = orden.vehiculos;
  const cliente = vehiculo?.clientes ?? null;
  const matricula = vehiculo ? normalizarMatricula(vehiculo.matricula) : null;
  const marcaModelo = vehiculo
    ? [texto(vehiculo.marca), texto(vehiculo.modelo)].filter(Boolean).join(" ")
    : "";

  return {
    ok: true,
    datos: {
      tipo,
      titulo: TITULO[tipo],
      aviso: AVISO[tipo],
      referencia: referenciaOrden(orden.id),
      fechas,
      cliente: datos([
        ["Nombre", texto(cliente?.nombre)],
        ["Teléfono", texto(cliente?.telefono)],
        ["Email", texto(cliente?.email)],
      ]),
      vehiculo: datos([
        ["Matrícula", matricula || null],
        ["Marca y modelo", marcaModelo || null],
        ["Año", vehiculo?.anio == null ? null : String(vehiculo.anio)],
        [
          "Kilómetros",
          vehiculo?.kilometros == null ? null : `${enteros.format(vehiculo.kilometros)} km`,
        ],
      ]),
      descripcion: texto(orden.descripcion),
      filas,
      desglose: [
        { etiqueta: "Piezas", importe: formatEuro(totales.piezas), destacado: false },
        { etiqueta: "Mano de obra", importe: formatEuro(totales.manoObra), destacado: false },
        { etiqueta: "Base imponible", importe: formatEuro(totales.baseImponible), destacado: false },
        {
          etiqueta: `IVA (${orden.iva_porcentaje} %)`,
          importe: formatEuro(totales.iva),
          destacado: false,
        },
        { etiqueta: "Total", importe: formatEuro(totales.total), destacado: true },
      ],
      totales,
      nombreArchivo: nombreArchivo(tipo, matricula, fechaDocumento, orden.id),
    },
  };
}
