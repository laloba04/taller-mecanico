import { describe, expect, it } from "vitest";
import { RUTA_INICIO, destinoSeguro, esRutaPublica } from "./rutas";

describe("esRutaPublica", () => {
  it.each(["/login", "/login/"])("%s es pública", (ruta) => {
    expect(esRutaPublica(ruta)).toBe(true);
  });

  it.each([
    "/",
    "/panel",
    "/clientes",
    "/login-x",
    "/loginx",
    "/login/otra",
    // La confirmación de email se retiró con el registro.
    "/auth",
    "/auth/confirm",
    "/x/login",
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
