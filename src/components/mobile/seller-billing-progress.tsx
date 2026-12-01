import { SellerBillingProgressCard } from "@/components/mobile/seller-billing-progress-card";
import { getCurrentSellerBillingProgress } from "@/modules/seller-progress/progress.service";

export async function SellerBillingProgress({ orgSlug }: { orgSlug: string }) {
  try {
    const progress = await getCurrentSellerBillingProgress(orgSlug);
    return <SellerBillingProgressCard progress={progress} />;
  } catch (error) {
    console.error(
      "No se pudo cargar el avance de facturación del vendedor:",
      error
    );
    return <SellerBillingProgressCard error />;
  }
}
