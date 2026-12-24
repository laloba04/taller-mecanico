import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJE_SESION_CADUCADA } from "@/lib/borradorCliente";
import type { EstadoFormulario } from "@/lib/formularios";
import { EditorLineas } from "./EditorLineas";

const ORDEN = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const BOTON = "Proponer borrador con IA";

const BORRADOR = {
  revisiones: ["Comprobar el grosor de las pastillas"],
  lineas: [
    { tipo: "pieza", descripcion: "Pastillas de freno", cantidad: 2 },
    { tipo: "mano_obra", descripcion: "Cambio de pastillas", cantidad: 1.5 },
  ],
};

const fetchSimulado = vi.fn<typeof fetch>();
const accion = vi.fn(async (): Promise<EstadoFormulario> => ({}));

beforeEach(() => {
  fetchSimulado.mockReset();
  accion.mockClear();
  vi.stubGlobal("fetch", fetchSimulado);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(tieneDescripcion = true) {
  render(<EditorLineas accion={accion} ordenId={ORDEN} tieneDescripcion={tieneDescripcion} />);
}

function boton() {
  return screen.getByRole<HTMLButtonElement>("button", { name: /borrador/i });
}

function campo(etiqueta: RegExp) {
  return screen.getByLabelText<HTMLInputElement | HTMLSelectElement>(etiqueta);
}

describe("EditorLineas: borrador con IA", () => {
  it("muestra los avisos de sugerencia y de datos personales", () => {
    montar();
    expect(screen.getByText("Sugerencia de la IA: revísala antes de usarla.")).toBeTruthy();
    expect(screen.getByText(/No escribas datos personales/)).toBeTruthy();
  });

  it("sin descripción, el botón está desactivado y se explica por qué", () => {
    montar(false);
    expect(boton().disabled).toBe(true);
    expect(screen.getByText(/Escribe y guarda la descripción/)).toBeTruthy();
  });

  it("desactiva el botón mientras carga y pide solo con el id de la orden", async () => {
    let responder: (respuesta: Response) => void = () => {};
    fetchSimulado.mockReturnValue(new Promise<Response>((r) => (responder = r)));
    montar();

    fireEvent.click(boton());
    await waitFor(() => expect(boton().textContent).toBe("Pidiendo borrador…"));
    expect(boton().disabled).toBe(true);
    const [url, opciones] = fetchSimulado.mock.calls[0];
    expect(url).toBe("/api/ia/borrador");
    expect(opciones?.redirect).toBe("manual");
    expect(JSON.parse(String(opciones?.body))).toEqual({ orden_id: ORDEN });

    responder(Response.json(BORRADOR));
    await waitFor(() => expect(boton().textContent).toBe(BOTON));
    expect(boton().disabled).toBe(false);
    expect(screen.getByText("Comprobar el grosor de las pastillas")).toBeTruthy();
  });

  it("«Usar» rellena el formulario con el precio vacío y no guarda nada", async () => {
    fetchSimulado.mockResolvedValue(Response.json(BORRADOR));
    montar();
    fireEvent.change(campo(/^Precio/), { target: { value: "99" } });

    fireEvent.click(boton());
    const usar = await screen.findAllByRole("button", { name: /^Usar.*Cambio de pastillas/ });
    fireEvent.click(usar[0]);

    await waitFor(() => expect(campo(/^Descripción/).value).toBe("Cambio de pastillas"));
    expect(campo(/^Tipo/).value).toBe("mano_obra");
    expect(campo(/^Cantidad/).value).toBe("1,5");
    expect(campo(/^Precio/).value).toBe("");
    expect(document.activeElement).toBe(campo(/^Precio/));
    expect(accion).not.toHaveBeenCalled();
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("«Usar» dos veces la misma línea la vuelve a copiar", async () => {
    fetchSimulado.mockResolvedValue(Response.json(BORRADOR));
    montar();
    fireEvent.click(boton());
    const usar = await screen.findAllByRole("button", { name: /^Usar.*Pastillas de freno/ });

    fireEvent.click(usar[0]);
    await waitFor(() => expect(campo(/^Descripción/).value).toBe("Pastillas de freno"));
    fireEvent.change(campo(/^Descripción/), { target: { value: "Otra cosa" } });
    fireEvent.click(usar[0]);
    await waitFor(() => expect(campo(/^Descripción/).value).toBe("Pastillas de freno"));
    expect(campo(/^Cantidad/).value).toBe("2");
  });

  it("sesión caducada por redirección: aviso con enlace a /login", async () => {
    const json = vi.fn();
    fetchSimulado.mockResolvedValue({
      type: "opaqueredirect",
      status: 0,
      ok: false,
      headers: new Headers(),
      json,
    } as unknown as Response);
    montar();

    fireEvent.click(boton());
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain(MENSAJE_SESION_CADUCADA);
    expect(within(alerta).getByRole("link").getAttribute("href")).toBe("/login");
    expect(json).not.toHaveBeenCalled();
  });

  it("respuesta HTML: error genérico, sin intentar leerla como JSON", async () => {
    const respuesta = new Response("<!DOCTYPE html><title>Iniciar sesión</title>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    const json = vi.spyOn(respuesta, "json");
    fetchSimulado.mockResolvedValue(respuesta);
    montar();

    fireEvent.click(boton());
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe("No se pudo obtener el borrador. Inténtalo de nuevo.");
    expect(json).not.toHaveBeenCalled();
  });

  it("muestra el mensaje de error de la ruta", async () => {
    fetchSimulado.mockResolvedValue(
      Response.json({ error: "Se ha alcanzado el límite de uso de la IA." }, { status: 429 }),
    );
    montar();
    fireEvent.click(boton());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Se ha alcanzado el límite de uso de la IA.",
    );
  });

  it("pinta el texto de la IA como texto, sin interpretar HTML", async () => {
    fetchSimulado.mockResolvedValue(
      Response.json({ revisiones: ["<img src=x onerror=alert(1)>"], lineas: [] }),
    );
    montar();
    fireEvent.click(boton());
    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });
});
