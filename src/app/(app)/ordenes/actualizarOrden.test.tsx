import { createClient } from "@supabase/supabase-js";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ESTADO_FORMULARIO_INICIAL } from "@/lib/formularios";
import type { Database, OrdenRow } from "@/lib/supabase/tipos";
import { actualizarOrden } from "./actions";
import { FormularioOrden } from "./FormularioOrden";

const ID = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const OTRO_ID = "9d0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const CONFLICTO = "La orden ha cambiado; recarga la página.";

type Fila = Pick<OrdenRow, "id" | "estado" | "descripcion" | "iva_porcentaje" | "updated_at">;

/**
 * Tabla `ordenes` simulada detrás del cliente real de supabase-js: se interpreta la petición HTTP
 * (filtros `eq` incluidos) como lo haría PostgREST, y un update cambia `updated_at` como el trigger.
 */
const bd = {
  filas: [] as Fila[],
  reloj: 0,
  /** Se ejecuta justo antes de aplicar un update, para simular una carrera. */
  antesDeActualizar: null as (() => void) | null,
};

// Las versiones solo difieren en microsegundos: con `Date` serían iguales.
function nuevaVersion(): string {
  bd.reloj += 1;
  return `2026-12-20T10:00:00.123${String(bd.reloj).padStart(3, "0")}+00:00`;
}

/** Cambio hecho desde otra pestaña. */
function cambiarEnOtraPestana(cambios: Partial<Fila>) {
  Object.assign(bd.filas[0], cambios, { updated_at: nuevaVersion() });
}

async function fetchSimulado(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  if (!url.pathname.endsWith("/ordenes")) throw new Error(`Ruta no simulada: ${url.pathname}`);
  const metodo = opciones?.method ?? "GET";
  if (metodo === "PATCH") bd.antesDeActualizar?.();

  const filtros = [...url.searchParams].filter(([clave]) => clave !== "select");
  const coincide = (fila: Fila) =>
    filtros.every(([columna, filtro]) => {
      if (!filtro.startsWith("eq.")) throw new Error(`Filtro no simulado: ${filtro}`);
      return String(fila[columna as keyof Fila]) === filtro.slice(3);
    });
  const encontradas = bd.filas.filter(coincide);

  if (metodo === "PATCH") {
    if (encontradas.some((f) => f.estado === "entregado")) {
      return Response.json(
        { code: "P0001", message: "transicion_orden_no_permitida", details: null, hint: null },
        { status: 400 },
      );
    }
    const cambios = JSON.parse(String(opciones?.body)) as Partial<Fila>;
    for (const fila of encontradas) Object.assign(fila, cambios, { updated_at: nuevaVersion() });
  } else if (metodo !== "GET") {
    throw new Error(`Método no simulado: ${metodo}`);
  }

  const columnas = (url.searchParams.get("select") ?? "").split(",") as (keyof Fila)[];
  return Response.json(
    encontradas.map((fila) => Object.fromEntries(columnas.map((c) => [c, fila[c]]))),
  );
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSimulado },
});

beforeEach(() => {
  bd.reloj = 0;
  bd.antesDeActualizar = null;
  bd.filas = [
    {
      id: ID,
      estado: "recibido",
      descripcion: "Frenos",
      iva_porcentaje: 21,
      updated_at: nuevaVersion(),
    },
  ];
});

afterEach(cleanup);

