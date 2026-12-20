import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { valoresFormulario, type EstadoFormulario } from "@/lib/formularios";
import { CAMPOS_LINEA } from "@/lib/ordenes";
import { FormularioLinea } from "./FormularioLinea";

afterEach(() => {
  cleanup();
});

const ERROR_CANTIDAD = "La cantidad debe ser mayor que 0.";

function campo(etiqueta: RegExp) {
  return screen.getByLabelText<HTMLInputElement | HTMLSelectElement>(etiqueta);
}

function escribir(etiqueta: RegExp, value: string) {
  fireEvent.change(campo(etiqueta), { target: { value } });
}

/** Como la acción real: error si la cantidad es 0; si no, `{}` para vaciar el formulario. */
function montar() {
  const enviados: Record<string, string>[] = [];
  const accion = vi.fn(
    async (_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> => {
      const valores = valoresFormulario(formData, CAMPOS_LINEA);
      enviados.push(valores);
      return valores.cantidad === "0" ? { errores: { cantidad: ERROR_CANTIDAD }, valores } : {};
    },
  );
  render(<FormularioLinea accion={accion} ordenId="orden-1" />);

  async function enviar() {
    const previas = accion.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Añadir línea" }));
    await waitFor(() => {
      expect(accion).toHaveBeenCalledTimes(previas + 1);
      expect(
        screen.getByRole<HTMLButtonElement>("button", { name: "Añadir línea" }).disabled,
      ).toBe(false);
    });
  }
  return { enviados, enviar };
}

function comprobarVacio() {
  expect(campo(/^Tipo/).value).toBe("pieza");
  expect(campo(/^Descripción/).value).toBe("");
  expect(campo(/^Cantidad/).value).toBe("1");
  expect(campo(/^Precio/).value).toBe("");
}

describe("FormularioLinea", () => {
  it("conserva «Mano de obra» tras un error en otro campo y lo reenvía", async () => {
    const { enviados, enviar } = montar();
    escribir(/^Tipo/, "mano_obra");
    escribir(/^Descripción/, "Cambio de pastillas");
    escribir(/^Cantidad/, "0");
    escribir(/^Precio/, "45,90");
    await enviar();

    expect(screen.getByRole("alert").textContent).toBe(ERROR_CANTIDAD);
    expect(campo(/^Tipo/).value).toBe("mano_obra");
    expect(campo(/^Descripción/).value).toBe("Cambio de pastillas");

    await enviar();
    expect(enviados[1].tipo).toBe("mano_obra");
  });

  it("conserva el último tipo elegido en dos errores seguidos", async () => {
    const { enviados, enviar } = montar();
    escribir(/^Cantidad/, "0");
    escribir(/^Tipo/, "mano_obra");
    await enviar();
    expect(campo(/^Tipo/).value).toBe("mano_obra");

    escribir(/^Tipo/, "pieza");
    await enviar();
    expect(campo(/^Tipo/).value).toBe("pieza");

    escribir(/^Tipo/, "mano_obra");
    await enviar();
    expect(campo(/^Tipo/).value).toBe("mano_obra");
    expect(enviados.map((v) => v.tipo)).toEqual(["mano_obra", "pieza", "mano_obra"]);
  });

  it("se vacía y vuelve a «Pieza» al añadir una línea con éxito", async () => {
    const { enviados, enviar } = montar();
    escribir(/^Tipo/, "mano_obra");
    escribir(/^Descripción/, "Diagnóstico");
    escribir(/^Cantidad/, "2");
    escribir(/^Precio/, "30");
    await enviar();
    expect(enviados[0].tipo).toBe("mano_obra");
    comprobarVacio();
  });

  it("también se vacía cuando el éxito llega después de un error", async () => {
    const { enviados, enviar } = montar();
    escribir(/^Tipo/, "mano_obra");
    escribir(/^Descripción/, "Diagnóstico");
    escribir(/^Cantidad/, "0");
    escribir(/^Precio/, "30");
    await enviar();

    escribir(/^Cantidad/, "2");
    await enviar();
    expect(enviados[1].tipo).toBe("mano_obra");
    comprobarVacio();
  });

  it("no quita el foco del campo desde el que se envía", async () => {
    const { enviar } = montar();
    escribir(/^Tipo/, "mano_obra");
    escribir(/^Cantidad/, "0");
    campo(/^Cantidad/).focus();
    await enviar();
    expect(document.activeElement).toBe(campo(/^Cantidad/));
  });
});
