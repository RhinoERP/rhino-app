import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { assertExportWindow } from "@/modules/integrations/export-window";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import type { Database } from "@/types/supabase";
import { bottles, chessPrice, csvForMoet, type MoetKind } from "./csv";

const configSchema = z.object({
  orgSlug: z.string().min(1),
  distributorCode: z.string().min(1).max(10),
  supplierId: z.string().uuid(),
  products: z.record(
    z.string().uuid(),
    z.object({
      material: z.string().min(1).max(15),
      bottlesPerUnit: z.number().positive(),
    })
  ),
  sellers: z.record(
    z.string().uuid(),
    z.object({
      code: z.string().min(1).max(10),
      name: z.string().min(1).max(40),
    })
  ),
  // Para ventas de mostrador sin cliente: código estable registrado en MHA.
  consumer: z.object({
    code: z.string().min(1).max(15),
    name: z.string().min(1).max(40),
    address: z.string().min(1).max(100),
    postalCode: z.string().min(1).max(10),
    city: z.string().min(1).max(30),
    province: z.string().min(1).max(30),
    cuit: z.string().min(1).max(18),
  }),
});

type Config = z.infer<typeof configSchema>;
type ExportFile = { name: string; content: string };
type Row = Record<string, string | number>;
const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
type ExportCustomer = Database["public"]["Tables"]["customers"]["Row"] & {
  postal_code?: string | null;
  rubro?: string | null;
};

function configFor(orgSlug: string): Config {
  const raw = process.env.MOET_EXPORT_CONFIG;
  if (!raw) {
    throw new Error("Falta configurar MOET_EXPORT_CONFIG");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("MOET_EXPORT_CONFIG no es JSON válido");
  }
  const config = configSchema.parse(parsed);
  if (config.orgSlug !== orgSlug) {
    throw new Error("Moët no está configurado para esta organización");
  }
  const codes = Object.values(config.sellers).map((seller) => seller.code);
  if (new Set(codes).size !== codes.length) {
    throw new Error("Códigos de vendedor duplicados");
  }
  return config;
}

async function fetchAll<T>(
  page: (
    from: number,
    to: number
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await page(from, from + 499);
    if (error) {
      throw new Error(`Error al consultar datos: ${error.message}`);
    }
    result.push(...(data ?? []));
    if ((data?.length ?? 0) < 500) {
      return result;
    }
  }
}

function dateParts(date: string) {
  if (
    !DATE_FORMAT.test(date) ||
    new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date
  ) {
    throw new Error("Fecha inválida (usar AAAA-MM-DD)");
  }
  if (date > new Date().toISOString().slice(0, 10)) {
    throw new Error("No se pueden exportar fechas futuras");
  }
  return {
    compact: date.replaceAll("-", ""),
    period: date.slice(0, 7).replace("-", ""),
  };
}

function materialFor(
  config: Config,
  productId: string,
  supplierId?: string | null
) {
  const mapping = config.products[productId];
  if (!mapping && supplierId === config.supplierId) {
    throw new Error(`Falta mapear el producto Moët ${productId}`);
  }
  return mapping;
}

function sellerFor(config: Config, userId: string | null | undefined) {
  const seller = userId && config.sellers[userId];
  if (!seller) {
    throw new Error(`Falta mapear vendedor ${userId ?? "(sin vendedor)"}`);
  }
  return seller;
}

