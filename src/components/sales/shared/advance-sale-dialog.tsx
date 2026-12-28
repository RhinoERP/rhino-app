"use client";

import { CheckCircleIcon, TruckIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCarriers } from "@/modules/carriers/hooks/use-carriers";
import { generateRemittanceNumber } from "@/modules/organizations/actions/generate-remittance-number.action";
import {
  type AdvancePlan,
  type Destination,
  toggleStep,
} from "@/modules/sales/utils/advance-sale";
import { SaleDispatchFields } from "./sale-dispatch-fields";

type Props = {
  orgSlug: string;
  saleLabel: string;
  initialNumber: string;
  initialCarrierId: string | null;
  requireCarrier: boolean;
  autoEnabled?: boolean;
  confirmOnly?: boolean;
  validationError?: string;
  onConfirm: (plan?: AdvancePlan) => Promise<void>;
  onClose: () => void;
};

function StepCard({
  title,
  icon,
  description,
  selected,
  disabled,
  onToggle,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  description: string;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        "rounded-lg border transition-colors",
        selected && "border-primary bg-primary/5"
      )}
    >
      <label className="flex cursor-pointer items-start gap-3 p-4" htmlFor={id}>
        <Checkbox
          checked={selected}
          className="mt-0.5"
          disabled={disabled}
          id={id}
          onCheckedChange={onToggle}
        />
        <span className="space-y-1">
          <span className="flex items-center gap-1.5 font-medium text-sm">
            {icon}
            {title}
          </span>
          <span className="block text-muted-foreground text-sm">
            {description}
          </span>
        </span>
      </label>
      {selected && children && (
        <div className="space-y-4 px-4 pb-4">{children}</div>
      )}
    </div>
  );
}

function dispatchDescription(automatic?: boolean) {
  return automatic
    ? "El número de remito se genera automáticamente."
    : "Ingresá el número de remito para despachar la venta.";
}

export function AdvanceSaleDialog({
  orgSlug,
  saleLabel,
  initialNumber,
  initialCarrierId,
  requireCarrier,
  autoEnabled,
  confirmOnly,
  validationError,
  onConfirm,
  onClose,
}: Props) {
  const [destination, setDestination] = useState<Destination>("confirm");
  const [number, setNumber] = useState(initialNumber);
  const [carrierId, setCarrierId] = useState(initialCarrierId);
  const [generating, setGenerating] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { data: carriers = [], isLoading } = useCarriers(orgSlug);
  const dispatch = destination !== "confirm";
  const blocked = pending || Boolean(validationError);
  const message = validationError || error;
  const missingCarrier =
    requireCarrier && !carriers.some((c) => c.id === carrierId);

  const toggle = async (step: "dispatch" | "deliver") => {
    setDestination(toggleStep(destination, step));
    setError("");
    if (dispatch || !autoEnabled || number || generating) {
      return;
    }
    setGenerating(true);
    try {
      const result = await generateRemittanceNumber(orgSlug);
      if (result.success && result.number) {
        setNumber(result.number);
      } else {
        setError(result.error || "No se pudo generar el remito.");
      }
    } catch {
      setError("No se pudo generar el remito. Ingresá el número manualmente.");
    } finally {
      setGenerating(false);
    }
  };

  const submit = async (plan?: AdvancePlan) => {
    setPending(true);
    setError("");
    try {
      await onConfirm(plan);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo confirmar la venta."
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!(open || pending)) {
          onClose();
        }
      }}
      open
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {confirmOnly
              ? "¿Confirmar esta venta?"
              : "¿Quieres adelantar esta venta?"}
          </DialogTitle>
          <DialogDescription>{saleLabel}</DialogDescription>
        </DialogHeader>
        {!confirmOnly && (
          <div className="space-y-3">
            <StepCard
              description={dispatchDescription(autoEnabled)}
              disabled={blocked}
              icon={
                <TruckIcon
                  aria-hidden
                  className="size-4 text-orange-500"
                  weight="duotone"
                />
              }
              onToggle={() => toggle("dispatch")}
              selected={dispatch}
              title="Despacho"
            >
              <SaleDispatchFields
                autoEnabled={autoEnabled}
                carrierId={carrierId}
                carriers={carriers}
                disabled={pending}
                generating={generating}
                onCarrierChange={setCarrierId}
                onRemittanceChange={(value) => {
                  setNumber(value);
                  setError("");
                }}
                remittanceNumber={number}
                requireCarrier={requireCarrier}
              />
              {missingCarrier && !isLoading && (
                <p className="text-destructive text-sm">
                  {carriers.length
                    ? "Seleccioná un transporte para despachar."
                    : "No hay transportes disponibles para despachar."}
                </p>
              )}
            </StepCard>
            <StepCard
              description="Confirma que la venta fue entregada al cliente. Incluye el despacho."
              disabled={blocked}
              icon={
                <CheckCircleIcon
                  aria-hidden
                  className="size-4 text-green-500"
                  weight="duotone"
                />
              }
              onToggle={() => toggle("deliver")}
              selected={destination === "deliver"}
              title="Entrega"
            />
          </div>
        )}
        {message && (
          <p className="text-destructive text-sm" role="alert">
            {message}
          </p>
        )}
        <DialogFooter>
          <Button
            disabled={confirmOnly ? pending : blocked}
            onClick={() => (confirmOnly ? onClose() : submit())}
            type="button"
            variant="outline"
          >
            {confirmOnly ? "Cancelar" : "Continuar con el flujo corriente"}
          </Button>
          <Button
            disabled={
              blocked ||
              (!confirmOnly &&
                (!(dispatch && number.trim()) ||
                  generating ||
                  missingCarrier ||
                  isLoading))
            }
            onClick={() =>
              submit(
                confirmOnly
                  ? undefined
                  : {
                      remittanceNumber: number.trim(),
                      carrierId,
                      deliver: destination === "deliver",
                    }
              )
            }
            type="button"
          >
            {pending ? "Procesando..." : "Confirmar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
