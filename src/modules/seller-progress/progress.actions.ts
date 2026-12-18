"use server";

import { revalidatePath } from "next/cache";
import type {
  KpiValues,
  ProductGoalMeasure,
  ProductGoalValues,
  ProgressWidget,
} from "./progress";
import type { SellerProgressSnapshot } from "./progress.service";
import {
  saveSellerProgressGoal,
  saveSellerProgressLayout,
} from "./progress.service";

export async function saveProgressGoalAction(input: {
  orgSlug: string;
  sellerId: string;
  month: string;
  targets: KpiValues;
  brandTargets?: Record<string, number>;
  brandGoals?: Record<string, ProductGoalValues>;
  supplierGoals?: Record<string, ProductGoalValues>;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await saveSellerProgressGoal(input);
    revalidatePath(`/org/${input.orgSlug}/mi-progreso`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "No se pudo guardar la meta.",
    };
  }
}

export async function saveProgressLayoutAction(input: {
  orgSlug: string;
  hiddenKpis: ProgressWidget[];
  brands: string[];
  suppliers?: string[];
  suppliersHidden?: boolean;
  brandMeasures?: Record<string, ProductGoalMeasure>;
  supplierMeasures?: Record<string, ProductGoalMeasure>;
  primary?: SellerProgressSnapshot["primary"];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await saveSellerProgressLayout(input);
    revalidatePath(`/org/${input.orgSlug}/mi-progreso`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo guardar el diseño.",
    };
  }
}
