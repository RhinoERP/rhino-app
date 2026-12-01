export type BillingProgressTone = "red" | "yellow" | "green";

/** El relleno nunca supera 100%; el porcentaje visible respeta los umbrales. */
export function billingProgressState(
  actual: number,
  target: number
): { percentage: number; fill: number; tone: BillingProgressTone } | null {
  if (!(Number.isFinite(actual) && Number.isFinite(target) && target > 0)) {
    return null;
  }
  const rawPercentage = Math.max(0, (actual / target) * 100);
  let tone: BillingProgressTone = "green";
  if (rawPercentage < 35) {
    tone = "red";
  } else if (rawPercentage <= 65) {
    tone = "yellow";
  }
  let percentage = Math.round(rawPercentage);
  if (tone === "red") {
    percentage = Math.floor(rawPercentage);
  } else if (tone === "green") {
    percentage = Math.ceil(rawPercentage);
  }
  return {
    percentage,
    fill: Math.min(100, percentage),
    tone,
  };
}
