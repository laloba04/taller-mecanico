import type { Metadata } from "next";
import { credencialesDemo } from "@/lib/demo";
import { AccesoDemo } from "./AccesoDemo";
import { FormularioAuth } from "./FormularioAuth";

export const metadata: Metadata = {
  title: "Entrar · Taller mecánico",
};

// Las variables de la demo se leen en cada petición, no se congelan en el build.
export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

export default async function PaginaLogin({ searchParams }: Props) {
  const parametros = await searchParams;
  const siguiente = primerValor(parametros.siguiente) ?? "";
  // Solo sale de aquí si hay demo o no, nunca las credenciales.
  const hayDemo = credencialesDemo() !== null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-6 p-4">
      <header className="text-center">
        <h1 className="text-2xl font-bold">Taller mecánico</h1>
        <p className="mt-1 text-slate-600">Gestiona clientes, vehículos y órdenes de trabajo.</p>
      </header>

      <FormularioAuth siguiente={siguiente} />

      {hayDemo && <AccesoDemo />}
    </main>
  );
}
