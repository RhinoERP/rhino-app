"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MolinosKind } from "@/modules/integrations/molinos/format";

const FILE_NAME = /filename="([^"]+)"/;
const REASONS = [
  ["001", "Cerrado"],
  ["002", "Pasar más tarde"],
  ["003", "Sin dinero"],
  ["004", "Tiene mercadería"],
  ["005", "Otros"],
] as const;
type Option = { id: string; name: string };

export function MolinosExportPanel({
  orgSlug,
  provider = "molinos",
}: {
  orgSlug: string;
  provider?: "molinos" | "pernod";
}) {
  const [date, setDate] = useState(
    new Date().toLocaleDateString("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
    })
  );
  const [kind, setKind] = useState<MolinosKind>("sal");
  const [environment, setEnvironment] = useState<"develop" | "secure">(
    "develop"
  );
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);
  const [productionConfirmed, setProductionConfirmed] = useState(false);
  const [options, setOptions] = useState<{
    customers: Option[];
    sellers: Option[];
  }>({ customers: [], sellers: [] });
  const [customerId, setCustomerId] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [reason, setReason] = useState("001");
  const base = `/api/org/${encodeURIComponent(orgSlug)}/integraciones/${provider}`;
  const url = `${base}?kind=${kind}&date=${date}`;

  useEffect(() => {
    fetch(`${base}/no-compra`)
      .then((response) => {
        if (!response.ok) {
          throw new Error("No se pudieron cargar clientes y vendedores");
        }
        return response.json();
      })
      .then(setOptions)
      .catch(() => setOptions({ customers: [], sellers: [] }));
  }, [base]);

  const download = async () => {
    setStatus("");
    try {
      const response = await fetch(url);
      if (!response.ok) {
        setStatus(
          (await response.json()).error ?? "No se pudo generar el archivo"
        );
        return;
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
    } catch {
      setStatus("No se pudo descargar el archivo");
    }
  };

  const upload = async () => {
    if (environment === "secure" && !productionConfirmed) {
      return;
    }
    setSending(true);
    setStatus("");
    try {
      const response = await fetch(`${url}&environment=${environment}`, {
        method: "POST",
      });
      const result = await response.json();
      setStatus(
        response.ok
          ? `Procesado ${result.file}: importación ${result.importNumber}, ${result.rows} líneas`
          : (result.error ?? "Error de importación")
      );
    } catch {
      setStatus("No se pudo conectar con la API");
    } finally {
      setSending(false);
    }
  };

  const recordNoPurchase = async () => {
    setStatus("");
    try {
      const response = await fetch(`${base}/no-compra`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, sellerId, reason, date }),
      });
      const result = await response.json();
      setStatus(
        response.ok
          ? "Motivo de no compra guardado"
          : (result.error ?? "No se pudo guardar")
      );
    } catch {
      setStatus("No se pudo registrar el motivo");
    }
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <label htmlFor="molinos-date">
        Fecha final del acumulado semanal (lunes a fecha elegida)
      </label>
      <Input
        id="molinos-date"
        onChange={(event) => {
          setDate(event.target.value);
          setProductionConfirmed(false);
        }}
        type="date"
        value={date}
      />
      <label htmlFor="molinos-kind">Archivo</label>
      <select
        className="rounded-md border bg-background p-2"
        id="molinos-kind"
        onChange={(event) => {
          setKind(event.target.value as MolinosKind);
          setProductionConfirmed(false);
        }}
        value={kind}
      >
        <option value="pop">POP · clientes</option>
        <option value="zon">ZON · vendedores</option>
        <option value="sto">STO · stock</option>
        <option value="sal">SAL · ventas</option>
        <option value="mnc">MNC · no compra</option>
      </select>
      <label htmlFor="molinos-environment">Entorno de envío</label>
      <select
        className="rounded-md border bg-background p-2"
        id="molinos-environment"
        onChange={(event) => {
          setEnvironment(event.target.value as "develop" | "secure");
          setProductionConfirmed(false);
        }}
        value={environment}
      >
        <option value="develop">Pruebas (develop)</option>
        <option value="secure">Producción (secure)</option>
      </select>
      {environment === "secure" && (
        <label className="flex items-start gap-2 text-sm">
          <input
            checked={productionConfirmed}
            onChange={(event) => setProductionConfirmed(event.target.checked)}
            type="checkbox"
          />
          Confirmo que este archivo reemplazará los datos de la semana en
          producción.
        </label>
      )}
      <div className="flex gap-3">
        <Button onClick={download} type="button" variant="outline">
          Descargar TXT
        </Button>
        <Button
          disabled={
            sending || (environment === "secure" && !productionConfirmed)
          }
          onClick={upload}
          type="button"
        >
          {sending ? "Procesando..." : "Ingresar y procesar"}
        </Button>
      </div>
      <div className="space-y-3 rounded-md border p-4">
        <h2 className="font-medium">Registrar motivo de no compra</h2>
        <p className="text-muted-foreground text-sm">
          Solo registrar un motivo real; no se deduce de visitas sin venta.
        </p>
        <select
          aria-label="Cliente"
          className="w-full rounded-md border bg-background p-2"
          onChange={(event) => setCustomerId(event.target.value)}
          value={customerId}
        >
          <option value="">Seleccionar cliente</option>
          {options.customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Vendedor"
          className="w-full rounded-md border bg-background p-2"
          onChange={(event) => setSellerId(event.target.value)}
          value={sellerId}
        >
          <option value="">Seleccionar vendedor</option>
          {options.sellers.map((seller) => (
            <option key={seller.id} value={seller.id}>
              {seller.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Motivo"
          className="w-full rounded-md border bg-background p-2"
          onChange={(event) => setReason(event.target.value)}
          value={reason}
        >
          {REASONS.map(([code, name]) => (
            <option key={code} value={code}>
              {code} · {name}
            </option>
          ))}
        </select>
        <Button
          disabled={!(customerId && sellerId)}
          onClick={recordNoPurchase}
          type="button"
          variant="outline"
        >
          Guardar motivo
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
