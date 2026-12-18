"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { MolinosKind } from "@/modules/integrations/molinos/format";
import {
  type IntegrationFeedback,
  IntegrationMessage,
  responseError,
} from "./integration-feedback";
import { NoPurchaseCard } from "./no-purchase-card";

const FILE_NAME = /filename="([^"]+)"/;
const HINTS: Record<MolinosKind, string> = {
  pop: "Maestro de clientes a la fecha elegida.",
  zon: "Maestro de vendedores a la fecha elegida.",
  sto: "Saldo de stock a la fecha elegida.",
  sal: "Ventas acumuladas desde el lunes de esa semana hasta la fecha elegida.",
  mnc: "Motivos de no compra registrados desde el lunes hasta la fecha elegida.",
};
export function MolinosExportPanel({
  orgSlug,
  provider = "molinos",
}: {
  orgSlug: string;
  provider?: "molinos" | "pernod";
}) {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const [date, setDate] = useState(today);
  const [kind, setKind] = useState<MolinosKind>("sal");
  const [environment, setEnvironment] = useState<"develop" | "secure">(
    "develop"
  );
  const [fileFeedback, setFileFeedback] = useState<IntegrationFeedback | null>(
    null
  );
  const [fileBusy, setFileBusy] = useState<"download" | "upload" | null>(null);
  const [savingVisit, setSavingVisit] = useState(false);
  const [productionConfirmed, setProductionConfirmed] = useState(false);
  const [downloadedFor, setDownloadedFor] = useState("");
  useEffect(() => {
    const invalidate = () => {
      setDownloadedFor("");
      setProductionConfirmed(false);
      setFileFeedback(null);
    };
    window.addEventListener("brand-settings-saved", invalidate);
    return () => window.removeEventListener("brand-settings-saved", invalidate);
  }, []);
  const base = `/api/org/${encodeURIComponent(orgSlug)}/integraciones/${provider}`;
  const url = `${base}?kind=${kind}&date=${date}`;
  const selection = `${kind}:${date}`;
  const previewReady = downloadedFor === selection;
  const busy = fileBusy !== null || savingVisit;

  const download = async () => {
    if (busy || !date) {
      return;
    }
    setFileBusy("download");
    setFileFeedback(null);
    setDownloadedFor("");
    setProductionConfirmed(false);
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(
          await responseError(response, "No se pudo generar el archivo")
        );
      }
      const content = await response.blob();
      const name =
        response.headers.get("Content-Disposition")?.match(FILE_NAME)?.[1] ??
        `${provider}.txt`;
      const href = URL.createObjectURL(content);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = name;
      anchor.click();
      URL.revokeObjectURL(href);
      setDownloadedFor(selection);
      setFileFeedback({
        type: "success",
        message: `Se descargó ${name}. Revisá los registros antes de enviarlo.`,
      });
    } catch (error) {
      setFileFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo descargar el TXT",
      });
    } finally {
      setFileBusy(null);
    }
  };

  const upload = async () => {
    if (
      busy ||
      !date ||
      (environment === "secure" && !(previewReady && productionConfirmed))
    ) {
      return;
    }
    setFileBusy("upload");
    setFileFeedback(null);
    try {
      const response = await fetch(`${url}&environment=${environment}`, {
        method: "POST",
      });
      if (!response.ok) {
        throw new Error(await responseError(response, "Error de importación"));
      }
      const result: { file: string; importNumber: number; rows: number } =
        await response.json();
      setFileFeedback({
        type: "success",
        message: `Procesado ${result.file} en ${environment}: importación ${result.importNumber}, ${result.rows} líneas.`,
      });
      setProductionConfirmed(false);
    } catch (error) {
      setFileFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo conectar con SIG ETL",
      });
    } finally {
      setFileBusy(null);
    }
  };

  return (
    <div className="grid max-w-6xl gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Generar y enviar archivo</CardTitle>
          <CardDescription>
            Descargá primero para revisar los datos. El envío a SIG ETL es una
            acción separada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="font-medium text-sm" htmlFor="sig-kind">
                Archivo
              </label>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                disabled={busy}
                id="sig-kind"
                onChange={(event) => {
                  setKind(event.target.value as MolinosKind);
                  setProductionConfirmed(false);
                  setFileFeedback(null);
                }}
                value={kind}
              >
                <option value="pop">POP · Clientes</option>
                <option value="zon">ZON · Vendedores</option>
                <option value="sto">STO · Stock</option>
                <option value="sal">SAL · Ventas</option>
                <option value="mnc">MNC · No compra</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="font-medium text-sm" htmlFor="sig-date">
                Fecha del archivo
              </label>
              <Input
                disabled={busy}
                id="sig-date"
                max={today}
                onChange={(event) => {
                  setDate(event.target.value);
                  setProductionConfirmed(false);
                  setFileFeedback(null);
                }}
                type="date"
                value={date}
              />
            </div>
          </div>
          <p className="text-muted-foreground text-sm">{HINTS[kind]}</p>
          <div className="space-y-2">
            <label className="font-medium text-sm" htmlFor="sig-environment">
              Destino del envío
            </label>
            <select
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              disabled={busy}
              id="sig-environment"
              onChange={(event) => {
                setEnvironment(event.target.value as "develop" | "secure");
                setProductionConfirmed(false);
                setFileFeedback(null);
              }}
              value={environment}
            >
              <option value="develop">Pruebas · develop</option>
              <option value="secure">Producción · secure</option>
            </select>
          </div>
          <div className="space-y-2 rounded-md border bg-muted/30 p-4 text-sm">
            <p className="font-medium">
              {environment === "secure"
                ? "Revisión obligatoria antes de producción"
                : "Envío de prueba"}
            </p>
            <p className="text-muted-foreground">
              Cada reenvío reemplaza los datos de esa semana y sucursal en el
              entorno elegido. Para producción, descargá esta selección, revisá
              el TXT y confirmá expresamente el reemplazo.
            </p>
            {environment === "secure" && (
              <label className="flex items-start gap-2">
                <input
                  checked={productionConfirmed}
                  className="mt-1"
                  disabled={!previewReady || busy}
                  onChange={(event) =>
                    setProductionConfirmed(event.target.checked)
                  }
                  type="checkbox"
                />
                Revisé el TXT descargado y confirmo su envío a producción.
              </label>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={!date || busy}
              loading={fileBusy === "download"}
              loadingText="Generando…"
              onClick={download}
              type="button"
              variant="outline"
            >
              Descargar TXT
            </Button>
            <Button
              disabled={
                !date ||
                busy ||
                (environment === "secure" &&
                  !(previewReady && productionConfirmed))
              }
              loading={fileBusy === "upload"}
              loadingText="Procesando…"
              onClick={upload}
              type="button"
            >
              Ingresar y procesar
            </Button>
          </div>
          <IntegrationMessage feedback={fileFeedback} />
        </CardContent>
      </Card>
      <NoPurchaseCard
        base={base}
        busy={busy}
        onSaved={() => {
          setDownloadedFor("");
          setProductionConfirmed(false);
          setFileFeedback(null);
        }}
        saving={savingVisit}
        setSaving={setSavingVisit}
        today={today}
      />
    </div>
  );
}
