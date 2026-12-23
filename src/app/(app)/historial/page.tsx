import type { Metadata } from "next";
import Link from "next/link";
import { Buscador } from "@/components/Buscador";
import { Dato } from "@/components/Dato";
import { claseEnlace } from "@/components/estilos";
import { ListaResponsive } from "@/components/ListaResponsive";
import { formatEuro } from "@/lib/formato";
import {
  interpretarBusquedaMatricula,
  ordenarHistorial,
  totalEntregadas,
  type BusquedaMatricula,
} from "@/lib/historial";
import { formatearMatricula } from "@/lib/matricula";
import { crearClienteServidor } from "@/lib/supabase/server";
import { COLUMNAS_HISTORIAL, type FilaResumenOrden } from "../ordenes/columnasOrden";

export const metadata: Metadata = { title: "Historial · Taller mecánico" };

/** Vehículo con todas sus órdenes y las líneas necesarias para calcular el total. */
const SELECT_HISTORIAL =
  "id, matricula, marca, modelo, clientes(id, nombre), ordenes(id, estado, descripcion, fecha_entrada, fecha_entrega, created_at, iva_porcentaje, lineas_orden(tipo, cantidad, precio_unitario_centimos))";

const claseAviso =
  "rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 [overflow-wrap:anywhere]";

type FilaHistorial = FilaResumenOrden & { created_at: string };

type VehiculoHistorial = {
  id: string;
  matricula: string;
  marca: string | null;
  modelo: string | null;
  clientes: { id: string; nombre: string } | null;
  ordenes: FilaHistorial[];
};

function textoOrdenes(n: number): string {
  return n === 1 ? "1 orden entregada" : `${n} órdenes entregadas`;
}

function Resultado({ vehiculo }: { vehiculo: VehiculoHistorial }) {
  const matricula = formatearMatricula(vehiculo.matricula);
  const ordenes = ordenarHistorial(vehiculo.ordenes);
  const acumulado = totalEntregadas(ordenes);

  return (
    <>
      <section
        aria-labelledby="titulo-vehiculo"
        className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
      >
        <h2 id="titulo-vehiculo" className="font-mono text-lg font-bold">
          <Link href={`/vehiculos/${vehiculo.id}`} className={claseEnlace}>
            {matricula}
          </Link>
        </h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Dato etiqueta="Marca">{vehiculo.marca ?? "—"}</Dato>
          <Dato etiqueta="Modelo">{vehiculo.modelo ?? "—"}</Dato>
          <Dato etiqueta="Cliente">
            {vehiculo.clientes ? (
              <Link href={`/clientes/${vehiculo.clientes.id}`} className={claseEnlace}>
                {vehiculo.clientes.nombre}
              </Link>
            ) : (
              "—"
            )}
          </Dato>
        </dl>
      </section>

      <section aria-labelledby="titulo-ordenes" className="flex flex-col gap-3">
        <h2 id="titulo-ordenes" className="text-lg font-semibold">
          Órdenes
        </h2>
        <ListaResponsive
          elementos={ordenes}
          columnas={COLUMNAS_HISTORIAL}
          clave={(o) => o.id}
          vacio="Este vehículo aún no tiene órdenes."
        />
        <p
          data-testid="total-entregadas"
          className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4"
        >
          <span>Total facturado ({textoOrdenes(acumulado.ordenes)})</span>
          <span className="text-lg font-bold tabular-nums">
            {acumulado.total === null ? "—" : formatEuro(acumulado.total)}
          </span>
        </p>
        {acumulado.sinCalcular > 0 && (
          <p className="text-sm text-slate-600">
            {acumulado.sinCalcular === 1
              ? "Una orden entregada tiene datos no válidos y no se ha sumado."
              : `${acumulado.sinCalcular} órdenes entregadas tienen datos no válidos y no se han sumado.`}
          </p>
        )}
      </section>
    </>
  );
}

/** Ayuda, error o resultado según la búsqueda. */
async function contenidoBusqueda(busqueda: BusquedaMatricula) {
  if (busqueda.tipo === "vacia") {
    return (
      <p className="text-slate-600">
        Escribe una matrícula para ver todas las reparaciones del vehículo. Da igual usar
        mayúsculas, minúsculas, espacios o guiones.
      </p>
    );
  }
  if (busqueda.tipo === "invalida") {
    return (
      <p role="alert" className={claseAviso}>
        «{busqueda.texto}» no es una matrícula válida: usa de 4 a 10 letras y números, con al menos
        una letra y un número.
      </p>
    );
  }

  // La RLS limita la consulta a los vehículos del usuario; la matrícula es única por usuario.
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("vehiculos")
    .select(SELECT_HISTORIAL)
    .eq("matricula", busqueda.matricula)
    .maybeSingle();
  if (error) {
    return (
      <p role="alert" className={claseAviso}>
        No se pudo cargar el historial. Inténtalo de nuevo.
      </p>
    );
  }
  if (!data) {
    return (
      <p className="rounded-md border border-dashed border-slate-300 bg-white p-4 text-center text-slate-600">
        No hay ningún vehículo con la matrícula {busqueda.matricula}.
      </p>
    );
  }
  const vehiculo: VehiculoHistorial = data;
  return <Resultado vehiculo={vehiculo} />;
}

export default async function PaginaHistorial({
  searchParams,
}: {
  searchParams: Promise<{ matricula?: string | string[] }>;
}) {
  const { matricula } = await searchParams;
  const busqueda = interpretarBusquedaMatricula(matricula);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold md:text-2xl">Historial</h1>
      <Buscador
        ruta="/historial"
        parametro="matricula"
        valor={busqueda.tipo === "vacia" ? "" : busqueda.texto}
        etiqueta="Matrícula"
        placeholder="Matrícula, p. ej. 1234 BCD"
      />
      {await contenidoBusqueda(busqueda)}
    </section>
  );
}
