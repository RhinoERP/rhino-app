export type KardexMethod = "LOTE" | "PPP" | "PEPS";

export type KardexCostSource =
  | "CONSOLIDADO"
  | "FACTURA"
  | "COMPRA"
  | "LISTA"
  | "APERTURA"
  | "CALCULADO"
  | "COSTO_PREVIO"
  | "COSTO_ORIGINAL"
  | "COSTO_INFORMADO"
  | "TRANSFERENCIA"
  | "SIN_COSTO";

export type KardexOpening = {
  id: string;
  date: string;
  productId: string;
  productVariantId: string | null;
  lotId: string;
  warehouseId: string;
  quantity: number;
  unitQuantity: number | null;
  unitCost: number | null;
  costSource: KardexCostSource;
};

export type KardexMovement = {
  id: string;
  date: string;
  productId: string;
  productVariantId: string | null;
  lotId: string;
  warehouseId: string;
  /** Positive is inbound; negative is outbound. */
  delta: number;
  /** Physical units for KG/LT stock; independent from the valued quantity. */
  unitDelta: number | null;
  kind: string;
  document: string | null;
  /** Effective, per-stock-unit cost attached to this lot if known. */
  unitCost: number | null;
  costSource: KardexCostSource;
  /** Stable per-transfer-item key, shared by source and destination legs. */
  transferKey: string | null;
  requiresCostEvidence?: boolean;
  originMovementId?: string;
  originLotId?: string;
};

export type KardexRow = {
  id: string;
  date: string;
  productVariantId: string | null;
  lotId: string;
  warehouseId: string;
  kind: string;
  document: string | null;
  quantityIn: number;
  quantityOut: number;
  unitQuantityIn: number;
  unitQuantityOut: number;
  unitCost: number;
  valueIn: number;
  valueOut: number;
  balanceQuantity: number;
  balanceValue: number;
  balanceUnitQuantity: number;
  warehouseBalanceQuantity: number;
  warehouseBalanceValue: number;
  warehouseBalanceUnitQuantity: number;
  costSource: KardexCostSource;
  estimated: boolean;
};

export type KardexResult = {
  rows: KardexRow[];
  final: { quantity: number; value: number | null; unitCost: number | null };
  issues: Array<{
    type: "NEGATIVE_STOCK" | "MISSING_COST";
    movementId: string;
    lotId: string;
    date: string;
  }>;
};

type Layer = { quantity: number; unitCost: number; estimated: boolean };
type TransferCost = {
  unitCost: number;
  estimated: boolean;
  layers?: Layer[];
};
type Event =
  | { type: "OPENING"; opening: KardexOpening }
  | { type: "MOVEMENT"; movement: KardexMovement };
type EventDetails = {
  id: string;
  date: string;
  productVariantId: string | null;
  lotId: string;
  warehouseId: string;
  delta: number;
  unitDelta: number;
  kind: string;
  document: string | null;
  unitCost: number | null;
  costSource: KardexCostSource;
  transferKey: string | null;
  opening: boolean;
  requiresCostEvidence?: boolean;
  originMovementId?: string;
  originLotId?: string;
};
type Valuation = {
  unitCost: number;
  costSource: KardexCostSource;
  estimated: boolean;
  valueIn: number;
  valueOut: number;
};
type Balance = { quantity: number; value: number };

const EPSILON = 1e-9;

