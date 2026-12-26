import type { CostEvidence } from "./cost-source";

/** Existing list_reference JSON may not exist for backdated purchases. */
export function capturedListCost(input: {
  listReference: unknown;
  capturedAt: string;
}): CostEvidence | null {
  const value = input.listReference;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const reference = value as Record<string, unknown>;
  const unitCost = Number(reference.net_price);
  if (
    reference.net_price === null ||
    reference.net_price === undefined ||
    !Number.isFinite(unitCost) ||
    unitCost < 0 ||
    reference.currency !== "ARS"
  ) {
    return null;
  }
  return { unitCost, currency: "ARS", capturedAt: input.capturedAt };
}
