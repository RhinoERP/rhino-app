import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  deliverText,
  sellerTargetFor,
} from "@/modules/commercial-ai/reports/report-delivery.service";
import { createStockMovementForOrg } from "@/modules/inventory/service/inventory.service";
import type { ShrinkageRow } from "./costs";
import { type CostsAccess, CostsError } from "./costs.service";
import {
  approvalMessage,
  approvalReason,
  DEFAULT_MOTIVES,
  DEFAULT_SHRINKAGE_SETTINGS,
  isExpired,
  motiveByName,
  type ShrinkageKind,
  type ShrinkageMotive,
  type ShrinkageSettings,
} from "./shrinkage";

/*
 * Merma: motivos por empresa, registro con aprobación y aviso al
 * administrador. Siempre filtrando por organización.
 */

type Row = Record<string, unknown>;
const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const t = (v: unknown) => (v == null || v === "" ? null : String(v));

const TRAILING_SLASH = /\/$/;

export function todayAR(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

function toMotive(r: Row): ShrinkageMotive {
  return {
    id: String(r.id),
    code: t(r.code),
    name: String(r.name),
    kind: r.kind === "normal" ? "normal" : "anormal",
    restricted: Boolean(r.restricted),
    approvalThreshold:
      r.approval_threshold == null ? null : n(r.approval_threshold),
    sort: n(r.sort),
    isActive: r.is_active !== false,
  };
}

/** Motivos de la empresa; la primera vez carga los de fábrica. */
export async function loadMotives(
  db: SupabaseClient,
  organizationId: string
): Promise<ShrinkageMotive[]> {
  const read = () =>
    db
      .from("shrinkage_motives")
      .select("*")
      .eq("organization_id", organizationId)
      .order("sort")
      .order("name");
  const { data, error } = await read();
  if (error) {
    throw new CostsError(`No se pudieron leer los motivos: ${error.message}`);
  }
  if (data?.length) {
    return (data as Row[]).map(toMotive);
  }
  await db.from("shrinkage_motives").insert(
    DEFAULT_MOTIVES.map((m) => ({
      organization_id: organizationId,
      code: m.code,
      name: m.name,
      kind: m.kind,
      restricted: m.restricted,
      approval_threshold: m.approvalThreshold,
      sort: m.sort,
    }))
  );
  const again = await read();
  return ((again.data ?? []) as Row[]).map(toMotive);
}

export async function loadShrinkageSettings(
  db: SupabaseClient,
  organizationId: string
): Promise<ShrinkageSettings> {
  const { data } = await db
    .from("shrinkage_settings")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!data) {
    return DEFAULT_SHRINKAGE_SETTINGS;
  }
  return {
    approvalThreshold: n(data.approval_threshold),
    targetPct: n(data.target_pct),
    notifyWhatsapp: data.notify_whatsapp !== false,
  };
}

// ─── Lotes ─────────────────────────────────────────────────────────────────

export type ShrinkageProduct = {
  id: string;
  name: string;
  unit: string;
  /** KG/LT con piezas: pide también las piezas. */
  tracksUnits: boolean;
  cost: number;
};

export type ShrinkageLot = {
  id: string;
  lotNumber: string;
  warehouseId: string;
  warehouse: string;
  expiration: string | null;
  qty: number;
  units: number | null;
  expired: boolean;
};

async function warehouseNameMap(
  db: SupabaseClient,
  organizationId: string
): Promise<Map<string, string>> {
  const { data } = await db
    .from("warehouses")
    .select("id, name")
    .eq("organization_id", organizationId);
  return new Map(
    ((data ?? []) as Row[]).map((w) => [String(w.id), String(w.name)])
  );
}

async function productInfo(
  db: SupabaseClient,
  organizationId: string,
  productId: string
): Promise<ShrinkageProduct> {
  const [{ data: p }, { data: price }] = await Promise.all([
    db
      .from("products")
      .select("id, name, unit_of_measure, tracks_stock_units")
      .eq("organization_id", organizationId)
      .eq("id", productId)
      .maybeSingle(),
    db
      .from("products_with_price")
      .select("cost_price")
      .eq("organization_id", organizationId)
      .eq("id", productId)
      .maybeSingle(),
  ]);
  if (!p) {
    throw new CostsError("No encontré el producto.");
  }
  const unit = String(p.unit_of_measure ?? "UN");
  const weight = unit === "KG" || unit === "LT";
  return {
    id: String(p.id),
    name: String(p.name),
    unit,
    tracksUnits: weight && Boolean(p.tracks_stock_units),
    cost: n(price?.cost_price),
  };
}

