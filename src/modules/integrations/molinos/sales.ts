import {
  all,
  customerFor,
  type ExportContext,
  productFor,
  sellerFor,
} from "./data";

type Row = Record<string, string | number | null | undefined>;
type SaleLine = {
  productId: string | null;
  quantity: number;
  net: number;
  discount: number;
  date: string;
  customerId: string | null;
  sellerId: string | null;
  reason?: string | null;
};

function line(ctx: ExportContext, item: SaleLine): Row | null {
  if (!item.productId) {
    throw new Error(
      "Venta sin identificador de producto: no puede descartarse silenciosamente"
    );
  }
  const product = productFor(ctx, item.productId);
  if (!product) {
    return null;
  }
  if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
    throw new Error(`Cantidad inválida: ${item.productId}`);
  }
  const isReturn = item.reason !== undefined;
  const reason = isReturn
    ? ctx.config.returnReasons[item.reason || "SIN_MOTIVO"]
    : "";
  if (isReturn && !reason) {
    throw new Error(
      `Falta mapear motivo de devolución: ${item.reason || "SIN_MOTIVO"}`
    );
  }
  const sign = isReturn ? -1 : 1;
  const quantity = item.quantity * product.unitsPerItem * sign;
  const net = Math.abs(item.net) * sign;
  const discount = Math.abs(item.discount) * sign;
  const date = item.date.slice(0, 10).replaceAll("-", "");
  return {
    distributor: ctx.config.distributorCode,
    customer: customerFor(ctx, item.customerId),
    promotion: Math.abs(item.discount) > 0 || item.net === 0 ? "Y" : "N",
    seller: sellerFor(ctx, item.sellerId).code,
    product: product.code,
    ean: product.ean,
    quantity,
    net,
    start: date,
    end: date,
    discount,
    beforeDiscount: net + discount,
    internalTax: quantity * product.internalTaxPerUnit,
    branch: Number(ctx.config.branch),
    returnReason: reason,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: ventas, POS, notas de crédito y devoluciones se mantienen en líneas separadas.
export async function salesRows(
  ctx: ExportContext,
  monday: string,
  end: string
): Promise<Row[]> {
  const { db, orgId, config } = ctx;
  const rows: Row[] = [];
  const emit = (item: SaleLine) => {
    const value = line(ctx, item);
    if (value) {
      rows.push(value);
    }
  };
  const [sales, pos, notes, posReturns] = await Promise.all([
    all(async (from, to) =>
      db
        .from("sales_orders")
        .select(
          "id,customer_id,user_id,sale_date,status,invoice_number,remittance_number,warehouse_id,currency"
        )
        .eq("organization_id", orgId)
        .in("warehouse_id", config.warehouseIds)
        .gte("sale_date", monday)
        .lte("sale_date", end)
        .order("id")
        .range(from, to)
    ),
    all(async (from, to) =>
      db
        .from("pos_sales")
        .select("id,customer_id,user_id,session_id,sale_date,status")
        .eq("organization_id", orgId)
        .gte("sale_date", monday)
        .lte("sale_date", end)
        .order("id")
        .range(from, to)
    ),
    all(async (from, to) =>
      db
        .from("credit_notes")
        .select(
          "id,customer_id,sales_order_id,created_by,reason,currency,sales_channel,issue_date,status,supplier_id"
        )
        .eq("organization_id", orgId)
        .eq("status", "CONFIRMED")
        .gte("issue_date", monday)
        .lte("issue_date", end)
        .order("id")
        .range(from, to)
    ),
    all(async (from, to) =>
      db
        .from("pos_sales_returns")
        .select("id,pos_sale_id,return_date,reason")
        .eq("organization_id", orgId)
        .gte("return_date", monday)
        .lte("return_date", end)
        .order("id")
        .range(from, to)
    ),
  ]);
  const saleById = new Map(sales.map((sale) => [sale.id, sale]));
  const posById = new Map(pos.map((sale) => [sale.id, sale]));
  const sessions = await all(async (from, to) =>
    db
      .from("pos_sessions")
      .select("id,user_id,warehouse_id")
      .eq("organization_id", orgId)
      .order("id")
      .range(from, to)
  );
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  if (
    pos.some(
      (sale) => sale.status === "COMPLETED" && !sessionById.has(sale.session_id)
    )
  ) {
    throw new Error("Venta POS sin caja: no se puede determinar sucursal");
  }

  const validSales = sales.filter(
    (sale) =>
      sale.status !== "CANCELLED" &&
      (sale.invoice_number || sale.remittance_number)
  );
  for (let i = 0; i < validSales.length; i += 100) {
    const items = await all(async (from, to) =>
      db
        .from("sales_order_items")
        .select(
          "id,sales_order_id,product_id,quantity,subtotal,discount_amount,is_adjustment"
        )
        .eq("organization_id", orgId)
        .in(
          "sales_order_id",
          validSales.slice(i, i + 100).map((s) => s.id)
        )
        .order("id")
        .range(from, to)
    );
    for (const item of items) {
      if (item.is_adjustment) {
        continue;
      }
      const sale = saleById.get(item.sales_order_id);
      if (!sale) {
        throw new Error(`Pedido inexistente ${item.sales_order_id}`);
      }
      if (sale.currency !== "ARS") {
        throw new Error(
          `Venta ${sale.id}: moneda ${sale.currency} sin conversión a pesos`
        );
      }
      emit({
        productId: item.product_id,
        quantity: item.quantity,
        net: item.subtotal,
        discount: item.discount_amount ?? 0,
        date: sale.sale_date,
        customerId: sale.customer_id,
        sellerId: sale.user_id,
      });
    }
  }

  const completed = pos.filter(
    (sale) =>
      sale.status === "COMPLETED" &&
      config.warehouseIds.includes(
        sessionById.get(sale.session_id)?.warehouse_id ?? ""
      )
  );
  for (let i = 0; i < completed.length; i += 100) {
    const items = await all(async (from, to) =>
      db
        .from("pos_sale_items")
        .select("id,pos_sale_id,product_id,quantity,subtotal,discount_amount")
        .in(
          "pos_sale_id",
          completed.slice(i, i + 100).map((sale) => sale.id)
        )
        .order("id")
        .range(from, to)
    );
    for (const item of items) {
      const sale = posById.get(item.pos_sale_id);
      if (!sale?.sale_date) {
        throw new Error(`POS ${item.pos_sale_id}: falta fecha`);
      }
      emit({
        productId: item.product_id,
        quantity: item.quantity,
        net: item.subtotal,
        discount: item.discount_amount ?? 0,
        date: sale.sale_date,
        customerId: sale.customer_id,
        sellerId:
          sale.user_id ?? sessionById.get(sale.session_id)?.user_id ?? null,
      });
    }
  }

  for (const note of notes.filter((value) => value.sales_channel !== "POS")) {
    let sale:
      | { user_id: string | null; warehouse_id: string }
      | null
      | undefined = note.sales_order_id
      ? saleById.get(note.sales_order_id)
      : null;
    if (!sale && note.sales_order_id) {
      const { data, error } = await db
        .from("sales_orders")
        .select("user_id,warehouse_id")
        .eq("organization_id", orgId)
        .eq("id", note.sales_order_id)
        .single();
      if (error) {
        throw new Error(`Nota ${note.id}: pedido original no disponible`);
      }
      sale = data;
    }
    if (sale && !config.warehouseIds.includes(sale.warehouse_id)) {
      continue;
    }
    const items = await all(async (from, to) =>
      db
        .from("credit_note_items")
        .select("id,product_id,quantity,net_amount,discount_amount")
        .eq("organization_id", orgId)
        .eq("credit_note_id", note.id)
        .order("id")
        .range(from, to)
    );
    const relevant = items.filter(
      (item) =>
        item.product_id &&
        (config.products[item.product_id] ||
          ctx.products.get(item.product_id)?.supplier_id === config.supplierId)
    );
    if (
      note.supplier_id === config.supplierId &&
      items.some((item) => !item.product_id)
    ) {
      throw new Error(
        `Nota ${note.id}: ítem sin producto del proveedor Molinos`
      );
    }
    if (!relevant.length) {
      continue;
    }
    if (!sale) {
      throw new Error(
        `Nota ${note.id}: falta pedido original para determinar sucursal y vendedor`
      );
    }
    if (note.currency !== "ARS") {
      throw new Error(`Nota ${note.id}: moneda sin conversión a pesos`);
    }
    for (const item of relevant) {
      emit({
        productId: item.product_id,
        quantity: item.quantity,
        net: item.net_amount,
        discount: item.discount_amount,
        date: note.issue_date,
        customerId: note.customer_id,
        sellerId: sale?.user_id ?? note.created_by,
        reason: note.reason,
      });
    }
  }

  for (const ret of posReturns) {
    let sale = posById.get(ret.pos_sale_id);
    if (!sale) {
      const { data, error } = await db
        .from("pos_sales")
        .select("id,customer_id,user_id,session_id,sale_date,status")
        .eq("organization_id", orgId)
        .eq("id", ret.pos_sale_id)
        .single();
      if (error) {
        throw new Error(`Devolución ${ret.id}: venta original no encontrada`);
      }
      sale = data;
    }
    let session = sessionById.get(sale.session_id);
    if (!session) {
      const { data, error } = await db
        .from("pos_sessions")
        .select("id,user_id,warehouse_id")
        .eq("organization_id", orgId)
        .eq("id", sale.session_id)
        .single();
      if (error) {
        throw new Error(`Devolución ${ret.id}: caja original no encontrada`);
      }
      session = data;
    }
    if (!config.warehouseIds.includes(session.warehouse_id ?? "")) {
      continue;
    }
    const items = await all(async (from, to) =>
      db
        .from("pos_sales_return_items")
        .select("id,product_id,quantity,subtotal,discount_amount")
        .eq("organization_id", orgId)
        .eq("pos_sale_return_id", ret.id)
        .order("id")
        .range(from, to)
    );
    for (const item of items) {
      emit({
        productId: item.product_id,
        quantity: item.quantity,
        net: item.subtotal,
        discount: item.discount_amount ?? 0,
        date: ret.return_date,
        customerId: sale.customer_id,
        sellerId: sale.user_id ?? session.user_id,
        reason: ret.reason,
      });
    }
  }
  return rows;
}
