"use client";

import { PlusIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  KIND_LABELS,
  type ShrinkageKind,
  type ShrinkageMotive,
  type ShrinkageSettings,
} from "@/modules/costs/shrinkage";
import {
  getShrinkageSetupAction,
  saveShrinkageMotiveAction,
  saveShrinkageSettingsAction,
} from "@/modules/costs/shrinkage.actions";

/* Configuración de merma: aprobación, objetivo, aviso y lista de motivos. */

const DECIMAL = /,/g;
const toNum = (s: string) => Number(s.replace(DECIMAL, ".")) || 0;

type Draft = {
  id: string | null;
  name: string;
  kind: ShrinkageKind;
  restricted: boolean;
  threshold: string;
  isActive: boolean;
};

const toDraft = (m: ShrinkageMotive): Draft => ({
  id: m.id,
  name: m.name,
  kind: m.kind,
  restricted: m.restricted,
  threshold: m.approvalThreshold == null ? "" : String(m.approvalThreshold),
  isActive: m.isActive,
});

const EMPTY: Draft = {
  id: null,
  name: "",
  kind: "anormal",
  restricted: false,
  threshold: "",
  isActive: true,
};

function MotiveRow({
  draft,
  busy,
  onSave,
}: {
  draft: Draft;
  busy: boolean;
  onSave: (d: Draft) => void;
}) {
  const [d, setD] = useState(draft);
  const dirty = JSON.stringify(d) !== JSON.stringify(draft);
  return (
    <div className="grid items-center gap-2 border-t py-2 md:grid-cols-[1fr_130px_150px_120px_80px_auto]">
      <Input
        aria-label="Nombre del motivo"
        onChange={(e) => setD({ ...d, name: e.target.value })}
        placeholder="Nombre del motivo"
        value={d.name}
      />
      <Select
        onValueChange={(v) => setD({ ...d, kind: v as ShrinkageKind })}
        value={d.kind}
      >
        <SelectTrigger aria-label="Tipo">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="normal">{KIND_LABELS.normal}</SelectItem>
          <SelectItem value="anormal">{KIND_LABELS.anormal}</SelectItem>
        </SelectContent>
      </Select>
      <div className="flex items-center gap-2 text-sm">
        <Switch
          aria-label="Siempre lo aprueba un administrador"
          checked={d.restricted}
          onCheckedChange={(v) => setD({ ...d, restricted: v })}
        />
        Siempre aprueba admin
      </div>
      <Input
        aria-label="Monto propio para pedir aprobación"
        inputMode="decimal"
        onChange={(e) => setD({ ...d, threshold: e.target.value })}
        placeholder="Monto propio"
        value={d.threshold}
      />
      <div className="flex items-center gap-2 text-sm">
        <Switch
          aria-label="Motivo activo"
          checked={d.isActive}
          onCheckedChange={(v) => setD({ ...d, isActive: v })}
        />
        Activo
      </div>
      <Button
        disabled={busy || !dirty || d.name.trim().length < 2}
        onClick={() => onSave(d)}
        size="sm"
        variant={d.id ? "outline" : "default"}
      >
        {d.id ? "Guardar" : "Agregar"}
      </Button>
    </div>
  );
}

export function ShrinkageSettingsCard({ orgSlug }: { orgSlug: string }) {
  const [motives, setMotives] = useState<ShrinkageMotive[] | null>(null);
  const [settings, setSettings] = useState<ShrinkageSettings | null>(null);
  const [threshold, setThreshold] = useState("");
  const [target, setTarget] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, startTransition] = useTransition();

  const load = useCallback(async () => {
    const res = await getShrinkageSetupAction(orgSlug);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setMotives(res.setup.motives);
    setSettings(res.setup.settings);
    setThreshold(String(res.setup.settings.approvalThreshold || ""));
    setTarget(String(res.setup.settings.targetPct));
  }, [orgSlug]);

  useEffect(() => {
    load();
  }, [load]);

  if (!(motives && settings)) {
    return null;
  }

  const saveSettings = (next: ShrinkageSettings) =>
    startTransition(async () => {
      const res = await saveShrinkageSettingsAction(orgSlug, next);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setSettings(next);
      toast.success("Configuración de merma guardada.");
    });

  const saveMotive = (d: Draft) =>
    startTransition(async () => {
      const res = await saveShrinkageMotiveAction(orgSlug, {
        id: d.id,
        name: d.name.trim(),
        kind: d.kind,
        restricted: d.restricted,
        approvalThreshold: d.threshold.trim() ? toNum(d.threshold) : null,
        isActive: d.isActive,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(d.id ? "Motivo guardado." : "Motivo agregado.");
      setAdding(false);
      load();
    });

  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <div>
        <p className="font-semibold">Merma</p>
        <p className="text-muted-foreground text-sm">
          Quién aprueba, cuánto es aceptable perder y con qué motivos se carga.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="merma-umbral">Pedir aprobación desde ($)</Label>
          <Input
            id="merma-umbral"
            inputMode="decimal"
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="0 = nunca"
            value={threshold}
          />
          <p className="text-muted-foreground text-xs">
            Las mermas de ese valor o más quedan pendientes hasta que un
            administrador las apruebe.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="merma-objetivo">
            Objetivo de merma (% de ventas)
          </Label>
          <Input
            id="merma-objetivo"
            inputMode="decimal"
            onChange={(e) => setTarget(e.target.value)}
            value={target}
          />
          <p className="text-muted-foreground text-xs">
            Las empresas bien manejadas apuntan a menos del 1%.
          </p>
        </div>
        <div className="space-y-1.5">
          <p className="font-medium text-sm">Avisar por WhatsApp</p>
          <div className="flex items-center gap-2 text-sm">
            <Switch
              aria-label="Avisar por WhatsApp"
              checked={settings.notifyWhatsapp}
              onCheckedChange={(v) =>
                saveSettings({ ...settings, notifyWhatsapp: v })
              }
            />
            Al administrador, cuando hay una merma para aprobar
          </div>
          <p className="text-muted-foreground text-xs">
            Usa el celular cargado en IA Comercial. Siempre llega también a la
            campanita.
          </p>
        </div>
      </div>
      <Button
        disabled={busy}
        onClick={() =>
          saveSettings({
            ...settings,
            approvalThreshold: toNum(threshold),
            targetPct: toNum(target),
          })
        }
        variant="outline"
      >
        Guardar montos
      </Button>

      <div>
        <p className="font-medium text-sm">Motivos</p>
        <p className="text-muted-foreground text-xs">
          Normal: es parte del negocio y va al costo de ventas. Evitable: es una
          pérdida. “Monto propio” pisa al general para ese motivo.
        </p>
        <div className="mt-2">
          {motives.map((m) => (
            <MotiveRow
              busy={busy}
              draft={toDraft(m)}
              key={`${m.id}-${m.name}-${m.kind}-${m.restricted}-${m.isActive}-${m.approvalThreshold}`}
              onSave={saveMotive}
            />
          ))}
          {adding ? (
            <MotiveRow busy={busy} draft={EMPTY} onSave={saveMotive} />
          ) : (
            <Button
              className="mt-2"
              onClick={() => setAdding(true)}
              size="sm"
              variant="ghost"
            >
              <PlusIcon /> Agregar motivo
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
