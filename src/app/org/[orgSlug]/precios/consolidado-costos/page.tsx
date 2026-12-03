import Link from "next/link";
import { notFound } from "next/navigation";
import { LotCostSearch } from "@/components/purchases/lot-costs/lot-cost-search";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/lib/format";
import { guardOrganizationPermissionAccess } from "@/modules/organizations/service/module-access.service";
import { LOT_COST_READ_PERMISSIONS } from "@/modules/purchases/lot-costs/access";
import {
  getCostLots,
  getCostProducts,
  getLotCostContext,
  LOT_COST_PAGE_SIZE,
} from "@/modules/purchases/lot-costs/service/lot-costs.service";
import type { CostLot } from "@/modules/purchases/lot-costs/types";
import { summarizeFinalLotCosts } from "@/modules/purchases/lot-costs/utils/cost-scenarios";
import { getPurchaseUnitShortLabel } from "@/modules/purchases/utils/purchase-units";

const quantityFormat = new Intl.NumberFormat("es-AR", {
  maximumFractionDigits: 6,
});

function formatCostRange(lots: CostLot[]) {
  const range = summarizeFinalLotCosts(lots);
  if (!range) {
    return lots.some((lot) => lot.cost)
      ? "Pendiente de costo facturado"
      : "Sin costo histórico";
  }
  if (!range.comparable) {
    return "Varios costos · distintas monedas o unidades";
  }
  const min = formatCurrency(range.min, range.currency);
  return range.min === range.max
    ? `${min} ${range.currency}`
    : `Varios costos · ${min} a ${formatCurrency(range.max, range.currency)} ${range.currency}`;
}

function LotRows({
  lots,
  path,
  unit,
}: {
  lots: CostLot[];
  path: string;
  unit: string;
}) {
  return (
    <div className="overflow-x-auto border-t">
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="bg-muted/40 text-muted-foreground">
          <tr>
            <th className="px-4 py-2" scope="col">
              Lote
            </th>
            <th className="px-4 py-2" scope="col">
              Depósito
            </th>
            <th className="px-4 py-2" scope="col">
              Stock
            </th>
            <th className="px-4 py-2" scope="col">
              Costo final por {unit}
            </th>
            <th className="px-4 py-2 text-right" scope="col">
              Detalle
            </th>
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => (
            <tr className="border-t" key={lot.id}>
              <td className="px-4 py-3">
                <p className="font-medium">{lot.lot_number}</p>
                {lot.cost && (
                  <p className="text-muted-foreground text-xs">
                    Ingreso: {formatDate(lot.cost.received_at)}
                  </p>
                )}
              </td>
              <td className="px-4 py-3">{lot.warehouse?.name ?? "—"}</td>
              <td className="px-4 py-3">
                {quantityFormat.format(lot.quantity_available)} {unit}
              </td>
              <td className="px-4 py-3">
                {formatCostRange([lot])}
                {lot.cost?.invoice && (
                  <p className="text-muted-foreground text-xs">
                    Factura {lot.cost.invoice.invoice_reference}
                  </p>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                {lot.cost && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`${path}/${lot.id}`}>Ver costo</Link>
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ConsolidatedCostsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    search?: string | string[];
    page?: string | string[];
  }>;
}) {
  const { orgSlug } = await params;
  await guardOrganizationPermissionAccess(orgSlug, LOT_COST_READ_PERMISSIONS);
  const context = await getLotCostContext(orgSlug);
  if (!context) {
    notFound();
  }
  const { search: rawSearch, page: rawPage } = await searchParams;
  const search =
    typeof rawSearch === "string" ? rawSearch.trim().slice(0, 100) : "";
  const candidate = typeof rawPage === "string" ? Number(rawPage) : 1;
  const page =
    Number.isInteger(candidate) && candidate > 0 && candidate <= 100_000
      ? candidate
      : 1;
  const { products, count, supplierSearchTruncated } = await getCostProducts(
    context,
    search,
    page
  );
  const lots = await getCostLots(
    context,
    products.map(({ id }) => id)
  );
  const lotsByProduct = new Map<string, CostLot[]>();
  for (const lot of lots) {
    const group = lotsByProduct.get(lot.product_id) ?? [];
    group.push(lot);
    lotsByProduct.set(lot.product_id, group);
  }
  const path = `/org/${orgSlug}/precios/consolidado-costos`;
  const pageCount = Math.max(1, Math.ceil(count / LOT_COST_PAGE_SIZE));
  const pageHref = (value: number) => ({
    pathname: path,
    query: { search, page: value },
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-heading text-2xl">Consolidado de costos</h1>
        <p className="text-muted-foreground text-sm">
          Costos históricos por producto y lote con stock. El costo final
          incluye IVA e impuestos internos.
        </p>
      </header>
      <LotCostSearch initialSearch={search} />
      {supplierSearchTruncated && (
        <output className="text-muted-foreground text-sm">
          Hay muchos proveedores con ese texto. Agregá más caracteres para
          acotar la búsqueda.
        </output>
      )}
      {products.length === 0 && (
        <p className="rounded-lg border p-4 text-muted-foreground text-sm">
          No hay productos sin variantes con stock para esta búsqueda.
        </p>
      )}
      <div className="space-y-2">
        {products.map((product) => {
          const productLots = lotsByProduct.get(product.id) ?? [];
          const stock = productLots.reduce(
            (sum, lot) => sum + lot.quantity_available,
            0
          );
          const unconfirmed = productLots.filter(
            (lot) => !lot.cost?.invoice
          ).length;
          const unit = getPurchaseUnitShortLabel(
            product.unit_of_measure === "CAJA" ? "UN" : product.unit_of_measure
          );
          return (
            <details className="rounded-lg border" key={product.id}>
              <summary className="cursor-pointer px-4 py-3">
                <span className="ml-2 font-medium">{product.name}</span>
                <span className="ml-2 text-muted-foreground text-sm">
                  {product.sku} · {quantityFormat.format(stock)} {unit} ·{" "}
                  {productLots.length} lotes
                </span>
                {product.supplier?.name && (
                  <span className="ml-2 text-muted-foreground text-sm">
                    · {product.supplier.name}
                  </span>
                )}
                <span className="block pl-5 text-muted-foreground text-sm">
                  {formatCostRange(productLots)}
                  {unconfirmed > 0 &&
                    unconfirmed < productLots.length &&
                    ` · ${unconfirmed} sin costo confirmado`}
                </span>
              </summary>
              <LotRows lots={productLots} path={path} unit={unit} />
            </details>
          );
        })}
      </div>
      {(page > 1 || pageCount > 1) && (
        <nav
          aria-label="Páginas del consolidado"
          className="flex items-center gap-3"
        >
          {page > 1 && (
            <Button asChild size="sm" variant="outline">
              <Link href={pageHref(Math.min(page - 1, pageCount))}>
                Anterior
              </Link>
            </Button>
          )}
          <span className="text-muted-foreground text-sm">
            Página {page} de {pageCount}
          </span>
          {page < pageCount && (
            <Button asChild size="sm" variant="outline">
              <Link href={pageHref(page + 1)}>Siguiente</Link>
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