function customerFields(
  config: Config,
  customer:
    | {
        client_number: string | null;
        business_name: string;
        fantasy_name: string | null;
        address: string | null;
        city: string | null;
        province: string | null;
        postal_code?: string | null;
        rubro?: string | null;
        cuit: string | null;
      }
    | undefined
): Row {
  if (!customer) {
    const c = config.consumer;
    return {
      CLIENTE: c.code,
      RAZON_SOCIAL: c.name,
      NOMBRE_FANTASIA: c.name,
      DIRECCION: c.address,
      COD_POSTAL: c.postalCode,
      LOCALIDAD: c.city,
      PROVINCIA: c.province,
      RUBRO: "CONSUMIDOR FINAL",
      CUIT: c.cuit,
    };
  }
  return {
    CLIENTE: customer.client_number ?? "",
    RAZON_SOCIAL: customer.business_name,
    NOMBRE_FANTASIA: customer.fantasy_name || customer.business_name,
    DIRECCION: customer.address ?? "",
    COD_POSTAL: customer.postal_code ?? "",
    LOCALIDAD: customer.city ?? "",
    PROVINCIA: customer.province ?? "",
    RUBRO: customer.rubro ?? "",
    CUIT: customer.cuit ?? "",
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: compone tres fuentes de exportación distintas con validaciones antes del envío.
export async function buildMoetExport(
  orgSlug: string,
  kind: MoetKind,
  date: string
): Promise<ExportFile> {
  const config = configFor(orgSlug);
  const { compact, period } = dateParts(date);
  // Un SO mensual o un cierre de stock no deben incluir parte del mes anterior al inicio.
  assertExportWindow("MOET", kind === "VE" ? date : `${date.slice(0, 7)}-01`);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) {
    throw new Error("Organización no encontrada");
  }
  const db = await createClient();
  const name = `${kind}_${config.distributorCode}_${compact}.csv`;
  const rows: Row[] = [];

  if (kind === "VE") {
    for (const seller of Object.values(config.sellers)) {
      rows.push({
        COD_DISTRIBUIDOR: config.distributorCode,
        VENDEDOR: seller.name,
        COD_VENDEDOR: seller.code,
      });
    }
  } else if (kind === "SO") {
    // El instructivo admite acumulado desde el inicio del mes en el archivo diario.
    const start = `${date.slice(0, 7)}-01`;
    const [customers, products, sales, pos, returns, posReturns] =
      await Promise.all([
        fetchAll(async (from, to) =>
          db
            .from("customers")
            .select("*")
            .eq("organization_id", org.id)
            .order("id")
            .range(from, to)
        ),
        fetchAll(async (from, to) =>
          db
            .from("products")
            .select("id,supplier_id")
            .eq("organization_id", org.id)
            .order("id")
            .range(from, to)
        ),
        fetchAll(async (from, to) =>
          db
            .from("sales_orders")
            .select(
              "id,customer_id,user_id,sale_date,status,invoice_number,remittance_number"
            )
            .eq("organization_id", org.id)
            .gte("sale_date", start)
            .lte("sale_date", date)
            .order("id")
            .range(from, to)
        ),
        fetchAll(async (from, to) =>
          db
            .from("pos_sales")
            .select("id,customer_id,user_id,session_id,sale_date,status")
            .eq("organization_id", org.id)
            .gte("sale_date", start)
            .lte("sale_date", date)
            .order("id")
            .range(from, to)
        ),
        fetchAll(async (from, to) =>
          db
            .from("sales_returns")
            .select("id,sales_order_id,customer_id,return_date,status")
            .eq("organization_id", org.id)
            .gte("return_date", start)
            .lte("return_date", date)
            .order("id")
            .range(from, to)
        ),
        fetchAll(async (from, to) =>
          db
            .from("pos_sales_returns")
            .select("id,pos_sale_id,return_date")
            .eq("organization_id", org.id)
            .gte("return_date", start)
            .lte("return_date", date)
            .order("id")
            .range(from, to)
        ),
      ]);
    const customerById = new Map(
      (customers as ExportCustomer[]).map((c) => [c.id, c])
    );
    const productById = new Map(products.map((p) => [p.id, p]));
    const salesById = new Map(sales.map((s) => [s.id, s]));
    const posById = new Map(pos.map((s) => [s.id, s]));
    const sessionById = new Map<string, string>();
    const sessionIds = [
      ...new Set(
        pos.filter((sale) => !sale.user_id).map((sale) => sale.session_id)
      ),
    ];
    for (let i = 0; i < sessionIds.length; i += 100) {
      const sessions = await fetchAll(async (from, to) =>
        db
          .from("pos_sessions")
          .select("id,user_id")
          .eq("organization_id", org.id)
          .in("id", sessionIds.slice(i, i + 100))
          .order("id")
          .range(from, to)
      );
      for (const session of sessions) {
        sessionById.set(session.id, session.user_id);
      }
    }
    const exportLine = (args: {
      productId: string | null;
      quantity: number;
      when: string;
      customerId: string | null;
      sellerId: string | null;
      unitPrice: number;
      // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: valida comprobante, cliente, vendedor y conversión de cada línea.
    }) => {
      if (!args.productId) {
        return;
      }
      const product = productById.get(args.productId);
      const mapping = materialFor(config, args.productId, product?.supplier_id);
      if (!mapping) {
        return;
      }
      const count = bottles(Math.abs(args.quantity), mapping.bottlesPerUnit);
      if (!count) {
        return;
      }
      if (args.customerId && !customerById.has(args.customerId)) {
        throw new Error(`Cliente inexistente ${args.customerId}`);
      }
      rows.push({
        COD_DIST: config.distributorCode,
        PERIODO: args.when.slice(0, 10).replaceAll("-", ""),
        ...customerFields(
          config,
          args.customerId ? customerById.get(args.customerId) : undefined
        ),
        MATERIAL: mapping.material,
        CANTIDAD: count * Math.sign(args.quantity),
        PRECIO: chessPrice(args.unitPrice),
        VENDEDOR: sellerFor(config, args.sellerId).code,
      });
    };
    const saleIds = sales
      .filter(
        (s) =>
          s.status !== "CANCELLED" && (s.invoice_number || s.remittance_number)
      )
      .map((s) => s.id);
    // Cargar por lotes para no exceder los límites del filtro IN de PostgREST.
    for (let i = 0; i < saleIds.length; i += 100) {
      const batch = await fetchAll(async (from, to) =>
        db
          .from("sales_order_items")
          .select(
            "id,sales_order_id,product_id,quantity,unit_price,is_adjustment"
          )
          .eq("organization_id", org.id)
          .in("sales_order_id", saleIds.slice(i, i + 100))
          .order("id")
          .range(from, to)
      );
      for (const item of batch) {
        if (item.is_adjustment) {
          continue;
        }
        const sale = salesById.get(item.sales_order_id);
        if (sale) {
          exportLine({
            productId: item.product_id,
            quantity: item.quantity,
            when: sale.sale_date,
            customerId: sale.customer_id,
            sellerId: sale.user_id,
            unitPrice: item.unit_price,
          });
        }
      }
    }
    const posIds = pos.filter((s) => s.status === "COMPLETED").map((s) => s.id);
    for (let i = 0; i < posIds.length; i += 100) {
      const batch = await fetchAll(async (from, to) =>
        db
          .from("pos_sale_items")
          .select("id,pos_sale_id,product_id,quantity,unit_price")
          .in("pos_sale_id", posIds.slice(i, i + 100))
          .order("id")
          .range(from, to)
      );
      for (const item of batch) {
        const sale = posById.get(item.pos_sale_id);
        if (sale) {
          exportLine({
            productId: item.product_id,
            quantity: item.quantity,
            when: sale.sale_date ?? date,
            customerId: sale.customer_id,
            sellerId: sale.user_id ?? sessionById.get(sale.session_id) ?? null,
            unitPrice: item.unit_price,
          });
        }
      }
    }
    for (const ret of returns.filter((r) => r.status === "CLOSED")) {
      // El pedido original puede ser de un mes anterior.
      const sale =
        salesById.get(ret.sales_order_id) ??
        (
          await db
            .from("sales_orders")
            .select("user_id")
            .eq("organization_id", org.id)
            .eq("id", ret.sales_order_id)
            .single()
        ).data;
      const items = await fetchAll(async (from, to) =>
        db
          .from("sales_return_items")
          .select("id,product_id,quantity,unit_price")
          .eq("organization_id", org.id)
          .eq("sales_return_id", ret.id)
          .order("id")
          .range(from, to)
      );
      for (const item of items) {
        exportLine({
          productId: item.product_id,
          quantity: -item.quantity,
          when: ret.return_date,
          customerId: ret.customer_id,
          sellerId: sale?.user_id ?? null,
          unitPrice: item.unit_price,
        });
      }
    }
    for (const ret of posReturns) {
      const sale =
        posById.get(ret.pos_sale_id) ??
        (
          await db
            .from("pos_sales")
            .select("user_id,customer_id,session_id")
            .eq("organization_id", org.id)
            .eq("id", ret.pos_sale_id)
            .single()
        ).data;
      if (
        sale?.session_id &&
        !sale.user_id &&
        !sessionById.has(sale.session_id)
      ) {
        const { data: session, error } = await db
          .from("pos_sessions")
          .select("user_id")
          .eq("organization_id", org.id)
          .eq("id", sale.session_id)
          .single();
        if (error) {
          throw new Error(
            `No se pudo identificar el vendedor POS: ${error.message}`
          );
        }
        sessionById.set(sale.session_id, session.user_id);
      }
      const items = await fetchAll(async (from, to) =>
        db
          .from("pos_sales_return_items")
          .select("id,product_id,quantity,unit_price")
          .eq("organization_id", org.id)
          .eq("pos_sale_return_id", ret.id)
          .order("id")
          .range(from, to)
      );
      for (const item of items) {
        exportLine({
          productId: item.product_id,
          quantity: -item.quantity,
          when: ret.return_date,
          customerId: sale?.customer_id ?? null,
          sellerId:
            sale?.user_id ??
            (sale?.session_id ? sessionById.get(sale.session_id) : null) ??
            null,
          unitPrice: item.unit_price,
        });
      }
    }
  } else {
    // Stock histórico: se revierte cada movimiento posterior al cierre sobre el saldo actual del lote.
    const end = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const cutoff = end.toISOString();
    if (cutoff > new Date().toISOString()) {
      throw new Error("El período de stock aún no cerró");
    }
    const [lots, products, movements] = await Promise.all([
      fetchAll(async (from, to) =>
        db
          .from("product_lots")
          .select("id,product_id,quantity_available")
          .eq("organization_id", org.id)
          .order("id")
          .range(from, to)
      ),
      fetchAll(async (from, to) =>
        db
          .from("products")
          .select("id,supplier_id")
          .eq("organization_id", org.id)
          .order("id")
          .range(from, to)
      ),
      fetchAll(async (from, to) =>
        db
          .from("stock_movements")
          .select("id,lot_id,previous_stock,new_stock")
          .eq("organization_id", org.id)
          .gte("created_at", cutoff)
          .order("id")
          .range(from, to)
      ),
    ]);
    const productsById = new Map(products.map((p) => [p.id, p]));
    const lotIds = new Set(lots.map((lot) => lot.id));
    if (movements.some((movement) => !lotIds.has(movement.lot_id))) {
      throw new Error(
        "No se puede reconstruir stock: hay movimientos de lotes eliminados"
      );
    }
    const deltas = new Map<string, number>();
    for (const m of movements) {
      deltas.set(
        m.lot_id,
        (deltas.get(m.lot_id) ?? 0) + m.new_stock - m.previous_stock
      );
    }
    const totals = new Map<string, number>();
    for (const lot of lots) {
      const mapping = materialFor(
        config,
        lot.product_id,
        productsById.get(lot.product_id)?.supplier_id
      );
      if (!mapping) {
        continue;
      }
      const count = bottles(
        lot.quantity_available - (deltas.get(lot.id) ?? 0),
        mapping.bottlesPerUnit
      );
      totals.set(mapping.material, (totals.get(mapping.material) ?? 0) + count);
    }
    for (const product of products) {
      const mapping = materialFor(config, product.id, product.supplier_id);
      if (mapping && !totals.has(mapping.material)) {
        totals.set(mapping.material, 0);
      }
    }
    for (const [material, count] of totals) {
      rows.push({
        COD_DIST: config.distributorCode,
        MATERIAL: material,
        CANTIDAD: count,
        PERIODO: period,
      });
    }
  }
  if (!rows.length) {
    throw new Error(
      `No hay registros para ${kind} en ${date}; no se genera un archivo vacío`
    );
  }
  return { name, content: csvForMoet(kind, rows) };
}
