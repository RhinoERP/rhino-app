import { notFound } from "next/navigation";
import { ProgressPage } from "@/components/seller-progress/progress-page";
import {
  getSellerProgress,
  SellerProgressAccessError,
} from "@/modules/seller-progress/progress.service";

export const metadata = { title: "Progreso comercial" };

export default async function MyProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ mes?: string; desde?: string; hasta?: string }>;
}) {
  const { orgSlug } = await params;
  const { mes, desde, hasta } = await searchParams;
  try {
    const snapshot = await getSellerProgress(
      orgSlug,
      mes,
      desde || hasta ? { from: desde ?? "", to: hasta ?? "" } : undefined
    );
    return <ProgressPage orgSlug={orgSlug} snapshot={snapshot} />;
  } catch (error) {
    if (error instanceof SellerProgressAccessError) {
      notFound();
    }
    throw error;
  }
}
