import { describe, expect, it } from "vitest";
import { importeLinea, totalesOrden } from "./calculos";
import {
  AVISO_SIN_VALIDEZ_FISCAL,
  documentoDisponible,
  esquemaPeticionDocumento,
  fechaArchivo,
  nombreArchivo,
  prepararDocumento,
  referenciaOrden,
  rutaDocumento,
  tipoDocumentoPermitido,
  type OrdenDocumento,
} from "./documentos";
import { formatEuro } from "./formato";

const ID = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const AHORA = new Date("2026-12-23T10:00:00Z");

function orden(extra: Partial<OrdenDocumento> = {}): OrdenDocumento {
  return {
    id: ID,
    estado: "en_reparacion",
    descripcion: "Revisión de frenos",
    iva_porcentaje: 21,
    fecha_entrada: "2026-12-20T09:00:00+00:00",
    fecha_entrega: null,
    vehiculos: {
      matricula: "1234BCD",
      marca: "Seat",
      modelo: "Ibiza",
      anio: 2015,
      kilometros: 123456,
      clientes: { nombre: "Ana Pérez", telefono: "600123123", email: "ana@example.com" },
    },
    lineas_orden: [
      { tipo: "pieza", descripcion: "Pastillas de freno", cantidad: 2, precio_unitario_centimos: 3550 },
      { tipo: "mano_obra", descripcion: "Montaje", cantidad: 1.5, precio_unitario_centimos: 3333 },
    ],
    ...extra,
  };
}

const ENTREGADA: Partial<OrdenDocumento> = {
  estado: "entregado",
  fecha_entrega: "2026-12-22T23:30:00+00:00",
};

describe("tipoDocumentoPermitido", () => {
  it("presupuesto para órdenes no entregadas y factura para entregadas", () => {
    expect(tipoDocumentoPermitido("recibido")).toBe("presupuesto");
    expect(tipoDocumentoPermitido("en_reparacion")).toBe("presupuesto");
    expect(tipoDocumentoPermitido("listo")).toBe("presupuesto");
    expect(tipoDocumentoPermitido("entregado")).toBe("factura");
  });
});

describe("esquemaPeticionDocumento", () => {
  it("acepta un uuid y un tipo válido", () => {
    expect(esquemaPeticionDocumento.safeParse({ id: ID, tipo: "factura" }).success).toBe(true);
    expect(esquemaPeticionDocumento.safeParse({ id: ID, tipo: "presupuesto" }).success).toBe(true);
  });

  it("rechaza ids que no son uuid y tipos desconocidos", () => {
    expect(esquemaPeticionDocumento.safeParse({ id: "123", tipo: "factura" }).success).toBe(false);
    expect(esquemaPeticionDocumento.safeParse({ id: ID, tipo: "albaran" }).success).toBe(false);
    expect(esquemaPeticionDocumento.safeParse({ id: ID, tipo: "Factura" }).success).toBe(false);
  });
});

describe("rutaDocumento y referenciaOrden", () => {
  it("construye la ruta del PDF", () => {
    expect(rutaDocumento(ID, "factura")).toBe(`/api/ordenes/${ID}/factura`);
  });

  it("la referencia son los 8 primeros caracteres del id en mayúsculas", () => {
    expect(referenciaOrden(ID)).toBe("3F1C2A4E");
  });
});

describe("fechaArchivo", () => {
  it("usa la fecha de España, no la UTC", () => {
    // 23:30 UTC del 22 son las 00:30 del 23 en Madrid (invierno).
    expect(fechaArchivo("2026-12-22T23:30:00+00:00")).toBe("2026-12-23");
    // 22:30 UTC del 30 de junio son las 00:30 del 1 de julio (verano).
    expect(fechaArchivo("2026-06-30T22:30:00+00:00")).toBe("2026-07-01");
    expect(fechaArchivo(new Date("2026-01-05T12:00:00Z"))).toBe("2026-01-05");
  });

  it("con una fecha no válida devuelve null", () => {
    expect(fechaArchivo("no es fecha")).toBeNull();
  });
});

describe("nombreArchivo", () => {
  it("tipo, matrícula normalizada y fecha", () => {
    expect(nombreArchivo("factura", "1234 bcd", "2026-12-23", ID)).toBe(
      "factura-1234BCD-2026-12-23.pdf",
    );
  });

  it("sin matrícula usa la referencia de la orden", () => {
    expect(nombreArchivo("presupuesto", null, "2026-12-23", ID)).toBe(
      "presupuesto-3F1C2A4E-2026-12-23.pdf",
    );
  });

  it("solo deja letras y dígitos aunque la matrícula traiga caracteres raros", () => {
    expect(nombreArchivo("factura", 'AB"/\\..\r\n12', "2026-12-23", ID)).toBe(
      "factura-AB12-2026-12-23.pdf",
    );
  });
});

