import "server-only";

import {
  batchesPaged,
  findVisibleProduct,
  readLedger,
  requireEnabled,
  requireKardexAccess,
  searchVisibleProducts,
} from "./kardex-data.service";
import { loadLotCosts } from "./kardex-pricing.service";
import { calculateReport, rangeKardex } from "./kardex-report";

export async function listKardexProducts(orgSlug: string, query: string) {
  const context = await requireKardexAccess(orgSlug);
  requireEnabled(context);
  return searchVisibleProducts(context, query);
}

export async function getKardexReport(input: {
  orgSlug: string;
  productId: string;
  from: string;
  to: string;
  warehouseId: string | null;
  page: number;
}) {
  const context = await requireKardexAccess(input.orgSlug);
  requireEnabled(context);
  const warehouseIds = context.warehouses.map((warehouse) => warehouse.id);
  if (
    !warehouseIds.length ||
    (input.warehouseId && !warehouseIds.includes(input.warehouseId))
  ) {
    throw new Error("Sin acceso al depósito solicitado");
  }
  const product = await findVisibleProduct(context, input.productId);
  const ledger = await readLedger(context, input.productId);
  const costs = await loadLotCosts(
    context,
    ledger.lots,
    ledger.openings,
    ledger.captures
  );
  const transferIds = [
    ...new Set(
      ledger.movements.flatMap((movement) =>
        movement.transfer_id ? [movement.transfer_id] : []
      )
    ),
  ];
  const transferItems = await batchesPaged(
    transferIds,
    "líneas de transferencia",
    (ids, from, to) =>
      context.db
        .from("stock_transfer_items")
        .select("id,transfer_id,source_lot_id,destination_lot_id")
        .eq("organization_id", context.orgId)
        .in("transfer_id", ids)
        .order("id")
        .range(from, to)
  );
  const book = calculateReport({
    productId: input.productId,
    method: context.settings.kardex_method,
    ...ledger,
    costs,
    transferItems,
  });
  const incomplete = book.final.value === null;
  const ranged = rangeKardex({
    rows: book.rows,
    from: input.from,
    to: input.to,
    warehouseId: input.warehouseId,
    page: input.page,
    incomplete,
  });
  const issues = book.issues.map((issue) => ({
    ...issue,
    label: issue.type === "MISSING_COST" ? "Costo faltante" : "Stock negativo",
  }));
  return {
    product: {
      id: product.id,
      name: product.name,
      sku: product.sku,
      unit: product.unit_of_measure,
    },
    method: context.settings.kardex_method,
    canReconcile: context.permissions.some((key) =>
      [
        "organization.admin",
        "purchases.manage",
        "purchases.manage.all",
      ].includes(key)
    ),
    warehouses: context.warehouses.map((warehouse) => ({
      id: warehouse.id,
      name: warehouse.name,
    })),
    lots: ledger.lots.map((lot) => ({
      id: lot.id,
      name: lot.lot_number,
      warehouseId: lot.warehouse_id,
      warehouseName:
        context.warehouses.find(
          (warehouse) => warehouse.id === lot.warehouse_id
        )?.name ?? "Depósito",
      quantity: lot.quantity_available,
      expirationDate: lot.expiration_date,
      ...(costs.get(lot.id) ?? {
        unitCost: null,
        source: "SIN_COSTO" as const,
        reconciled: false,
        estimated: true,
        snapshotId: null,
        purchaseOrderId: null,
        confirmedAt: null,
      }),
    })),
    ...ranged,
    incomplete,
    issues,
  };
}