export async function productLots(
  db: SupabaseClient,
  organizationId: string,
  productId: string
): Promise<{ product: ShrinkageProduct; lots: ShrinkageLot[] }> {
  const today = todayAR();
  const [product, names, { data, error }] = await Promise.all([
    productInfo(db, organizationId, productId),
    warehouseNameMap(db, organizationId),
    db
      .from("product_lots")
      .select(
        "id, lot_number, warehouse_id, expiration_date, quantity_available, unit_quantity_available"
      )
      .eq("organization_id", organizationId)
      .eq("product_id", productId)
      .gt("quantity_available", 0)
      .order("expiration_date", { ascending: true, nullsFirst: false }),
  ]);
  if (error) {
    throw new CostsError(error.message);
  }
  const lots = ((data ?? []) as Row[]).map((l) => ({
    id: String(l.id),
    lotNumber: String(l.lot_number),
    warehouseId: String(l.warehouse_id),
    warehouse: names.get(String(l.warehouse_id)) ?? "Depósito",
    expiration: t(l.expiration_date),
    qty: n(l.quantity_available),
    units:
      l.unit_quantity_available == null ? null : n(l.unit_quantity_available),
    expired: isExpired(t(l.expiration_date), today),
  }));
  return { product, lots };
}

export type ExpiredLot = ShrinkageLot & {
  productId: string;
  product: string;
  unit: string;
  cost: number;
  value: number;
};

/** Lotes vencidos con stock (para darlos de baja de una). */
export async function expiredLots(
  db: SupabaseClient,
  organizationId: string
): Promise<ExpiredLot[]> {
  const today = todayAR();
  const [names, { data, error }] = await Promise.all([
    warehouseNameMap(db, organizationId),
    db
      .from("product_lots")
      .select(
        "id, lot_number, warehouse_id, expiration_date, quantity_available, unit_quantity_available, product_id, products!inner(name, unit_of_measure)"
      )
      .eq("organization_id", organizationId)
      .gt("quantity_available", 0)
      .lt("expiration_date", today)
      .order("expiration_date")
      .limit(500),
  ]);
  if (error) {
    throw new CostsError(error.message);
  }
  const rows = (data ?? []) as Row[];
  const ids = [...new Set(rows.map((r) => String(r.product_id)))];
  const costs = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data: prices } = await db
      .from("products_with_price")
      .select("id, cost_price")
      .eq("organization_id", organizationId)
      .in("id", ids.slice(i, i + 150));
    for (const p of (prices ?? []) as Row[]) {
      costs.set(String(p.id), n(p.cost_price));
    }
  }
  return rows.map((l) => {
    const product = l.products as Row;
    const cost = costs.get(String(l.product_id)) ?? 0;
    const qty = n(l.quantity_available);
    return {
      id: String(l.id),
      lotNumber: String(l.lot_number),
      warehouseId: String(l.warehouse_id),
      warehouse: names.get(String(l.warehouse_id)) ?? "Depósito",
      expiration: t(l.expiration_date),
      qty,
      units:
        l.unit_quantity_available == null ? null : n(l.unit_quantity_available),
      expired: true,
      productId: String(l.product_id),
      product: String(product?.name ?? "Producto"),
      unit: String(product?.unit_of_measure ?? "UN"),
      cost,
      value: Math.round(qty * cost * 100) / 100,
    };
  });
}

// ─── Registrar ─────────────────────────────────────────────────────────────

export type RegisterInput = {
  productId: string;
  lotId: string;
  quantity: number;
  unitQuantity: number | null;
  motiveId: string;
  note: string | null;
  origin: "manual" | "vencidos" | "ficha";
};

export type RegisterResult = {
  id: string;
  status: "pendiente" | "aprobada";
  value: number;
  reason: string | null;
};

function movementReason(motive: string, note: string | null): string {
  return `Merma · ${motive}${note ? `: ${note}` : ""}`.slice(0, 250);
}

