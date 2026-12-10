export function ExportWindowNotice() {
  return (
    <p className="rounded-md border p-4 text-sm">
      No se descargan ni envían datos anteriores a la fecha de puesta en marcha
      autorizada para esta integración. Los acumulados solo se exportan si el
      período completo comienza dentro de esa ventana. Esta restricción no
      afecta las vistas internas de Rhinos.
    </p>
  );
}
