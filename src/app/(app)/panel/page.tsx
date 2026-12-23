import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ListaResponsive } from "@/components/ListaResponsive";
import { formatEuro } from "@/lib/formato";
import { hrefListadoOrdenes } from "@/lib/ordenes";
import {
  LIMITE_LISTAS,
  avisoListas,
  facturacionMes,
  mesActual,
  type FacturacionMes,
  type MesFacturacion,
} from "@/lib/panel";
import { crearClienteServidor } from "@/lib/supabase/server";
import { COLUMNAS_LISTAS_PANEL, type FilaResumenOrden } from "../ordenes/columnasOrden";

export const metadata: Metadata = { title: "Panel · Taller mecánico" };

/** Órdenes listas: lo necesario para el listado con su total, vehículo y cliente. */
const SELECT_LISTAS =
  "id, estado, fecha_entrada, iva_porcentaje, lineas_orden(tipo, cantidad, precio_unitario_centimos), vehiculos(id, matricula, clientes(id, nombre))";

/** Entregadas del mes: lo necesario para sumar su total. */
const SELECT_ENTREGADAS =
  "id, estado, fecha_entrega, iva_porcentaje, lineas_orden(tipo, cantidad, precio_unitario_centimos)";

const claseAviso =
  "rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 [overflow-wrap:anywhere]";

const claseTarjeta = "flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-4";

type DatosPanel = {
  abiertas: number;
  listas: FilaResumenOrden[];
  totalListas: number;
  facturado: FacturacionMes;
};

/**
 * Tres consultas en paralelo, todas limitadas por la RLS a los datos del
 * usuario: recuento de abiertas (sin descargar filas), las listas más antiguas
 * con su recuento y las entregadas del mes (hora de España) con su recuento.
 * Null si alguna falla.
 */
async function cargarDatos(mes: MesFacturacion): Promise<DatosPanel | null> {
  const supabase = await crearClienteServidor();
  const [abiertas, listas, entregadas] = await Promise.all([
    supabase
      .from("ordenes")
      .select("id", { count: "exact", head: true })
      .neq("estado", "entregado"),
    supabase
      .from("ordenes")
      .select(SELECT_LISTAS, { count: "exact" })
      .eq("estado", "listo")
      .order("fecha_entrada", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(LIMITE_LISTAS),
    supabase
      .from("ordenes")
      .select(SELECT_ENTREGADAS, { count: "exact" })
      .eq("estado", "entregado")
      .gte("fecha_entrega", mes.inicio.toISOString())
      .lt("fecha_entrega", mes.fin.toISOString()),
  ]);
  if (abiertas.error || listas.error || entregadas.error) return null;
  if (abiertas.count === null || listas.count === null || entregadas.count === null) return null;
  return {
    abiertas: abiertas.count,
    listas: listas.data,
    totalListas: listas.count,
    facturado: facturacionMes(entregadas.data, mes, entregadas.count),
  };
}

function Cifra({
  id,
  etiqueta,
  valor,
  href,
}: {
  id: string;
  etiqueta: string;
  valor: ReactNode;
  href?: string;
}) {
  const contenido = (
    <>
      <span className="text-sm text-slate-600">{etiqueta}</span>
      <span className="text-2xl font-bold tabular-nums [overflow-wrap:anywhere]">{valor}</span>
    </>
  );
  return (
    <li data-testid={`cifra-${id}`}>
      {href ? (
        <Link
          href={href}
          className={`${claseTarjeta} min-h-11 hover:border-slate-400 hover:bg-slate-50`}
        >
          {contenido}
        </Link>
      ) : (
        <div className={claseTarjeta}>{contenido}</div>
      )}
    </li>
  );
}

export default async function PaginaPanel() {
  const mes = mesActual(new Date());
  const datos = await cargarDatos(mes);

  if (!datos) {
    return (
      <section className="flex flex-col gap-4">
        <h1 className="text-xl font-bold md:text-2xl">Panel</h1>
        <p role="alert" className={claseAviso}>
          No se pudo cargar el panel. Inténtalo de nuevo.
        </p>
      </section>
    );
  }

  const { abiertas, listas, totalListas, facturado } = datos;
  const aviso = avisoListas(listas.length, totalListas);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold md:text-2xl">Panel</h1>

      <ul aria-label="Resumen" className="grid gap-3 sm:grid-cols-3">
        <Cifra id="abiertas" etiqueta="Órdenes abiertas" valor={abiertas} />
        <Cifra
          id="listas"
          etiqueta="Listas para entregar"
          valor={totalListas}
          href={hrefListadoOrdenes({ estado: "listo" })}
        />
        <Cifra
          id="facturado"
          etiqueta={`Facturado en ${mes.etiqueta}`}
          valor={facturado.total === null ? "—" : formatEuro(facturado.total)}
        />
      </ul>

      {facturado.total === null && (
        <p className="text-sm text-slate-600">
          El total del mes es demasiado grande para calcularlo.
        </p>
      )}
      {facturado.incompleto && (
        <p className="text-sm text-slate-600">
          No se han podido leer todas las órdenes entregadas este mes: el total puede estar
          incompleto.
        </p>
      )}
      {facturado.sinCalcular > 0 && (
        <p className="text-sm text-slate-600">
          {facturado.sinCalcular === 1
            ? "Una orden entregada este mes tiene datos no válidos y no se ha sumado."
            : `${facturado.sinCalcular} órdenes entregadas este mes tienen datos no válidos y no se han sumado.`}
        </p>
      )}

      <section aria-labelledby="titulo-listas" className="flex flex-col gap-3">
        <h2 id="titulo-listas" className="text-lg font-semibold">
          Listas para entregar
        </h2>
        <ListaResponsive
          elementos={listas}
          columnas={COLUMNAS_LISTAS_PANEL}
          clave={(o) => o.id}
          vacio="No hay órdenes listas para entregar."
        />
        {aviso && <p className="text-sm text-slate-600">{aviso}</p>}
      </section>
    </section>
  );
}
