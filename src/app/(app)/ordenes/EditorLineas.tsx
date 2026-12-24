"use client";

import { useState } from "react";
import type { EstadoFormulario } from "@/lib/formularios";
import { cantidadParaFormulario, type LineaIA } from "@/lib/iaRespuesta";
import { BorradorIA } from "./BorradorIA";
import { FormularioLinea, type PropuestaLinea } from "./FormularioLinea";

type Props = {
  accion: (estado: EstadoFormulario, formData: FormData) => Promise<EstadoFormulario>;
  ordenId: string;
  tieneDescripcion: boolean;
};

/** Borrador con IA + formulario de línea: «Usar» copia la línea al formulario sin guardarla. */
export function EditorLineas({ accion, ordenId, tieneDescripcion }: Props) {
  const [propuesta, setPropuesta] = useState<PropuestaLinea | null>(null);

  function usar(linea: LineaIA) {
    setPropuesta((previa) => ({
      clave: (previa?.clave ?? 0) + 1,
      tipo: linea.tipo,
      descripcion: linea.descripcion,
      cantidad: cantidadParaFormulario(linea.cantidad),
    }));
  }

  return (
    <>
      <BorradorIA ordenId={ordenId} tieneDescripcion={tieneDescripcion} onUsar={usar} />
      <FormularioLinea accion={accion} ordenId={ordenId} propuesta={propuesta} />
    </>
  );
}