function roundQuantity(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function roundValue(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundUnitCost(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function poolKey(warehouseId: string, variantId: string | null): string {
  return `${warehouseId}:${variantId ?? ""}`;
}

function isEstimated(source: KardexCostSource): boolean {
  return source === "LISTA" || source === "SIN_COSTO";
}

function eventDetails(event: Event): EventDetails {
  if (event.type === "OPENING") {
    return {
      id: `opening:${event.opening.id}`,
      date: event.opening.date,
      productVariantId: event.opening.productVariantId,
      lotId: event.opening.lotId,
      warehouseId: event.opening.warehouseId,
      delta: event.opening.quantity,
      unitDelta: event.opening.unitQuantity ?? 0,
      kind: "SALDO_INICIAL",
      document: "Saldo inicial",
      unitCost: event.opening.unitCost,
      costSource: event.opening.costSource,
      transferKey: null,
      opening: true,
      requiresCostEvidence: true,
    };
  }
  return {
    ...event.movement,
    unitDelta: event.movement.unitDelta ?? 0,
    opening: false,
  };
}

function compareEvents(a: Event, b: Event): number {
  const aDetails = eventDetails(a);
  const bDetails = eventDetails(b);
  const dateOrder = aDetails.date.localeCompare(bDetails.date);
  if (dateOrder !== 0) {
    return dateOrder;
  }
  if (a.type !== b.type) {
    return a.type === "OPENING" ? -1 : 1;
  }
  if (
    aDetails.transferKey &&
    aDetails.transferKey === bDetails.transferKey &&
    aDetails.delta < 0 !== bDetails.delta < 0
  ) {
    return aDetails.delta < 0 ? -1 : 1;
  }
  return aDetails.id.localeCompare(bDetails.id);
}

class CostPool {
  private readonly method: Exclude<KardexMethod, "LOTE">;
  private quantity = 0;
  private value = 0;
  private lastCost: number | null = null;
  private lastEstimated = false;
  private hasEstimatedStock = false;
  private layers: Layer[] = [];

  constructor(method: Exclude<KardexMethod, "LOTE">) {
    this.method = method;
  }

  get balanceQuantity(): number {
    return this.quantity;
  }

  get balanceValue(): number {
    return this.value;
  }

  currentUnitCost(): number | null {
    return this.quantity > EPSILON ? this.value / this.quantity : this.lastCost;
  }

  hasEstimatedCost(): boolean {
    return this.hasEstimatedStock || this.lastEstimated;
  }

  add(quantity: number, unitCost: number, estimated: boolean): void {
    if (this.method === "PPP") {
      this.addAverage(quantity, unitCost);
    } else {
      this.addLayer(quantity, unitCost, estimated);
    }
    this.lastCost = unitCost;
    this.lastEstimated = estimated;
    if (quantity > EPSILON && estimated) {
      this.hasEstimatedStock = true;
    } else if (this.quantity <= EPSILON) {
      this.hasEstimatedStock = false;
    }
  }

  addTransfer(quantity: number, transfer: TransferCost): void {
    if (this.method === "PEPS" && transfer.layers?.length) {
      for (const layer of transfer.layers) {
        this.add(layer.quantity, layer.unitCost, layer.estimated);
      }
      return;
    }
    this.add(quantity, transfer.unitCost, transfer.estimated);
  }

  remove(quantity: number): TransferCost {
    return this.method === "PPP"
      ? this.removeAverage(quantity)
      : this.removeLayers(quantity);
  }

  private addAverage(quantity: number, unitCost: number): void {
    const nextQuantity = this.quantity + quantity;
    this.value =
      this.quantity <= EPSILON
        ? nextQuantity * unitCost
        : this.value + quantity * unitCost;
    this.quantity = nextQuantity;
    if (Math.abs(this.quantity) <= EPSILON) {
      this.quantity = 0;
      this.value = 0;
    }
  }

  private addLayer(
    quantity: number,
    unitCost: number,
    estimated: boolean
  ): void {
    let remaining = quantity;
    while (remaining > EPSILON && this.layers[0]?.quantity < 0) {
      const first = this.layers[0];
      const offset = Math.min(remaining, -first.quantity);
      first.quantity += offset;
      remaining -= offset;
      if (Math.abs(first.quantity) <= EPSILON) {
        this.layers.shift();
      }
    }
    if (remaining > EPSILON) {
      this.layers.push({ quantity: remaining, unitCost, estimated });
    }
    this.syncLayers();
  }

  private removeAverage(quantity: number): TransferCost {
    const unitCost = this.currentUnitCost() ?? 0;
    this.quantity -= quantity;
    this.value -= quantity * unitCost;
    if (Math.abs(this.quantity) <= EPSILON) {
      this.quantity = 0;
      this.value = 0;
      this.hasEstimatedStock = false;
    } else if (this.quantity < 0) {
      this.value = this.quantity * unitCost;
    }
    return {
      unitCost,
      estimated: this.hasEstimatedStock || this.lastEstimated,
    };
  }

  private removeLayers(quantity: number): TransferCost {
    let remaining = quantity;
    let value = 0;
    let estimated = false;
    const layers: Layer[] = [];
    while (remaining > EPSILON && this.layers[0]?.quantity > 0) {
      const first = this.layers[0];
      const taken = Math.min(remaining, first.quantity);
      value += taken * first.unitCost;
      estimated ||= first.estimated;
      layers.push({
        quantity: taken,
        unitCost: first.unitCost,
        estimated: first.estimated,
      });
      first.quantity -= taken;
      remaining -= taken;
      this.lastCost = first.unitCost;
      this.lastEstimated = first.estimated;
      if (first.quantity <= EPSILON) {
        this.layers.shift();
      }
    }
    if (remaining > EPSILON) {
      const unitCost = this.lastCost ?? 0;
      value += remaining * unitCost;
      estimated ||= this.lastEstimated || this.lastCost === null;
      layers.push({ quantity: remaining, unitCost, estimated });
      this.layers.push({ quantity: -remaining, unitCost, estimated });
    }
    this.syncLayers();
    return {
      unitCost: quantity > EPSILON ? value / quantity : 0,
      estimated,
      layers,
    };
  }

  private syncLayers(): void {
    this.quantity = this.layers.reduce((sum, layer) => sum + layer.quantity, 0);
    this.value = this.layers.reduce(
      (sum, layer) => sum + layer.quantity * layer.unitCost,
      0
    );
    if (Math.abs(this.quantity) <= EPSILON) {
      this.quantity = 0;
      this.value = 0;
      this.layers = [];
    }
  }
}

class KardexAccumulator {
  private readonly method: KardexMethod;
  private readonly fallbackCost: number | null;
  private readonly pools = new Map<string, CostPool>();
  private readonly lotQuantity = new Map<string, number>();
  private readonly lotUnitQuantity = new Map<string, number>();
  private readonly lotCosts = new Map<string, number>();
  private readonly lotEstimated = new Map<string, boolean>();
  private readonly lotSources = new Map<string, KardexCostSource>();
  private readonly lotWarehouses = new Map<string, string>();
  private readonly lotPools = new Map<string, string>();
  private readonly lotUnitWarehouses = new Map<string, string>();
  private readonly transfers = new Map<string, TransferCost>();
  private readonly unpriced = new Set<string>();
  private readonly outboundCosts = new Map<string, TransferCost>();
  private readonly rows: KardexRow[] = [];
  private readonly issues: KardexResult["issues"] = [];
  private missingCost = false;

  constructor(method: KardexMethod, fallbackCost: number | null) {
    this.method = method;
    this.fallbackCost = fallbackCost;
  }

  apply(event: Event): void {
    const details = eventDetails(event);
    if (Math.abs(details.delta) <= EPSILON && !details.unitDelta) {
      return;
    }
    this.lotUnitQuantity.set(
      details.lotId,
      (this.lotUnitQuantity.get(details.lotId) ?? 0) + details.unitDelta
    );
    this.lotUnitWarehouses.set(details.lotId, details.warehouseId);
    if (Math.abs(details.delta) <= EPSILON) {
      this.rows.push(
        this.toRow(details, {
          unitCost: 0,
          costSource: "SIN_COSTO",
          estimated: false,
          valueIn: 0,
          valueOut: 0,
        })
      );
      return;
    }
    const valuation = this.valueEvent(details);
    this.rows.push(this.toRow(details, valuation));
  }

  private valueEvent(details: EventDetails): Valuation {
    const key =
      this.method === "LOTE"
        ? details.lotId
        : poolKey(details.warehouseId, details.productVariantId);
    this.lotPools.set(
      details.lotId,
      poolKey(details.warehouseId, details.productVariantId)
    );
    const entry = this.resolveNonPurchaseCost(details, key);
    const valuation =
      this.method === "LOTE"
        ? this.applyLotEvent(entry)
        : this.applyPoolEvent(entry);
    if (valuation.costSource === "SIN_COSTO") {
      this.unpriced.add(key);
    }
    if (details.delta > 0) {
      return valuation;
    }
    const removed = details.transferKey
      ? this.transfers.get(details.transferKey)
      : undefined;
    if (!this.unpriced.has(key) && valuation.costSource !== "SIN_COSTO") {
      this.outboundCosts.set(
        details.id,
        removed ?? {
          unitCost: valuation.unitCost,
          estimated: valuation.estimated,
        }
      );
      return valuation;
    }
    if (details.transferKey) {
      this.transfers.delete(details.transferKey);
    }
    return { ...valuation, costSource: "SIN_COSTO", estimated: true };
  }

  private resolveNonPurchaseCost(
    details: EventDetails,
    key: string
  ): EventDetails {
    const isReturn = details.kind === "DEVOLUCIÓN";
    const isAdjustment = details.kind === "AJUSTE";
    if (details.delta <= 0) {
      return details;
    }
    if (isReturn || isAdjustment) {
      return this.inheritCost(details, isReturn);
    }
    if (this.unpriced.has(key)) {
      return { ...details, requiresCostEvidence: true };
    }
    return details;
  }

  private inheritCost(details: EventDetails, isReturn: boolean): EventDetails {
    if (details.costSource === "COSTO_INFORMADO") {
      return details;
    }
    const original =
      details.originMovementId &&
      this.outboundCosts.get(details.originMovementId);
    if (original) {
      return {
        ...details,
        unitCost: original.unitCost,
        costSource: "COSTO_ORIGINAL",
      };
    }
    const prior = this.priorCost(details.originLotId ?? details.lotId);
    if (prior !== null) {
      return { ...details, unitCost: prior, costSource: "COSTO_PREVIO" };
    }
    return {
      ...details,
      unitCost: isReturn ? null : details.unitCost,
      requiresCostEvidence: true,
    };
  }

  private priorCost(lotId: string): number | null {
    if (this.method === "LOTE") {
      return this.unpriced.has(lotId)
        ? null
        : (this.lotCosts.get(lotId) ?? null);
    }
    const key = this.lotPools.get(lotId);
    return key && !this.unpriced.has(key)
      ? (this.pools.get(key)?.currentUnitCost() ?? null)
      : null;
  }

  result(): KardexResult {
    const total = this.totalBalance();
    return {
      rows: this.rows,
      final: {
        quantity: roundQuantity(total.quantity),
        value: this.missingCost ? null : roundValue(total.value),
        unitCost:
          !this.missingCost && total.quantity > EPSILON
            ? roundUnitCost(total.value / total.quantity)
            : null,
      },
      issues: this.issues,
    };
  }

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: the lot movement must preserve cost, missing-value and transfer invariants together.
  private applyLotEvent(details: EventDetails): Valuation {
    const transfer =
      details.transferKey && details.delta > 0
        ? this.transfers.get(details.transferKey)
        : undefined;
    const priorCost = this.lotCosts.get(details.lotId);
    const priorSource = this.lotSources.get(details.lotId);
    const canFallback =
      details.delta <= EPSILON || !details.requiresCostEvidence;
    let unitCost =
      transfer?.unitCost ??
      details.unitCost ??
      (canFallback ? (priorCost ?? this.fallbackCost) : null);
    let costSource = this.lotCostSource(
      details,
      unitCost,
      priorSource,
      transfer
    );
    const estimated =
      transfer?.estimated ??
      (isEstimated(costSource) ||
        (details.unitCost === null &&
          this.lotEstimated.get(details.lotId) === true));
    if (unitCost === null) {
      unitCost = 0;
      costSource = "SIN_COSTO";
      this.addIssue("MISSING_COST", details);
    }

    const nextLotQuantity =
      (this.lotQuantity.get(details.lotId) ?? 0) + details.delta;
    const priorQuantity = this.lotQuantity.get(details.lotId) ?? 0;
    const runningCost =
      details.delta > 0 && priorQuantity > EPSILON && nextLotQuantity > EPSILON
        ? (priorQuantity * (priorCost ?? 0) + details.delta * unitCost) /
          nextLotQuantity
        : unitCost;
    this.lotQuantity.set(details.lotId, nextLotQuantity);
    this.lotCosts.set(details.lotId, runningCost);
    this.lotEstimated.set(details.lotId, estimated);
    this.lotSources.set(details.lotId, costSource);
    this.lotWarehouses.set(details.lotId, details.warehouseId);
    if (nextLotQuantity < -EPSILON) {
      this.addIssue("NEGATIVE_STOCK", details);
    }
    const value = Math.abs(details.delta) * unitCost;
    if (details.transferKey && details.delta < 0) {
      this.transfers.set(details.transferKey, { unitCost, estimated });
    }
    return {
      unitCost,
      costSource,
      estimated,
      valueIn: details.delta > 0 ? value : 0,
      valueOut: details.delta < 0 ? value : 0,
    };
  }

  private lotCostSource(
    details: EventDetails,
    unitCost: number | null,
    priorSource: KardexCostSource | undefined,
    transfer: TransferCost | undefined
  ): KardexCostSource {
    if (transfer && details.delta > 0) {
      return "TRANSFERENCIA";
    }
    if (details.unitCost !== null) {
      return details.costSource;
    }
    if (priorSource) {
      return priorSource;
    }
    return unitCost === null ? "SIN_COSTO" : "LISTA";
  }

  private applyPoolEvent(details: EventDetails): Valuation {
    const pool = this.getPool(details.warehouseId, details.productVariantId);
    if (details.delta > 0) {
      return this.addToPool(pool, details);
    }
    return this.removeFromPool(pool, details);
  }

  private addToPool(pool: CostPool, details: EventDetails): Valuation {
    const transfer = details.transferKey
      ? this.transfers.get(details.transferKey)
      : undefined;
    const existingCost = details.requiresCostEvidence
      ? null
      : pool.currentUnitCost();
    const unitCost =
      transfer?.unitCost ??
      details.unitCost ??
      existingCost ??
      (details.requiresCostEvidence ? null : this.fallbackCost);
    const costSource = transfer
      ? "TRANSFERENCIA"
      : this.entryCostSource(details, unitCost, existingCost);
    const estimated =
      transfer?.estimated ??
      (isEstimated(costSource) ||
        (costSource === "CALCULADO" && pool.hasEstimatedCost()));
    const resolvedCost = unitCost ?? 0;
    if (unitCost === null) {
      this.addIssue("MISSING_COST", details);
    }
    if (transfer) {
      pool.addTransfer(details.delta, transfer);
    } else {
      pool.add(details.delta, resolvedCost, estimated);
    }
    return {
      unitCost: resolvedCost,
      costSource,
      estimated,
      valueIn: details.delta * resolvedCost,
      valueOut: 0,
    };
  }

  private entryCostSource(
    details: EventDetails,
    unitCost: number | null,
    existingCost: number | null
  ): KardexCostSource {
    if (details.unitCost !== null) {
      return details.costSource;
    }
    if (existingCost !== null) {
      return "CALCULADO";
    }
    return unitCost === null ? "SIN_COSTO" : "LISTA";
  }

  private removeFromPool(pool: CostPool, details: EventDetails): Valuation {
    const hadCost = pool.currentUnitCost() !== null;
    const removed = pool.remove(-details.delta);
    let costSource: KardexCostSource = details.transferKey
      ? "TRANSFERENCIA"
      : "CALCULADO";
    if (!hadCost) {
      this.addIssue("MISSING_COST", details);
      costSource = "SIN_COSTO";
    }
    if (details.transferKey) {
      this.transfers.set(details.transferKey, removed);
    }
    if (pool.balanceQuantity < -EPSILON) {
      this.addIssue("NEGATIVE_STOCK", details);
    }
    return {
      unitCost: removed.unitCost,
      costSource,
      estimated: removed.estimated,
      valueIn: 0,
      valueOut: -details.delta * removed.unitCost,
    };
  }

  private getPool(warehouseId: string, variantId: string | null): CostPool {
    const key = poolKey(warehouseId, variantId);
    let pool = this.pools.get(key);
    if (!pool) {
      pool = new CostPool(this.method as Exclude<KardexMethod, "LOTE">);
      this.pools.set(key, pool);
    }
    return pool;
  }

  private totalBalance(): Balance {
    if (this.method === "LOTE") {
      return [...this.lotQuantity].reduce(
        (total, [lotId, quantity]) => ({
          quantity: total.quantity + quantity,
          value: total.value + quantity * (this.lotCosts.get(lotId) ?? 0),
        }),
        { quantity: 0, value: 0 }
      );
    }
    return [...this.pools.values()].reduce(
      (balance, pool) => ({
        quantity: balance.quantity + pool.balanceQuantity,
        value: balance.value + pool.balanceValue,
      }),
      { quantity: 0, value: 0 }
    );
  }

  private warehouseBalance(warehouseId: string): Balance {
    if (this.method !== "LOTE") {
      return [...this.pools.entries()].reduce(
        (balance, [key, pool]) =>
          key.startsWith(`${warehouseId}:`)
            ? {
                quantity: balance.quantity + pool.balanceQuantity,
                value: balance.value + pool.balanceValue,
              }
            : balance,
        { quantity: 0, value: 0 }
      );
    }
    return [...this.lotQuantity].reduce(
      (balance, [lotId, quantity]) => {
        if (this.lotWarehouses.get(lotId) !== warehouseId) {
          return balance;
        }
        return {
          quantity: balance.quantity + quantity,
          value: balance.value + quantity * (this.lotCosts.get(lotId) ?? 0),
        };
      },
      { quantity: 0, value: 0 }
    );
  }

  private toRow(details: EventDetails, valuation: Valuation): KardexRow {
    const total = this.totalBalance();
    const warehouse = this.warehouseBalance(details.warehouseId);
    return {
      id: details.id,
      date: details.date,
      productVariantId: details.productVariantId,
      lotId: details.lotId,
      warehouseId: details.warehouseId,
      kind: details.kind,
      document: details.document,
      quantityIn: details.delta > 0 ? details.delta : 0,
      quantityOut: details.delta < 0 ? -details.delta : 0,
      unitQuantityIn: details.unitDelta > 0 ? details.unitDelta : 0,
      unitQuantityOut: details.unitDelta < 0 ? -details.unitDelta : 0,
      unitCost: roundUnitCost(valuation.unitCost),
      valueIn: roundValue(valuation.valueIn),
      valueOut: roundValue(valuation.valueOut),
      balanceQuantity: roundQuantity(total.quantity),
      balanceValue: roundValue(total.value),
      balanceUnitQuantity: roundQuantity(this.totalUnitQuantity()),
      warehouseBalanceQuantity: roundQuantity(warehouse.quantity),
      warehouseBalanceValue: roundValue(warehouse.value),
      warehouseBalanceUnitQuantity: roundQuantity(
        this.warehouseUnitQuantity(details.warehouseId)
      ),
      costSource: valuation.costSource,
      estimated: valuation.estimated,
    };
  }

  private totalUnitQuantity(): number {
    return [...this.lotUnitQuantity.values()].reduce(
      (sum, units) => sum + units,
      0
    );
  }

  private warehouseUnitQuantity(warehouseId: string): number {
    let total = 0;
    for (const [lotId, units] of this.lotUnitQuantity) {
      if (this.lotUnitWarehouses.get(lotId) === warehouseId) {
        total += units;
      }
    }
    return total;
  }

  private addIssue(
    type: "NEGATIVE_STOCK" | "MISSING_COST",
    details: EventDetails
  ): void {
    if (type === "MISSING_COST") {
      this.missingCost = true;
    }
    this.issues.push({
      type,
      movementId: details.id,
      lotId: details.lotId,
      date: details.date,
    });
  }
}

/** Build a chronological ledger from already-scoped stock movements and lot costs. */
export function buildKardex(params: {
  method: KardexMethod;
  openings: KardexOpening[];
  movements: KardexMovement[];
  fallbackCost?: number | null;
}): KardexResult {
  const productIds = new Set([
    ...params.openings.map((opening) => opening.productId),
    ...params.movements.map((movement) => movement.productId),
  ]);
  if (productIds.size > 1) {
    throw new Error("El Kardex debe calcularse para un único producto");
  }
  for (const entry of [...params.openings, ...params.movements]) {
    const quantity = "delta" in entry ? entry.delta : entry.quantity;
    if (
      !Number.isFinite(quantity) ||
      (entry.unitCost !== null &&
        (!Number.isFinite(entry.unitCost) || entry.unitCost < 0))
    ) {
      throw new Error("El movimiento contiene una cantidad o costo inválido");
    }
  }
  const events: Event[] = [
    ...params.openings.map((opening) => ({
      type: "OPENING" as const,
      opening,
    })),
    ...params.movements.map((movement) => ({
      type: "MOVEMENT" as const,
      movement,
    })),
  ];
  events.sort(compareEvents);
  const ledger = new KardexAccumulator(
    params.method,
    params.fallbackCost ?? null
  );
  for (const event of events) {
    ledger.apply(event);
  }
  return ledger.result();
}
