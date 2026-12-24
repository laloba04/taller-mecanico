"use client";

import Link from "next/link";
import { useState } from "react";
import { claseBotonSecundario, claseEnlace } from "@/components/estilos";
import { ListaResponsive, type ColumnaLista } from "@/components/ListaResponsive";
import { MENSAJE_SESION_CADUCADA, pedirBorrador } from "@/lib/borradorCliente";
import { formatCantidad } from "@/lib/formato";
import type { BorradorIA as Borrador, LineaIA } from "@/lib/iaRespuesta";
import { ETIQUETA_TIPO_LINEA } from "@/lib/ordenes";

type Props = {
  ordenId: string;
  /** La orden tiene descripción guardada (sin ella la ruta responde 409). */
  tieneDescripcion: boolean;
  /** Copia la línea al formulario de línea; no guarda nada. */
  onUsar: (linea: LineaIA) => void;
};

type Estado =
  | { tipo: "inicial" }
  | { tipo: "cargando" }
  | { tipo: "ok"; borrador: Borrador }
  | { tipo: "sesion_caducada" }
  | { tipo: "error"; mensaje: string };

type LineaNumerada = LineaIA & { indice: number };

/**
 * Pide a `/api/ia/borrador` revisiones y líneas probables para la orden (D16).
 * Todo es una sugerencia: el texto de la IA se pinta como texto y nada se guarda
 * hasta que el usuario añade la línea desde el formulario.
 */
export function BorradorIA({ ordenId, tieneDescripcion, onUsar }: Props) {
  const [estado, setEstado] = useState<Estado>({ tipo: "inicial" });
  const cargando = estado.tipo === "cargando";

  async function proponer() {
    setEstado({ tipo: "cargando" });
    const resultado = await pedirBorrador(ordenId);
    setEstado(resultado);
  }

  const columnas: ColumnaLista<LineaNumerada>[] = [
    { titulo: "Tipo", celda: (l) => ETIQUETA_TIPO_LINEA[l.tipo] },
    { titulo: "Descripción", celda: (l) => l.descripcion },
    {
      titulo: "Cantidad",
      celda: (l) => <span className="tabular-nums">{formatCantidad(l.cantidad)}</span>,
    },
    {
      titulo: "Acciones",
      celda: (l) => (
        <button
          type="button"
          onClick={() => onUsar(l)}
          className={`${claseBotonSecundario} w-full sm:w-auto`}
        >
          Usar<span className="sr-only"> «{l.descripcion}»</span>
        </button>
      ),
    },
  ];

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
      aria-labelledby="titulo-borrador-ia"
    >
      <h3 id="titulo-borrador-ia" className="font-semibold">
        Borrador con IA
      </h3>
      <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
        Sugerencia de la IA: revísala antes de usarla.
      </p>
      <p className="text-sm text-slate-600">
        Se envían a un servicio externo la marca, el modelo, el año y la descripción guardada de la
        orden. No escribas datos personales (nombres, teléfonos, matrículas…) en la descripción.
      </p>

      <button
        type="button"
        onClick={proponer}
        disabled={cargando || !tieneDescripcion}
        className={`${claseBotonSecundario} w-full sm:w-auto sm:self-start`}
      >
        {cargando ? "Pidiendo borrador…" : "Proponer borrador con IA"}
      </button>
      {!tieneDescripcion && (
        <p className="text-sm text-slate-600">
          Escribe y guarda la descripción de la orden para poder pedir un borrador.
        </p>
      )}

      {estado.tipo === "sesion_caducada" && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {MENSAJE_SESION_CADUCADA}{" "}
          <Link href="/login" className={claseEnlace}>
            Iniciar sesión
          </Link>
        </p>
      )}
      {estado.tipo === "error" && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {estado.mensaje}
        </p>
      )}

      {estado.tipo === "ok" && (
        <div className="flex flex-col gap-3">
          <h4 className="text-sm font-semibold text-slate-700">Qué comprobar</h4>
          {estado.borrador.revisiones.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {estado.borrador.revisiones.map((revision, indice) => (
                <li key={indice}>{revision}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">La IA no ha propuesto revisiones.</p>
          )}
          <h4 className="text-sm font-semibold text-slate-700">Líneas propuestas (sin precio)</h4>
          <ListaResponsive
            elementos={estado.borrador.lineas.map((linea, indice) => ({ ...linea, indice }))}
            columnas={columnas}
            clave={(l) => String(l.indice)}
            vacio="La IA no ha propuesto líneas."
          />
          <p className="text-sm text-slate-600">
            «Usar» copia la línea al formulario «Añadir línea»: pon el precio y pulsa «Añadir línea»
            para guardarla.
          </p>
        </div>
      )}
    </section>
  );
}
