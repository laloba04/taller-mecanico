import { describe, expect, it } from "vitest";
import {
  RUTA_INICIO,
  destinoSeguro,
  esRutaCallbackAuth,
  esRutaPublica,
  origenDesdeCabeceras,
} from "./rutas";

describe("esRutaCallbackAuth", () => {
  it.each(["/auth", "/auth/confirm", "/auth/otra/mas"])("%s es callback de auth", (ruta) => {
    expect(esRutaCallbackAuth(ruta)).toBe(true);
  });

  it.each(["/login", "/authx", "/autho/confirm", "/x/auth/confirm", "/panel"])(
    "%s no es callback de auth",
    (ruta) => {
      expect(esRutaCallbackAuth(ruta)).toBe(false);
    },
  );
});

describe("esRutaPublica", () => {
  it.each(["/login", "/login/", "/auth/confirm", "/auth/otra/mas", "/auth"])(
    "%s es pública",
    (ruta) => {
      expect(esRutaPublica(ruta)).toBe(true);
    },
  );

  it.each([
    "/",
    "/panel",
    "/clientes",
    "/login-x",
    "/loginx",
    "/login/otra",
    "/authx",
    "/autho/confirm",
    "/x/login",
    "/x/auth/confirm",
    // PDF de presupuesto o factura: sin sesión el middleware redirige a /login.
    "/api/ordenes/3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f/presupuesto",
    "/api/ordenes/3f1c2a4e-8b7d-4c3a-9f2e-1a2b3c4d5e6f/factura",
    // Borrador con IA: sin sesión el middleware redirige a /login.
    "/api/ia/borrador",
  ])("%s no es pública", (ruta) => {
    expect(esRutaPublica(ruta)).toBe(false);
  });
});

describe("destinoSeguro", () => {
  it("la ruta de inicio es /panel", () => {
    expect(RUTA_INICIO).toBe("/panel");
  });

  it.each(["/clientes", "/ordenes/123?x=1", "/panel"])("acepta la ruta interna %s", (ruta) => {
    expect(destinoSeguro(ruta)).toBe(ruta);
  });

  it.each([
    null,
    undefined,
    "",
    "panel",
    "https://malo.com",
    "//malo.com",
    "/\\malo.com",
    "\\\\malo.com",
    "javascript:alert(1)",
    "/\tmalo",
  ])("rechaza %s y devuelve /panel", (ruta) => {
    expect(destinoSeguro(ruta)).toBe("/panel");
  });
});

function cabeceras(valores: Record<string, string>) {
  const mapa = new Map(Object.entries(valores));
  return { get: (n: string) => mapa.get(n) ?? null };
}

describe("origenDesdeCabeceras", () => {
  it("usa la cabecera origin si es válida", () => {
    expect(origenDesdeCabeceras(cabeceras({ origin: "https://taller.app" }))).toBe(
      "https://taller.app",
    );
  });

  it("construye el origen con x-forwarded-host y x-forwarded-proto", () => {
    expect(
      origenDesdeCabeceras(
        cabeceras({ "x-forwarded-host": "taller.vercel.app", "x-forwarded-proto": "https" }),
      ),
    ).toBe("https://taller.vercel.app");
  });

  it("usa http para localhost sin proto", () => {
    expect(origenDesdeCabeceras(cabeceras({ host: "localhost:3000" }))).toBe(
      "http://localhost:3000",
    );
  });

  it("usa https por defecto para otros hosts", () => {
    expect(origenDesdeCabeceras(cabeceras({ host: "taller.app" }))).toBe("https://taller.app");
  });

  it("devuelve null sin host", () => {
    expect(origenDesdeCabeceras(cabeceras({}))).toBeNull();
  });

  it("ignora un origin con ruta y usa el host", () => {
    expect(origenDesdeCabeceras(cabeceras({ origin: "https://a.com/x", host: "b.com" }))).toBe(
      "https://b.com",
    );
  });
});
