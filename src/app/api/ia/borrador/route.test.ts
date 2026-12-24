// @vitest-environment node
import { createClient, type User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRORES_BORRADOR, FIN_DESCRIPCION, INICIO_DESCRIPCION, URL_GROQ } from "@/lib/ia";
import type { Database } from "@/lib/supabase/tipos";
import { POST } from "./route";

const ID = "3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const ID_AJENA = "7b7b2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const ID_USUARIO = "5a5a2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const ID_VEHICULO = "9d0c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f";
const CLAVE_FALSA = "clave-falsa-de-prueba";

type FilaSimulada = {
  id: string;
  user_id: string;
  estado: string;
  descripcion: string | null;
  vehiculos: {
    id: string;
    matricula: string;
    marca: string | null;
    modelo: string | null;
    anio: number | null;
    kilometros: number | null;
    clientes: { nombre: string; telefono: string; email: string };
  };
};

/**
 * Fila completa, con datos personales: aunque la BD devolviera más columnas de
 * las pedidas, a Groq solo deben llegar marca, modelo, año y descripción.
 */
function fila(extra: Partial<FilaSimulada> = {}): FilaSimulada {
  return {
    id: ID,
    user_id: ID_USUARIO,
    estado: "recibido",
    descripcion: "Ruido metálico al frenar en la rueda delantera izquierda",
    vehiculos: {
      id: ID_VEHICULO,
      matricula: "1234BCD",
      marca: "Citroën",
      modelo: "C4",
      anio: 2018,
      kilometros: 98765,
      clientes: { nombre: "José Núñez", telefono: "600123123", email: "jose@example.com" },
    },
    ...extra,
  };
}

/**
 * Tabla `ordenes` simulada: solo las filas que la RLS dejaría ver al usuario.
 * `limite`: lo que devuelve la RPC `consumir_llamada_ia` ("error" simula un fallo).
 */
const bd = {
  ordenes: [] as FilaSimulada[],
  fallar: false,
  limite: "ok" as string,
  llamadasRpc: 0,
};

async function fetchSupabase(entrada: RequestInfo | URL, opciones?: RequestInit): Promise<Response> {
  const url = new URL(String(entrada));
  if (url.pathname.endsWith("/rpc/consumir_llamada_ia")) {
    if (opciones?.method !== "POST") throw new Error("La RPC se llama con POST.");
    bd.llamadasRpc += 1;
    if (bd.limite === "error") {
      return Response.json(
        { code: "XX000", message: "detalle interno de la RPC", details: null, hint: null },
        { status: 500 },
      );
    }
    return Response.json(bd.limite);
  }
  if ((opciones?.method ?? "GET") !== "GET") throw new Error("Solo se simulan lecturas.");
  if (!url.pathname.endsWith("/ordenes")) throw new Error(`Ruta no simulada: ${url.pathname}`);
  if (bd.fallar) {
    return Response.json(
      { code: "XX000", message: "detalle interno de la BD", details: null, hint: null },
      { status: 500 },
    );
  }
  const filtro = url.searchParams.get("id");
  if (!filtro?.startsWith("eq.")) throw new Error(`Filtro no simulado: ${filtro}`);
  return Response.json(bd.ordenes.filter((o) => o.id === filtro.slice(3)));
}

vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: async () => cliente }));

const cliente = createClient<Database>("http://supabase.test", "clave-de-prueba", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchSupabase },
});

const USUARIO: User = {
  id: ID_USUARIO,
  aud: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-12-01T00:00:00Z",
};

function conSesion() {
  vi.spyOn(cliente.auth, "getUser").mockResolvedValue({ data: { user: USUARIO }, error: null });
}

/** `fetch` global simulado: es el que usa la ruta para llamar a Groq. */
const groq = vi.fn<typeof fetch>();

const BORRADOR = {
  revisiones: ["Comprobar el grosor de las pastillas", "Revisar el disco delantero izquierdo"],
  lineas: [
    { tipo: "pieza", descripcion: "Pastillas de freno delanteras", cantidad: 1 },
    { tipo: "mano_obra", descripcion: "Cambio de pastillas", cantidad: 0.75 },
  ],
};

function respuestaGroq(contenido: unknown, estado = 200): Response {
  const content = typeof contenido === "string" ? contenido : JSON.stringify(contenido);
  return Response.json({ choices: [{ message: { role: "assistant", content } }] }, { status: estado });
}

function pedir(cuerpo: unknown, cabeceras: Record<string, string> = {}): Promise<Response> {
  return POST(
    new Request("http://localhost/api/ia/borrador", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cabeceras },
      body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
    }),
  );
}

