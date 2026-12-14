import { createClient } from "@/lib/supabase/server";
import { customerSitesSchema } from "@/modules/commercial-visits/contracts";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import {
  dispatchSaleOrder,
  getSalesAccessContext,
} from "@/modules/sales/service/sales.service";
import type { SalesOrderStatus } from "@/modules/sales/types";
import type { Database } from "@/types/supabase";
import type {
  AddSalesToRouteSheetInput,
  CreateRouteSheetInput,
  DeleteRouteSheetInput,
  RemoveSaleFromRouteSheetInput,
  RouteSheetPageData,
  RouteSheetSale,
  RouteSheetStatus,
  RouteSheetWithSales,
  UpdateRouteSheetStatusInput,
} from "../types";

export type {
  AddSalesToRouteSheetInput,
  CreateRouteSheetInput,
  DeleteRouteSheetInput,
  RemoveSaleFromRouteSheetInput,
  RouteSheetPageData,
  RouteSheetSale,
  RouteSheetStatus,
  RouteSheetWithSales,
  UpdateRouteSheetStatusInput,
} from "../types";

export type RouteSheet = Database["public"]["Tables"]["route_sheets"]["Row"];

type SalesOrderSale = Pick<
  Database["public"]["Tables"]["sales_orders"]["Row"],
  | "id"
  | "customer_id"
  | "sale_number"
  | "total_amount"
  | "remittance_number"
  | "invoice_number"
  | "invoice_type"
  | "arca_status"
  | "currency"
  | "status"
  | "user_id"
  | "dispatched_at"
  | "sale_date"
  | "carrier_id"
> & {
  delivery_site_name?: string | null;
  delivery_site_address?: string | null;
  delivery_site_city?: string | null;
  customer: RouteSheetCustomer | RouteSheetCustomer[] | null;
};

type RouteSheetCustomer = {
  business_name?: string | null;
  fantasy_name?: string | null;
  city?: string | null;
  delivery_city?: string | null;
  province?: string | null;
  preferred_carrier_id?: string | null;
  cuit?: string | null;
  tax_condition?: string | null;
};

type CustomerSalesOrderSale = SalesOrderSale & { customer_id: string };

function hasCustomerId(sale: SalesOrderSale): sale is CustomerSalesOrderSale {
  return Boolean(sale.customer_id);
}

const SALES_SELECT = `
  id,
  customer_id,
  delivery_site_name,
  delivery_site_address,
  delivery_site_city,
  sale_number,
  total_amount,
  remittance_number,
  invoice_number,
  invoice_type,
  arca_status,
  currency,
  status,
  user_id,
  dispatched_at,
  sale_date,
  carrier_id,
  route_sheet_id,
  customer:customers(business_name, fantasy_name, city, delivery_city, province, preferred_carrier_id, cuit, tax_condition)
`;

function normalizeCustomerName(customer: SalesOrderSale["customer"]): string {
  const normalized = Array.isArray(customer) ? customer[0] : customer;
  return normalized?.business_name || normalized?.fantasy_name || "Cliente";
}

function normalizeCustomerField(
  customer: SalesOrderSale["customer"],
  field: "city" | "delivery_city" | "province" | "preferred_carrier_id"
): string | null {
  const normalized = Array.isArray(customer) ? customer[0] : customer;
  return normalized?.[field] || null;
}

