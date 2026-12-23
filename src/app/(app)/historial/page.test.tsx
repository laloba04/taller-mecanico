import { createClient } from "@supabase/supabase-js";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LineaCalculo } from "@/lib/calculos";
import { formatEuro } from "@/lib/formato";
import type { Database, EstadoOrden } from "@/lib/supabase/tipos";
import PaginaHistorial from "./page";

/** Texto de un importe tal como lo compara Testing Library (espacios normalizados). */
const euro = (centimos: number) => formatEuro(centimos).replace(/\s/g, " ");

const ID_VEHICULO = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const ID_CLIENTE = "9d0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";

type OrdenSimulada = {
  id: string;
  estado: EstadoOrden;
  descripcion: string | null;
  fecha_entrada: string;
  fecha_entrega: string | null;
  created_at: string;
  iva_porcentaje: number;
  lineas_orden: LineaCalculo[];
};

type VehiculoSimulado = {
  id: string;
  matricula: string;
  marca: string | null;
  modelo: string | null;
  clientes: { id: string; nombre: string } | null;
  ordenes: OrdenSimulada[];
};

const PIEZA_100: LineaCalculo = { tipo: "pieza", cantidad: 1, precio_unitario_centimos: 10000 };

function orden(
  id: string,
  estado: EstadoOrden,
  fecha_entrada: string,
  extra: Partial<OrdenSimulada> = {},
): OrdenSimulada {
  return {
    id,
    estado,
    descripcion: null,
    fecha_entrada,
    fecha_entrega: null,
    created_at: fecha_entrada,
    iva_porcentaje: 21,
    lineas_orden: [PIEZA_100],
    ...extra,
  };
}

/** Tabla `vehiculos` simulada (con sus órdenes embebidas) detrás del cliente real de supabase-js. */
const bd = {
  vehiculos: [] as VehiculoSimulado[],
  peticiones: [] as URL[],
  fallar: false,
};

async function fetchSimulado(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  bd.peticiones.push(url);
  if ((opciones?.method ?? "GET") !== "GET") throw new Error("Solo se simulan lecturas.");
  if (!url.pathname.endsWith("/vehiculos")) throw new Error(`Ruta no simulada: ${url.pathname}`);
  if (bd.fallar) {
    return Response.json(
      { code: "XX000", message: "detalle interno de la BD", details: null, hint: null },
      { status: 500 },
    );
  }
  const filtro = url.searchParams.get("matricula");
  if (!filtro?.startsWith("eq.")) throw new Error(`Filtro no simulado: ${filtro}`);
  return Response.json(bd.vehiculos.filter((v) => v.matricula === filtro.slice(3)));
}

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSimulado },
});

async function abrir(matricula?: string | string[]) {
  const pagina = await PaginaHistorial({
    searchParams: Promise.resolve(matricula === undefined ? {} : { matricula }),
  });
  return render(pagina);
}

/** Vista de tarjetas (móvil); la tabla repite los mismos datos desde `md:`. */
function tarjetas() {
  return within(within(screen.getByRole("region", { name: "Órdenes" })).getByRole("list"));
}

beforeEach(() => {
  bd.peticiones = [];
  bd.fallar = false;
  bd.vehiculos = [
    {
      id: ID_VEHICULO,
      matricula: "1234BCD",
      marca: "Seat",
      modelo: "Ibiza",
      clientes: { id: ID_CLIENTE, nombre: "Ana Pérez" },
      ordenes: [
        orden("o-antigua", "entregado", "2025-03-01T09:00:00+00:00", {
          descripcion: "Cambio de aceite",
          fecha_entrega: "2025-03-02T17:00:00+00:00",
        }),
        orden("o-reciente", "listo", "2026-11-20T09:00:00+00:00", { descripcion: "Frenos" }),
        orden("o-media", "entregado", "2026-01-15T09:00:00+00:00", {
          fecha_entrega: "2026-01-16T12:00:00+00:00",
          iva_porcentaje: 10,
          lineas_orden: [
            PIEZA_100,
            { tipo: "mano_obra", cantidad: 1.5, precio_unitario_centimos: 3333 },
          ],
        }),
      ],
    },
    {
      id: "5a5a2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f",
      matricula: "9999ZZZ",
      marca: null,
      modelo: null,
      clientes: { id: ID_CLIENTE, nombre: "Ana Pérez" },
      ordenes: [],
    },
  ];
});

afterEach(cleanup);

