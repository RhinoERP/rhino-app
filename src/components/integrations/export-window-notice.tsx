export function ExportWindowNotice() {
  return (
    <aside
      aria-label="Límite de fechas de exportación"
      className="max-w-6xl rounded-lg border border-amber-500/30 bg-amber-500/5 p-4"
    >
      <p className="font-medium text-sm">Límite de fechas de exportación</p>
      <p className="mt-1 text-muted-foreground text-sm">
        No se descargan ni envían datos anteriores a la fecha de puesta en
        marcha autorizada para esta integración. Los acumulados solo se exportan
        si el período completo comienza dentro de esa ventana. Esta restricción
        no afecta las vistas internas de Rhinos.
      </p>
    </aside>
  );
}