function toRouteSheetSale(sale: CustomerSalesOrderSale): RouteSheetSale {
  const customer = Array.isArray(sale.customer)
    ? sale.customer[0]
    : sale.customer;
  return {
    id: sale.id,
    customer_id: sale.customer_id,
    sale_number: sale.sale_number,
    customer_name: normalizeCustomerName(sale.customer),
    total_amount: Number(sale.total_amount ?? 0),
    remittance_number: sale.remittance_number,
    invoice_number: sale.invoice_number,
    invoice_type: sale.invoice_type,
    arca_status: sale.arca_status,
    currency: sale.currency,
    customer_has_fiscal_data: Boolean(
      customer?.cuit?.trim() && customer.tax_condition?.trim()
    ),
    status: sale.status as SalesOrderStatus,
    user_id: sale.user_id,
    dispatched_at: sale.dispatched_at,
    sale_date: sale.sale_date,
    carrier_id: sale.carrier_id,
    preferred_carrier_id: normalizeCustomerField(
      sale.customer,
      "preferred_carrier_id"
    ),
    customer_city: normalizeCustomerField(sale.customer, "city"),
    customer_delivery_city:
      sale.delivery_site_city ??
      normalizeCustomerField(sale.customer, "delivery_city"),
    customer_province: normalizeCustomerField(sale.customer, "province"),
    delivery_site_name: sale.delivery_site_name ?? null,
    delivery_site_address: sale.delivery_site_address ?? null,
    delivery_site_city: sale.delivery_site_city ?? null,
  };
}

function isOwnSale(
  userId: string | null,
  saleUserId: string | null,
  isAdmin: boolean,
  canManageAll: boolean
): boolean {
  if (isAdmin || canManageAll) {
    return true;
  }
  return Boolean(userId) && saleUserId === userId;
}

type RouteSheetCarrierEmbed =
  | { id: string; name: string }
  | Array<{ id: string; name: string }>
  | null;

function buildRouteSheetsWithSales(params: {
  sheets: Array<RouteSheet & { carrier?: RouteSheetCarrierEmbed }>;
  sales: SalesOrderSale[];
  scope: "all" | "own";
}): RouteSheetWithSales[] {
  const salesByRouteSheet = new Map<string, RouteSheetSale[]>();
  for (const sale of params.sales) {
    if (!hasCustomerId(sale)) {
      continue;
    }
    const routeSheetId = (sale as { route_sheet_id?: string | null })
      .route_sheet_id;
    if (!routeSheetId) {
      continue;
    }
    const list = salesByRouteSheet.get(routeSheetId) ?? [];
    list.push(toRouteSheetSale(sale));
    salesByRouteSheet.set(routeSheetId, list);
  }

  return params.sheets
    .filter((sheet) => {
      if (params.scope === "own") {
        return salesByRouteSheet.has(sheet.id);
      }
      return true;
    })
    .map((sheet) => ({
      ...sheet,
      carrier: Array.isArray(sheet.carrier)
        ? (sheet.carrier[0] ?? null)
        : (sheet.carrier ?? null),
      sales: (salesByRouteSheet.get(sheet.id) ?? []).sort((a, b) =>
        String(a.sale_number ?? "").localeCompare(
          String(b.sale_number ?? ""),
          undefined,
          {
            numeric: true,
          }
        )
      ),
    }));
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: loads scoped sheets, sales and customer sites
export async function getRouteSheetPageData(
  orgSlug: string
): Promise<RouteSheetPageData> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return { routeSheets: [], availableSales: [], sites: [] };
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canRead) {
    throw new Error("No tienes permisos para ver hojas de ruta");
  }

  const { data: sheets, error: sheetsError } = await supabase
    .from("route_sheets")
    .select("*, carrier:carriers(id, name)")
    .eq("organization_id", org.id)
    .neq("status", "COMPLETED")
    .order("scheduled_date", { ascending: false });

  if (sheetsError) {
    throw new Error(`Error al obtener hojas de ruta: ${sheetsError.message}`);
  }

  const activeSheets = (sheets ?? []) as Array<
    RouteSheet & { carrier?: RouteSheetCarrierEmbed }
  >;
  const activeSheetIds = activeSheets.map((sheet) => sheet.id);

  const salesPromise =
    activeSheetIds.length > 0
      ? (() => {
          let query = supabase
            .from("sales_orders")
            .select(SALES_SELECT)
            .eq("organization_id", org.id)
            .in("route_sheet_id", activeSheetIds);

          if (accessContext.scope === "own" && accessContext.userId) {
            query = query.eq("user_id", accessContext.userId);
          }

          return query;
        })()
      : Promise.resolve({ data: [], error: null });

  let availableQuery = supabase
    .from("sales_orders")
    .select(SALES_SELECT)
    .eq("organization_id", org.id)
    .is("route_sheet_id", null)
    .eq("status", "CONFIRMED")
    .eq("document_type", "STANDARD");

  if (accessContext.scope === "own" && accessContext.userId) {
    availableQuery = availableQuery.eq("user_id", accessContext.userId);
  }

  const [salesWithError, { data: available, error: availableError }] =
    await Promise.all([salesPromise, availableQuery]);

  const sales = salesWithError.data as unknown as SalesOrderSale[] | null;

  if (salesWithError.error || availableError) {
    throw new Error(
      `Error al obtener hojas de ruta: ${
        (salesWithError.error ?? availableError)?.message ?? "error desconocido"
      }`
    );
  }

  const routeSheets = buildRouteSheetsWithSales({
    sheets: activeSheets,
    sales: (sales ?? []) as unknown as SalesOrderSale[],
    scope: accessContext.scope,
  });

  const availableSales = ((available ?? []) as unknown as SalesOrderSale[])
    .filter(hasCustomerId)
    .map(toRouteSheetSale)
    .sort((a, b) =>
      String(a.sale_number ?? "").localeCompare(
        String(b.sale_number ?? ""),
        undefined,
        {
          numeric: true,
        }
      )
    );

  let sites: ReturnType<typeof customerSitesSchema.parse> = [];
  if (accessContext.canManage || accessContext.isOrganizationAdmin) {
    const rpc = supabase.rpc.bind(supabase) as unknown as (
      name: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: unknown;
      error: { message: string } | null;
    }>;
    const { data: siteData, error: siteError } = await rpc(
      "commercial_site_catalog",
      { p_org: org.id }
    );
    if (siteError) {
      throw new Error(`Error al obtener sucursales: ${siteError.message}`);
    }
    sites = customerSitesSchema.parse(siteData).filter((site) => site.active);
  }
  return { routeSheets, availableSales, sites };
}