async function comprobarError(respuesta: Response, estado: number, mensaje: string) {
  expect(respuesta.status).toBe(estado);
  expect(respuesta.headers.get("content-type")).toMatch(/^application\/json/);
  expect(respuesta.headers.get("cache-control")).toBe("no-store, private");
  expect(respuesta.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await respuesta.json()).toEqual({ error: mensaje });
}

/** Cuerpo JSON que la ruta envió a Groq en la única llamada. */
function cuerpoEnviado(): { texto: string; json: Record<string, unknown> } {
  expect(groq).toHaveBeenCalledTimes(1);
  const [url, opciones] = groq.mock.calls[0];
  expect(String(url)).toBe(URL_GROQ);
  const texto = String(opciones?.body);
  return { texto, json: JSON.parse(texto) as Record<string, unknown> };
}

beforeEach(() => {
  bd.ordenes = [fila()];
  bd.fallar = false;
  bd.limite = "ok";
  bd.llamadasRpc = 0;
  groq.mockReset();
  groq.mockResolvedValue(respuestaGroq(BORRADOR));
  vi.stubGlobal("fetch", groq);
  vi.stubEnv("GROQ_API_KEY", CLAVE_FALSA);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  conSesion();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/ia/borrador: éxito", () => {
  it("devuelve el borrador validado, sin caché y sin precios", async () => {
    const respuesta = await pedir({ orden_id: ID });

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("cache-control")).toBe("no-store, private");
    expect(await respuesta.json()).toEqual(BORRADOR);
  });

  it("a Groq solo van marca, modelo, año y la descripción delimitada", async () => {
    await pedir({ orden_id: ID });
    const { texto, json } = cuerpoEnviado();
    const [, opciones] = groq.mock.calls[0];

    expect(json.model).toBe("openai/gpt-oss-120b");
    expect(json.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true },
    });
    expect(new Headers(opciones?.headers).get("authorization")).toBe(`Bearer ${CLAVE_FALSA}`);
    expect(opciones?.signal).toBeInstanceOf(AbortSignal);

    const mensajes = json.messages as { role: string; content: string }[];
    const usuario = mensajes.find((m) => m.role === "user")?.content ?? "";
    expect(usuario).toContain("Citroën");
    expect(usuario).toContain("C4");
    expect(usuario).toContain("2018");
    expect(usuario).toContain(
      `${INICIO_DESCRIPCION}\nRuido metálico al frenar en la rueda delantera izquierda\n${FIN_DESCRIPCION}`,
    );
    // La descripción no va en las instrucciones del sistema.
    const sistema = mensajes.find((m) => m.role === "system")?.content ?? "";
    expect(sistema).not.toContain("Ruido metálico");

    for (const prohibido of [
      "José",
      "Núñez",
      "600123123",
      "jose@example.com",
      "1234BCD",
      "1234 BCD",
      "98765",
      ID,
      ID_USUARIO,
      ID_VEHICULO,
    ]) {
      expect(texto).not.toContain(prohibido);
    }
  });

  it("si faltan marca, modelo o año los envía como desconocidos", async () => {
    bd.ordenes = [
      fila({
        vehiculos: { ...fila().vehiculos, marca: null, modelo: null, anio: null },
      }),
    ];
    await pedir({ orden_id: ID });
    expect(cuerpoEnviado().texto).toContain("marca desconocido, modelo desconocido, año desconocido");
  });
});

