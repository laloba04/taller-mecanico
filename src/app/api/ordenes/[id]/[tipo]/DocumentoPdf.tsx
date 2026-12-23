import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Dato, DatosDocumento } from "@/lib/documentos";

/**
 * PDF de presupuesto o factura proforma. Solo se usa en el servidor (Route Handler).
 *
 * Fuente: Helvetica, una de las 14 estándar de PDF. No se incrusta ni se
 * descarga nada; su codificación (WinAnsi) incluye las vocales acentuadas,
 * ñ, ü, ¿, ¡, «», —, el espacio duro que usa `formatEuro` y el símbolo €.
 */

// Sin guiones de corte: partirían emails, matrículas o modelos ("jose@exam-ple.com").
Font.registerHyphenationCallback((palabra) => [palabra]);

const GRIS = "#475569";
const BORDE = "#cbd5e1";

const estilos = StyleSheet.create({
  pagina: {
    paddingTop: 36,
    paddingBottom: 56,
    paddingHorizontal: 40,
    fontFamily: "Helvetica",
    fontSize: 10,
    color: "#0f172a",
  },
  cabecera: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    borderBottomWidth: 1,
    borderBottomColor: BORDE,
    paddingBottom: 10,
    marginBottom: 14,
  },
  emisor: { fontSize: 12, fontFamily: "Helvetica-Bold" },
  titulo: { fontSize: 18, fontFamily: "Helvetica-Bold", textAlign: "right" },
  referencia: { color: GRIS, textAlign: "right", marginTop: 2 },
  aviso: {
    marginTop: 6,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: "#b91c1c",
    color: "#b91c1c",
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
  },
  bloques: { flexDirection: "row", gap: 16, marginBottom: 14 },
  bloque: { flexGrow: 1, flexBasis: 0 },
  tituloBloque: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
    color: GRIS,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  dato: { marginBottom: 4 },
  etiquetaDato: { fontSize: 8, color: GRIS },
  descripcion: { marginBottom: 14 },
  tabla: { borderTopWidth: 1, borderTopColor: BORDE },
  fila: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: BORDE,
    paddingVertical: 4,
  },
  filaCabecera: { fontFamily: "Helvetica-Bold", backgroundColor: "#f1f5f9" },
  colTipo: { width: "16%", paddingRight: 4 },
  colDescripcion: { width: "38%", paddingRight: 4 },
  colCantidad: { width: "12%", textAlign: "right", paddingRight: 4 },
  colPrecio: { width: "17%", textAlign: "right", paddingRight: 4 },
  colImporte: { width: "17%", textAlign: "right" },
  vacio: { paddingVertical: 6, color: GRIS },
  desglose: { marginTop: 14, marginLeft: "auto", width: 220 },
  lineaDesglose: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  lineaTotal: {
    borderTopWidth: 1,
    borderTopColor: "#0f172a",
    marginTop: 4,
    paddingTop: 4,
    fontFamily: "Helvetica-Bold",
    fontSize: 12,
  },
  pie: {
    position: "absolute",
    bottom: 24,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: GRIS,
  },
});

function Datos({ titulo, lista }: { titulo: string; lista: Dato[] }) {
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.tituloBloque}>{titulo}</Text>
      {lista.length === 0 ? (
        <Text style={estilos.vacio}>—</Text>
      ) : (
        lista.map((d) => (
          <View key={d.etiqueta} style={estilos.dato}>
            <Text style={estilos.etiquetaDato}>{d.etiqueta}</Text>
            <Text>{d.valor}</Text>
          </View>
        ))
      )}
    </View>
  );
}

export function DocumentoPdf({ datos }: { datos: DatosDocumento }) {
  return (
    <Document
      title={`${datos.titulo} ${datos.referencia}`}
      author="Taller mecánico"
      creator="Taller mecánico"
      producer="Taller mecánico"
      language="es-ES"
    >
      <Page size="A4" style={estilos.pagina}>
        <View style={estilos.cabecera}>
          <View>
            <Text style={estilos.emisor}>Taller mecánico</Text>
          </View>
          <View>
            <Text style={estilos.titulo}>{datos.titulo}</Text>
            <Text style={estilos.referencia}>{`Ref. ${datos.referencia}`}</Text>
            {datos.aviso && <Text style={estilos.aviso}>{datos.aviso}</Text>}
          </View>
        </View>

        <View style={estilos.bloques}>
          <Datos titulo="Fechas" lista={datos.fechas} />
          <Datos titulo="Cliente" lista={datos.cliente} />
          <Datos titulo="Vehículo" lista={datos.vehiculo} />
        </View>

        {datos.descripcion && (
          <View style={estilos.descripcion}>
            <Text style={estilos.tituloBloque}>Descripción</Text>
            <Text>{datos.descripcion}</Text>
          </View>
        )}

        <View style={estilos.tabla}>
          <View style={[estilos.fila, estilos.filaCabecera]} fixed>
            <Text style={estilos.colTipo}>Tipo</Text>
            <Text style={estilos.colDescripcion}>Descripción</Text>
            <Text style={estilos.colCantidad}>Cantidad</Text>
            <Text style={estilos.colPrecio}>Precio unitario</Text>
            <Text style={estilos.colImporte}>Importe</Text>
          </View>
          {datos.filas.length === 0 ? (
            <Text style={estilos.vacio}>Esta orden no tiene líneas.</Text>
          ) : (
            datos.filas.map((f, i) => (
              <View key={i} style={estilos.fila} wrap={false}>
                <Text style={estilos.colTipo}>{f.tipo}</Text>
                <Text style={estilos.colDescripcion}>{f.descripcion}</Text>
                <Text style={estilos.colCantidad}>{f.cantidad}</Text>
                <Text style={estilos.colPrecio}>{f.precioUnitario}</Text>
                <Text style={estilos.colImporte}>{f.importe}</Text>
              </View>
            ))
          )}
        </View>

        <View style={estilos.desglose} wrap={false}>
          {datos.desglose.map((d) => (
            <View
              key={d.etiqueta}
              style={d.destacado ? [estilos.lineaDesglose, estilos.lineaTotal] : estilos.lineaDesglose}
            >
              <Text>{d.etiqueta}</Text>
              <Text>{d.importe}</Text>
            </View>
          ))}
        </View>

        <View style={estilos.pie} fixed>
          <Text>
            {[datos.titulo, `Ref. ${datos.referencia}`, datos.aviso].filter(Boolean).join(" · ")}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** Genera el PDF en memoria. */
export function renderizarDocumento(datos: DatosDocumento): Promise<Buffer> {
  return renderToBuffer(<DocumentoPdf datos={datos} />);
}