describe("PaginaHistorial", () => {
  it("sin matrícula muestra solo el formulario y una ayuda, sin consultar", async () => {
    await abrir();
    const campo = screen.getByLabelText("Matrícula");
    expect(campo.getAttribute("name")).toBe("matricula");
    expect(screen.getByRole("search").getAttribute("action")).toBe("/historial");
    expect(screen.getByText(/Escribe una matrícula/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(bd.peticiones).toHaveLength(0);
  });

  it("con una matrícula no válida muestra un error y no consulta", async () => {
    await abrir("abc");
    expect(screen.getByRole("alert").textContent).toContain("no es una matrícula válida");
    expect(bd.peticiones).toHaveLength(0);
  });

  it("el aviso de matrícula no válida corta textos largos sin espacios (móvil)", async () => {
    await abrir("x".repeat(60));
    expect(screen.getByRole("alert").className).toContain("[overflow-wrap:anywhere]");
  });

  it("con una matrícula válida que no existe lo dice con la matrícula normalizada", async () => {
    await abrir("0000 xyz");
    expect(screen.getByText("No hay ningún vehículo con la matrícula 0000XYZ.")).toBeTruthy();
    expect(bd.peticiones[0].searchParams.get("matricula")).toBe("eq.0000XYZ");
  });

  it.each(["1234 bcd", "1234-BCD", "  1234bcd  "])(
    "«%s» encuentra el vehículo 1234BCD",
    async (busqueda) => {
      await abrir(busqueda);
      expect(bd.peticiones).toHaveLength(1);
      expect(bd.peticiones[0].searchParams.get("matricula")).toBe("eq.1234BCD");
      expect(screen.getByRole("heading", { level: 2, name: "1234BCD" })).toBeTruthy();
    },
  );

  it("muestra los datos del vehículo con enlaces a su ficha y a la del cliente", async () => {
    await abrir("1234BCD");
    const datos = within(screen.getByRole("region", { name: "1234BCD" }));
    expect(datos.getByRole("link", { name: "1234BCD" }).getAttribute("href")).toBe(
      `/vehiculos/${ID_VEHICULO}`,
    );
    expect(datos.getByRole("link", { name: "Ana Pérez" }).getAttribute("href")).toBe(
      `/clientes/${ID_CLIENTE}`,
    );
    expect(datos.getByText("Seat")).toBeTruthy();
    expect(datos.getByText("Ibiza")).toBeTruthy();
  });

  it("lista todas las órdenes de la más reciente a la más antigua con sus datos", async () => {
    await abrir("1234BCD");
    const enlaces = tarjetas()
      .getAllByRole("link", { name: /^Orden del/ })
      .map((a) => a.getAttribute("href"));
    expect(enlaces).toEqual(["/ordenes/o-reciente", "/ordenes/o-media", "/ordenes/o-antigua"]);

    const items = tarjetas().getAllByRole("listitem");
    const [reciente, media, antigua] = items.map((li) => within(li));
    expect(reciente.getByText("20/11/2026")).toBeTruthy();
    expect(reciente.getByText("Listo para entregar")).toBeTruthy();
    expect(reciente.getByText("Frenos")).toBeTruthy();
    expect(reciente.getByText(euro(12100))).toBeTruthy();

    // Sin descripción: guion. 100 + 49,995→50,00 = 150,00 € + 10 % = 165,00 €.
    expect(media.getByText("16/01/2026")).toBeTruthy();
    expect(media.getAllByText("—").length).toBeGreaterThan(0);
    expect(media.getByText(euro(16500))).toBeTruthy();

    expect(antigua.getByText("01/03/2025")).toBeTruthy();
    expect(antigua.getByText("02/03/2025")).toBeTruthy();
    expect(antigua.getByText("Entregado")).toBeTruthy();
  });

  it("muestra el total acumulado solo de las órdenes entregadas", async () => {
    await abrir("1234BCD");
    const resumen = screen.getByTestId("total-entregadas");
    // 121,00 € + 165,00 € (la orden «listo» no cuenta).
    expect(resumen.textContent).toContain(formatEuro(28600));
    expect(resumen.textContent).toContain("2 órdenes entregadas");
  });

  it("si el vehículo no tiene órdenes lo dice", async () => {
    await abrir("9999zzz");
    expect(screen.getByText("Este vehículo aún no tiene órdenes.")).toBeTruthy();
    expect(screen.getByTestId("total-entregadas").textContent).toContain(formatEuro(0));
  });

  it("si la consulta falla muestra un mensaje sin detalles internos", async () => {
    bd.fallar = true;
    await abrir("1234BCD");
    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toBe("No se pudo cargar el historial. Inténtalo de nuevo.");
    expect(document.body.textContent).not.toContain("detalle interno");
  });
});
