"use server";

import { revalidatePath } from "next/cache";
import type { GoalDestination } from "./goals";
import {
  type GoalInput,
  getActiveProductGoals,
  getGoalCatalog,
  saveProductGoal,
} from "./goals.service";

export async function getGoalCatalogAction(orgSlug: string) {
  return await getGoalCatalog(orgSlug);
}

export async function getActiveProductGoalsAction(
  orgSlug: string,
  destination: GoalDestination
) {
  if (destination !== "sale" && destination !== "purchase") {
    throw new Error("Destino inválido.");
  }
  return await getActiveProductGoals(orgSlug, destination);
}

export async function saveProductGoalAction(orgSlug: string, input: GoalInput) {
  try {
    await saveProductGoal(orgSlug, input);
    revalidatePath(`/org/${orgSlug}/mi-progreso`);
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error ? error.message : "No se pudo guardar la meta.",
    };
  }
}