export type SearchCompletedRouteSheetsInput = {
  orgSlug: string;
  dateFrom?: string | null;
  dateTo?: string | null;
  carrierId?: string | null;
  saleNumber?: string | null;
};

type SearchClient = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  orgId: string;
};

async function matchSheetIdsBySale(
  client: SearchClient,
  saleTerm: string
): Promise<string[] | null> {
  const { supabase, orgId } = client;

  const { data: matchedSales, error: matchedError } = await supabase
    .from("sales_orders")
    .select("route_sheet_id")
    .eq("organization_id", orgId)
    .not("route_sheet_id", "is", null)
    .filter("sale_number::text", "ilike", `%${saleTerm}%`);

  if (matchedError) {
    throw new Error(
      `Error al buscar ventas completadas: ${matchedError.message}`
    );
  }

  return [
    ...new Set(
      (matchedSales ?? [])
        .map((sale) => sale.route_sheet_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];
}

async function fetchCompletedSheets(
  client: SearchClient,
  params: {
    sheetIdsBySale: string[] | null;
    dateFrom?: string | null;
    dateTo?: string | null;
    carrierId?: string | null;
    limit: number;
  }
): Promise<Array<RouteSheet & { carrier?: RouteSheetCarrierEmbed }>> {
  const { supabase, orgId } = client;
  const { sheetIdsBySale, dateFrom, dateTo, carrierId, limit } = params;

  let sheets = supabase
    .from("route_sheets")
    .select("*, carrier:carriers(id, name)")
    .eq("organization_id", orgId)
    .eq("status", "COMPLETED");

  if (sheetIdsBySale) {
    sheets = sheets.in("id", sheetIdsBySale);
  }
  if (carrierId) {
    sheets = sheets.eq("carrier_id", carrierId);
  }
  if (dateFrom) {
    sheets = sheets.gte("scheduled_date", dateFrom);
  }
  if (dateTo) {
    sheets = sheets.lte("scheduled_date", dateTo);
  }

  const { data: sheetRows, error: sheetsError } = await sheets
    .order("scheduled_date", { ascending: false })
    .limit(limit);

  if (sheetsError) {
    throw new Error(
      `Error al obtener hojas de ruta completadas: ${sheetsError.message}`
    );
  }

  return (sheetRows ?? []) as Array<
    RouteSheet & { carrier?: RouteSheetCarrierEmbed }
  >;
}

export async function searchCompletedRouteSheets(
  input: SearchCompletedRouteSheetsInput
): Promise<RouteSheetWithSales[]> {
  const { orgSlug, dateFrom, dateTo, carrierId, saleNumber } = input;

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    return [];
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canRead) {
    throw new Error("No tienes permisos para ver hojas de ruta");
  }

  const client: SearchClient = { supabase, orgId: org.id };
  const saleTerm = saleNumber?.trim();

  const sheetIdsBySale = saleTerm
    ? await matchSheetIdsBySale(client, saleTerm)
    : null;

  if (sheetIdsBySale && sheetIdsBySale.length === 0) {
    return [];
  }

  const completedSheets = await fetchCompletedSheets(client, {
    sheetIdsBySale,
    dateFrom,
    dateTo,
    carrierId,
    limit: saleTerm ? 50 : 10,
  });

  const completedSheetIds = completedSheets.map((sheet) => sheet.id);

  if (completedSheetIds.length === 0) {
    return [];
  }

  let salesQuery = supabase
    .from("sales_orders")
    .select(SALES_SELECT)
    .eq("organization_id", org.id)
    .in("route_sheet_id", completedSheetIds);

  if (accessContext.scope === "own" && accessContext.userId) {
    salesQuery = salesQuery.eq("user_id", accessContext.userId);
  }

  const { data: sales, error: salesError } = await salesQuery;

  if (salesError) {
    throw new Error(
      `Error al obtener las ventas de hojas completadas: ${salesError.message}`
    );
  }

  return buildRouteSheetsWithSales({
    sheets: completedSheets,
    sales: (sales ?? []) as unknown as SalesOrderSale[],
    scope: accessContext.scope,
  });
}

export async function getRouteSheetWithSales(
  orgSlug: string,
  routeSheetId: string,
  saleId?: string
): Promise<RouteSheetWithSales> {
  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canRead) {
    throw new Error("No tienes permisos para ver hojas de ruta");
  }

  let salesQuery = supabase
    .from("sales_orders")
    .select(SALES_SELECT)
    .eq("organization_id", org.id)
    .eq("route_sheet_id", routeSheetId);

  if (accessContext.scope === "own" && accessContext.userId) {
    salesQuery = salesQuery.eq("user_id", accessContext.userId);
  }
  if (saleId) {
    salesQuery = salesQuery.eq("id", saleId);
  }

  const [
    { data: sheet, error: sheetError },
    { data: sales, error: salesError },
  ] = await Promise.all([
    supabase
      .from("route_sheets")
      .select("*, carrier:carriers(id, name)")
      .eq("id", routeSheetId)
      .eq("organization_id", org.id)
      .maybeSingle(),
    salesQuery,
  ]);

  if (sheetError) {
    throw new Error(`Error al obtener la hoja de ruta: ${sheetError.message}`);
  }
  if (!sheet) {
    throw new Error("Hoja de ruta no encontrada");
  }

  if (salesError) {
    throw new Error(`Error al obtener las ventas: ${salesError.message}`);
  }

  const routeSales = (sales ?? []) as unknown as SalesOrderSale[];

  if (accessContext.scope === "own" && routeSales.length === 0) {
    throw new Error("No tienes permisos para ver esta hoja de ruta");
  }

  const sortedSales = routeSales
    .filter(hasCustomerId)
    .map(toRouteSheetSale)
    .sort((a, b) =>
      String(a.sale_number ?? "").localeCompare(
        String(b.sale_number ?? ""),
        undefined,
        {
          numeric: true,
        }
      )
    );

  return {
    ...sheet,
    carrier: Array.isArray(sheet.carrier)
      ? (sheet.carrier[0] ?? null)
      : (sheet.carrier ?? null),
    sales: sortedSales,
  };
}

