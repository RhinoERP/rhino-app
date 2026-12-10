"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MoetKind } from "@/modules/integrations/moet/csv";

const FILENAME = /filename="([^"]+)"/;

export function MoetExportPanel({ orgSlug }: { orgSlug: string }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState<MoetKind>("SO");
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);
  const url = `/api/org/${encodeURIComponent(orgSlug)}/integraciones/moet?kind=${kind}&date=${date}`;

  const download = async () => {
    setStatus("");
    const response = await fetch(url);
    if (!response.ok) {
      setStatus(
        (await response.json()).error ?? "No se pudo generar el archivo"
      );
      return;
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
  };

  const upload = async () => {
    setSending(true);
    setStatus("");
    try {
      const response = await fetch(url, { method: "POST" });
      const result = await response.json();
      setStatus(
        response.ok
          ? `Enviado: ${result.uploaded}`
          : (result.error ?? "Error de envío")
      );
    } catch {
      setStatus("No se pudo conectar con el servidor");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex max-w-lg flex-col gap-4">
      <label htmlFor="moet-date">Fecha del archivo</label>
      <Input
        id="moet-date"
        onChange={(event) => setDate(event.target.value)}
        type="date"
        value={date}
      />
      <label htmlFor="moet-kind">Archivo</label>
      <select
        className="rounded-md border bg-background p-2"
        id="moet-kind"
        onChange={(event) => setKind(event.target.value as MoetKind)}
        value={kind}
      >
        <option value="SO">Sell-out (acumulado mensual)</option>
        <option value="ST">Stock (cierre mensual)</option>
        <option value="VE">Vendedores</option>
      </select>
      <div className="flex gap-3">
        <Button onClick={download} type="button" variant="outline">
          Descargar CSV
        </Button>
        <Button disabled={sending} onClick={upload} type="button">
          {sending ? "Enviando..." : "Enviar al FTP"}
        </Button>
      </div>
      {status && (
        <p aria-live="polite" className="text-sm">
          {status}
        </p>
      )}
    </div>
  );
}
