import { describe, expect, it, vi } from "vitest";
import {
  MENSAJE_ERROR_GENERICO,
  MENSAJE_SIN_CONEXION,
  RUTA_BORRADOR_IA,
  leerRespuestaBorrador,
  pedirBorrador,
  type RespuestaHttp,
} from "./borradorCliente";

const BORRADOR = {
  revisiones: ["Revisar el disco"],
  lineas: [{ tipo: "pieza", descripcion: "Pastillas", cantidad: 1 }],
};

/** Respuesta con `redirect: "manual"` tras la redirección del middleware a /login. */
function redireccionOpaca(): RespuestaHttp {
  const json = vi.fn(async () => {
    throw new Error("no se debe leer");
  });
  return { type: "opaqueredirect", status: 0, ok: false, headers: new Headers(), json };
}

describe("leerRespuestaBorrador", () => {
  it("éxito: devuelve el borrador validado", async () => {
    expect(await leerRespuestaBorrador(Response.json(BORRADOR))).toEqual({
      tipo: "ok",
      borrador: BORRADOR,
    });
  });

  it("redirección opaca → sesión caducada, sin leer el cuerpo", async () => {
    const respuesta = redireccionOpaca();
    expect(await leerRespuestaBorrador(respuesta)).toEqual({ tipo: "sesion_caducada" });
    expect(respuesta.json).not.toHaveBeenCalled();
  });

  it.each([301, 302, 303, 307, 308])("estado %i → sesión caducada", async (estado) => {
    const respuesta = new Response(null, { status: estado, headers: { location: "/login" } });
    expect(await leerRespuestaBorrador(respuesta)).toEqual({ tipo: "sesion_caducada" });
  });

  it("401 → sesión caducada", async () => {
    const respuesta = Response.json({ error: "x" }, { status: 401 });
    expect(await leerRespuestaBorrador(respuesta)).toEqual({ tipo: "sesion_caducada" });
  });

  it("HTML (p. ej. la página de login) → error genérico, sin leerlo como JSON", async () => {
    const respuesta = new Response("<!DOCTYPE html><html></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    const json = vi.spyOn(respuesta, "json");
    expect(await leerRespuestaBorrador(respuesta)).toEqual({
      tipo: "error",
      mensaje: MENSAJE_ERROR_GENERICO,
    });
    expect(json).not.toHaveBeenCalled();
  });

  it("error con JSON → el mensaje de la ruta", async () => {
    const respuesta = Response.json({ error: "Orden no encontrada." }, { status: 404 });
    expect(await leerRespuestaBorrador(respuesta)).toEqual({
      tipo: "error",
      mensaje: "Orden no encontrada.",
    });
  });

  it("error sin mensaje → error genérico", async () => {
    const respuesta = Response.json({ otra: 1 }, { status: 500 });
    expect(await leerRespuestaBorrador(respuesta)).toEqual({
      tipo: "error",
      mensaje: MENSAJE_ERROR_GENERICO,
    });
  });

  it("JSON roto o borrador no válido → error genérico", async () => {
    const rota = new Response("{malo", { headers: { "content-type": "application/json" } });
    expect(await leerRespuestaBorrador(rota)).toEqual({
      tipo: "error",
      mensaje: MENSAJE_ERROR_GENERICO,
    });
    const invalido = Response.json({ revisiones: [], lineas: [{ tipo: "otro" }] });
    expect(await leerRespuestaBorrador(invalido)).toEqual({
      tipo: "error",
      mensaje: MENSAJE_ERROR_GENERICO,
    });
  });
});

describe("pedirBorrador", () => {
  it("POST JSON con solo orden_id y redirect manual", async () => {
    const fetchCliente = vi.fn<typeof fetch>().mockResolvedValue(Response.json(BORRADOR));
    await pedirBorrador("id-1", fetchCliente);
    const [url, opciones] = fetchCliente.mock.calls[0];
    expect(url).toBe(RUTA_BORRADOR_IA);
    expect(opciones?.method).toBe("POST");
    expect(opciones?.redirect).toBe("manual");
    expect(new Headers(opciones?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(opciones?.body))).toEqual({ orden_id: "id-1" });
  });

  it("sin conexión → mensaje de conexión", async () => {
    const fetchCliente = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await pedirBorrador("id-1", fetchCliente)).toEqual({
      tipo: "error",
      mensaje: MENSAJE_SIN_CONEXION,
    });
  });
});
