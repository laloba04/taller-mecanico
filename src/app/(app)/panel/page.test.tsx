import { createClient } from "@supabase/supabase-js";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LineaCalculo } from "@/lib/calculos";
import { formatEuro } from "@/lib/formato";
import type { Database, EstadoOrden } from "@/lib/supabase/tipos";
import { LIMITE_LISTAS } from "@/lib/panel";
import PaginaPanel from "./page";

/** Texto de un importe tal como lo compara Testing Library (espacios normalizados). */
const euro = (centimos: number) => formatEuro(centimos).replace(/\s/g, " ");

const ID_VEHICULO = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const ID_CLIENTE = "9d0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";

type OrdenSimulada = {
  id: string;
  estado: EstadoOrden;
  fecha_entrada: string;
  fecha_entrega: string | null;
  iva_porcentaje: number;
  lineas_orden: LineaCalculo[];
  vehiculos: {
    id: string;
    matricula: string;
    clientes: { id: string; nombre: string } | null;
  } | null;
};

const PIEZA_100: LineaCalculo = { tipo: "pieza", cantidad: 1, precio_unitario_centimos: 10000 };
const VEHICULO = {
  id: ID_VEHICULO,
  matricula: "1234BCD",
  clientes: { id: ID_CLIENTE, nombre: "Ana Pérez" },
};

function orden(id: string, estado: EstadoOrden, extra: Partial<OrdenSimulada> = {}): OrdenSimulada {
  return {
    id,
    estado,
    fecha_entrada: "2026-12-01T09:00:00+00:00",
    fecha_entrega: null,
    iva_porcentaje: 21,
    lineas_orden: [PIEZA_100],
    vehiculos: VEHICULO,
    ...extra,
  };
}

/** Tabla `ordenes` simulada detrás del cliente real de supabase-js. */
const bd = {
  ordenes: [] as OrdenSimulada[],
  peticiones: [] as { url: URL; metodo: string }[],
  fallar: false,
  /** Tope de filas por respuesta, como `max-rows` de PostgREST. */
  maxFilas: Number.POSITIVE_INFINITY,
};

/** Aplica los filtros de PostgREST que usa el panel (estado y rango de fecha_entrega). */
function filtrar(url: URL, ordenes: OrdenSimulada[]): OrdenSimulada[] {
  const estado = url.searchParams.get("estado");
  const rango = url.searchParams.getAll("fecha_entrega");
  return ordenes.filter((o) => {
    if (estado === "neq.entregado" && o.estado === "entregado") return false;
    if (estado === "eq.entregado" && o.estado !== "entregado") return false;
    if (estado === "eq.listo" && o.estado !== "listo") return false;
    for (const filtro of rango) {
      const [operador, ...resto] = filtro.split(".");
      const limite = Date.parse(resto.join("."));
      const valor = o.fecha_entrega ? Date.parse(o.fecha_entrega) : Number.NaN;
      if (operador !== "gte" && operador !== "lt") throw new Error(`Filtro no simulado: ${filtro}`);
      if (Number.isNaN(valor)) return false;
      if (operador === "gte" && !(valor >= limite)) return false;
      if (operador === "lt" && !(valor < limite)) return false;
    }
    return true;
  });
}

/** Orden y límite de PostgREST (solo `fecha_entrada.asc` y `created_at.asc`). */
function ordenarYLimitar(url: URL, filas: OrdenSimulada[]): OrdenSimulada[] {
  let resultado = [...filas];
  const orden = url.searchParams.get("order");
  if (orden) {
    if (!orden.startsWith("fecha_entrada.asc")) throw new Error(`Orden no simulado: ${orden}`);
    resultado.sort((a, b) => Date.parse(a.fecha_entrada) - Date.parse(b.fecha_entrada));
  }
  const limite = url.searchParams.get("limit");
  if (limite) resultado = resultado.slice(0, Number(limite));
  return resultado.slice(0, bd.maxFilas);
}