export async function createRouteSheet(
  input: CreateRouteSheetInput
): Promise<Database["public"]["Tables"]["route_sheets"]["Row"]> {
  if (!input.carrierId) {
    throw new Error("El transporte es requerido");
  }

  if (!input.scheduledDate) {
    throw new Error("La fecha programada es requerida");
  }

  const org = await getOrganizationBySlug(input.orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(input.orgSlug);

  if (!accessContext.canManage) {
    throw new Error("No tienes permisos para crear hojas de ruta");
  }

  const { data, error } = await supabase
    .from("route_sheets")
    .insert({
      organization_id: org.id,
      carrier_id: input.carrierId,
      scheduled_date: input.scheduledDate,
      notes: input.notes?.trim() || null,
      status: "PENDING",
    })
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`No se pudo crear la hoja de ruta: ${error.message}`);
  }

  if (!data) {
    throw new Error("No se pudo crear la hoja de ruta");
  }

  return data;
}

const ALLOWED_TRANSITIONS: Record<RouteSheetStatus, RouteSheetStatus[]> = {
  PENDING: ["IN_PROGRESS", "COMPLETED"],
  IN_PROGRESS: ["PENDING", "COMPLETED"],
  COMPLETED: ["IN_PROGRESS"],
};

export async function updateRouteSheetStatus(
  input: UpdateRouteSheetStatusInput
): Promise<void> {
  const { orgSlug, routeSheetId, status } = input;

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canManage) {
    throw new Error("No tienes permisos para gestionar hojas de ruta");
  }

  const { data: sheet, error: sheetError } = await supabase
    .from("route_sheets")
    .select("id, carrier_id, status")
    .eq("id", routeSheetId)
    .eq("organization_id", org.id)
    .maybeSingle();

  if (sheetError || !sheet) {
    throw new Error("Hoja de ruta no encontrada");
  }

  const current = sheet.status as RouteSheetStatus;

  if (current === status) {
    return;
  }

  if (!ALLOWED_TRANSITIONS[current]?.includes(status)) {
    throw new Error("Transición de estado no permitida");
  }

  const shouldDispatch = current === "PENDING" && status === "IN_PROGRESS";

  if (shouldDispatch) {
    await dispatchPendingRouteSheetSales({
      orgSlug,
      orgId: org.id,
      routeSheetId,
      carrierId: sheet.carrier_id,
      accessContext,
    });
  }

  const { error } = await supabase
    .from("route_sheets")
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", routeSheetId)
    .eq("organization_id", org.id);

  if (error) {
    throw new Error(`No se pudo actualizar la hoja de ruta: ${error.message}`);
  }
}

