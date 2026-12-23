import { createClient } from "@supabase/supabase-js";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/supabase/tipos";
import PaginaVehiculo from "./page";

const ID_VEHICULO = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";

/** Matrícula tal como la devuelve la BD en cada caso. */
let matriculaGuardada = "1234BCD";

/** Lecturas de `vehiculos` y `ordenes` simuladas detrás del cliente real de supabase-js. */
async function fetchSimulado(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  if ((opciones?.method ?? "GET") !== "GET") throw new Error("Solo se simulan lecturas.");
  if (url.pathname.endsWith("/vehiculos")) {
    return Response.json([
      {
        id: ID_VEHICULO,
        matricula: matriculaGuardada,
        marca: "Seat",
        modelo: "Ibiza",
        anio: 2018,
        kilometros: 120000,
        clientes: { id: "9d0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f", nombre: "Ana Pérez" },
      },
    ]);
  }
  if (url.pathname.endsWith("/ordenes")) return Response.json([]);
  throw new Error(`Ruta no simulada: ${url.pathname}`);
}

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));
vi.mock("../actions", () => ({ eliminarVehiculo: vi.fn() }));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSimulado },
});

afterEach(cleanup);

describe("PaginaVehiculo", () => {
  it.each([
    ["1234BCD", "1234BCD"],
    ["1234 bcd", "1234BCD"],
  ])("con la matrícula %s enlaza a su historial normalizado", async (guardada, esperada) => {
    matriculaGuardada = guardada;
    render(await PaginaVehiculo({ params: Promise.resolve({ id: ID_VEHICULO }) }));
    expect(screen.getByRole("link", { name: "Ver historial" }).getAttribute("href")).toBe(
      `/historial?matricula=${esperada}`,
    );
  });
});
