import { describe, expect, it } from "vitest";
import type { LineaCalculo } from "./calculos";
import type { EstadoOrden } from "./estados";
import {
  hrefHistorial,
  interpretarBusquedaMatricula,
  ordenarHistorial,
  totalEntregadas,
} from "./historial";

describe("interpretarBusquedaMatricula", () => {
  it("sin parámetro, vacío o solo espacios no hay búsqueda", () => {
    expect(interpretarBusquedaMatricula(undefined)).toEqual({ tipo: "vacia" });
    expect(interpretarBusquedaMatricula("")).toEqual({ tipo: "vacia" });
    expect(interpretarBusquedaMatricula("   ")).toEqual({ tipo: "vacia" });
    expect(interpretarBusquedaMatricula(" - ")).toEqual({ tipo: "vacia" });
  });

  it("normaliza espacios, guiones y minúsculas (D12)", () => {
    const esperado = { tipo: "valida", matricula: "1234BCD", texto: "1234 bcd" };
    expect(interpretarBusquedaMatricula("1234 bcd")).toEqual(esperado);
    expect(interpretarBusquedaMatricula("  1234-BCD ")).toEqual({
      ...esperado,
      texto: "1234-BCD",
    });
  });

  it("marca como no válida una matrícula que no pasa la validación", () => {
    expect(interpretarBusquedaMatricula("abc")).toEqual({ tipo: "invalida", texto: "abc" });
    expect(interpretarBusquedaMatricula("12345678901")).toMatchObject({ tipo: "invalida" });
    expect(interpretarBusquedaMatricula("ABCDEF")).toMatchObject({ tipo: "invalida" });
    expect(interpretarBusquedaMatricula("1234%BCD")).toMatchObject({ tipo: "invalida" });
  });

  it("con el parámetro repetido usa el primero", () => {
    expect(interpretarBusquedaMatricula(["1234bcd", "otra"])).toMatchObject({
      tipo: "valida",
      matricula: "1234BCD",
    });
    expect(interpretarBusquedaMatricula([])).toEqual({ tipo: "vacia" });
  });

  it("recorta textos muy largos para no devolverlos enteros", () => {
    const r = interpretarBusquedaMatricula("x".repeat(500));
    expect(r.tipo).toBe("invalida");
    if (r.tipo === "invalida") expect(r.texto.length).toBeLessThanOrEqual(100);
  });
});

describe("hrefHistorial", () => {
  it("construye el enlace con la matrícula normalizada", () => {
    expect(hrefHistorial("1234 bcd")).toBe("/historial?matricula=1234BCD");
    expect(hrefHistorial("M-1234-AB")).toBe("/historial?matricula=M1234AB");
  });
});

describe("ordenarHistorial", () => {
  const orden = (id: string, fecha_entrada: string, created_at = fecha_entrada) => ({
    id,
    fecha_entrada,
    created_at,
  });

  it("ordena de la más reciente a la más antigua sin modificar la entrada", () => {
    const entrada = [
      orden("a", "2026-01-10T09:00:00+00:00"),
      orden("b", "2026-03-01T09:00:00+00:00"),
      orden("c", "2025-12-31T23:00:00+00:00"),
    ];
    const copia = [...entrada];
    expect(ordenarHistorial(entrada).map((o) => o.id)).toEqual(["b", "a", "c"]);
    expect(entrada).toEqual(copia);
  });

  it("compara fechas reales aunque tengan distinta zona horaria", () => {
    const r = ordenarHistorial([
      orden("utc", "2026-01-10T08:30:00+00:00"),
      orden("madrid", "2026-01-10T09:00:00+01:00"),
    ]);
    expect(r.map((o) => o.id)).toEqual(["utc", "madrid"]);
  });

  it("a igual fecha de entrada, desempata por fecha de creación", () => {
    const r = ordenarHistorial([
      orden("antigua", "2026-01-10T09:00:00+00:00", "2026-01-10T09:00:00+00:00"),
      orden("nueva", "2026-01-10T09:00:00+00:00", "2026-01-10T10:00:00+00:00"),
    ]);
    expect(r.map((o) => o.id)).toEqual(["nueva", "antigua"]);
  });

  it("deja al final las fechas no válidas", () => {
    const r = ordenarHistorial([orden("mala", "ayer"), orden("buena", "2026-01-10T09:00:00Z")]);
    expect(r.map((o) => o.id)).toEqual(["buena", "mala"]);
  });
});

describe("totalEntregadas", () => {
  const lineas: LineaCalculo[] = [
    { tipo: "pieza", cantidad: 1, precio_unitario_centimos: 10000 },
    { tipo: "mano_obra", cantidad: 1.5, precio_unitario_centimos: 3333 },
  ];
  const orden = (estado: EstadoOrden, l: LineaCalculo[] = lineas, iva_porcentaje = 21) => ({
    estado,
    iva_porcentaje,
    lineas_orden: l,
  });

  it("sin órdenes el total es 0", () => {
    expect(totalEntregadas([])).toEqual({ total: 0, ordenes: 0, sinCalcular: 0 });
  });

  it("suma solo las entregadas, con IVA y en céntimos", () => {
    // Base 100,00 + 50,00 = 150,00 €; IVA 21 % = 31,50 € → 181,50 €.
    const r = totalEntregadas([
      orden("entregado"),
      orden("listo"),
      orden("recibido"),
      orden("en_reparacion"),
      orden("entregado", [{ tipo: "pieza", cantidad: 3, precio_unitario_centimos: 10 }], 10),
    ]);
    // 18150 + round(30 × 1,10) = 18150 + 33.
    expect(r).toEqual({ total: 18183, ordenes: 2, sinCalcular: 0 });
  });

  it("una entregada sin líneas cuenta como 0 €", () => {
    expect(totalEntregadas([orden("entregado", [])])).toEqual({
      total: 0,
      ordenes: 1,
      sinCalcular: 0,
    });
  });

  it("no rompe con una orden con datos no válidos: la cuenta aparte", () => {
    const r = totalEntregadas([orden("entregado"), orden("entregado", lineas, 150)]);
    expect(r).toEqual({ total: 18150, ordenes: 2, sinCalcular: 1 });
  });

  it("si la suma no cabe en un entero seguro devuelve total null", () => {
    const enorme: LineaCalculo[] = [
      { tipo: "pieza", cantidad: 9999.99, precio_unitario_centimos: 99_999_999 },
    ];
    const muchas = Array.from({ length: 20_000 }, () => orden("entregado", enorme, 0));
    expect(totalEntregadas(muchas).total).toBeNull();
  });
});
