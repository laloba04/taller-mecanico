import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { credencialesDemo } from "./demo";

beforeEach(() => {
  vi.stubEnv("DEMO_EMAIL", "demo-falso@example.com");
  vi.stubEnv("DEMO_PASSWORD", "clave-falsa-de-test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("credencialesDemo", () => {
  it("devuelve las credenciales del entorno", () => {
    expect(credencialesDemo()).toEqual({
      email: "demo-falso@example.com",
      password: "clave-falsa-de-test",
    });
  });

  it("recorta el email, pero no la contraseña", () => {
    vi.stubEnv("DEMO_EMAIL", " demo-falso@example.com ");
    vi.stubEnv("DEMO_PASSWORD", " clave falsa ");
    expect(credencialesDemo()).toEqual({
      email: "demo-falso@example.com",
      password: " clave falsa ",
    });
  });

  it("lee el entorno en cada llamada", () => {
    expect(credencialesDemo()).not.toBeNull();
    vi.stubEnv("DEMO_PASSWORD", undefined);
    expect(credencialesDemo()).toBeNull();
  });

  it.each(["DEMO_EMAIL", "DEMO_PASSWORD"])(
    "devuelve null si %s falta, está vacía o en blanco",
    (variable) => {
      for (const valor of [undefined, "", "   "]) {
        vi.stubEnv(variable, valor);
        expect(credencialesDemo()).toBeNull();
      }
    },
  );
});
