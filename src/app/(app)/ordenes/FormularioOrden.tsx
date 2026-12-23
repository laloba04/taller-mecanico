"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { CampoAreaTexto, CampoSelector } from "@/components/CampoFormulario";
import { claseBotonPrimario, claseBotonSecundario } from "@/components/estilos";
import { ESTADO_FORMULARIO_INICIAL, type EstadoFormulario } from "@/lib/formularios";
import {
  DESCRIPCION_ORDEN_MAXIMA,
  IVAS_DISPONIBLES,
  siguienteVersionVista,
  type VersionVista,
} from "@/lib/ordenes";

export type OpcionVehiculo = { id: string; etiqueta: string };

export type ValoresOrden = {
  vehiculo_id: string;
  descripcion: string;
  iva_porcentaje: string;
};

type PropsComunes = {
  accion: (estado: EstadoFormulario, formData: FormData) => Promise<EstadoFormulario>;
  /** Si se indica, se muestra el selector de vehículo (alta). */
  vehiculos?: readonly OpcionVehiculo[];
  valoresIniciales: ValoresOrden;
  textoBoton: string;
  rutaCancelar?: string;
};

/** Al editar, `id` y `version` (el `updated_at` sin convertir) van siempre juntos; en el alta, ninguno. */
type Props = PropsComunes &
  ({ id: string; version: string } | { id?: undefined; version?: undefined });

/** Versión que hay que enviar al guardar (reglas en `siguienteVersionVista`). */
function useVersionVista(
  version: string | undefined,
  valoresIniciales: ValoresOrden,
  estado: EstadoFormulario,
): string | undefined {
  const contenido = JSON.stringify([valoresIniciales.descripcion, valoresIniciales.iva_porcentaje]);
  const [previo, setPrevio] = useState({
    vista: { version, contenido, bloqueada: false } as VersionVista,
    version,
    contenido,
    estado,
  });
  if (previo.version === version && previo.contenido === contenido && previo.estado === estado) {
    return previo.vista.version;
  }
  // Se ajusta durante el render para no pintar nunca una versión que no corresponde.
  const resultado = previo.estado === estado ? {} : estado;
  const vista = siguienteVersionVista(previo.vista, { version, contenido }, resultado);
  setPrevio({ vista, version, contenido, estado });
  return vista.version;
}

/** Alta de orden (vehículo, descripción, IVA) y edición de descripción e IVA. */
export function FormularioOrden({
  accion,
  vehiculos,
  id,
  version,
  valoresIniciales,
  textoBoton,
  rutaCancelar,
}: Props) {
  const [estado, accionFormulario, pendiente] = useActionState(accion, ESTADO_FORMULARIO_INICIAL);
  const versionVista = useVersionVista(version, valoresIniciales, estado);
  // Tras un conflicto no se guardó nada. La descripción enviada se conserva a propósito, para no
  // perder lo escrito; el IVA enviado no: se muestra el real de la orden (el mismo que los totales).
  const valores = estado.conflicto
    ? { ...valoresIniciales, ...estado.valores, iva_porcentaje: valoresIniciales.iva_porcentaje }
    : { ...valoresIniciales, ...estado.valores };
  const errores = estado.errores ?? {};
  const prefijo = id ? "orden-editar" : "orden-nueva";

  // Si la orden tiene un IVA fuera de la lista (p. ej. 7 %), se conserva como opción.
  const ivaActual = Number(valores.iva_porcentaje);
  const ivas: readonly number[] =
    Number.isInteger(ivaActual) && !(IVAS_DISPONIBLES as readonly number[]).includes(ivaActual)
      ? [...IVAS_DISPONIBLES, ivaActual]
      : IVAS_DISPONIBLES;

  return (
    <form action={accionFormulario} noValidate className="flex flex-col gap-4">
      {id && <input type="hidden" name="id" value={id} />}
      {/* `autoComplete="off"` aquí y en el IVA: que el navegador no restaure valores antiguos al recargar. */}
      {versionVista && (
        <input type="hidden" name="version" value={versionVista} autoComplete="off" />
      )}

      {vehiculos && (
        <CampoSelector
          id={`${prefijo}-vehiculo`}
          etiqueta="Vehículo"
          name="vehiculo_id"
          required
          defaultValue={valores.vehiculo_id}
          error={errores.vehiculo_id}
        >
          <option value="">Elige un vehículo…</option>
          {vehiculos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.etiqueta}
            </option>
          ))}
        </CampoSelector>
      )}
      <CampoAreaTexto
        id={`${prefijo}-descripcion`}
        etiqueta="Descripción del trabajo (opcional)"
        name="descripcion"
        rows={3}
        maxLength={DESCRIPCION_ORDEN_MAXIMA}
        autoComplete="off"
        defaultValue={valores.descripcion}
        error={errores.descripcion}
      />
      <CampoSelector
        id={`${prefijo}-iva`}
        etiqueta="IVA"
        name="iva_porcentaje"
        required
        autoComplete="off"
        defaultValue={valores.iva_porcentaje}
        error={errores.iva_porcentaje}
      >
        {ivas.map((iva) => (
          <option key={iva} value={String(iva)}>
            {iva} %
          </option>
        ))}
      </CampoSelector>

      {estado.error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {estado.error}
        </p>
      )}
      {estado.exito && !pendiente && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {estado.exito}
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={pendiente} className={claseBotonPrimario}>
          {pendiente ? "Guardando…" : textoBoton}
        </button>
        {rutaCancelar && (
          <Link href={rutaCancelar} className={claseBotonSecundario}>
            Cancelar
          </Link>
        )}
      </div>
    </form>
  );
}
