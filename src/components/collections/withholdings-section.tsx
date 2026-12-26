"use client";

import { useRef, useState } from "react";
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
import { formatCurrency } from "@/lib/format";
import { uploadWithholdingCertificateAction } from "@/modules/collections/actions/withholding-certificate.action";
import {
  WITHHOLDING_TYPES,
  type Withholding,
  withholdingTotal,
} from "@/modules/collections/utils/withholdings";

type Props = {
  items: Withholding[];
  orgSlug: string;
  onUploadingChange?: (uploading: boolean) => void;
  currency: string;
  received: number;
  credit?: number;
  onChange: (items: Withholding[]) => void;
};

export function WithholdingsSection({
  items,
  orgSlug,
  currency,
  received,
  credit = 0,
  onChange,
  onUploadingChange,
}: Props) {
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const latest = useRef(items);
  latest.current = items;
  const update = (index: number, changes: Partial<Withholding>) =>
    onChange(
      latest.current.map((item, position) =>
        position === index ? { ...item, ...changes } : item
      )
    );
  const upload = async (index: number, file: File) => {
    setUploadingIndex(index);
    onUploadingChange?.(true);
    try {
      const formData = new FormData();
      formData.append("orgSlug", orgSlug);
      formData.append("file", file);
      const result = await uploadWithholdingCertificateAction(formData);
      if (result.success) {
        update(index, {
          certificateStoragePath: result.path,
          certificateFileName: result.filename,
        });
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("No se pudo adjuntar el certificado");
    } finally {
      setUploadingIndex(null);
      onUploadingChange?.(false);
    }
  };
  const total = withholdingTotal(items);
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="flex items-center justify-between gap-2">
        <Label>Retenciones sufridas</Label>
        <Button
          disabled={uploadingIndex !== null}
          onClick={() =>
            onChange([
              ...items,
              { id: crypto.randomUUID(), type: "iibb", amount: 0 },
            ])
          }
          size="sm"
          type="button"
          variant="outline"
        >
          Agregar retención
        </Button>
      </div>
      {items.map((item, index) => (
        <div className="space-y-3 rounded-md border p-3" key={item.id ?? index}>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Impuesto</Label>
              <Select
                onValueChange={(value) =>
                  update(index, { type: value as Withholding["type"] })
                }
                value={item.type}
              >
                <SelectTrigger aria-label={`Tipo de retención ${index + 1}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WITHHOLDING_TYPES.map((entry) => (
                    <SelectItem key={entry.value} value={entry.value}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`withholding-amount-${index}`}>
                Importe ({currency})
              </Label>
              <Input
                id={`withholding-amount-${index}`}
                min="0.01"
                onChange={(event) =>
                  update(index, { amount: Number(event.target.value) })
                }
                step="0.01"
                type="number"
                value={item.amount || ""}
              />
            </div>
          </div>
          <details className="space-y-2">
            <summary className="cursor-pointer text-muted-foreground text-sm">
              Datos del certificado (opcionales)
            </summary>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>N° certificado</Label>
                <Input
                  onChange={(e) =>
                    update(index, { certificateNumber: e.target.value })
                  }
                  value={item.certificateNumber ?? ""}
                />
              </div>
              <div>
                <Label>Fecha</Label>
                <Input
                  onChange={(e) =>
                    update(index, {
                      certificateDate: e.target.value || undefined,
                    })
                  }
                  type="date"
                  value={item.certificateDate ?? ""}
                />
              </div>
              <div>
                <Label>Jurisdicción</Label>
                <Input
                  onChange={(e) =>
                    update(index, { jurisdiction: e.target.value })
                  }
                  value={item.jurisdiction ?? ""}
                />
              </div>
              <div>
                <Label>Régimen</Label>
                <Input
                  onChange={(e) => update(index, { regime: e.target.value })}
                  value={item.regime ?? ""}
                />
              </div>
              <div>
                <Label>Base imponible</Label>
                <Input
                  min="0"
                  onChange={(e) =>
                    update(index, {
                      taxBase:
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                    })
                  }
                  step="0.01"
                  type="number"
                  value={item.taxBase ?? ""}
                />
              </div>
              <div>
                <Label>Alícuota (%)</Label>
                <Input
                  max="100"
                  min="0"
                  onChange={(e) =>
                    update(index, {
                      rate:
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                    })
                  }
                  step="0.01"
                  type="number"
                  value={item.rate ?? ""}
                />
              </div>
            </div>
            <div>
              <Label>Referencia del comprobante</Label>
              <Input
                onChange={(e) =>
                  update(index, { certificateReference: e.target.value })
                }
                value={item.certificateReference ?? ""}
              />
            </div>
            <div className="space-y-1">
              <Label>Adjuntar certificado</Label>
              <Input
                accept="application/pdf,image/png,image/jpeg"
                disabled={uploadingIndex !== null}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    await upload(index, file);
                  }
                }}
                type="file"
              />
              {uploadingIndex === index && (
                <p className="text-muted-foreground text-xs">Cargando...</p>
              )}
              {uploadingIndex !== index && item.certificateFileName && (
                <p className="text-muted-foreground text-xs">
                  {item.certificateFileName}
                </p>
              )}
            </div>
            <div>
              <Label>Observaciones</Label>
              <Input
                onChange={(e) => update(index, { notes: e.target.value })}
                value={item.notes ?? ""}
              />
            </div>
          </details>
          <Button
            disabled={uploadingIndex !== null}
            onClick={() =>
              onChange(items.filter((_, position) => position !== index))
            }
            size="sm"
            type="button"
            variant="ghost"
          >
            Quitar retención
          </Button>
        </div>
      ))}
      {items.length > 0 && (
        <div className="space-y-1 text-sm">
          <div className="flex justify-between">
            <span>Total retenido</span>
            <span>{formatCurrency(total, currency)}</span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>Total aplicado a la deuda</span>
            <span>{formatCurrency(received + credit + total, currency)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