async function fetchSimulado(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  const metodo = opciones?.method ?? "GET";
  bd.peticiones.push({ url, metodo });
  if (metodo !== "GET" && metodo !== "HEAD") throw new Error("Solo se simulan lecturas.");
  if (!url.pathname.endsWith("/ordenes")) throw new Error(`Ruta no simulada: ${url.pathname}`);
  if (bd.fallar) {
    return Response.json(
      { code: "XX000", message: "detalle interno de la BD", details: null, hint: null },
      { status: 500 },
    );
  }
  const coincidentes = filtrar(url, bd.ordenes);
  const filas = ordenarYLimitar(url, coincidentes);
  const cuenta = new Headers(opciones?.headers).get("Prefer")?.includes("count=exact");
  const headers = new Headers({ "content-type": "application/json" });
  if (cuenta) {
    const rango = filas.length > 0 ? `0-${filas.length - 1}` : "*";
    headers.set("content-range", `${rango}/${coincidentes.length}`);
  }
  if (metodo === "HEAD") return new Response(null, { status: 200, headers });
  return new Response(JSON.stringify(filas), { status: 200, headers });
}

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSimulado },
});

async function abrir() {
  return render(await PaginaPanel());
}

const cifra = (id: string) => screen.getByTestId(`cifra-${id}`);

/** Vista de tarjetas (móvil) del listado de órdenes listas. */
function tarjetasListas() {
  return within(
    within(screen.getByRole("region", { name: "Listas para entregar" })).getByRole("list"),
  );
}

