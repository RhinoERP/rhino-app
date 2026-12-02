import type { PreSaleCreationSnapshot } from "@/modules/sales/service/pre-sale-creation-snapshot.service";

type CurrentPreSale = {
  sale_date: string;
  expiration_date: string | null;
  credit_days: number | null;
  items: Array<{
    id: string;
    productId: string | null;
    name: string;
    quantity: number;
    unitQuantity?: number | null;
    unitOfMeasure?: string | null;
  }>;
};

type OriginalItem = PreSaleCreationSnapshot["items"][number];
type CurrentItem = CurrentPreSale["items"][number];

function changedQuantity(a: number, b: number): boolean {
  return Math.abs(a - b) >= 0.000_001;
}

function compareLine(before: OriginalItem | null, after: CurrentItem | null) {
  return {
    id: `${before?.id ?? after?.id}-${before ? "original" : "added"}`,
    name: before?.name ?? after?.name ?? "Producto",
    originalQuantity: before?.quantity ?? 0,
    currentQuantity: after?.quantity ?? 0,
    originalMeasured: before?.unitQuantity ?? null,
    currentMeasured: after?.unitQuantity ?? null,
    unitOfMeasure: before?.unitOfMeasure ?? after?.unitOfMeasure ?? null,
    changed:
      !(before && after) ||
      changedQuantity(before.quantity, after.quantity) ||
      changedQuantity(before.unitQuantity ?? 0, after.unitQuantity ?? 0),
  };
}

function daysBetween(start: string, end: string | null): number | null {
  if (!end) {
    return null;
  }
  const startMs = Date.parse(`${start.slice(0, 10)}T00:00:00Z`);
  const endMs = Date.parse(`${end.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.round((endMs - startMs) / 86_400_000)
    : null;
}

export function comparePreSaleToCreation(
  original: PreSaleCreationSnapshot,
  current: CurrentPreSale
) {
  const originalDays =
    daysBetween(original.sale_date, original.expiration_date) ??
    original.credit_days;
  const currentDays =
    daysBetween(current.sale_date, current.expiration_date) ??
    current.credit_days;
  const originalItems = original.items.filter((item) => item.productId);
  const currentItems = current.items.filter((item) => item.productId);
  const originalById = new Map(originalItems.map((item) => [item.id, item]));
  const currentById = new Map(currentItems.map((item) => [item.id, item]));
  const itemComparisons = [
    ...originalItems.map((before) => {
      const after = currentById.get(before.id);
      return compareLine(
        before,
        after?.productId === before.productId ? after : null
      );
    }),
    ...currentItems.flatMap((after) => {
      const before = originalById.get(after.id);
      return before?.productId === after.productId
        ? []
        : [compareLine(null, after)];
    }),
  ];
  const changedItems = itemComparisons
    .filter((item) => item.changed)
    .map(({ changed: _changed, ...item }) => item);
  const expirationChanged =
    originalDays !== currentDays ||
    original.expiration_date?.slice(0, 10) !==
      current.expiration_date?.slice(0, 10);

  return {
    expiration: expirationChanged
      ? {
          originalDays,
          currentDays,
          originalDate: original.expiration_date,
          currentDate: current.expiration_date,
        }
      : null,
    originalLineCount: originalItems.length,
    currentLineCount: currentItems.length,
    itemComparisons,
    changedItems,
    hasChanges: expirationChanged || changedItems.length > 0,
  };
}
