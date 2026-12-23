// @vitest-environment node
import { inflateSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { totalesOrden } from "@/lib/calculos";
import { AVISO_SIN_VALIDEZ_FISCAL, documentoDisponible, type OrdenDocumento } from "@/lib/documentos";
import { formatEuro } from "@/lib/formato";
import type { Database } from "@/lib/supabase/tipos";
import { GET } from "./route";

const ID = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const ID_AJENA = "7b7b2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";

type FilaSimulada = OrdenDocumento & {
  lineas_orden: (OrdenDocumento["lineas_orden"][number] & { id: string; created_at: string })[];
};

function fila(extra: Partial<FilaSimulada> = {}): FilaSimulada {
  return {
    id: ID,
    estado: "listo",
    descripcion: "Cambio de pastillas y revisión",
    iva_porcentaje: 21,
    fecha_entrada: "2026-12-20T09:00:00+00:00",
    fecha_entrega: null,
    vehiculos: {
      matricula: "1234BCD",
      marca: "Citroën",
      modelo: "C4",
      anio: 2018,
      kilometros: 98765,
      clientes: { nombre: "José Núñez", telefono: "600123123", email: "jose@example.com" },
    },
    lineas_orden: [
      {
        id: "a1",
        created_at: "2026-12-20T09:05:00+00:00",
        tipo: "pieza",
        descripcion: "Pastillas de freno",
        cantidad: 2,
        precio_unitario_centimos: 3550,
      },
      {
        id: "a2",
        created_at: "2026-12-20T09:06:00+00:00",
        tipo: "mano_obra",
        descripcion: "Montaje",
        cantidad: 1.5,
        precio_unitario_centimos: 3333,
      },
    ],
    ...extra,
  };
}

/**
 * Tabla `ordenes` simulada detrás del cliente real de supabase-js. Solo
 * contiene las órdenes que la RLS dejaría ver al usuario: una orden de otro
 * usuario, simplemente, no está.
 */
const bd = {
  ordenes: [] as FilaSimulada[],
  peticiones: [] as URL[],
  fallar: false,
};

async function fetchSimulado(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  bd.peticiones.push(url);
  if ((opciones?.method ?? "GET") !== "GET") throw new Error("Solo se simulan lecturas.");
  if (!url.pathname.endsWith("/ordenes")) throw new Error(`Ruta no simulada: ${url.pathname}`);
  if (bd.fallar) {
    return Response.json(
      { code: "XX000", message: "detalle interno de la BD", details: null, hint: null },
      { status: 500 },
    );
  }
  const filtro = url.searchParams.get("id");
  if (!filtro?.startsWith("eq.")) throw new Error(`Filtro no simulado: ${filtro}`);
  return Response.json(bd.ordenes.filter((o) => o.id === filtro.slice(3)));
}

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSimulado },
});

function pedir(id: string, tipo: string): Promise<Response> {
  return GET(new Request(`http://localhost/api/ordenes/${id}/${tipo}`), {
    params: Promise.resolve({ id, tipo }),
  });
}

/** Bytes 0x80–0x9F de WinAnsi que no coinciden con Latin-1 (los que usa el documento). */
const WIN_ANSI: Readonly<Record<number, string>> = { 0x80: "€", 0x96: "–", 0x97: "—", 0xb7: "·" };

/** WinAnsi → texto. (`TextDecoder("windows-1252")` de Node 22 lo trata como Latin-1.) */
function decodificarWinAnsi(bytes: Buffer): string {
  return Array.from(bytes, (b) => WIN_ANSI[b] ?? String.fromCharCode(b)).join("");
}

/**
 * Texto de un PDF generado con las fuentes estándar: descomprime los flujos y
 * decodifica las cadenas hexadecimales de cada TJ con WinAnsi. Cada TJ va en
 * su propia línea; el espacio duro se convierte en espacio.
 */