async function dispatchPendingRouteSheetSales(params: {
  orgSlug: string;
  orgId: string;
  routeSheetId: string;
  carrierId: string | null;
  accessContext: Awaited<ReturnType<typeof getSalesAccessContext>>;
}): Promise<void> {
  const { orgSlug, orgId, routeSheetId, carrierId, accessContext } = params;

  const supabase = await createClient();

  const { data: sales, error: salesError } = await supabase
    .from("sales_orders")
    .select("id, status, remittance_number, user_id")
    .eq("organization_id", orgId)
    .eq("route_sheet_id", routeSheetId);

  if (salesError) {
    throw new Error(
      `Error al obtener las ventas de la hoja de ruta: ${salesError.message}`
    );
  }

  const sheetSales = sales ?? [];

  if (sheetSales.length === 0) {
    throw new Error(
      "No se puede comenzar una hoja de ruta sin ventas asignadas"
    );
  }

  const pendingSales = sheetSales.filter((sale) => sale.status === "CONFIRMED");

  if (pendingSales.length === 0) {
    throw new Error("Las ventas de esta hoja ya fueron despachadas");
  }

  const unauthorizedSale = pendingSales.find(
    (sale) =>
      !isOwnSale(
        accessContext.userId,
        sale.user_id,
        accessContext.isOrganizationAdmin,
        accessContext.canManageAll
      )
  );
  if (unauthorizedSale) {
    throw new Error(
      "Esta hoja incluye ventas de otro usuario que no podés despachar. Pedí a un administrador que comience la hoja."
    );
  }

  const missingRemittance = pendingSales.find(
    (sale) => !sale.remittance_number?.trim()
  );
  if (missingRemittance) {
    throw new Error(
      "Una o más ventas de esta hoja no tienen número de remito asignado. Asigná los remitos y volvé a intentar."
    );
  }

  for (const sale of pendingSales) {
    await dispatchSaleOrder({
      orgSlug,
      saleId: sale.id,
      remittanceNumber: sale.remittance_number as string,
      carrierId,
      routeSheetId,
    });
  }
}

