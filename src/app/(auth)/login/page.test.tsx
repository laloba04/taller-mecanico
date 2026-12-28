import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJE_ERROR_DEMO } from "@/lib/demo";
import { AccesoDemo } from "./AccesoDemo";
import { FormularioAuth } from "./FormularioAuth";
import PaginaLogin, { dynamic } from "./page";

const EMAIL_DEMO = "demo-falso@example.com";
const CLAVE_DEMO = "clave-falsa-de-test";
const BOTON = "Probar la demo";
const AVISO =
  "Los datos de la demo son ficticios y se restauran cada noche. No escribas datos personales.";

const simulados = vi.hoisted(() => ({
  iniciarSesion: vi.fn(),
  entrarEnDemo: vi.fn<() => Promise<{ error?: string }>>(),
}));

vi.mock("./actions", () => simulados);

beforeEach(() => {
  vi.stubEnv("DEMO_EMAIL", EMAIL_DEMO);
  vi.stubEnv("DEMO_PASSWORD", CLAVE_DEMO);
  simulados.entrarEnDemo.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function pagina(parametros: Record<string, string | string[]> = {}) {
  return PaginaLogin({ searchParams: Promise.resolve(parametros) });
}

/** Props de todos los elementos que devuelve la página, incluidas las que van a componentes de cliente. */
function propsDe(nodo: ReactNode): { tipo: unknown; props: Record<string, unknown> }[] {
  if (Array.isArray(nodo)) return nodo.flatMap(propsDe);
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(nodo)) return [];
  const { children, ...props } = nodo.props;
  return [{ tipo: nodo.type, props }, ...propsDe(children)];
}

describe("PaginaLogin", () => {
  it("se renderiza en cada petición, para leer las variables en ejecución", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("con las dos variables muestra el botón y el aviso, sin credenciales", async () => {
    const elemento = await pagina();
    const html = renderToStaticMarkup(elemento);
    expect(html).toContain(BOTON);
    expect(html).toContain(AVISO);
    expect(html).not.toContain(EMAIL_DEMO);
    expect(html).not.toContain(CLAVE_DEMO);

    const elementos = propsDe(elemento);
    const props = JSON.stringify(elementos.map((e) => e.props));
    expect(props).not.toContain(EMAIL_DEMO);
    expect(props).not.toContain(CLAVE_DEMO);
    expect(elementos.find((e) => e.tipo === AccesoDemo)?.props).toEqual({});
    expect(elementos.find((e) => e.tipo === FormularioAuth)?.props).toEqual({ siguiente: "" });
  });

  it.each([
    ["DEMO_EMAIL", undefined],
    ["DEMO_EMAIL", " "],
    ["DEMO_PASSWORD", undefined],
    ["DEMO_PASSWORD", " "],
  ])("con %s = %j no hay botón ni aviso, pero sí el formulario", async (variable, valor) => {
    vi.stubEnv(variable, valor);
    const html = renderToStaticMarkup(await pagina());
    expect(html).not.toContain(BOTON);
    expect(html).not.toContain(AVISO);
    expect(html).not.toContain(EMAIL_DEMO);
    expect(html).not.toContain(CLAVE_DEMO);
    expect(html).toContain("Entrar");
  });

  it("solo permite entrar: no hay registro", async () => {
    render(await pagina({ siguiente: ["/clientes", "/otra"] }));
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Entrar", BOTON]);
    expect(screen.queryByText("Crear cuenta")).toBeNull();
    expect(screen.queryByLabelText("Repite la contraseña")).toBeNull();
    expect(document.querySelector<HTMLInputElement>("input[name=siguiente]")?.value).toBe(
      "/clientes",
    );
  });
});

describe("AccesoDemo", () => {
  it("se bloquea mientras entra y muestra el error como alerta", async () => {
    let terminar: (estado: { error?: string }) => void = () => undefined;
    simulados.entrarEnDemo.mockImplementation(
      () =>
        new Promise((resolver) => {
          terminar = resolver;
        }),
    );
    render(<AccesoDemo />);
    const boton = screen.getByRole<HTMLButtonElement>("button", { name: BOTON });
    expect(boton.className).toContain("min-h-11");
    expect(document.getElementById(boton.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      AVISO,
    );

    fireEvent.click(boton);
    const pendiente = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Entrando en la demo…",
    });
    expect(pendiente.disabled).toBe(true);

    terminar({ error: MENSAJE_ERROR_DEMO });
    expect((await screen.findByRole("alert")).textContent).toBe(MENSAJE_ERROR_DEMO);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: BOTON }).disabled).toBe(false);
  });
});
