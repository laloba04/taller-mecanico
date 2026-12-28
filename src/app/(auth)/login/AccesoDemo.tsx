"use client";

import { useActionState } from "react";
import { claseBotonSecundario } from "@/components/estilos";
import { entrarEnDemo, type EstadoDemo } from "./actions";

const estadoInicial: EstadoDemo = {};

/** Entrada en la demo con un clic. No recibe ni conoce las credenciales. */
export function AccesoDemo() {
  const [estado, accion, pendiente] = useActionState(entrarEnDemo, estadoInicial);

  return (
    <form action={accion} className="flex flex-col gap-3">
      <button
        type="submit"
        disabled={pendiente}
        aria-describedby="demo-aviso"
        className={`${claseBotonSecundario} w-full`}
      >
        {pendiente ? "Entrando en la demo…" : "Probar la demo"}
      </button>

      {estado.error && !pendiente && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {estado.error}
        </p>
      )}

      <p id="demo-aviso" className="text-center text-sm text-slate-600">
        Los datos de la demo son ficticios y se restauran cada noche. No escribas datos personales.
      </p>
    </form>
  );
}
