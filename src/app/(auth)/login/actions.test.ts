import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJE_ERROR_DEMO } from "@/lib/demo";
import * as acciones from "./actions";

const EMAIL_DEMO = "demo-falso@example.com";
const CLAVE_DEMO = " clave-falsa-de-test ";
const MENSAJE_INTERNO = "detalle interno de Supabase";

type Credenciales = { email: string; password: string };
type Respuesta = { error: { code?: string; message: string } | null };

const simulados = vi.hoisted(() => ({
  crearCliente: vi.fn(),
  signIn: vi.fn<(credenciales: Credenciales) => Promise<Respuesta>>(),
  // Como el `redirect` real, lanza: si estuviera dentro de un try/catch, el test fallaría.
  redirect: vi.fn((ruta: string) => {
    throw new Error(`NEXT_REDIRECT ${ruta}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: simulados.redirect }));
vi.mock("@/lib/supabase/server", () => ({ crearClienteServidor: simulados.crearCliente }));

const METODOS_CONSOLA = ["log", "info", "warn", "error", "debug"] as const;
let consola: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  vi.stubEnv("DEMO_EMAIL", EMAIL_DEMO);
  vi.stubEnv("DEMO_PASSWORD", CLAVE_DEMO);
  simulados.redirect.mockClear();
  simulados.signIn.mockReset().mockResolvedValue({ error: null });
  simulados.crearCliente
    .mockReset()
    .mockResolvedValue({ auth: { signInWithPassword: simulados.signIn } });
  consola = METODOS_CONSOLA.map((metodo) =>
    vi.spyOn(console, metodo).mockImplementation(() => undefined),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function formulario(campos: Record<string, string>): FormData {
  const datos = new FormData();
  for (const [campo, valor] of Object.entries(campos)) datos.set(campo, valor);
  return datos;
}

it("el módulo solo expone entrar y la demo: no hay registro", () => {
  expect(Object.keys(acciones).sort()).toEqual(["entrarEnDemo", "iniciarSesion"]);
});

describe("entrarEnDemo", () => {
  it("entra con las credenciales del entorno, sin recortar la contraseña, y va al panel", async () => {
    await expect(acciones.entrarEnDemo()).rejects.toThrow("NEXT_REDIRECT /panel");
    expect(simulados.signIn).toHaveBeenCalledExactlyOnceWith({
      email: EMAIL_DEMO,
      password: CLAVE_DEMO,
    });
  });

  it.each([
    ["DEMO_EMAIL", undefined],
    ["DEMO_EMAIL", ""],
    ["DEMO_EMAIL", "   "],
    ["DEMO_PASSWORD", undefined],
    ["DEMO_PASSWORD", ""],
    ["DEMO_PASSWORD", "   "],
  ])("con %s = %j devuelve el error fijo sin llamar a Supabase", async (variable, valor) => {
    vi.stubEnv(variable, valor);
    expect(await acciones.entrarEnDemo()).toEqual({ error: MENSAJE_ERROR_DEMO });
    expect(simulados.crearCliente).not.toHaveBeenCalled();
    expect(simulados.redirect).not.toHaveBeenCalled();
  });

  const detalle = `${MENSAJE_INTERNO} ${EMAIL_DEMO} ${CLAVE_DEMO}`;
  it.each([
    [
      "Supabase devuelve un error",
      () => simulados.signIn.mockResolvedValue({ error: { message: detalle } }),
    ],
    ["la llamada lanza", () => simulados.signIn.mockRejectedValue(new Error(detalle))],
    ["no se puede crear el cliente", () => simulados.crearCliente.mockRejectedValue(new Error(detalle))],
  ])("si %s, solo sale el mensaje fijo y no se registra nada", async (_caso, preparar) => {
    preparar();
    // Igualdad exacta: ni email, ni contraseña, ni mensaje original.
    expect(await acciones.entrarEnDemo()).toEqual({ error: MENSAJE_ERROR_DEMO });
    expect(simulados.redirect).not.toHaveBeenCalled();
    for (const espia of consola) expect(espia).not.toHaveBeenCalled();
  });
});

describe("iniciarSesion", () => {
  const DATOS = { email: "ana@example.com", password: "otra-clave-falsa" };

  it("entra con lo escrito en el formulario y va a la página pedida", async () => {
    const datos = formulario({ ...DATOS, siguiente: "/clientes" });
    await expect(acciones.iniciarSesion({}, datos)).rejects.toThrow("NEXT_REDIRECT /clientes");
    expect(simulados.signIn).toHaveBeenCalledExactlyOnceWith(DATOS);
  });

  it.each(["", "https://malo.example", "//malo.example"])(
    "con siguiente = %j va al panel",
    async (siguiente) => {
      const datos = formulario({ ...DATOS, siguiente });
      await expect(acciones.iniciarSesion({}, datos)).rejects.toThrow(/^NEXT_REDIRECT \/panel$/);
    },
  );

  it("valida antes de llamar a Supabase y conserva el email", async () => {
    const estado = await acciones.iniciarSesion({}, formulario({ email: "no-es-email" }));
    expect(estado).toEqual({
      email: "no-es-email",
      errores: { email: "Introduce un email válido.", password: "Introduce tu contraseña." },
    });
    expect(simulados.crearCliente).not.toHaveBeenCalled();
  });

  it("traduce el error de Supabase sin mostrar el original ni la contraseña", async () => {
    simulados.signIn.mockResolvedValue({
      error: { code: "invalid_credentials", message: MENSAJE_INTERNO },
    });
    expect(await acciones.iniciarSesion({}, formulario(DATOS))).toEqual({
      email: DATOS.email,
      error: "Email o contraseña incorrectos.",
    });
    expect(simulados.redirect).not.toHaveBeenCalled();
  });
});