function textoPdf(pdf: Buffer): string {
  const binario = pdf.toString("latin1");
  const lineas: string[] = [];
  for (const flujo of binario.matchAll(/stream\r?\n([\s\S]*?)endstream/g)) {
    let contenido: string;
    try {
      contenido = inflateSync(Buffer.from(flujo[1], "latin1")).toString("latin1");
    } catch {
      continue;
    }
    for (const tj of contenido.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      const hex = [...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join("");
      lineas.push(decodificarWinAnsi(Buffer.from(hex, "hex")).replace(/\u00a0/g, " "));
    }
  }
  return lineas.join("\n");
}

const sinEspacioDuro = (texto: string) => texto.replace(/\u00a0/g, " ");

async function cuerpoPdf(respuesta: Response): Promise<{ binario: Buffer; texto: string }> {
  const binario = Buffer.from(await respuesta.arrayBuffer());
  return { binario, texto: textoPdf(binario) };
}

function esperarCabecerasPrivadas(respuesta: Response) {
  expect(respuesta.headers.get("cache-control")).toContain("no-store");
}

beforeEach(() => {
  bd.peticiones = [];
  bd.fallar = false;
  bd.ordenes = [fila()];
});

describe("GET /api/ordenes/[id]/[tipo]", () => {
  it("presupuesto de una orden no entregada: PDF con cabeceras correctas", async () => {
    const respuesta = await pedir(ID, "presupuesto");
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toBe("application/pdf");
    expect(respuesta.headers.get("content-disposition")).toMatch(
      /^attachment; filename="presupuesto-1234BCD-\d{4}-\d{2}-\d{2}\.pdf"$/,
    );
    esperarCabecerasPrivadas(respuesta);

    const { binario, texto } = await cuerpoPdf(respuesta);
    expect(binario.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(respuesta.headers.get("content-length")).toBe(String(binario.length));
    expect(texto).toContain("Taller mecánico");
    expect(texto).toContain("Presupuesto");
    expect(texto).toContain("Ref. 3F1C2A4E");
    expect(texto).not.toContain(AVISO_SIN_VALIDEZ_FISCAL);
  });

  it("consulta solo la orden pedida, con sus líneas ordenadas como en la ficha", async () => {
    await pedir(ID, "presupuesto");
    expect(bd.peticiones).toHaveLength(1);
    const url = bd.peticiones[0];
    expect(url.searchParams.get("id")).toBe(`eq.${ID}`);
    expect(url.searchParams.get("lineas_orden.order")).toBe("created_at.asc,id.asc");
  });

  it("factura de una orden entregada: proforma, sin validez fiscal y con fecha de entrega", async () => {
    bd.ordenes = [fila({ estado: "entregado", fecha_entrega: "2026-12-22T23:30:00+00:00" })];
    const respuesta = await pedir(ID, "factura");
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toBe("application/pdf");
    // Entregada a las 00:30 del 23 en Madrid: la fecha del archivo es la de España.
    expect(respuesta.headers.get("content-disposition")).toBe(
      'attachment; filename="factura-1234BCD-2026-12-23.pdf"',
    );
    esperarCabecerasPrivadas(respuesta);

    const { binario, texto } = await cuerpoPdf(respuesta);
    expect(binario.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(texto).toContain("Factura proforma");
    expect(texto).toContain(AVISO_SIN_VALIDEZ_FISCAL);
    expect(texto).toContain("Fecha de entrega");
    expect(texto).toContain("23/12/2026");
  });

  it.each([
    { iva: 21, estado: "listo" as const, tipo: "presupuesto" },
    { iva: 10, estado: "entregado" as const, tipo: "factura" },
  ])("las cifras del PDF son las de calculos.ts (IVA $iva %)", async ({ iva, estado, tipo }) => {
    const orden = fila({
      estado,
      iva_porcentaje: iva,
      fecha_entrega: estado === "entregado" ? "2026-12-22T10:00:00+00:00" : null,
    });
    bd.ordenes = [orden];
    const t = totalesOrden(orden.lineas_orden, iva);

    const { texto } = await cuerpoPdf(await pedir(ID, tipo));
    const lineas = texto.split("\n");
    for (const importe of [t.piezas, t.manoObra, t.baseImponible, t.iva, t.total]) {
      expect(lineas).toContain(sinEspacioDuro(formatEuro(importe)));
    }
    expect(lineas).toContain(`IVA (${iva} %)`);
    // Importes de línea: 2 × 35,50 € = 71,00 €; 1,5 × 33,33 € = 49,995 → 50,00 €.
    expect(lineas).toContain(sinEspacioDuro(formatEuro(3550)));
    expect(lineas).toContain(sinEspacioDuro(formatEuro(3333)));
    expect(lineas).toContain("1,5");
    // Acentos, ñ y € salen bien con la fuente estándar.
    expect(texto).toContain("José Núñez");
    expect(texto).toContain("Citroën C4");
    expect(texto).toContain("Cambio de pastillas y revisión");
    expect(texto).toContain("VEHÍCULO");
    expect(texto).toMatch(/\d €/);
  });

  it("con IVA 21 % el total es 146,41 € y con 10 %, 133,10 €", async () => {
    let { texto } = await cuerpoPdf(await pedir(ID, "presupuesto"));
    expect(texto).toContain("146,41 €");
    expect(texto).toContain("25,41 €");

    bd.ordenes = [fila({ iva_porcentaje: 10 })];
    ({ texto } = await cuerpoPdf(await pedir(ID, "presupuesto")));
    expect(texto).toContain("133,10 €");
    expect(texto).toContain("12,10 €");
  });

  it("404 sin revelar nada si la consulta no devuelve fila (orden de otro usuario con RLS)", async () => {
    const respuesta = await pedir(ID_AJENA, "presupuesto");
    expect(respuesta.status).toBe(404);
    expect(respuesta.headers.get("content-type")).toContain("text/plain");
    expect(respuesta.headers.get("content-disposition")).toBeNull();
    esperarCabecerasPrivadas(respuesta);
    expect(await respuesta.text()).toBe("Orden no encontrada.");

    const factura = await pedir(ID_AJENA, "factura");
    expect(factura.status).toBe(404);
    expect(await factura.text()).toBe("Orden no encontrada.");
  });

  it.each([
    ["no-es-un-uuid", "presupuesto"],
    ["123", "factura"],
    [ID, "albaran"],
    [ID, "FACTURA"],
    [ID, ""],
  ])("400 sin consultar con id %j y tipo %j", async (id, tipo) => {
    const respuesta = await pedir(id, tipo);
    expect(respuesta.status).toBe(400);
    expect(await respuesta.text()).toMatch(/no válida/);
    expect(bd.peticiones).toHaveLength(0);
  });

  it("409 sin PDF al pedir la factura de una orden no entregada", async () => {
    const respuesta = await pedir(ID, "factura");
    expect(respuesta.status).toBe(409);
    expect(respuesta.headers.get("content-type")).toContain("text/plain");
    expect(await respuesta.text()).toBe(
      "La factura solo está disponible cuando la orden está entregada.",
    );
  });

  it("409 sin PDF al pedir el presupuesto de una orden entregada", async () => {
    bd.ordenes = [fila({ estado: "entregado", fecha_entrega: "2026-12-22T10:00:00+00:00" })];
    const respuesta = await pedir(ID, "presupuesto");
    expect(respuesta.status).toBe(409);
    expect(await respuesta.text()).toMatch(/descarga la factura/);
  });

  it("422 sin PDF si los importes no se pueden calcular", async () => {
    bd.ordenes = [fila({ iva_porcentaje: 7.5 })];
    const respuesta = await pedir(ID, "presupuesto");
    expect(respuesta.status).toBe(422);
    expect(respuesta.headers.get("content-type")).toContain("text/plain");
    expect(await respuesta.text()).toMatch(/no son válidos/);
  });

  it.each([null, "no-es-una-fecha"])(
    "422 sin PDF al pedir la factura de una orden entregada con fecha de entrega %j",
    async (fecha_entrega) => {
      bd.ordenes = [fila({ estado: "entregado", fecha_entrega })];
      // La ficha usa la misma condición: no muestra el botón de factura.
      expect(documentoDisponible(bd.ordenes[0], new Date())).toBeNull();
      const respuesta = await pedir(ID, "factura");
      expect(respuesta.status).toBe(422);
      expect(await respuesta.text()).toMatch(/no son válidos/);
    },
  );

  it.each([
    { caso: "409", orden: fila(), tipo: "factura", estado: 409 },
    { caso: "422", orden: fila({ iva_porcentaje: 7.5 }), tipo: "presupuesto", estado: 422 },
    {
      caso: "422 sin fecha de entrega",
      orden: fila({ estado: "entregado", fecha_entrega: null }),
      tipo: "factura",
      estado: 422,
    },
  ])("el error $caso se ve como texto en el navegador y no se guarda como archivo", async (c) => {
    bd.ordenes = [c.orden];
    const respuesta = await pedir(ID, c.tipo);
    expect(respuesta.status).toBe(c.estado);
    expect(respuesta.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(respuesta.headers.get("content-disposition")).toBeNull();
    esperarCabecerasPrivadas(respuesta);
    expect(await respuesta.text()).toMatch(/^(La|No se puede) .*\.$/u);
  });

  it("500 con un mensaje genérico si falla la consulta, sin detalles de la BD", async () => {
    bd.fallar = true;
    const respuesta = await pedir(ID, "presupuesto");
    expect(respuesta.status).toBe(500);
    const texto = await respuesta.text();
    expect(texto).toBe("No se pudo cargar la orden. Inténtalo de nuevo.");
    expect(texto).not.toContain("interno");
  });
});
