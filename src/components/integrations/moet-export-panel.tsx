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
import type { MoetKind } from "@/modules/integrations/moet/csv";
import {
  type IntegrationFeedback,
  IntegrationMessage,
  responseError,
} from "./integration-feedback";

const FILENAME = /filename="([^"]+)"/;
const HINTS: Record<MoetKind, string> = {
  SO: "Ventas acumuladas desde el primer día del mes hasta la fecha elegida.",
  ST: "Stock al cierre del mes seleccionado. Verificá el saldo contra el inventario real.",
  VE: "Maestro de vendedores para la fecha elegida.",
};

export function MoetExportPanel({ orgSlug }: { orgSlug: string }) {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const [date, setDate] = useState(today);
  const [kind, setKind] = useState<MoetKind>("SO");
  const [feedback, setFeedback] = useState<IntegrationFeedback | null>(null);
  const [busy, setBusy] = useState<"download" | "upload" | null>(null);
  const [downloadedFor, setDownloadedFor] = useState("");
  const [reviewed, setReviewed] = useState(false);
  useEffect(() => {
    const invalidate = () => {
      setDownloadedFor("");
      setReviewed(false);
      setFeedback(null);
    };
    window.addEventListener("brand-settings-saved", invalidate);
    return () => window.removeEventListener("brand-settings-saved", invalidate);
  }, []);
  const selection = `${kind}:${date}`;
  const previewReady = downloadedFor === selection;
  const url = `/api/org/${encodeURIComponent(orgSlug)}/integraciones/moet?kind=${kind}&date=${date}`;

  const download = async () => {
    if (busy || !date) {
      return;
    }
    setBusy("download");
    setFeedback(null);
    setDownloadedFor("");
    setReviewed(false);
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(
          await responseError(response, "No se pudo generar el CSV")
        );
      }
      const blob = await response.blob();
      const name =
        response.headers.get("Content-Disposition")?.match(FILENAME)?.[1] ??
        "moet.csv";
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = name;
      anchor.click();
      URL.revokeObjectURL(href);
      setDownloadedFor(selection);
      setFeedback({
        type: "success",
        message: `Se descargó ${name}. Revisá su contenido antes de enviarlo.`,
      });
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo descargar el CSV",
      });
    } finally {
      setBusy(null);
    }
  };

  const upload = async () => {
    if (busy || !date || !previewReady || !reviewed) {
      return;
    }
    setBusy("upload");
    setFeedback(null);
    try {
      const response = await fetch(url, { method: "POST" });
      if (!response.ok) {
        throw new Error(
          await responseError(response, "No se pudo enviar al FTP")
        );
      }
      const result: { uploaded: string } = await response.json();
      setFeedback({
        type: "success",
        message: `Enviado al FTP: ${result.uploaded}.`,
      });
      setReviewed(false);
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error ? error.message : "No se pudo enviar al FTP",
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Preparar archivo</CardTitle>
        <CardDescription>
          Elegí el archivo y la fecha. La descarga permite revisarlo sin
          enviarlo.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="font-medium text-sm" htmlFor="moet-kind">
              Archivo
            </label>
            <select
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              disabled={busy !== null}
              id="moet-kind"
              onChange={(event) => {
                setKind(event.target.value as MoetKind);
                setReviewed(false);
                setFeedback(null);
              }}
              value={kind}
            >
              <option value="SO">SO · Sell-out</option>
              <option value="ST">ST · Stock</option>
              <option value="VE">VE · Vendedores</option>
            </select>
          </div>
          <div className="space-y-2">
            <label className="font-medium text-sm" htmlFor="moet-date">
              Fecha del archivo
            </label>
            <Input
              disabled={busy !== null}
              id="moet-date"
              max={today}
              onChange={(event) => {
                setDate(event.target.value);
                setReviewed(false);
                setFeedback(null);
              }}
              type="date"
              value={date}
            />
          </div>
        </div>
        <p className="text-muted-foreground text-sm">{HINTS[kind]}</p>
        <div className="space-y-3 rounded-md border bg-muted/30 p-4">
          <p className="font-medium text-sm">Antes de enviar al FTP</p>
          <p className="text-muted-foreground text-sm">
            Descargá el CSV de esta selección y verificá códigos, cantidades y
            precios. Cambiar el archivo o la fecha requiere una nueva descarga.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input
              checked={reviewed}
              className="mt-1"
              disabled={!previewReady || busy !== null}
              onChange={(event) => setReviewed(event.target.checked)}
              type="checkbox"
            />
            Revisé el CSV descargado y confirmo su envío.
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            disabled={!date || busy !== null}
            loading={busy === "download"}
            loadingText="Generando…"
            onClick={download}
            type="button"
            variant="outline"
          >
            Descargar CSV
          </Button>
          <Button
            disabled={!(date && previewReady && reviewed) || busy !== null}
            loading={busy === "upload"}
            loadingText="Enviando…"
            onClick={upload}
            type="button"
          >
            Enviar al FTP
          </Button>
        </div>
        <IntegrationMessage feedback={feedback} />
      </CardContent>
    </Card>
  );
}