async function applyMovement(
  access: CostsAccess,
  record: {
    productId: string;
    lotId: string;
    quantity: number;
    unitQuantity: number | null;
    motive: string;
    note: string | null;
  }
): Promise<string | null> {
  const movement = await createStockMovementForOrg({
    orgSlug: access.orgSlug,
    productId: record.productId,
    lotId: record.lotId,
    type: "OUTBOUND",
    quantity: record.quantity,
    unitQuantity: record.unitQuantity,
    reason: movementReason(record.motive, record.note),
    createdBy: access.userId || null,
    source: "MANUAL",
  });
  return movement?.id ? String(movement.id) : null;
}

type LotRow = { warehouse_id: unknown; quantity_available: unknown };

function checkRegister(
  input: RegisterInput,
  motive: ShrinkageMotive | undefined,
  lot: LotRow | null,
  product: ShrinkageProduct
): { motive: ShrinkageMotive; lot: LotRow } {
  if (!motive) {
    throw new CostsError("Elegí un motivo de la lista.");
  }
  if (!lot) {
    throw new CostsError("No encontré el lote.");
  }
  if (input.quantity > n(lot.quantity_available) + 1e-9) {
    throw new CostsError(
      `El lote tiene ${n(lot.quantity_available)}: no se puede dar de baja más.`
    );
  }
  if (product.tracksUnits && !(input.unitQuantity && input.unitQuantity > 0)) {
    throw new CostsError("Indicá cuántas piezas salen.");
  }
  return { motive, lot };
}

const unitText = (unit: string) => (unit === "UN" ? "u." : unit.toLowerCase());

export async function registerShrinkage(
  db: SupabaseClient,
  access: CostsAccess,
  input: RegisterInput
): Promise<RegisterResult> {
  const org = access.organizationId;
  const [motives, settings, product, { data: lotRow }] = await Promise.all([
    loadMotives(db, org),
    loadShrinkageSettings(db, org),
    productInfo(db, org, input.productId),
    db
      .from("product_lots")
      .select("id, warehouse_id, quantity_available")
      .eq("organization_id", org)
      .eq("product_id", input.productId)
      .eq("id", input.lotId)
      .maybeSingle(),
  ]);
  const { motive, lot } = checkRegister(
    input,
    motives.find((m) => m.id === input.motiveId && m.isActive),
    lotRow as LotRow | null,
    product
  );
  const value = Math.round(input.quantity * product.cost * 100) / 100;
  const reason = approvalReason({
    value,
    motive,
    settings,
    canApprove: access.canApprove,
  });
  const approved = !reason;
  const unitQuantity = product.tracksUnits ? input.unitQuantity : null;
  const movementId = approved
    ? await applyMovement(access, {
        ...input,
        unitQuantity,
        motive: motive.name,
      })
    : null;
  const decidedNow = approved
    ? {
        decided_by: access.userId || null,
        decided_at: new Date().toISOString(),
      }
    : {};

  const { data: record, error } = await db
    .from("shrinkage_records")
    .insert({
      organization_id: org,
      product_id: input.productId,
      lot_id: input.lotId,
      warehouse_id: lot.warehouse_id,
      motive_id: motive.id,
      motive_name: motive.name,
      kind: motive.kind,
      quantity: input.quantity,
      unit_quantity: unitQuantity,
      unit_cost: product.cost,
      value,
      note: input.note,
      origin: input.origin,
      status: approved ? "aprobada" : "pendiente",
      stock_movement_id: movementId,
      created_by: access.userId || null,
      ...decidedNow,
    })
    .select("id")
    .single();
  if (error || !record) {
    throw new CostsError(
      `La merma no quedó registrada: ${error?.message ?? "sin respuesta"}`
    );
  }
  if (!approved) {
    await notifyApprovers(db, access, {
      product: product.name,
      qty: `${input.quantity} ${unitText(product.unit)}`,
      motive: motive.name,
      value,
      note: input.note,
    }).catch((e) => console.error("Merma: no se pudo avisar", e));
  }
  return {
    id: String(record.id),
    status: approved ? "aprobada" : "pendiente",
    value,
    reason,
  };
}

// ─── Aprobar / rechazar ────────────────────────────────────────────────────

export type PendingShrinkage = {
  id: string;
  date: string;
  product: string;
  productId: string;
  lot: string;
  warehouse: string;
  motive: string;
  kind: ShrinkageKind;
  qty: number;
  units: number | null;
  unit: string;
  value: number;
  note: string | null;
  user: string;
  mine: boolean;
};

const userNameCache = new Map<string, string>();

