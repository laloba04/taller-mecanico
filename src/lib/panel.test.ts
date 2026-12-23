import { describe, expect, it } from "vitest";
import type { LineaCalculo } from "./calculos";
import type { EstadoOrden } from "./estados";
import {
  avisoListas,
  estaEnMes,
  facturacionMes,
  mesActual,
  type OrdenFacturable,
} from "./panel";

const iso = (d: Date) => d.toISOString();

describe("mesActual (hora de España)", () => {
  it("invierno: el 1 de diciembre a las 00:30 en España ya es diciembre", () => {
    // 2026-12-01 00:30 CET = 2026-11-30 23:30 UTC
    const mes = mesActual(new Date("2026-11-30T23:30:00Z"));
    expect(mes.etiqueta).toBe("diciembre de 2026");
    expect(iso(mes.inicio)).toBe("2026-11-30T23:00:00.000Z");
    expect(iso(mes.fin)).toBe("2026-12-31T23:00:00.000Z");
  });

  it("invierno: el 30 de noviembre a las 23:59 en España aún es noviembre", () => {
    const mes = mesActual(new Date("2026-11-30T22:59:00Z"));
    expect(mes.etiqueta).toBe("noviembre de 2026");
    expect(iso(mes.inicio)).toBe("2026-10-31T23:00:00.000Z");
    expect(iso(mes.fin)).toBe("2026-11-30T23:00:00.000Z");
  });

  it("verano: el 1 de julio a las 00:30 en España ya es julio", () => {
    // 2026-07-01 00:30 CEST = 2026-06-30 22:30 UTC
    const mes = mesActual(new Date("2026-06-30T22:30:00Z"));
    expect(mes.etiqueta).toBe("julio de 2026");
    expect(iso(mes.inicio)).toBe("2026-06-30T22:00:00.000Z");
    expect(iso(mes.fin)).toBe("2026-07-31T22:00:00.000Z");
  });

  it("verano: el 30 de junio a las 23:59 en España aún es junio", () => {
    const mes = mesActual(new Date("2026-06-30T21:59:00Z"));
    expect(mes.etiqueta).toBe("junio de 2026");
    expect(iso(mes.inicio)).toBe("2026-05-31T22:00:00.000Z");
    expect(iso(mes.fin)).toBe("2026-06-30T22:00:00.000Z");
  });

  it("cambio de año: el 1 de enero a las 00:30 en España es enero del año siguiente", () => {
    const mes = mesActual(new Date("2026-12-31T23:30:00Z"));
    expect(mes.etiqueta).toBe("enero de 2027");
    expect(iso(mes.inicio)).toBe("2026-12-31T23:00:00.000Z");
    expect(iso(mes.fin)).toBe("2027-01-31T23:00:00.000Z");
  });

  it("cambio de año: el 31 de diciembre a las 23:59 en España aún es diciembre", () => {
    const mes = mesActual(new Date("2026-12-31T22:59:00Z"));
    expect(mes.etiqueta).toBe("diciembre de 2026");
    expect(iso(mes.fin)).toBe("2026-12-31T23:00:00.000Z");
  });

  it("meses con cambio de hora: empiezan y acaban a medianoche española", () => {
    // Marzo 2026: el horario de verano empieza el 29.
    const marzo = mesActual(new Date("2026-03-15T12:00:00Z"));
    expect(iso(marzo.inicio)).toBe("2026-02-28T23:00:00.000Z");
    expect(iso(marzo.fin)).toBe("2026-03-31T22:00:00.000Z");
    // Octubre 2026: el horario de verano acaba el 25.
    const octubre = mesActual(new Date("2026-10-15T12:00:00Z"));
    expect(iso(octubre.inicio)).toBe("2026-09-30T22:00:00.000Z");
    expect(iso(octubre.fin)).toBe("2026-10-31T23:00:00.000Z");
  });

  it("lanza RangeError con una fecha no válida", () => {
    expect(() => mesActual(new Date("no es fecha"))).toThrow(RangeError);
  });
});

