"use client";

import { WarningIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ProductOption } from "@/modules/costs/costs.actions";
import {
  approvalReason,
  daysToExpiry,
  KIND_HELP,
  KIND_LABELS,
  type ShrinkageMotive,
  type ShrinkageSettings,
  suggestedMotive,
} from "@/modules/costs/shrinkage";
import {
  getShrinkageLotsAction,
  registerShrinkageAction,
} from "@/modules/costs/shrinkage.actions";
import type {
  ShrinkageLot,
  ShrinkageProduct,
} from "@/modules/costs/shrinkage.service";
import { money, num, today } from "./costs-format";
import { ProductPicker } from "./kardex-tab";

/* Registrar merma: producto → lote → cantidad → motivo de la lista. */

type Loaded = {
  product: ShrinkageProduct;
  lots: ShrinkageLot[];
  motives: ShrinkageMotive[];
  settings: ShrinkageSettings;
  canApprove: boolean;
};

const DECIMAL = /,/g;
const parse = (s: string) => Number(s.replace(DECIMAL, "."));

function unitLabel(unit: string): string {
  if (unit === "KG") {
    return "kg";
  }
  if (unit === "LT") {
    return "lt";
  }
  return "u.";
}

function expiryText(lot: ShrinkageLot): string {
  const days = daysToExpiry(lot.expiration, today());
  if (days === null) {
    return "Sin vencimiento";
  }
  if (days < 0) {
    return `Vencido hace ${-days} ${days === -1 ? "día" : "días"}`;
  }
  if (days === 0) {
    return "Vence hoy";
  }
  return `Vence en ${days} ${days === 1 ? "día" : "días"}`;
}

function LotList({
  lots,
  unit,
  value,
  onPick,
}: {
  lots: ShrinkageLot[];
  unit: string;
  value: string;
  onPick: (lot: ShrinkageLot) => void;
}) {
  if (!lots.length) {
    return (
      <p className="rounded-md border p-3 text-muted-foreground text-sm">
        Este producto no tiene lotes con stock.
      </p>
    );
  }
  return (
    <div className="max-h-48 space-y-1 overflow-auto">
      {lots.map((lot) => (
        <button
          className={cn(
            "flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm",
            value === lot.id ? "border-primary bg-primary/5" : "hover:bg-muted"
          )}
          key={lot.id}
          onClick={() => onPick(lot)}
          type="button"
        >
          <span className="min-w-0">
            <span className="font-medium">Lote {lot.lotNumber}</span>
            <span className="block text-muted-foreground text-xs">
              {lot.warehouse} ·{" "}
              <span className={lot.expired ? "text-rose-600" : ""}>
                {expiryText(lot)}
              </span>
            </span>
          </span>
          <span className="shrink-0 tabular-nums">
            {num(lot.qty)} {unitLabel(unit)}
            {lot.units ? (
              <span className="block text-right text-muted-foreground text-xs">
                {num(lot.units)} piezas
              </span>
            ) : null}
          </span>
        </button>
      ))}
    </div>
  );
}

function MotivePicker({
  motives,
  value,
  onChange,
}: {
  motives: ShrinkageMotive[];
  value: string;
  onChange: (id: string) => void;
}) {
  const picked = motives.find((m) => m.id === value);
  return (
    <div className="space-y-1.5">
      <Label>Motivo</Label>
      <Select onValueChange={onChange} value={value}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Elegí el motivo" />
        </SelectTrigger>
        <SelectContent>
          {motives.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.name}
              {m.restricted ? " · lo aprueba un administrador" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {picked ? (
        <p className="text-muted-foreground text-xs">
          <Badge className="mr-1" variant="outline">
            {KIND_LABELS[picked.kind]}
          </Badge>
          {KIND_HELP[picked.kind]}
        </p>
      ) : null}
    </div>
  );
}

function formProblem(input: {
  data: Loaded | null;
  lot: ShrinkageLot | null;
  quantity: number;
  units: string;
  motive: ShrinkageMotive | null;
}): string | null {
  const { data, lot, quantity } = input;
  if (!(data && lot)) {
    return "Elegí el lote.";
  }
  if (!(quantity > 0)) {
    return "Indicá la cantidad.";
  }
  if (quantity > lot.qty + 1e-9) {
    return `El lote tiene ${num(lot.qty)}.`;
  }
  if (data.product.tracksUnits && !(parse(input.units) > 0)) {
    return "Indicá las piezas.";
  }
  return input.motive ? null : "Elegí el motivo.";
}

function ValueBox({
  cost,
  value,
  reason,
}: {
  cost: number;
  value: number;
  reason: string | null;
}) {
  return (
    <div className="rounded-md bg-muted/60 p-3 text-sm">
      <div className="flex justify-between">
        <span className="text-muted-foreground">Valor estimado</span>
        <span className="font-medium tabular-nums">
          {cost ? money(value) : "Sin costo cargado"}
        </span>
      </div>
      {reason ? (
        <p className="mt-2 flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
          <WarningIcon className="mt-0.5 shrink-0" />
          {reason} Queda pendiente y el stock no cambia hasta que se apruebe.
        </p>
      ) : null}
    </div>
  );
}

function useLoadedProduct(
  orgSlug: string,
  productId: string | null,
  open: boolean
) {
  const [data, setData] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!(open && productId)) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    getShrinkageLotsAction(orgSlug, productId).then((res) => {
      if (!alive) {
        return;
      }
      setLoading(false);
      if (res.success) {
        setData(res);
      } else {
        toast.error(res.error);
      }
    });
    return () => {
      alive = false;
    };
  }, [orgSlug, productId, open]);
  return { data, loading };
}

