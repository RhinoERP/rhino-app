"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { truncateMoney } from "@/lib/decimal";
import { formatCurrency, formatDateOnly, formatPercentage } from "@/lib/format";
import type {
  CostLot,
  InvoiceCost,
  LotCostSnapshot,
} from "@/modules/purchases/lot-costs/types";
import {
  type CostBasis,
  calculateCostScenarios,
  calculateSuggestedPrice,
  compareSellingPrice,
} from "@/modules/purchases/lot-costs/utils/cost-scenarios";
import { parseNonnegativeDecimal } from "@/modules/purchases/lot-costs/utils/invoice-input";
import { exportLotCostScenarios } from "./export-lot-cost-scenarios";

const basisLabels = {
  net: "Sin impuestos",
  final: "Con IVA e impuestos internos",
};

type ConfirmedCost = LotCostSnapshot & { invoice: InvoiceCost };
type Scenario = ReturnType<typeof calculateCostScenarios>[number];

function costPer(
  scenario: Scenario,
  basis: CostBasis,
  quantity: number,
  factor = 1
) {
  return truncateMoney((scenario[basis] * factor) / quantity);
}

function canCompareLot(
  cost: ConfirmedCost,
  other: CostLot["cost"],
  presentation: "unit" | "box"
) {
  return (
    other?.invoice?.currency === cost.invoice.currency &&
    other.stock_unit === cost.stock_unit &&
    (presentation === "unit" || other.units_per_box === cost.units_per_box)
  );
}

function resolveComparisonPrice(
  isAutomatic: boolean,
  suggested: number | null,
  manual: string
) {
  return isAutomatic
    ? { price: suggested, priceInput: suggested?.toFixed(2) ?? "" }
    : { price: parseNonnegativeDecimal(manual), priceInput: manual };
}

function populateReport(
  scenarios: Scenario[],
  options: {
    basis: CostBasis;
    quantity: number;
    factor: number;
    unitsPerBox: number | null;
    price: number | null;
  }
) {
  return scenarios.map((scenario) => {
    const cost = costPer(
      scenario,
      options.basis,
      options.quantity,
      options.factor
    );
    return {
      id: scenario.id,
      scenario: scenario.label,
      unitCost: costPer(scenario, options.basis, options.quantity),
      boxCost: options.unitsPerBox
        ? costPer(
            scenario,
            options.basis,
            options.quantity,
            options.unitsPerBox
          )
        : null,
      price: options.price,
      ...compareSellingPrice(cost, options.price),
    };
  });
}