beforeEach(() => {
  // Hoy: 23 de diciembre de 2026 en España. Solo se simula `Date` para no parar las promesas.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
  bd.peticiones = [];
  bd.fallar = false;
  bd.maxFilas = Number.POSITIVE_INFINITY;
  bd.ordenes = [
    orden("o-recibida", "recibido"),
    orden("o-taller", "en_reparacion"),
    orden("o-lista-nueva", "listo", { fecha_entrada: "2026-12-20T09:00:00+00:00" }),
    orden("o-lista-vieja", "listo", {
      fecha_entrada: "2026-11-02T09:00:00+00:00",
      iva_porcentaje: 10,
      vehiculos: { id: "otro", matricula: "9999ZZZ", clientes: null },
    }),
    // 1 de diciembre a las 00:30 en España: cuenta. 121,00 €
    orden("o-entregada-borde", "entregado", {
      fecha_entrega: "2026-11-30T23:30:00+00:00",
    }),
    // IVA 10 %: 110,00 €
    orden("o-entregada-mes", "entregado", {
      fecha_entrega: "2026-12-15T10:00:00+00:00",
      iva_porcentaje: 10,
    }),
    // 30 de noviembre a las 23:59 en España: no cuenta.
    orden("o-entregada-noviembre", "entregado", {
      fecha_entrega: "2026-11-30T22:59:00+00:00",
    }),
  ];
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PaginaPanel", () => {
  it("muestra las tres cifras", async () => {
    await abrir();
    expect(cifra("abiertas").textContent).toContain("Órdenes abiertas");
    expect(cifra("abiertas").textContent).toContain("4");
    expect(cifra("listas").textContent).toContain("Listas para entregar");
    expect(cifra("listas").textContent).toContain("2");
    expect(cifra("facturado").textContent).toContain("Facturado en diciembre de 2026");
    expect(within(cifra("facturado")).getByText(euro(23100))).toBeTruthy();
    expect(screen.queryByText(/datos no válidos/)).toBeNull();
  });

  it("pide las entregadas entre medianoche del 1 y medianoche del mes siguiente en España", async () => {
    await abrir();
    const entregadas = bd.peticiones.find(
      (p) => p.url.searchParams.get("estado") === "eq.entregado",
    );
    expect(entregadas?.url.searchParams.getAll("fecha_entrega")).toEqual([
      "gte.2026-11-30T23:00:00.000Z",
      "lt.2026-12-31T23:00:00.000Z",
    ]);
  });

  it("solo la cifra de listas enlaza al listado filtrado (no hay filtro de abiertas ni por mes)", async () => {
    await abrir();
    expect(within(cifra("listas")).getByRole("link").getAttribute("href")).toBe(
      "/ordenes?estado=listo",
    );
    expect(within(cifra("abiertas")).queryByRole("link")).toBeNull();
    expect(within(cifra("facturado")).queryByRole("link")).toBeNull();
  });

  it("avisa si alguna entregada del mes tiene datos no válidos", async () => {
    bd.ordenes.push(
      orden("o-mala", "entregado", { fecha_entrega: "2026-12-10T10:00:00Z", iva_porcentaje: 150 }),
    );
    await abrir();
    expect(within(cifra("facturado")).getByText(euro(23100))).toBeTruthy();
    expect(
      screen.getByText("Una orden entregada este mes tiene datos no válidos y no se ha sumado."),
    ).toBeTruthy();
  });

  it("lista las órdenes listas, de la más antigua a la más reciente, con sus datos y enlaces", async () => {
    await abrir();
    const enlaces = tarjetasListas()
      .getAllByRole("link", { name: /^Orden del/ })
      .map((a) => a.getAttribute("href"));
    expect(enlaces).toEqual(["/ordenes/o-lista-vieja", "/ordenes/o-lista-nueva"]);

    const [vieja, nueva] = tarjetasListas()
      .getAllByRole("listitem")
      .map((li) => within(li));
    expect(vieja.getByText("02/11/2026")).toBeTruthy();
    expect(vieja.getByText("9999ZZZ")).toBeTruthy();
    expect(vieja.getAllByText("—").length).toBeGreaterThan(0);
    expect(vieja.getByText(euro(11000))).toBeTruthy();

    expect(nueva.getByText("20/12/2026")).toBeTruthy();
    expect(nueva.getByRole("link", { name: "1234BCD" }).getAttribute("href")).toBe(
      `/vehiculos/${ID_VEHICULO}`,
    );
    expect(nueva.getByRole("link", { name: "Ana Pérez" }).getAttribute("href")).toBe(
      `/clientes/${ID_CLIENTE}`,
    );
    expect(nueva.getByText(euro(12100))).toBeTruthy();
  });

  it("si no hay órdenes lo dice y las cifras son cero", async () => {
    bd.ordenes = [];
    await abrir();
    expect(screen.getByText("No hay órdenes listas para entregar.")).toBeTruthy();
    expect(cifra("abiertas").textContent).toContain("0");
    expect(cifra("listas").textContent).toContain("0");
    expect(within(cifra("facturado")).getByText(euro(0))).toBeTruthy();
  });

  it("las abiertas se cuentan en la BD sin descargar filas", async () => {
    await abrir();
    const recuento = bd.peticiones.find(
      (p) => p.url.searchParams.get("estado") === "neq.entregado",
    );
    expect(recuento?.metodo).toBe("HEAD");
  });

  it("si hay más listas que el límite muestra las más antiguas y lo avisa", async () => {
    const total = LIMITE_LISTAS + 3;
    for (let i = 0; i < total - 2; i += 1) {
      const dia = String((i % 28) + 1).padStart(2, "0");
      bd.ordenes.push(orden(`o-extra-${i}`, "listo", { fecha_entrada: `2026-10-${dia}T09:00:00+00:00` }));
    }
    await abrir();
    expect(cifra("listas").textContent).toContain(String(total));
    expect(tarjetasListas().getAllByRole("listitem")).toHaveLength(LIMITE_LISTAS);
    expect(
      screen.getByText(`Se muestran las ${LIMITE_LISTAS} más antiguas de ${total}.`),
    ).toBeTruthy();
    // Las dos de noviembre y diciembre son las más recientes: no caben.
    expect(screen.queryByRole("link", { name: "Orden del 20/12/2026" })).toBeNull();
  });

  it("sin aviso de límite si se muestran todas las listas", async () => {
    await abrir();
    expect(screen.queryByText(/más antiguas de/)).toBeNull();
  });

  it("avisa si la BD devuelve menos entregadas del mes de las que hay", async () => {
    bd.maxFilas = 1;
    await abrir();
    expect(
      screen.getByText(
        "No se han podido leer todas las órdenes entregadas este mes: el total puede estar incompleto.",
      ),
    ).toBeTruthy();
  });

  it("si el total no cabe en un número seguro muestra un guion y lo explica", async () => {
    const enorme: LineaCalculo = {
      tipo: "pieza",
      cantidad: 1,
      precio_unitario_centimos: 4_000_000_000_000_000,
    };
    bd.ordenes = [
      orden("o-a", "entregado", { fecha_entrega: "2026-12-10T10:00:00Z", lineas_orden: [enorme] }),
      orden("o-b", "entregado", { fecha_entrega: "2026-12-11T10:00:00Z", lineas_orden: [enorme] }),
    ];
    await abrir();
    expect(within(cifra("facturado")).getByText("—")).toBeTruthy();
    expect(
      screen.getByText("El total del mes es demasiado grande para calcularlo."),
    ).toBeTruthy();
  });

  it("si una consulta falla muestra un mensaje genérico sin detalles internos", async () => {
    bd.fallar = true;
    await abrir();
    expect(screen.getByRole("alert").textContent).toBe(
      "No se pudo cargar el panel. Inténtalo de nuevo.",
    );
    expect(document.body.textContent).not.toContain("detalle interno");
    expect(screen.queryByTestId("cifra-abiertas")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Panel" })).toBeTruthy();
  });
});