describe("actualizarOrden (Server Action)", () => {
  function enviar(campos: Record<string, string>) {
    const formData = new FormData();
    const todos = { id: ID, descripcion: "Frenos", iva_porcentaje: "10", ...campos };
    for (const [campo, valor] of Object.entries(todos)) formData.set(campo, valor);
    return actualizarOrden(ESTADO_FORMULARIO_INICIAL, formData);
  }

  it("guarda con la versión actual y devuelve la nueva", async () => {
    const r = await enviar({ version: bd.filas[0].updated_at });
    expect(r.exito).toBe("Cambios guardados.");
    expect(bd.filas[0].iva_porcentaje).toBe(10);
    expect(r.version).toBe(bd.filas[0].updated_at);
  });

  it.each<[string, Partial<Fila>]>([
    ["el IVA", { iva_porcentaje: 4 }],
    ["la descripción", { descripcion: "Frenos y aceite" }],
    ["el estado", { estado: "en_reparacion" }],
  ])("no guarda nada si otra pestaña ha cambiado %s", async (_que, cambios) => {
    const version = bd.filas[0].updated_at;
    cambiarEnOtraPestana(cambios);
    const antes = { ...bd.filas[0] };

    const r = await enviar({ version, descripcion: "Texto antiguo" });

    expect(bd.filas[0]).toEqual(antes);
    expect(r.error).toBe(CONFLICTO);
    expect(r.exito).toBeUndefined();
    expect(r.version).toBeUndefined();
    expect(r.valores).toEqual({ descripcion: "Texto antiguo", iva_porcentaje: "10" });
  });

  it("no guarda si la orden cambia entre la comprobación y el update", async () => {
    const version = bd.filas[0].updated_at;
    bd.antesDeActualizar = () => cambiarEnOtraPestana({ iva_porcentaje: 4 });
    const r = await enviar({ version });
    expect(bd.filas[0].iva_porcentaje).toBe(4);
    expect(r.error).toBe(CONFLICTO);
  });

  it.each<[string, Record<string, string>]>([
    ["ausente", {}],
    ["vacía", { version: "" }],
    ["mal formada", { version: "ayer" }],
    ["sin zona horaria", { version: "2026-12-20T10:00:00.123001" }],
  ])("no guarda con la versión %s", async (_caso, campos) => {
    const antes = { ...bd.filas[0] };
    const r = await enviar(campos);
    expect(bd.filas[0]).toEqual(antes);
    expect(r.error).toBe(CONFLICTO);
  });

  it("mantiene el mensaje de orden entregada, también con una versión antigua", async () => {
    const version = bd.filas[0].updated_at;
    cambiarEnOtraPestana({ estado: "entregado" });
    const antes = { ...bd.filas[0] };
    for (const v of [version, antes.updated_at]) {
      expect((await enviar({ version: v })).error).toBe("Orden entregada: no se puede modificar.");
    }
    expect(bd.filas[0]).toEqual(antes);
  });

  it("mantiene el mensaje de orden inexistente", async () => {
    const r = await enviar({ id: OTRO_ID, version: bd.filas[0].updated_at });
    expect(r.error).toBe("No se encontró la orden. Puede que se haya eliminado.");
  });
});