export async function userNames(
  db: SupabaseClient,
  ids: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const id of [...new Set(ids.filter(Boolean))]) {
    const cached = userNameCache.get(id);
    if (cached) {
      out.set(id, cached);
      continue;
    }
    try {
      const { data } = await db.auth.admin.getUserById(id);
      const name =
        (data.user?.user_metadata?.full_name as string | undefined) ??
        data.user?.email ??
        "Usuario";
      userNameCache.set(id, name);
      out.set(id, name);
    } catch {
      out.set(id, "Usuario");
    }
  }
  return out;
}

export async function pendingShrinkage(
  db: SupabaseClient,
  access: CostsAccess
): Promise<PendingShrinkage[]> {
  const org = access.organizationId;
  const [names, { data, error }] = await Promise.all([
    warehouseNameMap(db, org),
    db
      .from("shrinkage_records")
      .select(
        "id, created_at, product_id, warehouse_id, motive_name, kind, quantity, unit_quantity, value, note, created_by, products!inner(name, unit_of_measure), product_lots!inner(lot_number)"
      )
      .eq("organization_id", org)
      .eq("status", "pendiente")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (error) {
    throw new CostsError(error.message);
  }
  const rows = (data ?? []) as Row[];
  const users = await userNames(
    db,
    rows.map((r) => String(r.created_by ?? ""))
  );
  return rows.map((r) => {
    const p = r.products as Row;
    return {
      id: String(r.id),
      date: String(r.created_at),
      product: String(p?.name ?? "Producto"),
      productId: String(r.product_id),
      lot: String((r.product_lots as Row)?.lot_number ?? ""),
      warehouse: names.get(String(r.warehouse_id)) ?? "Depósito",
      motive: String(r.motive_name),
      kind: r.kind === "normal" ? "normal" : "anormal",
      qty: n(r.quantity),
      units: r.unit_quantity == null ? null : n(r.unit_quantity),
      unit: String(p?.unit_of_measure ?? "UN"),
      value: n(r.value),
      note: t(r.note),
      user: users.get(String(r.created_by ?? "")) ?? "Usuario",
      mine: String(r.created_by ?? "") === access.userId,
    };
  });
}

export async function decideShrinkage(
  db: SupabaseClient,
  access: CostsAccess,
  input: { id: string; approve: boolean; note: string | null }
): Promise<void> {
  const org = access.organizationId;
  const { data: r } = await db
    .from("shrinkage_records")
    .select("*")
    .eq("organization_id", org)
    .eq("id", input.id)
    .maybeSingle();
  if (!r) {
    throw new CostsError("No encontré la merma.");
  }
  if (r.status !== "pendiente") {
    throw new CostsError("Esta merma ya se resolvió.");
  }
  // Se marca primero para que dos clics no la apliquen dos veces.
  const { data: claimed } = await db
    .from("shrinkage_records")
    .update({
      status: input.approve ? "aprobada" : "rechazada",
      decided_by: access.userId || null,
      decided_at: new Date().toISOString(),
      decision_note: input.note,
    })
    .eq("organization_id", org)
    .eq("id", input.id)
    .eq("status", "pendiente")
    .select("id");
  if (!claimed?.length) {
    throw new CostsError("Esta merma ya se resolvió.");
  }
  if (!input.approve) {
    return;
  }
  try {
    const movementId = await applyMovement(access, {
      productId: String(r.product_id),
      lotId: String(r.lot_id),
      quantity: n(r.quantity),
      unitQuantity: r.unit_quantity == null ? null : n(r.unit_quantity),
      motive: String(r.motive_name),
      note: t(r.note),
    });
    await db
      .from("shrinkage_records")
      .update({ stock_movement_id: movementId })
      .eq("id", input.id);
  } catch (error) {
    await db
      .from("shrinkage_records")
      .update({ status: "pendiente", decided_by: null, decided_at: null })
      .eq("id", input.id);
    throw error;
  }
}

// ─── Aviso al administrador ────────────────────────────────────────────────

function costsLink(orgSlug: string): string | null {
  const branchUrl =
    process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL
      ? `https://${process.env.VERCEL_BRANCH_URL}`
      : null;
  const base =
    branchUrl ??
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
  return base
    ? `${base.replace(TRAILING_SLASH, "")}/org/${orgSlug}/costos?pestana=merma`
    : null;
}

/** Usuarios que pueden aprobar: dueños y roles con organization.admin. */
async function approverIds(
  db: SupabaseClient,
  organizationId: string
): Promise<string[]> {
  const { data: members } = await db
    .from("organization_members")
    .select("user_id, role_id, is_owner, is_active, disabled_at")
    .eq("organization_id", organizationId);
  const active = ((members ?? []) as Row[]).filter(
    (m) => m.is_active !== false && !m.disabled_at
  );
  const roleIds = [...new Set(active.map((m) => String(m.role_id ?? "")))];
  const { data: perms } = roleIds.length
    ? await db
        .from("role_permissions")
        .select("role_id, permissions!inner(key)")
        .in("role_id", roleIds)
        .eq("permissions.key", "organization.admin")
    : { data: [] };
  const adminRoles = new Set(
    ((perms ?? []) as Row[]).map((p) => String(p.role_id))
  );
  return active
    .filter((m) => m.is_owner || adminRoles.has(String(m.role_id)))
    .map((m) => String(m.user_id));
}

async function notifyApprovers(
  db: SupabaseClient,
  access: CostsAccess,
  info: {
    product: string;
    qty: string;
    motive: string;
    value: number;
    note: string | null;
  }
): Promise<void> {
  const org = access.organizationId;
  const [settings, ids, me] = await Promise.all([
    loadShrinkageSettings(db, org),
    approverIds(db, org),
    userNames(db, [access.userId]),
  ]);
  const money = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(info.value);
  const userName = me.get(access.userId) ?? "Alguien";
  const targets = ids.filter((id) => id !== access.userId);
  if (targets.length) {
    await db.from("notifications").insert(
      targets.map((userId) => ({
        organization_id: org,
        user_id: userId,
        type: "shrinkage_pending",
        title: "Merma para aprobar",
        body: `${userName}: ${info.qty} de ${info.product} (${info.motive}, ${money}).`,
        data: { product: info.product, value: info.value },
        link: `/org/${access.orgSlug}/costos?pestana=merma`,
      }))
    );
  }
  if (!settings.notifyWhatsapp) {
    return;
  }
  const text = approvalMessage({
    userName,
    product: info.product,
    qty: info.qty,
    motive: info.motive,
    value: money,
    note: info.note,
    link: costsLink(access.orgSlug),
  });
  for (const userId of targets) {
    const target = await sellerTargetFor(db, org, userId);
    if (!target) {
      continue;
    }
    const names = await userNames(db, [userId]);
    await deliverText(db, target, {
      userName: names.get(userId) ?? "",
      title: "Merma para aprobar",
      text,
    }).catch((e) => console.error("Merma: WhatsApp no salió", e));
  }
}

// ─── Reporte: motivo, tipo y usuario de cada ajuste ────────────────────────

export async function enrichShrinkageRows(
  db: SupabaseClient,
  organizationId: string,
  rows: ShrinkageRow[]
): Promise<ShrinkageRow[]> {
  if (!rows.length) {
    return rows;
  }
  const ids = rows.map((r) => r.id);
  const records = new Map<string, Row>();
  const creators = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 150) {
    const group = ids.slice(i, i + 150);
    const [{ data: recs }, { data: movs }] = await Promise.all([
      db
        .from("shrinkage_records")
        .select("stock_movement_id, motive_name, kind, note, created_by")
        .eq("organization_id", organizationId)
        .in("stock_movement_id", group),
      db
        .from("stock_movements")
        .select("id, created_by")
        .eq("organization_id", organizationId)
        .in("id", group),
    ]);
    for (const r of (recs ?? []) as Row[]) {
      records.set(String(r.stock_movement_id), r);
    }
    for (const m of (movs ?? []) as Row[]) {
      if (m.created_by) {
        creators.set(String(m.id), String(m.created_by));
      }
    }
  }
  const motives = await loadMotives(db, organizationId);
  const users = await userNames(db, [
    ...creators.values(),
    ...[...records.values()].map((r) => String(r.created_by ?? "")),
  ]);
  return rows.map((row) => {
    const rec = records.get(row.id);
    const creator = String(rec?.created_by ?? creators.get(row.id) ?? "");
    const user = users.get(creator) ?? null;
    if (rec) {
      return {
        ...row,
        motive: String(rec.motive_name),
        detail: t(rec.note),
        kind: rec.kind === "normal" ? "normal" : "anormal",
        user,
      };
    }
    const known = motiveByName(motives, row.motive);
    return { ...row, kind: known?.kind ?? null, user };
  });
}
