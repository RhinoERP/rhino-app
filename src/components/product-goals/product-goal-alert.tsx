"use client";

import { MapPin, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type GoalAlertSelection,
  type GoalDestination,
  goalMessage,
  matchingGoals,
  type OrganizationProductGoal,
  type VisibleGoal,
  visibleGoalsForSelection,
} from "@/modules/product-goals/goals";
import { getActiveProductGoalsAction } from "@/modules/product-goals/goals.actions";

export function useProductGoalAlerts(
  orgSlug: string,
  destination: GoalDestination
) {
  const [goals, setGoals] = useState<OrganizationProductGoal[]>([]);
  const [selection, setSelection] = useState<GoalAlertSelection | null>(null);
  const [visible, setVisible] = useState<VisibleGoal[]>([]);

  useEffect(() => {
    let active = true;
    getActiveProductGoalsAction(orgSlug, destination)
      .then((result) => {
        if (active) {
          setGoals(result);
        }
      })
      .catch((error) => {
        console.error("No se pudieron cargar las metas de productos.", error);
      });
    return () => {
      active = false;
    };
  }, [orgSlug, destination]);

  useEffect(() => {
    if (!selection) {
      return;
    }
    const matches = matchingGoals(goals, destination, selection);
    setVisible(visibleGoalsForSelection(matches, selection.source));
  }, [goals, destination, selection]);

  const notify = useCallback((next: GoalAlertSelection) => {
    setSelection({ ...next });
  }, []);

  return {
    notify,
    alert: (
      <ProductGoalAlert
        destination={destination}
        goals={visible}
        onClose={() => {
          setVisible([]);
          setSelection(null);
        }}
      />
    ),
  };
}

export function ProductGoalAlert({
  goals,
  destination,
  onClose,
}: {
  goals: VisibleGoal[];
  destination: GoalDestination;
  onClose: () => void;
}) {
  if (!goals.length) {
    return null;
  }
  return (
    <aside
      aria-label="Metas asignadas"
      className="rounded-lg border border-amber-500/60 bg-amber-500/10 p-4"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <MapPin
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-amber-700"
        />
        <div className="min-w-0 flex-1 space-y-2">
          {goals.map(({ goal, source }) => (
            <p className="text-sm" key={goal.id}>
              {source === "product" && <strong>{goal.productName}: </strong>}
              {goalMessage(goal, destination, source)} 📍
            </p>
          ))}
        </div>
        <Button
          aria-label="Cerrar alerta de metas"
          className="size-8 shrink-0"
          onClick={onClose}
          size="icon"
          type="button"
          variant="ghost"
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </aside>
  );
}