async function getRouteSheetForOrg(orgId: string, routeSheetId: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("route_sheets")
    .select("id, carrier_id, status")
    .eq("id", routeSheetId)
    .eq("organization_id", orgId)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Hoja de ruta no encontrada");
  }

  return data;
}

export async function addSalesToRouteSheet(
  input: AddSalesToRouteSheetInput
): Promise<void> {
  const { orgSlug, routeSheetId, saleIds, remittances, siteIds } = input;

  if (!saleIds?.length) {
    throw new Error("Seleccioná al menos una venta");
  }

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canManage) {
    throw new Error("No tienes permisos para gestionar hojas de ruta");
  }

  const sheet = await getRouteSheetForOrg(org.id, routeSheetId);

  if (sheet.status !== "PENDING" && sheet.status !== "IN_PROGRESS") {
    throw new Error(
      "Solo se pueden agregar ventas a una hoja de ruta pendiente o en progreso"
    );
  }

  const { data: sales, error: salesError } = await supabase
    .from("sales_orders")
    .select(
      "id, customer_id, sale_number, status, user_id, remittance_number, route_sheet_id, document_type"
    )
    .eq("organization_id", org.id)
    .in("id", saleIds);

  if (salesError || !sales) {
    throw new Error(
      `Error al obtener las ventas: ${salesError?.message ?? "error desconocido"}`
    );
  }

  const salesById = new Map(sales.map((sale) => [sale.id, sale]));

  const uniqueSaleIds = [...new Set(saleIds)];

  validateSalesForRouteSheet({
    saleIds: uniqueSaleIds,
    salesById,
    routeSheetId,
    remittances,
    siteIds,
    accessContext,
  });

  await validateDeliverySitesForSales({
    orgId: org.id,
    saleIds: uniqueSaleIds,
    salesById,
    siteIds,
    supabase,
  });

  let assignedCount = 0;
  for (const saleId of uniqueSaleIds) {
    const sale = salesById.get(saleId);
    if (!sale) {
      throw new Error("Una de las ventas seleccionadas no existe");
    }
    await assignAndDispatchRouteSale({
      orgId: org.id,
      orgSlug,
      routeSheetId,
      saleId,
      saleNumber: sale.sale_number,
      sale,
      remittance: remittances[saleId],
      siteId: siteIds[saleId],
      supabase,
      sheet,
      assignedCount,
      totalCount: uniqueSaleIds.length,
    });
    assignedCount += 1;
  }
}