function ScenarioTable({
  rows,
  reference,
  unit,
  priceUnit,
  unitsPerBox,
  currency,
}: {
  rows: ReturnType<typeof populateReport>;
  reference: Scenario["id"];
  unit: string;
  priceUnit: string;
  unitsPerBox: number | null;
  currency: string;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="bg-muted/40">
          <tr>
            {[
              "Escenario",
              `Costo/${unit}`,
              ...(unitsPerBox ? ["Costo/caja"] : []),
              `Ganancia/${priceUnit}`,
              "Margen",
            ].map((header) => (
              <th className="px-3 py-2" key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              className="border-t tabular-nums data-[reference=true]:bg-muted/40"
              data-reference={row.id === reference}
              key={row.id}
            >
              <th className="px-3 py-2 font-medium" scope="row">
                {row.scenario}
                {row.id === reference && (
                  <span className="sr-only"> (escenario para el markup)</span>
                )}
              </th>
              <td className="px-3 py-2">
                {formatCurrency(row.unitCost, currency)}
              </td>
              {unitsPerBox && (
                <td className="px-3 py-2">
                  {formatCurrency(row.boxCost, currency)}
                </td>
              )}
              <td className="px-3 py-2">
                {formatCurrency(row.profit, currency)}
              </td>
              <td className="px-3 py-2">{formatPercentage(row.margin)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CostComparison({
  lots,
  options,
}: {
  lots: CostLot[];
  options: {
    scenario: Scenario;
    basis: CostBasis;
    price: number | null;
    currency: string;
    factor: number;
    currentLotId: string;
  };
}) {
  const { scenario, basis, price, currency, factor, currentLotId } = options;
  if (lots.length < 2 || price === null) {
    return null;
  }
  return (
    <details className="space-y-3 rounded-lg border p-4">
      <summary className="cursor-pointer font-medium text-sm">
        Comparar con otros lotes al mismo precio · {scenario.label}
      </summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead>
            <tr>
              {[
                "Lote",
                "Depósito",
                "Factura",
                "Costo",
                "Ganancia",
                "Margen",
              ].map((text) => (
                <th className="px-3 py-2" key={text} scope="col">
                  {text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lots.map((lot) => {
              const snapshot = lot.cost;
              if (!snapshot?.invoice) {
                return null;
              }
              const other = calculateCostScenarios({
                ...snapshot,
                invoice: snapshot.invoice,
              }).find(({ id }) => id === scenario.id);
              if (!other) {
                return null;
              }
              const cost = costPer(other, basis, snapshot.quantity, factor);
              const { profit, margin } = compareSellingPrice(cost, price);
              return (
                <tr className="border-t" key={lot.id}>
                  <td className="px-3 py-2">
                    {lot.lot_number}
                    {lot.id === currentLotId && " (actual)"}
                  </td>
                  <td className="px-3 py-2">{lot.warehouse?.name ?? "—"}</td>
                  <td className="px-3 py-2">
                    {snapshot.invoice.invoice_reference}
                  </td>
                  <td className="px-3 py-2">
                    {formatCurrency(cost, currency)}
                  </td>
                  <td className="px-3 py-2">
                    {formatCurrency(profit, currency)}
                  </td>
                  <td className="px-3 py-2">{formatPercentage(margin)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function LotCostSimulator({
  action,
  cost,
  comparableLots,
  lot,
  productName,
  sku,
  unit,
}: {
  action?: ReactNode;
  cost: ConfirmedCost;
  comparableLots: CostLot[];
  lot: { id: string; number: string };
  productName: string;
  sku: string | null;
  unit: string;
}) {
  const [basis, setBasis] = useState<CostBasis>("final");
  const [presentation, setPresentation] = useState<"unit" | "box">("unit");
  const [reference, setReference] = useState<string>("all");
  const [markup, setMarkup] = useState("");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [priceMode, setPriceMode] = useState<"manual" | "suggested">("manual");
  const { invoice, quantity, units_per_box: unitsPerBox } = cost;
  const factor = presentation === "box" ? (unitsPerBox ?? 1) : 1;
  const priceUnit = presentation === "box" ? "caja" : unit;
  const priceKey = `${basis}:${presentation}`;
  const manualPrice = prices[priceKey] ?? "";
  const parsedMarkup = parseNonnegativeDecimal(markup);
  const scenarios = calculateCostScenarios(cost);
  const chosen = scenarios.find(({ id }) => id === reference) ?? scenarios[0];
  const referenceCost = costPer(chosen, basis, quantity, factor);
  const suggested =
    parsedMarkup === null
      ? null
      : calculateSuggestedPrice(referenceCost, parsedMarkup);
  const isAutomatic = priceMode === "suggested";
  const { price, priceInput } = resolveComparisonPrice(
    isAutomatic,
    suggested,
    manualPrice
  );
  const setManualPrice = (value: string) => {
    setPriceMode("manual");
    setPrices((current) => ({ ...current, [priceKey]: value }));
  };
  const rows = populateReport(scenarios, {
    basis,
    quantity,
    factor,
    unitsPerBox,
    price,
  });
  const comparisonLots = comparableLots.filter(({ cost: other }) =>
    canCompareLot(cost, other, presentation)
  );
  const money = (value: number | null) =>
    formatCurrency(value, invoice.currency);

  async function exportReport() {
    try {
      await exportLotCostScenarios({
        cost,
        lotNumber: lot.number,
        productName,
        sku,
        basisLabel: basisLabels[basis],
        priceUnit,
        unit,
        rows,
      });
    } catch {
      toast.error("No se pudo exportar el reporte de costos.");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle>Simulador de costos</CardTitle>
            <p className="text-muted-foreground text-sm">
              Factura {invoice.invoice_reference} · Renglón{" "}
              {invoice.invoice_line_reference} ·{" "}
              {formatDateOnly(invoice.invoice_date)} · {invoice.currency}
            </p>
          </div>
          {action}
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Neto sin impuestos", invoice.net_amount],
            ["IVA", invoice.vat_amount],
            ["Impuestos internos", invoice.internal_tax_amount],
            [
              "Costo final",
              invoice.net_amount +
                invoice.vat_amount +
                invoice.internal_tax_amount,
            ],
          ].map(([label, amount]) => (
            <div className="rounded-md border p-3" key={label}>
              <dt className="text-muted-foreground text-sm">{label}</dt>
              <dd className="font-medium tabular-nums">
                {money(truncateMoney(Number(amount) / quantity))}/{unit}
              </dd>
              {unitsPerBox && (
                <dd className="text-muted-foreground text-xs tabular-nums">
                  {money(
                    truncateMoney((Number(amount) * unitsPerBox) / quantity)
                  )}
                  /caja
                </dd>
              )}
            </div>
          ))}
        </dl>
        <div className="space-y-1 text-muted-foreground text-sm">
          <p>
            Descuentos registrados: Volumen{" "}
            {formatPercentage(cost.volume_discount_percentage)} · Mercadería{" "}
            {formatPercentage(cost.goods_discount_percentage)} · Pronto pago{" "}
            {formatPercentage(cost.prompt_payment_discount_percentage)}.
          </p>
          <p>
            Base post factura guardada:{" "}
            {cost.post_invoice_discounts_include_taxes
              ? basisLabels.final
              : basisLabels.net}
            . La simulación no modifica compras ni precios de venta.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="lot-cost-basis">Base de comparación</Label>
            <select
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              id="lot-cost-basis"
              onChange={(event) =>
                setBasis(event.target.value === "net" ? "net" : "final")
              }
              value={basis}
            >
              <option value="net">{basisLabels.net}</option>
              <option value="final">{basisLabels.final}</option>
            </select>
          </div>
          {unitsPerBox && (
            <div className="space-y-2">
              <Label htmlFor="lot-cost-presentation">Comparar por</Label>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                id="lot-cost-presentation"
                onChange={(event) =>
                  setPresentation(event.target.value === "box" ? "box" : "unit")
                }
                value={presentation}
              >
                <option value="unit">Unidad</option>
                <option value="box">Caja</option>
              </select>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="lot-cost-reference">Escenario para el markup</Label>
            <select
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              id="lot-cost-reference"
              onChange={(event) => setReference(event.target.value)}
              value={reference}
            >
              {scenarios.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="lot-cost-markup">Markup (%)</Label>
            <Input
              id="lot-cost-markup"
              inputMode="decimal"
              onChange={(event) => setMarkup(event.target.value)}
              value={markup}
            />
            {markup && parsedMarkup === null && (
              <p className="text-destructive text-xs">
                Ingresá un porcentaje no negativo.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="lot-cost-price">
              Precio de comparación por {priceUnit} ({invoice.currency})
            </Label>
            <Input
              aria-describedby="lot-cost-price-mode"
              id="lot-cost-price"
              inputMode="decimal"
              onChange={(event) => setManualPrice(event.target.value)}
              placeholder={basisLabels[basis]}
              value={priceInput}
            />
            <p
              className="text-muted-foreground text-xs"
              id="lot-cost-price-mode"
            >
              {isAutomatic
                ? "Automático: sigue el precio sugerido. Si editás el importe, pasa a manual."
                : "Manual: el mismo precio se usa en todas las filas."}
            </p>
            {!isAutomatic && manualPrice && price === null && (
              <p className="text-destructive text-xs">
                Ingresá un precio no negativo sin separador de miles.
              </p>
            )}
          </div>
          <div className="flex flex-col items-start gap-1 text-sm">
            <span>
              Precio sugerido: {money(suggested)}
              {suggested !== null && `/${priceUnit}`}
            </span>
            <Button
              aria-pressed={isAutomatic}
              disabled={suggested === null}
              onClick={() => setPriceMode("suggested")}
              size="sm"
              type="button"
              variant={isAutomatic ? "secondary" : "outline"}
            >
              Usar precio sugerido
            </Button>
          </div>
        </div>
        <ScenarioTable
          currency={invoice.currency}
          priceUnit={priceUnit}
          reference={chosen.id}
          rows={rows}
          unit={unit}
          unitsPerBox={unitsPerBox}
        />
        <CostComparison
          lots={comparisonLots}
          options={{
            basis,
            currency: invoice.currency,
            currentLotId: lot.id,
            factor,
            price,
            scenario: chosen,
          }}
        />
        <Button onClick={exportReport} type="button" variant="outline">
          <DownloadSimpleIcon weight="duotone" /> Exportar escenarios a Excel
        </Button>
      </CardContent>
    </Card>
  );
}