describe("POST /api/ia/borrador: errores de la petición y de la orden", () => {
  it.each([
    ["cuerpo no JSON", "no es json"],
    ["sin orden_id", {}],
    ["orden_id no es uuid", { orden_id: "123" }],
    ["claves extra", { orden_id: ID, descripcion: "otra cosa" }],
    ["array", [ID]],
    ["null", null],
  ])("400 con %s", async (_caso, cuerpo) => {
    await comprobarError(await pedir(cuerpo), 400, ERRORES_BORRADOR.peticion_no_valida.mensaje);
    expect(groq).not.toHaveBeenCalled();
    expect(bd.llamadasRpc).toBe(0);
  });

  it("400 si el Content-Type no es JSON", async () => {
    const respuesta = await pedir({ orden_id: ID }, { "Content-Type": "text/plain" });
    await comprobarError(respuesta, 400, ERRORES_BORRADOR.peticion_no_valida.mensaje);
  });

  it("400 si el cuerpo es demasiado grande", async () => {
    const respuesta = await pedir({ orden_id: ID, relleno: "x".repeat(2000) });
    await comprobarError(respuesta, 400, ERRORES_BORRADOR.peticion_no_valida.mensaje);
  });

  it("400 antes que 401: una petición no válida sin sesión es 400", async () => {
    vi.mocked(cliente.auth.getUser).mockRestore();
    await comprobarError(await pedir({}), 400, ERRORES_BORRADOR.peticion_no_valida.mensaje);
  });

  it("401 sin sesión, sin consultar la orden ni llamar a Groq", async () => {
    vi.mocked(cliente.auth.getUser).mockRestore();
    await comprobarError(await pedir({ orden_id: ID }), 401, ERRORES_BORRADOR.sin_sesion.mensaje);
    expect(groq).not.toHaveBeenCalled();
    expect(bd.llamadasRpc).toBe(0);
  });

  it("404 si la orden no existe o es de otro usuario (la RLS no la devuelve)", async () => {
    await comprobarError(
      await pedir({ orden_id: ID_AJENA }),
      404,
      ERRORES_BORRADOR.no_encontrada.mensaje,
    );
    expect(groq).not.toHaveBeenCalled();
    expect(bd.llamadasRpc).toBe(0);
  });

  it("500 sin detalles internos si falla la BD", async () => {
    bd.fallar = true;
    const respuesta = await pedir({ orden_id: ID });
    const texto = await respuesta.clone().text();
    expect(texto).not.toContain("detalle interno");
    await comprobarError(respuesta, 500, ERRORES_BORRADOR.error_bd.mensaje);
  });

  it("409 si la orden está entregada", async () => {
    bd.ordenes = [fila({ estado: "entregado" })];
    await comprobarError(await pedir({ orden_id: ID }), 409, ERRORES_BORRADOR.entregada.mensaje);
    expect(groq).not.toHaveBeenCalled();
    expect(bd.llamadasRpc).toBe(0);
  });

  it.each([null, "", "   \n "])("409 si la orden no tiene descripción (%j)", async (descripcion) => {
    bd.ordenes = [fila({ descripcion })];
    await comprobarError(
      await pedir({ orden_id: ID }),
      409,
      ERRORES_BORRADOR.sin_descripcion.mensaje,
    );
    expect(groq).not.toHaveBeenCalled();
    expect(bd.llamadasRpc).toBe(0);
  });

  it("los dos 409 tienen mensajes distintos", () => {
    expect(ERRORES_BORRADOR.entregada.mensaje).not.toBe(ERRORES_BORRADOR.sin_descripcion.mensaje);
  });

  it.each([undefined, "", "   "])("503 si falta GROQ_API_KEY (%j)", async (valor) => {
    vi.stubEnv("GROQ_API_KEY", valor);
    await comprobarError(await pedir({ orden_id: ID }), 503, ERRORES_BORRADOR.sin_clave.mensaje);
    expect(groq).not.toHaveBeenCalled();
    expect(bd.llamadasRpc).toBe(0);
  });

  it("409 antes que 503: una orden entregada sin clave es 409", async () => {
    vi.stubEnv("GROQ_API_KEY", undefined);
    bd.ordenes = [fila({ estado: "entregado" })];
    expect((await pedir({ orden_id: ID })).status).toBe(409);
  });
});

describe("POST /api/ia/borrador: límite diario de uso", () => {
  it("con 'ok' consume una llamada y llama a Groq una sola vez", async () => {
    const respuesta = await pedir({ orden_id: ID });
    expect(respuesta.status).toBe(200);
    expect(bd.llamadasRpc).toBe(1);
    expect(groq).toHaveBeenCalledTimes(1);
  });

  it("429 con 'limite_usuario', sin llamar a Groq", async () => {
    bd.limite = "limite_usuario";
    await comprobarError(
      await pedir({ orden_id: ID }),
      429,
      "Has llegado al límite de borradores con IA de hoy. Vuelve a intentarlo mañana.",
    );
    expect(bd.llamadasRpc).toBe(1);
    expect(groq).not.toHaveBeenCalled();
  });

  it("429 con 'limite_global', sin llamar a Groq", async () => {
    bd.limite = "limite_global";
    await comprobarError(
      await pedir({ orden_id: ID }),
      429,
      "Se ha alcanzado el límite diario de borradores con IA de la aplicación. Vuelve a intentarlo mañana.",
    );
    expect(groq).not.toHaveBeenCalled();
  });

  it("los tres mensajes de límite son distintos", () => {
    const mensajes = new Set([
      ERRORES_BORRADOR.limite_usuario.mensaje,
      ERRORES_BORRADOR.limite_global.mensaje,
      ERRORES_BORRADOR.limite.mensaje,
    ]);
    expect(mensajes.size).toBe(3);
  });

  it("500 sin detalles si falla la RPC, sin llamar a Groq", async () => {
    bd.limite = "error";
    const respuesta = await pedir({ orden_id: ID });
    expect(await respuesta.clone().text()).not.toContain("detalle interno");
    await comprobarError(respuesta, 500, "No se pudo comprobar el límite de uso.");
    expect(groq).not.toHaveBeenCalled();
  });

  it.each(["sin_sesion", "otra_cosa", ""])(
    "500 si la RPC devuelve %j, sin llamar a Groq",
    async (valor) => {
      bd.limite = valor;
      await comprobarError(
        await pedir({ orden_id: ID }),
        500,
        ERRORES_BORRADOR.error_limite.mensaje,
      );
      expect(groq).not.toHaveBeenCalled();
    },
  );
});