export function RegisterShrinkageDialog({
  orgSlug,
  open,
  onOpenChange,
  fixedProduct,
  onDone,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fixedProduct?: ProductOption | null;
  onDone?: () => void;
}) {
  const [picked, setPicked] = useState<ProductOption | null>(null);
  const product = fixedProduct ?? picked;
  const { data, loading } = useLoadedProduct(
    orgSlug,
    product?.id ?? null,
    open
  );
  const [lotId, setLotId] = useState("");
  const [qty, setQty] = useState("");
  const [units, setUnits] = useState("");
  const [motiveId, setMotiveId] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) {
      setPicked(null);
      setLotId("");
      setQty("");
      setUnits("");
      setMotiveId("");
      setNote("");
    }
  }, [open]);

  useEffect(() => {
    if (data?.lots.length === 1) {
      setLotId(data.lots[0].id);
    }
  }, [data]);

  const lot = data?.lots.find((l) => l.id === lotId) ?? null;
  const motive = data?.motives.find((m) => m.id === motiveId) ?? null;
  const quantity = parse(qty);
  const value =
    data && quantity > 0 ? Math.round(quantity * data.product.cost) : 0;
  const reason = useMemo(
    () =>
      data && motive
        ? approvalReason({
            value,
            motive,
            settings: data.settings,
            canApprove: data.canApprove,
          })
        : null,
    [data, motive, value]
  );

  const pickLot = (l: ShrinkageLot) => {
    setLotId(l.id);
    const suggested = data ? suggestedMotive(data.motives, l.expired) : null;
    if (suggested && !motiveId) {
      setMotiveId(suggested.id);
    }
  };

  const whole = () => {
    if (!lot) {
      return;
    }
    setQty(String(lot.qty));
    if (lot.units) {
      setUnits(String(lot.units));
    }
  };

  const problem = formProblem({ data, lot, quantity, units, motive });

  const submit = () => {
    if (problem || !(data && lot && motive)) {
      toast.error(problem ?? "Faltan datos.");
      return;
    }
    startTransition(async () => {
      const res = await registerShrinkageAction(orgSlug, {
        productId: data.product.id,
        lotId: lot.id,
        quantity,
        unitQuantity: data.product.tracksUnits
          ? Math.round(parse(units))
          : null,
        motiveId: motive.id,
        note: note.trim() || null,
        origin: fixedProduct ? "ficha" : "manual",
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      if (res.result.status === "pendiente") {
        toast.success(
          "Merma cargada: queda pendiente hasta que la apruebe un administrador."
        );
      } else {
        toast.success(`Merma registrada: ${money(res.result.value)}.`);
      }
      onOpenChange(false);
      onDone?.();
    });
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Registrar merma</DialogTitle>
          <DialogDescription>
            Lo que se tira, se rompe o falta. Sale del stock y queda en el
            reporte de merma con su motivo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {fixedProduct ? (
            <p className="font-medium text-sm">{fixedProduct.name}</p>
          ) : (
            <div className="space-y-1.5">
              <Label>Producto</Label>
              <ProductPicker
                inline
                onPick={(p) => {
                  setPicked(p);
                  setLotId("");
                  setMotiveId("");
                }}
                orgSlug={orgSlug}
                value={picked}
              />
              {picked ? <p className="text-sm">{picked.name}</p> : null}
            </div>
          )}

          {loading ? (
            <p className="text-muted-foreground text-sm">Buscando lotes…</p>
          ) : null}

          {data ? (
            <>
              <div className="space-y-1.5">
                <Label>Lote</Label>
                <LotList
                  lots={data.lots}
                  onPick={pickLot}
                  unit={data.product.unit}
                  value={lotId}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="merma-qty">
                    Cantidad ({unitLabel(data.product.unit)})
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="merma-qty"
                      inputMode="decimal"
                      onChange={(e) => setQty(e.target.value)}
                      placeholder="0"
                      value={qty}
                    />
                    <Button
                      disabled={!lot}
                      onClick={whole}
                      type="button"
                      variant="outline"
                    >
                      Todo
                    </Button>
                  </div>
                </div>
                {data.product.tracksUnits ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="merma-units">Piezas</Label>
                    <Input
                      id="merma-units"
                      inputMode="numeric"
                      onChange={(e) => setUnits(e.target.value)}
                      placeholder="0"
                      value={units}
                    />
                  </div>
                ) : null}
              </div>

              <MotivePicker
                motives={data.motives}
                onChange={setMotiveId}
                value={motiveId}
              />

              <div className="space-y-1.5">
                <Label htmlFor="merma-note">Detalle (opcional)</Label>
                <Textarea
                  id="merma-note"
                  maxLength={240}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ej.: horma con moho, se cayó del estante"
                  rows={2}
                  value={note}
                />
              </div>

              <ValueBox
                cost={data.product.cost}
                reason={reason}
                value={value}
              />
            </>
          ) : null}
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline">
            Cancelar
          </Button>
          <Button disabled={pending || Boolean(problem)} onClick={submit}>
            {reason ? "Enviar a aprobar" : "Registrar merma"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
