import type { OrgSettings } from "@/modules/organizations/service/org-settings.service";

export type AdvancePlan = {
  remittanceNumber: string;
  carrierId: string | null;
  deliver: boolean;
};

export function allowsDirectDispatch(
  settings: Pick<
    OrgSettings,
    "remittance_fiscal_enabled" | "commercial_sale_review_enabled"
  >,
  approvedAt?: string | null
) {
  return (
    !settings.remittance_fiscal_enabled &&
    (!settings.commercial_sale_review_enabled || Boolean(approvedAt))
  );
}

export type Destination = "confirm" | "dispatch" | "deliver";

export function toggleStep(
  current: Destination,
  step: "dispatch" | "deliver"
): Destination {
  if (step === "dispatch") {
    return current === "confirm" ? "dispatch" : "confirm";
  }
  return current === "deliver" ? "dispatch" : "deliver";
}

type Step = () => Promise<{ success: boolean; error?: string }>;

export async function advanceConfirmedSale(dispatch: Step, deliver?: Step) {
  let completed = "Venta confirmada.";
  try {
    const result = await dispatch();
    if (!result.success) {
      throw new Error(result.error || "No se pudo despachar la venta.");
    }
    completed = "Venta despachada.";
    if (deliver) {
      const delivery = await deliver();
      if (!delivery.success) {
        throw new Error(delivery.error || "No se pudo registrar la entrega.");
      }
      completed = "Venta marcada como entregada.";
    }
    return { success: true, message: completed };
  } catch (error) {
    const reason =
      error instanceof Error
        ? error.message
        : "No se pudo completar el siguiente paso.";
    return { success: false, message: `${completed} ${reason}` };
  }
}