async function assignAndDispatchRouteSale(
  params: AssignSaleToRouteParams & {
    orgSlug: string;
    saleId: string;
    saleNumber: number | null;
    sheet: { status: string; carrier_id: string | null };
    assignedCount: number;
    totalCount: number;
  }
): Promise<void> {
  let assigned = false;
  try {
    await assignSaleToRoute(params);
    assigned = true;
    if (params.sheet.status === "IN_PROGRESS") {
      await dispatchSaleOrder({
        orgSlug: params.orgSlug,
        saleId: params.saleId,
        remittanceNumber: params.remittance?.trim() ?? "",
        carrierId: params.sheet.carrier_id,
        routeSheetId: params.routeSheetId,
      });
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Error desconocido";
    if (assigned) {
      throw new Error(
        `La venta #${params.saleNumber ?? params.saleId} quedó asignada, pero no se pudo completar el despacho: ${detail}. Refrescá la hoja y usá «Reintentar despacho» en esa venta; no vuelvas a agregarla.`
      );
    }
    if (params.assignedCount > 0) {
      throw new Error(
        `Se asignaron ${params.assignedCount} de ${params.totalCount} ventas. La venta #${params.saleNumber ?? params.saleId} falló: ${detail}. Refrescá la hoja y seleccioná solo las ventas que sigan disponibles.`
      );
    }
    throw error;
  }
}

type RouteSheetSaleRow = {
  id: string;
  customer_id: string | null;
  sale_number: number | null;
  status: string;
  user_id: string | null;
  remittance_number: string | null;
  route_sheet_id: string | null;
  document_type: string;
};

async function validateDeliverySitesForSales(params: {
  orgId: string;
  saleIds: string[];
  salesById: Map<string, RouteSheetSaleRow>;
  siteIds: Record<string, string>;
  supabase: Awaited<ReturnType<typeof createClient>>;
}): Promise<void> {
  const rpc = params.supabase.rpc.bind(params.supabase) as unknown as (
    name: string,
    args: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await rpc("commercial_site_catalog", {
    p_org: params.orgId,
    p_customer: null,
  });
  if (error) {
    throw new Error(`No se pudieron validar las sucursales: ${error.message}`);
  }
  const sites = new Map(
    customerSitesSchema.parse(data).map((site) => [site.id, site])
  );
  for (const saleId of params.saleIds) {
    const site = sites.get(params.siteIds[saleId]);
    if (
      !site?.active ||
      site.customerId !== params.salesById.get(saleId)?.customer_id ||
      !site.address.trim() ||
      !site.city.trim()
    ) {
      throw new Error(
        "Seleccioná para cada venta una sucursal activa del cliente con dirección y ciudad completas"
      );
    }
  }
}

function validateSalesForRouteSheet(params: {
  saleIds: string[];
  salesById: Map<string, RouteSheetSaleRow>;
  routeSheetId: string;
  remittances: Record<string, string>;
  siteIds: Record<string, string>;
  accessContext: Awaited<ReturnType<typeof getSalesAccessContext>>;
}): void {
  for (const saleId of params.saleIds) {
    const sale = params.salesById.get(saleId);

    if (!sale) {
      throw new Error("Una de las ventas seleccionadas no existe");
    }

    assertSaleEligibleForRouteSheet({
      sale,
      routeSheetId: params.routeSheetId,
      remittance: params.remittances[saleId],
      siteId: params.siteIds[saleId],
      accessContext: params.accessContext,
    });
  }
}

function assertSaleEligibleForRouteSheet(params: {
  sale: RouteSheetSaleRow;
  routeSheetId: string;
  remittance: string | undefined;
  siteId: string | undefined;
  accessContext: Awaited<ReturnType<typeof getSalesAccessContext>>;
}): void {
  const { sale, routeSheetId, remittance, siteId, accessContext } = params;

  if (sale.route_sheet_id) {
    throw new Error(
      sale.route_sheet_id === routeSheetId
        ? "Una venta ya está asignada a esta hoja de ruta; refrescá y seleccioná solo las disponibles"
        : "Una de las ventas ya pertenece a otra hoja de ruta"
    );
  }

  if (
    !isOwnSale(
      accessContext.userId,
      sale.user_id,
      accessContext.isOrganizationAdmin,
      accessContext.canManageAll
    )
  ) {
    throw new Error("Solo podés agregar tus propias ventas");
  }

  const status = sale.status as SalesOrderStatus;

  if (status !== "CONFIRMED") {
    throw new Error(
      "Solo las ventas confirmadas pueden agregarse a la hoja de ruta"
    );
  }

  if (sale.document_type !== "STANDARD") {
    throw new Error(
      "Los documentos de anticipo o saldo no pueden agregarse a una hoja de ruta"
    );
  }

  if (!remittance?.trim()) {
    throw new Error("Falta el número de remito para la venta seleccionada");
  }
  if (!siteId) {
    throw new Error("Elegí una sucursal para cada entrega");
  }
}

type AssignSaleToRouteParams = {
  orgId: string;
  routeSheetId: string;
  sale: RouteSheetSaleRow;
  remittance: string | undefined;
  siteId: string | undefined;
  supabase: Awaited<ReturnType<typeof createClient>>;
};

async function assignSaleToRoute({
  orgId,
  routeSheetId,
  sale,
  remittance,
  siteId,
  supabase,
}: AssignSaleToRouteParams): Promise<void> {
  if (!remittance?.trim()) {
    throw new Error("Falta el número de remito para la venta seleccionada");
  }
  if (!siteId) {
    throw new Error("Elegí una sucursal para cada entrega");
  }

  const rpc = supabase.rpc.bind(supabase) as unknown as (
    name: string,
    args: Record<string, unknown>
  ) => Promise<{
    error: { message: string } | null;
  }>;
  const { error: updateError } = await rpc("commercial_site_assign_delivery", {
    p_org: orgId,
    p_sheet: routeSheetId,
    p_sale: sale.id,
    p_site: siteId,
    p_remittance: remittance.trim(),
  });

  if (updateError) {
    throw new Error(
      `No se pudo agregar la venta a la hoja de ruta: ${updateError.message}`
    );
  }
}

export async function removeSaleFromRouteSheet(
  input: RemoveSaleFromRouteSheetInput
): Promise<void> {
  const { orgSlug, routeSheetId, saleId } = input;

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canManage) {
    throw new Error("No tienes permisos para gestionar hojas de ruta");
  }

  const sheet = await getRouteSheetForOrg(org.id, routeSheetId);

  if (sheet.status !== "PENDING") {
    throw new Error(
      "Solo se pueden quitar ventas de una hoja de ruta pendiente"
    );
  }

  const { data: sale, error: saleError } = await supabase
    .from("sales_orders")
    .select("id, user_id, route_sheet_id")
    .eq("id", saleId)
    .eq("organization_id", org.id)
    .eq("route_sheet_id", routeSheetId)
    .maybeSingle();

  if (saleError || !sale) {
    throw new Error("La venta no pertenece a esta hoja de ruta");
  }

  if (
    !isOwnSale(
      accessContext.userId,
      sale.user_id,
      accessContext.isOrganizationAdmin,
      accessContext.canManageAll
    )
  ) {
    throw new Error("Solo podés quitar tus propias ventas");
  }

  const { error } = await supabase
    .from("sales_orders")
    .update({
      route_sheet_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", saleId)
    .eq("organization_id", org.id);

  if (error) {
    throw new Error(
      `No se pudo quitar la venta de la hoja de ruta: ${error.message}`
    );
  }
}

export async function deleteRouteSheet(
  input: DeleteRouteSheetInput
): Promise<void> {
  const { orgSlug, routeSheetId } = input;

  const org = await getOrganizationBySlug(orgSlug);

  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }

  const supabase = await createClient();
  const accessContext = await getSalesAccessContext(orgSlug);

  if (!accessContext.canManage) {
    throw new Error("No tienes permisos para eliminar hojas de ruta");
  }

  const sheet = await getRouteSheetForOrg(org.id, routeSheetId);

  if (sheet.status !== "PENDING") {
    throw new Error("Solo se pueden eliminar hojas de ruta pendientes");
  }

  const { error: clearError } = await supabase
    .from("sales_orders")
    .update({
      route_sheet_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", org.id)
    .eq("route_sheet_id", routeSheetId);

  if (clearError) {
    throw new Error(
      `No se pudieron desvincular las ventas de la hoja de ruta: ${clearError.message}`
    );
  }

  const { error } = await supabase
    .from("route_sheets")
    .delete()
    .eq("id", routeSheetId)
    .eq("organization_id", org.id);

  if (error) {
    throw new Error(`No se pudo eliminar la hoja de ruta: ${error.message}`);
  }
}
