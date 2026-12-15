import { formatDateOnly } from "@/lib/format";
import type {
  InvoiceCost,
  LotCostSnapshot,
} from "@/modules/purchases/lot-costs/types";

type ReportRow = {
  scenario: string;
  unitCost: number;
  boxCost: number | null;
  price: number | null;
  profit: number | null;
  margin: number | null;
};

export async function exportLotCostScenarios({
  cost,
  lotNumber,
  productName,
  sku,
  basisLabel,
  priceUnit,
  unit,
  rows,
}: {
  cost: LotCostSnapshot & { invoice: InvoiceCost };
  lotNumber: string;
  productName: string;
  sku: string | null;
  basisLabel: string;
  priceUnit: string;
  unit: string;
  rows: ReportRow[];
}) {
  const module = await import("xlsx");
  const xlsx = module.default ?? module;
  const { invoice } = cost;
  const sheet = xlsx.utils.aoa_to_sheet([
    ["Producto", productName],
    ["SKU", sku],
    ["Lote", lotNumber],
    ["Factura", invoice.invoice_reference],
    ["Renglón", invoice.invoice_line_reference],
    ["Fecha de factura", formatDateOnly(invoice.invoice_date)],
    ["Moneda", invoice.currency],
    ["Base de comparación", basisLabel],
    ["Precio fijo por", priceUnit],
    ["Cantidad del ingreso", cost.quantity],
    ["Neto", invoice.net_amount],
    ["IVA", invoice.vat_amount],
    ["Impuestos internos", invoice.internal_tax_amount],
    ["Volumen (%)", cost.volume_discount_percentage],
    ["Mercadería (%)", cost.goods_discount_percentage],
    ["Pronto pago (%)", cost.prompt_payment_discount_percentage],
    [
      "Base post factura",
      cost.post_invoice_discounts_include_taxes
        ? "Con IVA e impuestos internos"
        : "Sin impuestos",
    ],
    [],
    [
      "Escenario",
      `Costo por ${unit}`,
      ...(cost.units_per_box ? ["Costo por caja"] : []),
      `Precio fijo por ${priceUnit}`,
      `Ganancia por ${priceUnit}`,
      "Margen (%)",
    ],
    ...rows.map((row) => [
      row.scenario,
      row.unitCost,
      ...(cost.units_per_box ? [row.boxCost] : []),
      row.price,
      row.profit,
      row.margin,
    ]),
  ]);
  sheet["!cols"] = [
    { wch: 32 },
    ...Array.from({ length: 5 }, () => ({ wch: 24 })),
  ];
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, "Costos por lote");
  xlsx.writeFile(workbook, "escenarios-de-costo.xlsx");
}
