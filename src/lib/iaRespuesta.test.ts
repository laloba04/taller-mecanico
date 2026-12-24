import { describe, expect, it } from "vitest";
import {
  MAX_LINEAS_IA,
  MAX_REVISIONES_IA,
  cantidadParaFormulario,
  esquemaBorradorIA,
  esquemaLineaIA,
} from "./iaRespuesta";
import { DESCRIPCION_LINEA_MAXIMA, TIPOS_LINEA } from "./ordenes";

const linea = (extra: Record<string, unknown> = {}) => ({
  tipo: "pieza",
  descripcion: "Junta del cárter",
  cantidad: 1,
  ...extra,
});

describe("esquemaLineaIA", () => {
  it.each([1, 0.5, 1.25, 9999.99])("acepta la cantidad %d", (cantidad) => {
    expect(esquemaLineaIA.safeParse(linea({ cantidad })).success).toBe(true);
  });

  it.each([0, -1, 0.001, 1.255, 10000, Number.NaN, Number.POSITIVE_INFINITY, "1"])(
    "rechaza la cantidad %s",
    (cantidad) => {
      expect(esquemaLineaIA.safeParse(linea({ cantidad })).success).toBe(false);
    },
  );

  it("acepta los tipos de línea de la app y rechaza los inventados", () => {
    for (const tipo of TIPOS_LINEA) {
      expect(esquemaLineaIA.safeParse(linea({ tipo })).success).toBe(true);
    }
    expect(esquemaLineaIA.safeParse(linea({ tipo: "pintura" })).success).toBe(false);
  });

  it("limita la descripción como en las líneas y rechaza la vacía", () => {
    const larga = "x".repeat(DESCRIPCION_LINEA_MAXIMA);
    expect(esquemaLineaIA.safeParse(linea({ descripcion: larga })).success).toBe(true);
    expect(esquemaLineaIA.safeParse(linea({ descripcion: `${larga}x` })).success).toBe(false);
    expect(esquemaLineaIA.safeParse(linea({ descripcion: "   " })).success).toBe(false);
  });

  it("rechaza claves extra, como un precio", () => {
    expect(esquemaLineaIA.safeParse(linea({ precio: 1000 })).success).toBe(false);
  });
});

describe("esquemaBorradorIA", () => {
  it("acepta hasta 5 revisiones y 8 líneas, y listas vacías", () => {
    expect(
      esquemaBorradorIA.safeParse({
        revisiones: Array(MAX_REVISIONES_IA).fill("Revisar"),
        lineas: Array.from({ length: MAX_LINEAS_IA }, () => linea()),
      }).success,
    ).toBe(true);
    expect(esquemaBorradorIA.safeParse({ revisiones: [], lineas: [] }).success).toBe(true);
  });

  it("rechaza el exceso de revisiones o de líneas (no recorta)", () => {
    expect(
      esquemaBorradorIA.safeParse({ revisiones: Array(6).fill("Revisar"), lineas: [] }).success,
    ).toBe(false);
    expect(
      esquemaBorradorIA.safeParse({
        revisiones: [],
        lineas: Array.from({ length: 9 }, () => linea()),
      }).success,
    ).toBe(false);
  });

  it("rechaza revisiones vacías o demasiado largas", () => {
    expect(esquemaBorradorIA.safeParse({ revisiones: [""], lineas: [] }).success).toBe(false);
    expect(
      esquemaBorradorIA.safeParse({
        revisiones: ["x".repeat(DESCRIPCION_LINEA_MAXIMA + 1)],
        lineas: [],
      }).success,
    ).toBe(false);
  });

  it("rechaza si falta una clave o sobra otra", () => {
    expect(esquemaBorradorIA.safeParse({ revisiones: [] }).success).toBe(false);
    expect(esquemaBorradorIA.safeParse({ revisiones: [], lineas: [], total: 1 }).success).toBe(
      false,
    );
  });
});

describe("cantidadParaFormulario", () => {
  it.each([
    [1, "1"],
    [1.5, "1,5"],
    [0.25, "0,25"],
    [9999.99, "9999,99"],
  ])("%d → %s", (cantidad, texto) => {
    expect(cantidadParaFormulario(cantidad)).toBe(texto);
  });
});
