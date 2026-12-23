import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { valoresFormulario, type EstadoFormulario } from "@/lib/formularios";
import { CAMPOS_EDITAR_ORDEN, CAMPOS_ORDEN } from "@/lib/ordenes";
import { FormularioOrden } from "./FormularioOrden";

afterEach(() => {
  cleanup();
});

const VEHICULOS = [
  { id: "v1", etiqueta: "1234BCD · Seat" },
  { id: "v2", etiqueta: "5678FGH · Opel" },
];

function selector(etiqueta: string) {
  return screen.getByLabelText<HTMLSelectElement>(etiqueta);
}

/** Pulsa el botón y espera a que la acción termine y el formulario vuelva a estar disponible. */
async function enviar(accion: ReturnType<typeof vi.fn>, boton: string) {
  const previas = accion.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: boton }));
  await waitFor(() => {
    expect(accion).toHaveBeenCalledTimes(previas + 1);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: boton }).disabled).toBe(false);
  });
}

describe("FormularioOrden (edición)", () => {
  function montar(iva = "21") {
    const enviados: Record<string, string>[] = [];
    const accion = vi.fn(
      async (_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> => {
        const valores = valoresFormulario(formData, CAMPOS_EDITAR_ORDEN);
        enviados.push(valores);
        return { exito: "Cambios guardados.", valores };
      },
    );
    render(
      <FormularioOrden
        accion={accion}
        id="orden-1"
        version="2026-12-20T10:00:00.123456+00:00"
        valoresIniciales={{ vehiculo_id: "", descripcion: "Frenos", iva_porcentaje: iva }}
        textoBoton="Guardar cambios"
      />,
    );
    return { accion, enviados };
  }

  it("muestra el IVA guardado y lo reenvía sin tocar nada", async () => {
    const { accion, enviados } = montar();
    expect(selector("IVA").value).toBe("21");

    fireEvent.change(selector("IVA"), { target: { value: "10" } });
    await enviar(accion, "Guardar cambios");

    expect(screen.getByRole("status").textContent).toBe("Cambios guardados.");
    expect(enviados[0].iva_porcentaje).toBe("10");
    expect(selector("IVA").value).toBe("10");

    await enviar(accion, "Guardar cambios");
    expect(enviados[1].iva_porcentaje).toBe("10");
    expect(selector("IVA").value).toBe("10");
  });

  it("impide que el navegador restaure el IVA y la versión al recargar", () => {
    montar();
    expect(selector("IVA").getAttribute("autocomplete")).toBe("off");
    const version = document.querySelector('input[name="version"]');
    expect(version?.getAttribute("autocomplete")).toBe("off");
  });

  it("envía tal cual la versión que recibió, con sus microsegundos", async () => {
    const version = "2026-12-20T10:00:00.123456+00:00";
    const versiones: (FormDataEntryValue | null)[] = [];
    const accion = vi.fn(
      async (_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> => {
        versiones.push(formData.get("version"));
        return {};
      },
    );
    render(
      <FormularioOrden
        accion={accion}
        id="orden-1"
        version={version}
        valoresIniciales={{ vehiculo_id: "", descripcion: "", iva_porcentaje: "21" }}
        textoBoton="Guardar cambios"
      />,
    );
    await enviar(accion, "Guardar cambios");
    expect(versiones).toEqual([version]);
  });

  it("conserva un IVA fuera de la lista y permite cambiarlo", async () => {
    const { accion, enviados } = montar("7");
    expect(selector("IVA").value).toBe("7");

    await enviar(accion, "Guardar cambios");
    expect(selector("IVA").value).toBe("7");

    fireEvent.change(selector("IVA"), { target: { value: "21" } });
    await enviar(accion, "Guardar cambios");
    expect(enviados.map((v) => v.iva_porcentaje)).toEqual(["7", "21"]);
    expect(selector("IVA").value).toBe("21");
  });
});

describe("FormularioOrden (conflicto de versión)", () => {
  const CONFLICTO = "La orden ha cambiado; recarga la página.";

  /** La acción responde siempre como `actualizarOrden` ante una versión antigua. */
  function montar(iva: string) {
    const accion = vi.fn(
      async (_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> => ({
        error: CONFLICTO,
        conflicto: true,
        valores: valoresFormulario(formData, CAMPOS_EDITAR_ORDEN),
      }),
    );
    const formulario = (ivaPagina: string) => (
      <FormularioOrden
        accion={accion}
        id="orden-1"
        version="2026-12-20T10:00:00.123456+00:00"
        valoresIniciales={{ vehiculo_id: "", descripcion: "Frenos", iva_porcentaje: ivaPagina }}
        textoBoton="Guardar cambios"
      />
    );
    const { rerender } = render(formulario(iva));
    return { accion, repintar: (ivaPagina: string) => rerender(formulario(ivaPagina)) };
  }

  it("muestra el IVA real de la orden, no el que se intentó guardar", async () => {
    const { accion } = montar("21");
    fireEvent.change(selector("IVA"), { target: { value: "4" } });
    await enviar(accion, "Guardar cambios");

    expect(screen.getByRole("alert").textContent).toBe(CONFLICTO);
    expect(selector("IVA").value).toBe("21");
  });

  it("sigue al IVA de la orden cuando la página se repinta con datos nuevos", async () => {
    const { accion, repintar } = montar("21");
    fireEvent.change(selector("IVA"), { target: { value: "4" } });
    await enviar(accion, "Guardar cambios");

    repintar("10"); // p. ej. tras añadir una línea o avanzar el estado
    expect(screen.getByRole("alert").textContent).toBe(CONFLICTO);
    expect(selector("IVA").value).toBe("10");
  });
});

describe("FormularioOrden (alta)", () => {
  function montar(vehiculoId = "") {
    const enviados: Record<string, string>[] = [];
    const accion = vi.fn(
      async (_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> => {
        const valores = valoresFormulario(formData, CAMPOS_ORDEN);
        enviados.push(valores);
        return { errores: { descripcion: "Descripción demasiado larga." }, valores };
      },
    );
    render(
      <FormularioOrden
        accion={accion}
        vehiculos={VEHICULOS}
        valoresIniciales={{ vehiculo_id: vehiculoId, descripcion: "", iva_porcentaje: "21" }}
        textoBoton="Crear orden"
      />,
    );
    return { accion, enviados };
  }

  it("no envía versión", async () => {
    const { accion } = montar("v1");
    await enviar(accion, "Crear orden");
    expect((accion.mock.calls[0][1] as FormData).has("version")).toBe(false);
  });

  it("preselecciona el vehículo indicado, o la opción vacía", () => {
    montar("v2");
    expect(selector("Vehículo").value).toBe("v2");
    cleanup();
    montar();
    expect(selector("Vehículo").value).toBe("");
  });

  it("conserva la preselección tras un error en otro campo", async () => {
    const { accion } = montar("v2");
    await enviar(accion, "Crear orden");
    expect(selector("Vehículo").value).toBe("v2");
  });

  it("conserva el vehículo y el IVA elegidos tras un error en otro campo", async () => {
    const { accion, enviados } = montar("v1");
    fireEvent.change(selector("Vehículo"), { target: { value: "v2" } });
    fireEvent.change(selector("IVA"), { target: { value: "4" } });
    await enviar(accion, "Crear orden");

    expect(screen.getByRole("alert").textContent).toBe("Descripción demasiado larga.");
    expect(selector("Vehículo").value).toBe("v2");
    expect(selector("IVA").value).toBe("4");

    await enviar(accion, "Crear orden");
    expect(enviados[1]).toMatchObject({ vehiculo_id: "v2", iva_porcentaje: "4" });
  });
});