describe("FormularioOrden con actualizarOrden", () => {
  /** El formulario tal como lo pinta la página con los datos actuales de la BD. */
  function formulario() {
    const orden = bd.filas[0];
    return (
      <FormularioOrden
        accion={actualizarOrden}
        id={orden.id}
        version={orden.updated_at}
        valoresIniciales={{
          vehiculo_id: "",
          descripcion: orden.descripcion ?? "",
          iva_porcentaje: String(orden.iva_porcentaje),
        }}
        textoBoton="Guardar cambios"
      />
    );
  }

  const iva = () => screen.getByLabelText<HTMLSelectElement>("IVA");
  const descripcion = () => screen.getByLabelText<HTMLTextAreaElement>(/Descripción/);
  const elegirIva = (value: string) => fireEvent.change(iva(), { target: { value } });
  const escribir = (value: string) => fireEvent.change(descripcion(), { target: { value } });

  async function guardar() {
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    screen.getByRole("button", { name: "Guardando…" });
    await screen.findByRole("button", { name: "Guardar cambios" });
  }

  async function guardarConConflicto() {
    const antes = { ...bd.filas[0] };
    await guardar();
    expect(bd.filas[0]).toEqual(antes);
    expect(screen.getByRole("alert").textContent).toBe(CONFLICTO);
  }

  it("guarda dos veces seguidas sin recargar, se repinte o no la página", async () => {
    const { rerender } = render(formulario());
    elegirIva("10");
    await guardar();
    elegirIva("4");
    await guardar();
    expect(bd.filas[0].iva_porcentaje).toBe(4);

    rerender(formulario());
    elegirIva("0");
    await guardar();
    expect(bd.filas[0].iva_porcentaje).toBe(0);
    expect(screen.getByRole("status").textContent).toBe("Cambios guardados.");
  });

  it("tras un conflicto conserva el texto, muestra el IVA de la página y reintentar sigue dando conflicto", async () => {
    render(formulario());
    cambiarEnOtraPestana({ iva_porcentaje: 4 });
    elegirIva("10");
    escribir("Mi texto");
    await guardarConConflicto();
    // La página no se ha repintado: el IVA es el que pinta (el mismo que usan sus totales).
    expect(iva().value).toBe("21");
    elegirIva("10");
    await guardarConConflicto();
    expect(iva().value).toBe("21");
    expect(descripcion().value).toBe("Mi texto");
  });

  it.each<[string, Partial<Fila>]>([
    ["contenido", { iva_porcentaje: 4 }],
    ["estado", { estado: "en_reparacion" }],
  ])("tras un conflicto de %s no adopta la versión nueva al repintarse la página", async (_que, cambios) => {
    const { rerender } = render(formulario());
    cambiarEnOtraPestana(cambios);
    elegirIva("10");
    await guardarConConflicto();
    rerender(formulario());
    // El desplegable sigue a la orden real, pero la pestaña sigue bloqueada hasta recargar.
    expect(iva().value).toBe(String(bd.filas[0].iva_porcentaje));
    await guardarConConflicto();
    expect(iva().value).toBe(String(bd.filas[0].iva_porcentaje));
  });

  it("tras un conflicto, un IVA elegido sin guardar sobrevive a un repintado con el mismo IVA y al guardar vuelve al real", async () => {
    const { rerender } = render(formulario());
    cambiarEnOtraPestana({ estado: "en_reparacion" }); // el IVA real sigue siendo 21
    elegirIva("10");
    await guardarConConflicto();
    expect(iva().value).toBe("21");

    elegirIva("0");
    rerender(formulario()); // mismo IVA real: la `key` del desplegable no cambia
    expect(iva().value).toBe("0");

    await guardarConConflicto();
    expect(bd.filas[0].iva_porcentaje).toBe(21);
    expect(iva().value).toBe("21");
  });

  it("guarda sin recargar después de avanzar el estado en la misma página", async () => {
    const { rerender } = render(formulario());
    escribir("A medias");
    cambiarEnOtraPestana({ estado: "en_reparacion" });
    rerender(formulario());
    expect(descripcion().value).toBe("A medias");
    await guardar();
    expect(bd.filas[0].descripcion).toBe("A medias");

    // Y también después de haber guardado.
    rerender(formulario());
    cambiarEnOtraPestana({ estado: "listo" });
    rerender(formulario());
    elegirIva("10");
    await guardar();
    expect(bd.filas[0].iva_porcentaje).toBe(10);
  });

  it("no pisa un cambio ajeno que llega al repintarse la página con texto a medias", async () => {
    const { rerender } = render(formulario());
    escribir("A medias");
    cambiarEnOtraPestana({ descripcion: "Texto de la otra pestaña" });
    rerender(formulario()); // p. ej. al añadir una línea
    await guardarConConflicto();
    expect(descripcion().value).toBe("A medias");
  });

  it("no pisa un cambio ajeno que llega al repintarse la página tras haber guardado", async () => {
    const { rerender } = render(formulario());
    elegirIva("10");
    await guardar();
    rerender(formulario());
    cambiarEnOtraPestana({ iva_porcentaje: 4 });
    rerender(formulario());
    await guardarConConflicto();
  });

  it("tras un error de validación conserva la versión antigua y lo escrito", async () => {
    render(formulario());
    cambiarEnOtraPestana({ iva_porcentaje: 4 });
    const largo = "x".repeat(2001);
    escribir(largo);
    elegirIva("10");
    await guardar();
    expect(screen.getByRole("alert").textContent).toContain("2000");
    expect(descripcion().value).toBe(largo);
    expect(iva().value).toBe("10");

    escribir("Corregido");
    await guardarConConflicto();
    expect(descripcion().value).toBe("Corregido");
  });

  it("tras un error de validación sin cambios ajenos se puede corregir y guardar", async () => {
    render(formulario());
    escribir("x".repeat(2001));
    await guardar();
    escribir("Corregido");
    await guardar();
    await waitFor(() => expect(bd.filas[0].descripcion).toBe("Corregido"));
  });
});
