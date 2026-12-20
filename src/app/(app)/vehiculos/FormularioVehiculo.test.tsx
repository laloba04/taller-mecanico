import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { valoresFormulario, type EstadoFormulario } from "@/lib/formularios";
import { FormularioVehiculo } from "./FormularioVehiculo";

afterEach(() => {
  cleanup();
});

const CLIENTES = [
  { id: "c1", nombre: "Ana López" },
  { id: "c2", nombre: "Luis Pérez" },
];
const CAMPOS = ["cliente_id", "matricula", "marca", "modelo", "anio", "kilometros"];

function cliente() {
  return screen.getByLabelText<HTMLSelectElement>("Cliente");
}

function montar(clienteId: string, errores: Record<string, string>) {
  const enviados: Record<string, string>[] = [];
  const accion = vi.fn(
    async (_previo: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> => {
      const valores = valoresFormulario(formData, CAMPOS);
      enviados.push(valores);
      return { errores, valores };
    },
  );
  render(
    <FormularioVehiculo
      accion={accion}
      clientes={CLIENTES}
      valoresIniciales={{
        cliente_id: clienteId,
        matricula: "",
        marca: "",
        modelo: "",
        anio: "",
        kilometros: "",
      }}
      textoBoton="Crear vehículo"
      rutaCancelar="/vehiculos"
    />,
  );

  async function enviar() {
    const previas = accion.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Crear vehículo" }));
    await waitFor(() => {
      expect(accion).toHaveBeenCalledTimes(previas + 1);
      expect(
        screen.getByRole<HTMLButtonElement>("button", { name: "Crear vehículo" }).disabled,
      ).toBe(false);
    });
  }
  return { enviados, enviar };
}

describe("FormularioVehiculo", () => {
  it("preselecciona el cliente y lo conserva tras un error en otro campo", async () => {
    const { enviar } = montar("c2", { matricula: "Matrícula obligatoria." });
    expect(cliente().value).toBe("c2");
    await enviar();
    expect(cliente().value).toBe("c2");
  });

  it("conserva el cliente elegido tras un error en otro campo y lo reenvía", async () => {
    const { enviados, enviar } = montar("", { matricula: "Matrícula obligatoria." });
    expect(cliente().value).toBe("");
    fireEvent.change(cliente(), { target: { value: "c2" } });
    await enviar();

    expect(screen.getByRole("alert").textContent).toBe("Matrícula obligatoria.");
    expect(cliente().value).toBe("c2");

    await enviar();
    expect(enviados[1].cliente_id).toBe("c2");
  });

  it("asocia el error del selector de forma accesible", async () => {
    const { enviar } = montar("c1", { cliente_id: "Elige un cliente." });
    fireEvent.change(cliente(), { target: { value: "" } });
    await enviar();

    expect(cliente().value).toBe("");
    expect(cliente().getAttribute("aria-invalid")).toBe("true");
    const idError = cliente().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(idError)?.textContent).toBe("Elige un cliente.");
  });
});
