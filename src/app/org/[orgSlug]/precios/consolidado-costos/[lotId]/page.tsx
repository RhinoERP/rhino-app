import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { LotCostSimulator } from "@/components/purchases/lot-costs/lot-cost-simulator";
import { LotInvoiceCostForm } from "@/components/purchases/lot-costs/lot-invoice-cost-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate, formatDateOnly } from "@/lib/format";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { getOrganizationLayoutData } from "@/modules/organizations/service/organizations.service";
import {
  LOT_COST_READ_PERMISSIONS,
  LOT_COST_WRITE_PERMISSIONS,
} from "@/modules/purchases/lot-costs/access";
import {
  getCostLot,
  getCostLots,
  getLotCostContext,
  getLotPurchase,
  getLotSupplierInvoices,
} from "@/modules/purchases/lot-costs/service/lot-costs.service";
import type {
  CostLot,
  LotCostSnapshot,
} from "@/modules/purchases/lot-costs/types";
import { getPurchaseUnitShortLabel } from "@/modules/purchases/utils/purchase-units";

const listReferenceSchema = z.object({
  price_list_name: z.string(),
  valid_from: z.string(),
  currency: z.string(),
  list_price: z.number(),
  net_price: z.number(),
  habitual_discount_method: z.enum(["additive", "sequential"]),
  habitual_discounts: z.array(z.number()),
});

function canConfirmCost(permissions: string[]): boolean {
  return (
    permissions.includes("organization.admin") ||
    LOT_COST_WRITE_PERMISSIONS.some((permission) =>
      permissions.includes(permission)
    )
  );
}

function loadInvoiceOptions(
  context: NonNullable<Awaited<ReturnType<typeof getLotCostContext>>>,
  purchase: Awaited<ReturnType<typeof getLotPurchase>>,
  canConfirm: boolean
) {
  return canConfirm && purchase?.supplier_id
    ? getLotSupplierInvoices(context, purchase.id, purchase.supplier_id)
    : [];
}

function ListReference({
  cost,
  unit,
}: {
  cost: LotCostSnapshot;
  unit: string;
}) {
  const list = listReferenceSchema.safeParse(cost.list_reference).data;
  const priceUnit = cost.stock_unit === "CAJA" ? "caja" : unit;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Referencia de lista al comprar</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {list ? (
          <>
            <p className="font-medium">
              {list.price_list_name} · vigente desde{" "}
              {formatDateOnly(list.valid_from)}
            </p>
            <p>
              Precio base: {formatCurrency(list.list_price, list.currency)}{" "}
              {list.currency}/{priceUnit}
            </p>
            <p>
              Neto de lista: {formatCurrency(list.net_price, list.currency)}{" "}
              {list.currency}/{priceUnit}
            </p>
            <p>
              Descuentos habituales (
              {list.habitual_discount_method === "additive"
                ? "sumatorios"
                : "escalonados"}
              ):{" "}
              {list.habitual_discounts
                .map((discount) => `${discount.toLocaleString("es-AR")}%`)
                .join(" · ")}
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">
            No hay una referencia histórica de lista para este ingreso.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ReceiptSummary({
  lot,
  purchase,
  orgSlug,
  unit,
}: {
  lot: CostLot & { cost: LotCostSnapshot };
  purchase: Awaited<ReturnType<typeof getLotPurchase>>;
  orgSlug: string;
  unit: string;
}) {
  const { cost } = lot;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ingreso</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>Fecha: {formatDate(cost.received_at)}</p>
        <p>
          Stock disponible: {lot.quantity_available.toLocaleString("es-AR")}{" "}
          {unit}
        </p>
        <p>
          Cantidad original: {cost.quantity.toLocaleString("es-AR")} {unit}
        </p>
        <p>
          Costo registrado en recepción:{" "}
          {formatCurrency(cost.receipt_unit_cost, cost.receipt_currency)}{" "}
          {cost.receipt_currency}/{unit}
        </p>
        {purchase && (
          <p>
            Compra:{" "}
            <Link
              className="underline"
              href={`/org/${orgSlug}/compras/${purchase.id}`}
            >
              N.º {purchase.purchase_number ?? "—"}
            </Link>
            {purchase.supplier?.name && ` · ${purchase.supplier.name}`}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export default async function LotCostPage({
  params,
}: {
  params: Promise<{ orgSlug: string; lotId: string }>;
}) {
  const { orgSlug, lotId } = await params;
  await guardOrganizationPermissionAccess(orgSlug, LOT_COST_READ_PERMISSIONS);
  const context = await getLotCostContext(orgSlug);
  if (!(context && z.uuid().safeParse(lotId).success)) {
    notFound();
  }
  const lot = await getCostLot(context, lotId);
  if (!lot?.cost) {
    notFound();
  }
  const { cost } = lot;
  const [purchase, layout, productLots] = await Promise.all([
    cost.receipt
      ? getLotPurchase(context, cost.receipt.purchase_order_id)
      : null,
    getOrganizationLayoutData(orgSlug),
    cost.invoice ? getCostLots(context, [lot.product_id]) : [],
  ]);
  const canConfirm = canConfirmCost(layout?.permissions ?? []);
  const invoices = await loadInvoiceOptions(context, purchase, canConfirm);
  const unit = getPurchaseUnitShortLabel(
    cost.stock_unit === "CAJA" ? "UN" : cost.stock_unit
  );

  return (
    <div className="space-y-6">
      <Button asChild size="sm" variant="outline">
        <Link href={`/org/${orgSlug}/precios/consolidado-costos`}>
          Volver al consolidado
        </Link>
      </Button>
      <header>
        <h1 className="font-heading text-2xl">{lot.product.name}</h1>
        <p className="text-muted-foreground text-sm">
          {lot.product.sku} · Lote {lot.lot_number} ·{" "}
          {lot.warehouse?.name ?? "Depósito"}
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <ReceiptSummary
          lot={{ ...lot, cost }}
          orgSlug={orgSlug}
          purchase={purchase}
          unit={unit}
        />
        <ListReference cost={cost} unit={unit} />
      </div>
      {cost.invoice ? (
        <LotCostSimulator
          comparableLots={productLots}
          cost={{ ...cost, invoice: cost.invoice }}
          lot={{ id: lot.id, number: lot.lot_number }}
          productName={lot.product.name}
          sku={lot.product.sku}
          unit={unit}
        />
      ) : null}
      {(!cost.invoice || canConfirm) && (
        <Card>
          <CardHeader>
            <CardTitle>
              {cost.invoice
                ? "Corregir costo facturado"
                : "Pendiente de costo facturado"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {canConfirm ? (
              <LotInvoiceCostForm
                cost={cost}
                invoices={invoices}
                key={cost.invoice?.confirmed_at ?? cost.id}
                lotId={lotId}
                orgSlug={orgSlug}
              />
            ) : (
              <p className="text-muted-foreground text-sm">
                El simulador estará disponible cuando se confirme el costo
                facturado de este ingreso.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
