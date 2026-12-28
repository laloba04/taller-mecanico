import { describe, expect, it } from "vitest";
import {
  MENSAJE_ERROR_GENERICO,
  erroresPorCampo,
  esquemaLogin,
  mensajeErrorAuth,
} from "./auth";

describe("esquemaLogin", () => {
  it("acepta email y contraseña y recorta el email", () => {
    const r = esquemaLogin.safeParse({ email: " ana@taller.es ", password: "x" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBe("ana@taller.es");
  });

  it("rechaza un email inválido con mensaje en español", () => {
    const r = esquemaLogin.safeParse({ email: "no-es-email", password: "x" });
    expect(r.success).toBe(false);
    if (!r.success) expect(erroresPorCampo(r.error).email).toBe("Introduce un email válido.");
  });

  it("rechaza email vacío y contraseña vacía", () => {
    const r = esquemaLogin.safeParse({ email: "", password: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const errores = erroresPorCampo(r.error);
      expect(errores.email).toBe("Introduce tu email.");
      expect(errores.password).toBe("Introduce tu contraseña.");
    }
  });

  it("rechaza campos ausentes (FormData.get devuelve null)", () => {
    const r = esquemaLogin.safeParse({ email: null, password: null });
    expect(r.success).toBe(false);
    if (!r.success) {
      const errores = erroresPorCampo(r.error);
      expect(errores.email).toBe("Introduce tu email.");
      expect(errores.password).toBe("Introduce tu contraseña.");
    }
  });
});

describe("mensajeErrorAuth", () => {
  it.each([
    ["invalid_credentials", "Email o contraseña incorrectos."],
    ["email_not_confirmed", "Debes confirmar tu email antes de entrar. Revisa tu correo."],
    ["over_request_rate_limit", "Demasiados intentos. Espera unos minutos y vuelve a probar."],
  ])("traduce %s", (code, esperado) => {
    expect(mensajeErrorAuth({ code, message: "Internal detail" })).toBe(esperado);
  });

  it("trata el estado 429 como demasiados intentos", () => {
    expect(mensajeErrorAuth({ status: 429 })).toBe(
      "Demasiados intentos. Espera unos minutos y vuelve a probar.",
    );
  });

  it("no expone el mensaje original en errores desconocidos", () => {
    const mensaje = mensajeErrorAuth({
      code: "unexpected_failure",
      message: "relation auth.users does not exist",
    });
    expect(mensaje).toBe(MENSAJE_ERROR_GENERICO);
    expect(mensaje).not.toContain("relation");
  });

  it("no confunde propiedades heredadas con códigos", () => {
    expect(mensajeErrorAuth({ code: "toString" })).toBe(MENSAJE_ERROR_GENERICO);
  });

  it.each([null, undefined, "texto", 42, new Error("boom")])(
    "devuelve el genérico para %s",
    (valor) => {
      expect(mensajeErrorAuth(valor)).toBe(MENSAJE_ERROR_GENERICO);
    },
  );
});