describe("prepararDocumento", () => {
  it("presupuesto de una orden no entregada con importes de calculos.ts (IVA 21 %)", () => {
    const o = orden();
    const r = prepararDocumento(o, "presupuesto", AHORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { datos } = r;
    const esperado = totalesOrden(o.lineas_orden, 21);

    expect(datos.titulo).toBe("Presupuesto");
    expect(datos.aviso).toBeNull();
    expect(datos.referencia).toBe("3F1C2A4E");
    expect(datos.totales).toEqual(esperado);
    // 2 × 35,50 = 71,00 €; 1,5 × 33,33 = 49,995 → 50,00 €; base 121,00; IVA 25,41; total 146,41.
    expect(esperado).toEqual({
      piezas: 7100,
      manoObra: 5000,
      baseImponible: 12100,
      iva: 2541,
      total: 14641,
    });
    expect(datos.desglose).toEqual([
      { etiqueta: "Piezas", importe: formatEuro(7100), destacado: false },
      { etiqueta: "Mano de obra", importe: formatEuro(5000), destacado: false },
      { etiqueta: "Base imponible", importe: formatEuro(12100), destacado: false },
      { etiqueta: "IVA (21 %)", importe: formatEuro(2541), destacado: false },
      { etiqueta: "Total", importe: formatEuro(14641), destacado: true },
    ]);
    expect(datos.filas).toEqual([
      {
        tipo: "Pieza",
        descripcion: "Pastillas de freno",
        cantidad: "2",
        precioUnitario: formatEuro(3550),
        importe: formatEuro(importeLinea(2, 3550)),
      },
      {
        tipo: "Mano de obra",
        descripcion: "Montaje",
        cantidad: "1,5",
        precioUnitario: formatEuro(3333),
        importe: formatEuro(5000),
      },
    ]);
    expect(datos.fechas).toEqual([
      { etiqueta: "Fecha del presupuesto", valor: "23/12/2026" },
      { etiqueta: "Fecha de entrada", valor: "20/12/2026" },
    ]);
    expect(datos.descripcion).toBe("Revisión de frenos");
    expect(datos.nombreArchivo).toBe("presupuesto-1234BCD-2026-12-23.pdf");
  });

  it("factura de una orden entregada (IVA 10 %) con fecha de entrega en hora de España", () => {
    const o = orden({ ...ENTREGADA, iva_porcentaje: 10 });
    const r = prepararDocumento(o, "factura", AHORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const esperado = totalesOrden(o.lineas_orden, 10);
    expect(r.datos.totales).toEqual(esperado);
    expect(esperado.iva).toBe(1210);
    expect(esperado.total).toBe(13310);
    expect(r.datos.desglose.map((d) => d.importe)).toEqual(
      [esperado.piezas, esperado.manoObra, esperado.baseImponible, esperado.iva, esperado.total].map(
        formatEuro,
      ),
    );
    expect(r.datos.desglose[3].etiqueta).toBe("IVA (10 %)");
    expect(r.datos.fechas).toEqual([
      { etiqueta: "Fecha de entrada", valor: "20/12/2026" },
      { etiqueta: "Fecha de entrega", valor: "23/12/2026" },
    ]);
    expect(r.datos.nombreArchivo).toBe("factura-1234BCD-2026-12-23.pdf");
  });

  it("la factura sale como proforma y avisa de que no tiene validez fiscal", () => {
    expect(AVISO_SIN_VALIDEZ_FISCAL).toBe("Documento sin validez fiscal");
    const r = prepararDocumento(orden(ENTREGADA), "factura", AHORA);
    if (!r.ok) throw new Error("debería generarse");
    expect(r.datos.titulo).toBe("Factura proforma");
    expect(r.datos.aviso).toBe(AVISO_SIN_VALIDEZ_FISCAL);
  });

  it("incluye los datos de cliente y vehículo que existen y omite los vacíos", () => {
    const r = prepararDocumento(orden(), "presupuesto", AHORA);
    if (!r.ok) throw new Error("debería generarse");
    expect(r.datos.cliente).toEqual([
      { etiqueta: "Nombre", valor: "Ana Pérez" },
      { etiqueta: "Teléfono", valor: "600123123" },
      { etiqueta: "Email", valor: "ana@example.com" },
    ]);
    expect(r.datos.vehiculo).toEqual([
      { etiqueta: "Matrícula", valor: "1234BCD" },
      { etiqueta: "Marca y modelo", valor: "Seat Ibiza" },
      { etiqueta: "Año", valor: "2015" },
      { etiqueta: "Kilómetros", valor: "123.456 km" },
    ]);

    const minima = orden({
      descripcion: "   ",
      vehiculos: {
        matricula: "9999zzz",
        marca: null,
        modelo: null,
        anio: null,
        kilometros: null,
        clientes: { nombre: "Luis", telefono: null, email: "" },
      },
    });
    const r2 = prepararDocumento(minima, "presupuesto", AHORA);
    if (!r2.ok) throw new Error("debería generarse");
    expect(r2.datos.cliente).toEqual([{ etiqueta: "Nombre", valor: "Luis" }]);
    expect(r2.datos.vehiculo).toEqual([{ etiqueta: "Matrícula", valor: "9999ZZZ" }]);
    expect(r2.datos.descripcion).toBeNull();
  });

  it("una orden sin líneas sale con todo a 0,00 €", () => {
    const r = prepararDocumento(orden({ lineas_orden: [] }), "presupuesto", AHORA);
    if (!r.ok) throw new Error("debería generarse");
    expect(r.datos.filas).toEqual([]);
    expect(r.datos.desglose.at(-1)).toEqual({
      etiqueta: "Total",
      importe: formatEuro(0),
      destacado: true,
    });
  });

  it("rechaza la factura de una orden no entregada", () => {
    for (const estado of ["recibido", "en_reparacion", "listo"] as const) {
      const r = prepararDocumento(orden({ estado }), "factura", AHORA);
      expect(r).toMatchObject({ ok: false, error: "tipo_no_permitido" });
      if (!r.ok) expect(r.mensaje).toMatch(/factura.*entregada/i);
    }
  });

  it("rechaza el presupuesto de una orden entregada", () => {
    const r = prepararDocumento(orden(ENTREGADA), "presupuesto", AHORA);
    expect(r).toMatchObject({ ok: false, error: "tipo_no_permitido" });
    if (!r.ok) expect(r.mensaje).toMatch(/entregada.*factura/i);
  });

  it("no genera el documento si algún importe no se puede calcular", () => {
    const casos: Partial<OrdenDocumento>[] = [
      { iva_porcentaje: 7.5 },
      { iva_porcentaje: 101 },
      {
        lineas_orden: [
          { tipo: "pieza", descripcion: "Rara", cantidad: 1.234, precio_unitario_centimos: 100 },
        ],
      },
      {
        lineas_orden: [
          { tipo: "pieza", descripcion: "Negativa", cantidad: 1, precio_unitario_centimos: -1 },
        ],
      },
      {
        lineas_orden: [
          {
            tipo: "pieza",
            descripcion: "Enorme",
            cantidad: 9_999_999_999,
            precio_unitario_centimos: 99_999_999,
          },
        ],
      },
    ];
    for (const caso of casos) {
      const r = prepararDocumento(orden(caso), "presupuesto", AHORA);
      expect(r).toMatchObject({ ok: false, error: "datos_no_validos" });
    }
  });

  it("no genera la factura si la orden entregada no tiene una fecha de entrega válida", () => {
    const r = prepararDocumento(orden({ estado: "entregado", fecha_entrega: null }), "factura", AHORA);
    expect(r).toMatchObject({ ok: false, error: "datos_no_validos" });
  });
});

describe("documentoDisponible", () => {
  it("presupuesto para una orden no entregada con importes válidos", () => {
    for (const estado of ["recibido", "en_reparacion", "listo"] as const) {
      expect(documentoDisponible(orden({ estado }), AHORA)).toBe("presupuesto");
    }
    expect(documentoDisponible(orden({ lineas_orden: [] }), AHORA)).toBe("presupuesto");
  });

  it("factura para una orden entregada con fecha de entrega válida", () => {
    expect(documentoDisponible(orden(ENTREGADA), AHORA)).toBe("factura");
  });

  it.each([null, "", "no-es-una-fecha", "2026-13-45T99:00:00Z"])(
    "ninguno si la orden entregada tiene fecha de entrega %j",
    (fecha_entrega) => {
      expect(documentoDisponible(orden({ estado: "entregado", fecha_entrega }), AHORA)).toBeNull();
    },
  );

  it("ninguno si los importes no se pueden calcular", () => {
    expect(documentoDisponible(orden({ iva_porcentaje: 7.5 }), AHORA)).toBeNull();
    expect(documentoDisponible(orden({ ...ENTREGADA, iva_porcentaje: 7.5 }), AHORA)).toBeNull();
  });

  it("ninguno si el estado no es válido", () => {
    const estado = "desconocido" as OrdenDocumento["estado"];
    expect(documentoDisponible(orden({ estado }), AHORA)).toBeNull();
  });

  it("coincide con prepararDocumento: disponible si y solo si genera el documento", () => {
    const casos: Partial<OrdenDocumento>[] = [
      {},
      ENTREGADA,
      { estado: "entregado", fecha_entrega: null },
      { estado: "entregado", fecha_entrega: "no-es-una-fecha" },
      { iva_porcentaje: 7.5 },
      { ...ENTREGADA, iva_porcentaje: 7.5 },
      {
        lineas_orden: [
          { tipo: "pieza", descripcion: "Rara", cantidad: Number.NaN, precio_unitario_centimos: 100 },
        ],
      },
    ];
    for (const caso of casos) {
      const o = orden(caso);
      const disponible = documentoDisponible(o, AHORA);
      for (const tipo of ["presupuesto", "factura"] as const) {
        const r = prepararDocumento(o, tipo, AHORA);
        expect(r.ok).toBe(disponible === tipo);
        if (!r.ok && tipoDocumentoPermitido(o.estado) === tipo) {
          // Mismo caso en el que la ruta responde 422.
          expect(r.error).toBe("datos_no_validos");
        }
      }
    }
  });
});
