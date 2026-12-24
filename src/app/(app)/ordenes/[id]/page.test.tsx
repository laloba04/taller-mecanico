import { createClient } from "@supabase/supabase-js";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/tipos";
import PaginaOrden from "./page";

const ID_ORDEN = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";

type Orden = { estado: string; fecha_entrega: string | null; iva_porcentaje: number };

/** Orden tal como la devuelve la BD en cada caso. */
let orden: Orden;

/** Lecturas de `ordenes` y `lineas_orden` simuladas detrás del cliente real de supabase-js. */
async function fetchSimulado(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  if ((opciones?.method ?? "GET") !== "GET") throw new Error("Solo se simulan lecturas.");
  if (url.pathname.endsWith("/ordenes")) {
    return Response.json([
      {
        id: ID_ORDEN,
        descripcion: "Revisión de frenos",
        fecha_entrada: "2026-12-20T09:00:00+00:00",
        updated_at: "2026-12-20T09:00:00+00:00",
        vehiculos: {
          id: "9d0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f",
          matricula: "1234BCD",
          marca: "Seat",
          modelo: "Ibiza",
          clientes: { id: "8e0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f", nombre: "Ana Pérez" },
        },
        ...orden,
      },
    ]);
  }
  if (url.pathname.endsWith("/lineas_orden")) {
    return Response.json([
      {
        id: "a1",
        tipo: "pieza",
        descripcion: "Pastillas de freno",
        cantidad: 2,
        precio_unitario_centimos: 3550,
      },
    ]);
  }
  throw new Error(`Ruta no simulada: ${url.pathname}`);
}

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));
vi.mock("../actions", () => ({
  actualizarOrden: vi.fn(),
  anadirLinea: vi.fn(),
  avanzarEstado: vi.fn(),
  eliminarLinea: vi.fn(),
  eliminarOrden: vi.fn(),
}));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSimulado },
});

async function pintar() {
  render(await PaginaOrden({ params: Promise.resolve({ id: ID_ORDEN }) }));
}

const PRESUPUESTO = "Descargar presupuesto (PDF)";
const FACTURA = "Descargar factura (PDF)";

beforeEach(() => {
  orden = { estado: "listo", fecha_entrega: null, iva_porcentaje: 21 };
});

afterEach(cleanup);

describe("PaginaOrden: enlace al PDF", () => {
  it("orden no entregada: enlace normal al presupuesto, sin forzar la descarga", async () => {
    await pintar();
    const enlace = screen.getByRole("link", { name: PRESUPUESTO });
    expect(enlace.getAttribute("href")).toBe(`/api/ordenes/${ID_ORDEN}/presupuesto`);
    expect(enlace.hasAttribute("download")).toBe(false);
    expect(screen.queryByRole("link", { name: FACTURA })).toBeNull();
  });

  it("orden entregada con fecha de entrega válida: enlace a la factura, sin forzar la descarga", async () => {
    orden = { estado: "entregado", fecha_entrega: "2026-12-22T10:00:00+00:00", iva_porcentaje: 21 };
    await pintar();
    const enlace = screen.getByRole("link", { name: FACTURA });
    expect(enlace.getAttribute("href")).toBe(`/api/ordenes/${ID_ORDEN}/factura`);
    expect(enlace.hasAttribute("download")).toBe(false);
    expect(screen.queryByRole("link", { name: PRESUPUESTO })).toBeNull();
  });

  it.each([null, "no-es-una-fecha"])(
    "orden entregada con fecha de entrega %j: sin botón de factura ni de presupuesto",
    async (fecha_entrega) => {
      orden = { estado: "entregado", fecha_entrega, iva_porcentaje: 21 };
      await pintar();
      expect(screen.queryByRole("link", { name: FACTURA })).toBeNull();
      expect(screen.queryByRole("link", { name: PRESUPUESTO })).toBeNull();
      expect(screen.getByText(/no tiene una fecha de entrega válida/)).toBeTruthy();
    },
  );

  it("sin enlace si los totales no se pueden calcular", async () => {
    orden = { estado: "listo", fecha_entrega: null, iva_porcentaje: 7.5 };
    await pintar();
    expect(screen.queryByRole("link", { name: PRESUPUESTO })).toBeNull();
    expect(screen.getByText(/No se pudieron calcular los totales/)).toBeTruthy();
  });
});

describe("PaginaOrden: borrador con IA", () => {
  const BORRADOR = "Proponer borrador con IA";

  it("orden editable con descripción: botón activo y aviso de sugerencia", async () => {
    await pintar();
    const boton = screen.getByRole<HTMLButtonElement>("button", { name: BORRADOR });
    expect(boton.disabled).toBe(false);
    expect(screen.getByText("Sugerencia de la IA: revísala antes de usarla.")).toBeTruthy();
  });

  it("orden entregada: sin botón de borrador", async () => {
    orden = { estado: "entregado", fecha_entrega: "2026-12-22T10:00:00+00:00", iva_porcentaje: 21 };
    await pintar();
    expect(screen.queryByRole("button", { name: BORRADOR })).toBeNull();
    expect(screen.queryByText(/Sugerencia de la IA/)).toBeNull();
  });
});
