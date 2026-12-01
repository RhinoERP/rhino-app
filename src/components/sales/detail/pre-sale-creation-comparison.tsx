import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateOnly } from "@/lib/format";
import type { PreSaleCreationSnapshot } from "@/modules/sales/service/pre-sale-creation-snapshot.service";
import { comparePreSaleToCreation } from "@/modules/sales/utils/pre-sale-creation-changes";

function daysLabel(days: number | null) {
  return days === null ? "Sin plazo informado" : `${days} días`;
}

export function PreSaleCreationComparison({
  current,
  isDraft = true,
  original,
}: {
  current: Parameters<typeof comparePreSaleToCreation>[1];
  isDraft?: boolean;
  original: PreSaleCreationSnapshot | null;
}) {
  if (!original) {
    return (
      <Card className="w-full border-amber-300 bg-amber-50/60 dark:bg-amber-950/20">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Comparación no disponible</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          Esta preventa no tiene un original registrado. Si fue creada antes de
          activar el registro, no es posible recuperar con certeza el plazo ni
          las cantidades anteriores a la edición. Las preventas nuevas sí
          guardan ese original.
        </CardContent>
      </Card>
    );
  }

  const changes = comparePreSaleToCreation(original, current);
  return (
    <Card
      className={
        changes.hasChanges
          ? "w-full border-amber-300 bg-amber-50/60 dark:bg-amber-950/20"
          : "w-full"
      }
    >
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          {changes.hasChanges
            ? "Cambios desde la creación"
            : "Sin cambios desde la creación"}
        </CardTitle>
        <p className="text-muted-foreground text-xs">
          {isDraft
            ? "Compará el original con los valores del formulario antes de confirmar."
            : "Compará el original con los valores guardados de la venta."}
        </p>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {changes.expiration && (
          <div className="space-y-1">
            <p className="font-medium">Plazo de vencimiento</p>
            <p>
              Original: {daysLabel(changes.expiration.originalDays)} → Actual:{" "}
              {daysLabel(changes.expiration.currentDays)}
            </p>
            {changes.expiration.originalDate &&
              changes.expiration.currentDate && (
                <p className="text-muted-foreground text-xs">
                  Fechas: {formatDateOnly(changes.expiration.originalDate)} →{" "}
                  {formatDateOnly(changes.expiration.currentDate)}
                </p>
              )}
          </div>
        )}
        {changes.originalLineCount !== changes.currentLineCount && (
          <p>
            Renglones de producto: {changes.originalLineCount} →{" "}
            {changes.currentLineCount}
          </p>
        )}
        {changes.itemComparisons.length > 0 && (
          <div className="space-y-1">
            <p className="font-medium">
              Cantidades por producto (original → actual)
            </p>
            <ul className="space-y-1">
              {changes.itemComparisons.map((item) => (
                <li
                  className={`flex flex-wrap justify-between gap-x-2 ${item.changed ? "" : "text-muted-foreground"}`}
                  key={item.id}
                >
                  <span>{item.name}</span>
                  <span className="text-right font-medium tabular-nums">
                    {item.originalQuantity} → {item.currentQuantity}
                    {(item.originalMeasured ?? 0) !==
                      (item.currentMeasured ?? 0) && (
                      <span className="block text-muted-foreground text-xs">
                        {item.originalMeasured ?? "Sin dato"} →{" "}
                        {item.currentMeasured ?? "Sin dato"}{" "}
                        {item.unitOfMeasure}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