describe("POST /api/ia/borrador: errores de Groq", () => {
  it("429 si Groq responde con límite alcanzado", async () => {
    groq.mockResolvedValue(Response.json({ error: { message: "Rate limit" } }, { status: 429 }));
    await comprobarError(await pedir({ orden_id: ID }), 429, ERRORES_BORRADOR.limite.mensaje);
  });

  it.each([400, 401, 500, 503])("502 si Groq responde %i, sin su texto", async (estado) => {
    groq.mockResolvedValue(
      Response.json({ error: { message: "detalle interno de Groq" } }, { status: estado }),
    );
    const respuesta = await pedir({ orden_id: ID });
    expect(await respuesta.clone().text()).not.toContain("detalle interno");
    await comprobarError(respuesta, 502, ERRORES_BORRADOR.fallo.mensaje);
  });

  it("502 si falla la red", async () => {
    groq.mockRejectedValue(new TypeError("fetch failed"));
    await comprobarError(await pedir({ orden_id: ID }), 502, ERRORES_BORRADOR.fallo.mensaje);
  });

  it("504 si se agota el tiempo", async () => {
    groq.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
    await comprobarError(
      await pedir({ orden_id: ID }),
      504,
      ERRORES_BORRADOR.tiempo_agotado.mensaje,
    );
  });

  it.each([
    ["JSON inválido en content", respuestaGroq("{no es json")],
    ["sin choices", Response.json({ id: "x" })],
    ["cuerpo que no es JSON", new Response("<html></html>", { status: 200 })],
    [
      "tipo inventado",
      respuestaGroq({ revisiones: [], lineas: [{ tipo: "pintura", descripcion: "x", cantidad: 1 }] }),
    ],
    [
      "cantidad 0",
      respuestaGroq({ revisiones: [], lineas: [{ tipo: "pieza", descripcion: "x", cantidad: 0 }] }),
    ],
    [
      "cantidad negativa",
      respuestaGroq({ revisiones: [], lineas: [{ tipo: "pieza", descripcion: "x", cantidad: -1 }] }),
    ],
    [
      "más de 8 líneas",
      respuestaGroq({
        revisiones: [],
        lineas: Array.from({ length: 9 }, () => ({ tipo: "pieza", descripcion: "x", cantidad: 1 })),
      }),
    ],
    ["más de 5 revisiones", respuestaGroq({ revisiones: Array(6).fill("Revisar"), lineas: [] })],
    [
      "con precio",
      respuestaGroq({
        revisiones: [],
        lineas: [{ tipo: "pieza", descripcion: "x", cantidad: 1, precio: 1000 }],
      }),
    ],
  ])("502 si la respuesta no es válida: %s", async (_caso, respuesta) => {
    groq.mockResolvedValue(respuesta);
    await comprobarError(
      await pedir({ orden_id: ID }),
      502,
      ERRORES_BORRADOR.respuesta_no_valida.mensaje,
    );
  });

  it("el aviso del servidor no incluye la clave, el prompt ni el texto de Groq", async () => {
    groq.mockResolvedValue(
      Response.json({ error: { message: "detalle interno de Groq" } }, { status: 500 }),
    );
    await pedir({ orden_id: ID });
    const avisos = vi.mocked(console.warn).mock.calls.flat().map(String).join("\n");
    expect(avisos).not.toContain(CLAVE_FALSA);
    expect(avisos).not.toContain("Ruido metálico");
    expect(avisos).not.toContain("detalle interno");
  });
});
