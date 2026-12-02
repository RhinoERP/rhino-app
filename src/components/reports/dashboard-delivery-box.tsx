"use client";

import { PaperPlaneTiltIcon, WhatsappLogoIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  getDashboardDeliverySettingsAction,
  saveDashboardPhoneAction,
  saveDashboardScheduleAction,
  sendDashboardNowAction,
} from "@/modules/reports/dashboard.actions";
import type { DashboardSchedule } from "@/modules/reports/dashboard-delivery.service";

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour));

export function DashboardDeliveryBox({
  orgSlug,
  isManager,
  sellers,
}: {
  orgSlug: string;
  isManager: boolean;
  sellers: { id: string; name: string }[];
}) {
  const [schedule, setSchedule] = useState<DashboardSchedule>({
    active: false,
    hour: 17,
  });
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [userId, setUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPhones, setShowPhones] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  useEffect(() => {
    let mounted = true;
    getDashboardDeliverySettingsAction(orgSlug).then((result) => {
      if (!mounted) {
        return;
      }
      if (result.success) {
        setSettingsError("");
        setSchedule(result.schedule);
        setPhones(result.phones);
        setUserId(result.userId);
      } else {
        setSettingsError(result.error);
      }
    });
    return () => {
      mounted = false;
    };
  }, [orgSlug]);

  const persist = async (next: DashboardSchedule) => {
    setBusy(true);
    const result = await saveDashboardScheduleAction(orgSlug, next);
    setBusy(false);
    if (result.success) {
      setSchedule(result.schedule);
      toast.success(
        next.active ? "Envío diario activado." : "Envío diario apagado."
      );
    } else {
      toast.error(result.error);
    }
  };
  const sendNow = async () => {
    setBusy(true);
    const result = await sendDashboardNowAction(orgSlug);
    setBusy(false);
    if (!result.success) {
      toast.error(result.error);
    } else if (result.sent) {
      toast.success(result.message);
    } else {
      toast.warning(result.message);
    }
  };
  const savePhone = async (id: string) => {
    setBusy(true);
    const result = await saveDashboardPhoneAction(
      orgSlug,
      id,
      phones[id] ?? ""
    );
    setBusy(false);
    if (result.success) {
      toast.success("Celular guardado.");
    } else {
      toast.error(result.error);
    }
  };
  return (
    <div className="space-y-3 rounded-xl border bg-emerald-500/5 px-4 py-3">
      {settingsError ? (
        <p className="text-destructive text-sm" role="alert">
          {settingsError}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <WhatsappLogoIcon className="size-5 text-emerald-600" weight="fill" />
        <div className="min-w-48 flex-1 text-sm">
          {isManager ? (
            <label className="flex items-center gap-2" htmlFor="tablero-diario">
              <Switch
                checked={schedule.active}
                disabled={busy || Boolean(settingsError) || !userId}
                id="tablero-diario"
                onCheckedChange={(active) => persist({ ...schedule, active })}
              />
              Mandar a cada vendedor su tablero por WhatsApp
            </label>
          ) : (
            <span>
              {schedule.active
                ? `Te llega por WhatsApp de lunes a viernes a las ${schedule.hour} h.`
                : "Pedile al administrador que active el envío diario por WhatsApp."}
            </span>
          )}
          <p className="text-muted-foreground text-xs">
            Días hábiles · horario de Argentina · solo con objetivos y celular
            cargado. Fuera de las 24 h de conversación se envía un resumen
            mediante plantilla aprobada con enlace al detalle.
          </p>
        </div>
        {isManager ? (
          <>
            <Select
              disabled={busy || Boolean(settingsError) || !userId}
              onValueChange={(hour) =>
                persist({ ...schedule, hour: Number(hour) })
              }
              value={String(schedule.hour)}
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOURS.map((hour) => (
                  <SelectItem key={hour} value={String(hour)}>
                    {hour}:00 h
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={Boolean(settingsError) || !userId}
              onClick={() => setShowPhones(!showPhones)}
              size="sm"
              variant="outline"
            >
              Celulares
            </Button>
          </>
        ) : null}
        <Button
          disabled={busy || !userId || Boolean(settingsError)}
          onClick={sendNow}
          size="sm"
          variant="outline"
        >
          <PaperPlaneTiltIcon /> Mandámelo ahora
        </Button>
      </div>
      {isManager && showPhones ? (
        <div className="space-y-2 border-t pt-3">
          <p className="text-muted-foreground text-xs">
            Código de país + número, sin 0 ni +. Vaciar para quitar.
          </p>
          {sellers.map((seller) => (
            <div className="flex flex-wrap items-center gap-2" key={seller.id}>
              <label className="w-40 text-sm" htmlFor={`phone-${seller.id}`}>
                {seller.name}
              </label>
              <Input
                className="w-52"
                id={`phone-${seller.id}`}
                onChange={(event) =>
                  setPhones((prev) => ({
                    ...prev,
                    [seller.id]: event.target.value,
                  }))
                }
                placeholder="5491123456789"
                value={phones[seller.id] ?? ""}
              />
              <Button
                disabled={busy}
                onClick={() => savePhone(seller.id)}
                size="sm"
                variant="outline"
              >
                Guardar
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
