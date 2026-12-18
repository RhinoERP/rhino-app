"use client";

import {
  CalendarXIcon,
  CheckIcon,
  HourglassIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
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
import {
  decideShrinkageAction,
  getExpiredLotsAction,
  getShrinkageSetupAction,
  type ShrinkageSetup,
  writeOffExpiredAction,
} from "@/modules/costs/shrinkage.actions";
import type {
  ExpiredLot,
  PendingShrinkage,
} from "@/modules/costs/shrinkage.service";
import { dateTime, money, num } from "./costs-format";
import { RegisterShrinkageDialog } from "./register-shrinkage-dialog";

const dayText = (d: string | null) =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—";

/* Arriba de la pestaña Merma: cargar merma, vencidos y lo que falta aprobar. */

const unitShort = (u: string) => {
  if (u === "KG") {
    return "kg";
  }
  return u === "LT" ? "lt" : "u.";
};

function PendingRow({
  row,
  canApprove,
  busy,
  onDecide,
}: {
  row: PendingShrinkage;
  canApprove: boolean;
  busy: boolean;
  onDecide: (id: string, approve: boolean) => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 first:border-t-0">
      <div className="min-w-0 text-sm">
        <p className="font-medium">
          {num(row.qty)} {unitShort(row.unit)} de {row.product}
          <span className="ml-2 font-normal text-muted-foreground">
            {money(row.value)}
          </span>
        </p>
        <p className="text-muted-foreground text-xs">
          {row.motive}
          {row.note ? ` · ${row.note}` : ""} · Lote {row.lot} · {row.warehouse}
          {" · "}
          {row.user}, {dateTime(row.date)}
        </p>
      </div>
      {canApprove ? (
        <div className="flex gap-2">
          <Button
            disabled={busy}
            onClick={() => onDecide(row.id, false)}
            size="sm"
            variant="outline"
          >
            <XIcon /> Rechazar
          </Button>
          <Button
            disabled={busy}
            onClick={() => onDecide(row.id, true)}
            size="sm"
          >
            <CheckIcon /> Aprobar
          </Button>
        </div>
      ) : (
        <span className="text-muted-foreground text-xs">Espera aprobación</span>
      )}
    </li>
  );
}

function ExpiredDialog({
  orgSlug,
  open,
  onOpenChange,
  onDone,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [lots, setLots] = useState<ExpiredLot[] | null>(null);
  const [motiveId, setMotiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) {
      setLots(null);
      return;
    }
    getExpiredLotsAction(orgSlug).then((res) => {
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setLots(res.lots);
      setMotiveId(res.motive?.id ?? null);
      setSelected(new Set(res.lots.map((l) => l.id)));
    });
  }, [orgSlug, open]);

  const chosen = (lots ?? []).filter((l) => selected.has(l.id));
  const total = chosen.reduce((s, l) => s + l.value, 0);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

  const submit = () => {
    if (!motiveId) {
      toast.error("Falta el motivo “Vencido” (activalo en Configuración).");
      return;
    }
    startTransition(async () => {
      const res = await writeOffExpiredAction(orgSlug, {
        lotIds: chosen.map((l) => l.id),
        motiveId,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      const parts = [`${res.applied} dados de baja (${money(res.value)})`];
      if (res.pending) {
        parts.push(`${res.pending} esperan aprobación`);
      }
      if (res.failed) {
        parts.push(`${res.failed} no se pudieron`);
      }
      toast.success(parts.join(" · "));
      onOpenChange(false);
      onDone();
    });
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Dar de baja lotes vencidos</DialogTitle>
          <DialogDescription>
            Sale todo el stock de cada lote con el motivo “Vencido”. Destildá
            los que todavía se pueden vender.
          </DialogDescription>
        </DialogHeader>
        {lots === null ? (
          <p className="text-muted-foreground text-sm">Buscando…</p>
        ) : null}
        {lots?.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No hay lotes vencidos con stock.
          </p>
        ) : null}
        {lots?.length ? (
          <ul className="max-h-80 overflow-auto rounded-md border">
            {lots.map((l) => (
              <li
                className="flex items-center gap-3 border-t px-3 py-2 text-sm first:border-t-0"
                key={l.id}
              >
                <Checkbox
                  aria-label={`Incluir ${l.product}, lote ${l.lotNumber}`}
                  checked={selected.has(l.id)}
                  onCheckedChange={() => toggle(l.id)}
                />
                <span className="min-w-0 flex-1">
                  {l.product}
                  <span className="block text-muted-foreground text-xs">
                    Lote {l.lotNumber} · {l.warehouse} · venció{" "}
                    {dayText(l.expiration)}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  {num(l.qty)} {unitShort(l.unit)}
                  <span className="block text-muted-foreground text-xs">
                    {l.cost ? money(l.value) : "sin costo"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <span className="text-sm">
            {chosen.length} {chosen.length === 1 ? "lote" : "lotes"} ·{" "}
            <span className="font-medium">{money(total)}</span>
          </span>
          <div className="flex gap-2">
            <Button onClick={() => onOpenChange(false)} variant="outline">
              Cancelar
            </Button>
            <Button disabled={pending || chosen.length === 0} onClick={submit}>
              Dar de baja
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ShrinkagePanel({
  orgSlug,
  onChanged,
}: {
  orgSlug: string;
  onChanged: () => void;
}) {
  const [setup, setSetup] = useState<ShrinkageSetup | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [expiredOpen, setExpiredOpen] = useState(false);
  const [busy, startTransition] = useTransition();

  const load = useCallback(async () => {
    const res = await getShrinkageSetupAction(orgSlug);
    if (res.success) {
      setSetup(res.setup);
    } else {
      toast.error(res.error);
    }
  }, [orgSlug]);

  useEffect(() => {
    load();
  }, [load]);

  const changed = () => {
    load();
    onChanged();
  };

  const decide = (id: string, approve: boolean) =>
    startTransition(async () => {
      const res = await decideShrinkageAction(orgSlug, { id, approve });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(approve ? "Merma aprobada." : "Merma rechazada.");
      changed();
    });

  if (!setup) {
    return null;
  }

  return (
    <div className="space-y-3">
      {setup.canRegister ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setRegisterOpen(true)}>
            <PlusIcon /> Registrar merma
          </Button>
          <Button
            disabled={!setup.expiredCount}
            onClick={() => setExpiredOpen(true)}
            variant="outline"
          >
            <CalendarXIcon />
            {setup.expiredCount
              ? `Dar de baja vencidos (${setup.expiredCount} · ${money(setup.expiredValue)})`
              : "Sin lotes vencidos"}
          </Button>
        </div>
      ) : null}

      {setup.pending.length ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="flex items-center gap-2 px-4 pt-3 font-medium text-sm">
            <HourglassIcon />
            {setup.pending.length === 1
              ? "1 merma espera aprobación"
              : `${setup.pending.length} mermas esperan aprobación`}
          </p>
          <ul className="mt-2">
            {setup.pending.map((row) => (
              <PendingRow
                busy={busy}
                canApprove={setup.canApprove}
                key={row.id}
                onDecide={decide}
                row={row}
              />
            ))}
          </ul>
        </div>
      ) : null}

      <RegisterShrinkageDialog
        onDone={changed}
        onOpenChange={setRegisterOpen}
        open={registerOpen}
        orgSlug={orgSlug}
      />
      <ExpiredDialog
        onDone={changed}
        onOpenChange={setExpiredOpen}
        open={expiredOpen}
        orgSlug={orgSlug}
      />
    </div>
  );
}
