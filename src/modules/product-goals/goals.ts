export type GoalDestination = "sale" | "purchase";
export type GoalUnit = "UN" | "CAJA" | "KG" | "LT" | "MT";
export type GoalSource = "product" | "supplier" | "category";
export type GoalAlertSelection =
  | { source: "product"; productId: string }
  | { source: "supplier"; supplierId: string; categoryId?: string }
  | { source: "category"; categoryId: string; supplierId?: string };

export type OrganizationProductGoal = {
  id: string;
  productId: string;
  productName: string;
  supplierId: string;
  categoryId: string;
  quantity: number;
  unit: GoalUnit;
  startsOn: string;
  endsOn: string;
  alertOnSale: boolean;
  alertOnPurchase: boolean;
};

export type GoalProduct = {
  id: string;
  name: string;
  supplierId: string | null;
  categoryId: string | null;
  unit: GoalUnit;
};

export type GoalCatalog = {
  products: GoalProduct[];
  suppliers: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  goals: OrganizationProductGoal[];
};

export type VisibleGoal = {
  goal: OrganizationProductGoal;
  source: GoalSource;
};

export function visibleGoalsForSelection(
  matches: OrganizationProductGoal[],
  source: GoalSource
): VisibleGoal[] {
  return [...new Map(matches.map((goal) => [goal.id, goal])).values()].map(
    (goal) => ({ goal, source })
  );
}

export function todayInArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

export function matchingGoals(
  goals: OrganizationProductGoal[],
  destination: GoalDestination,
  selection: { productId?: string; supplierId?: string; categoryId?: string },
  date = todayInArgentina()
): OrganizationProductGoal[] {
  if (!(selection.productId || selection.supplierId || selection.categoryId)) {
    return [];
  }
  return goals.filter(
    (goal) =>
      goal.startsOn <= date &&
      date <= goal.endsOn &&
      (destination === "sale" ? goal.alertOnSale : goal.alertOnPurchase) &&
      (!selection.productId || goal.productId === selection.productId) &&
      (!selection.supplierId || goal.supplierId === selection.supplierId) &&
      (!selection.categoryId || goal.categoryId === selection.categoryId)
  );
}

export function goalMessage(
  goal: OrganizationProductGoal,
  destination: GoalDestination,
  source: GoalSource = "product"
): string {
  const date = new Intl.DateTimeFormat("es-AR", { timeZone: "UTC" }).format(
    new Date(`${goal.endsOn}T12:00:00Z`)
  );
  const quantity = new Intl.NumberFormat("es-AR", {
    maximumFractionDigits: 2,
  }).format(goal.quantity);
  const reminder = `Recuerda ${destination === "sale" ? "vender" : "comprar"} ${quantity} ${goal.unit} antes de ${date} para completarla.`;
  if (source === "supplier") {
    return `El proveedor tiene un producto con una meta asignada. El producto es (${goal.productName}) de la meta. ${reminder}`;
  }
  if (source === "category") {
    return `Un producto de la misma categoría contiene esta meta asignada. El producto es (${goal.productName}) de la meta. ${reminder}`;
  }
  return `Los artículos seleccionados contienen metas asignadas. ${reminder}`;
}