describe("estaEnMes", () => {
  const diciembre = mesActual(new Date("2026-12-23T10:00:00Z"));

  it("incluye el inicio y excluye el fin (medianoche española)", () => {
    expect(estaEnMes("2026-11-30T22:59:59.999Z", diciembre)).toBe(false);
    expect(estaEnMes("2026-11-30T23:00:00Z", diciembre)).toBe(true);
    expect(estaEnMes("2026-12-01T00:30:00+01:00", diciembre)).toBe(true);
    expect(estaEnMes("2026-12-31T22:59:59Z", diciembre)).toBe(true);
    expect(estaEnMes("2026-12-31T23:00:00Z", diciembre)).toBe(false);
  });

  it("sin fecha o con fecha no válida no está en el mes", () => {
    expect(estaEnMes(null, diciembre)).toBe(false);
    expect(estaEnMes(undefined, diciembre)).toBe(false);
    expect(estaEnMes("", diciembre)).toBe(false);
    expect(estaEnMes("ayer", diciembre)).toBe(false);
  });
});

describe("avisoListas", () => {
  it("sin aviso si se muestran todas", () => {
    expect(avisoListas(0, 0)).toBeNull();
    expect(avisoListas(3, 3)).toBeNull();
  });

  it("avisa si hay más listas que las mostradas", () => {
    expect(avisoListas(50, 73)).toBe("Se muestran las 50 más antiguas de 73.");
  });
});

describe("facturacionMes", () => {
  const PIEZA_100: LineaCalculo = { tipo: "pieza", cantidad: 1, precio_unitario_centimos: 10000 };
  const MES = mesActual(new Date("2026-12-23T10:00:00Z"));

  type Orden = OrdenFacturable & { id: string };

  function orden(id: string, estado: EstadoOrden, extra: Partial<Orden> = {}): Orden {
    return {
      id,
      estado,
      fecha_entrega: "2026-12-10T10:00:00Z",
      iva_porcentaje: 21,
      lineas_orden: [PIEZA_100],
      ...extra,
    };
  }

  it("sin órdenes es cero y completo", () => {
    expect(facturacionMes([], MES, 0)).toEqual({
      total: 0,
      ordenes: 0,
      sinCalcular: 0,
      incompleto: false,
    });
  });

  it("factura con IVA solo las entregadas dentro del mes en hora de España", () => {
    const filas = [
      // 1 de diciembre 00:30 en España: cuenta.
      orden("borde-inicio", "entregado", { fecha_entrega: "2026-11-30T23:30:00Z" }),
      // 30 de noviembre 23:59 en España: no cuenta.
      orden("noviembre", "entregado", { fecha_entrega: "2026-11-30T22:59:00Z" }),
      // 1 de enero 00:00 en España: no cuenta.
      orden("enero", "entregado", { fecha_entrega: "2026-12-31T23:00:00Z" }),
      // IVA 10 %: 100,00 € + 10 % = 110,00 €.
      orden("iva10", "entregado", { fecha_entrega: "2026-12-15T10:00:00Z", iva_porcentaje: 10 }),
      orden("sin-fecha", "entregado", { fecha_entrega: null }),
      // Listo con fecha de entrega en el mes: no está entregada, no factura.
      orden("listo", "listo", { fecha_entrega: "2026-12-15T10:00:00Z" }),
    ];
    // 121,00 € + 110,00 €
    expect(facturacionMes(filas, MES, filas.length)).toEqual({
      total: 23100,
      ordenes: 2,
      sinCalcular: 0,
      incompleto: false,
    });
  });

  it("las entregadas con datos no válidos no suman y se cuentan aparte", () => {
    const filas = [orden("buena", "entregado"), orden("mala", "entregado", { iva_porcentaje: 150 })];
    expect(facturacionMes(filas, MES, 2)).toMatchObject({
      total: 12100,
      ordenes: 2,
      sinCalcular: 1,
    });
  });

  it("marca incompleto si la BD tiene más entregadas que las filas recibidas", () => {
    expect(facturacionMes([orden("a", "entregado")], MES, 2).incompleto).toBe(true);
    expect(facturacionMes([orden("a", "entregado")], MES, 1).incompleto).toBe(false);
  });

  it("total null si la suma no cabe en un entero seguro", () => {
    const enorme: LineaCalculo = {
      tipo: "pieza",
      cantidad: 1,
      precio_unitario_centimos: 4_000_000_000_000_000,
    };
    const filas = [
      orden("a", "entregado", { lineas_orden: [enorme] }),
      orden("b", "entregado", { lineas_orden: [enorme] }),
    ];
    expect(facturacionMes(filas, MES, 2)).toMatchObject({ total: null, ordenes: 2, sinCalcular: 0 });
  });
});
