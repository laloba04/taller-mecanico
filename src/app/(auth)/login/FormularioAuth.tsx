"use client";

import { useActionState, type InputHTMLAttributes } from "react";
import { iniciarSesion, type EstadoFormularioAuth } from "./actions";

const estadoInicial: EstadoFormularioAuth = {};

const claseInput =
  "min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20";

function Campo({
  id,
  etiqueta,
  error,
  ...props
}: {
  id: string;
  etiqueta: string;
  error?: string;
} & InputHTMLAttributes<HTMLInputElement>) {
  const idError = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {etiqueta}
      </label>
      <input
        id={id}
        className={claseInput}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? idError : undefined}
        {...props}
      />
      {error && (
        <p id={idError} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormularioAuth({ siguiente }: { siguiente: string }) {
  const [estado, accion, pendiente] = useActionState(iniciarSesion, estadoInicial);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <form action={accion} noValidate className="flex flex-col gap-4">
        <input type="hidden" name="siguiente" value={siguiente} />

        <Campo
          id="entrar-email"
          etiqueta="Email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          defaultValue={estado.email ?? ""}
          error={estado.errores?.email}
        />
        <Campo
          id="entrar-password"
          etiqueta="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={estado.errores?.password}
        />

        {estado.error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {estado.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pendiente}
          className="min-h-11 rounded-md bg-slate-900 px-4 font-semibold text-white disabled:opacity-60"
        >
          {pendiente ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </section>
  );
}
