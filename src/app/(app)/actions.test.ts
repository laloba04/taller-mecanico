import { beforeEach, describe, expect, it, vi } from "vitest";
import { RUTA_LOGIN } from "@/lib/rutas";
import { cerrarSesion } from "./actions";

const simulados = vi.hoisted(() => {
  const orden: string[] = [];
  const signOut = vi.fn<(opciones?: { scope?: "global" | "local" | "others" }) => Promise<{ error: null }>>(
    async () => {
      orden.push("signOut");
      return { error: null };
    },
  );
  const redirect = vi.fn<(ruta: string) => void>(() => {
    orden.push("redirect");
  });
  return { orden, signOut, redirect };
});

vi.mock("next/navigation", () => ({ redirect: simulados.redirect }));
vi.mock("@/lib/supabase/server", () => ({
  crearClienteServidor: async () => ({ auth: { signOut: simulados.signOut } }),
}));

describe("cerrarSesion", () => {
  beforeEach(() => {
    simulados.orden.length = 0;
    simulados.signOut.mockClear();
    simulados.redirect.mockClear();
  });

  it("cierra solo la sesión de este navegador (scope local), no todas las de la cuenta", async () => {
    await cerrarSesion();
    expect(simulados.signOut).toHaveBeenCalledTimes(1);
    expect(simulados.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("redirige a /login después de cerrar la sesión", async () => {
    await cerrarSesion();
    expect(simulados.redirect).toHaveBeenCalledTimes(1);
    expect(simulados.redirect).toHaveBeenCalledWith(RUTA_LOGIN);
    expect(RUTA_LOGIN).toBe("/login");
    expect(simulados.orden).toEqual(["signOut", "redirect"]);
  });
});
