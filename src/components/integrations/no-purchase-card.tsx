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
import {
  type IntegrationFeedback,
  IntegrationMessage,
  responseError,
} from "./integration-feedback";

const REASONS = [
  ["001", "Cerrado"],
  ["002", "Pasar más tarde"],
  ["003", "Sin dinero"],
  ["004", "Tiene mercadería"],
  ["005", "Otros"],
] as const;
type Option = { id: string; name: string };
type Options = { customers: Option[]; sellers: Option[] };
const EMPTY_OPTIONS: Options = { customers: [], sellers: [] };

async function fetchOptions(
  url: string,
  signal: AbortSignal
): Promise<Options> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(
      await responseError(
        response,
        "No se pudieron cargar clientes y vendedores"
      )
    );
  }
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== "object" ||
    !("customers" in data) ||
    !Array.isArray(data.customers) ||
    !("sellers" in data) ||
    !Array.isArray(data.sellers)
  ) {
    throw new Error("La lista de clientes y vendedores no es válida");
  }
  return data as Options;
}

export function NoPurchaseCard({
  base,
  today,
  busy,
  saving,
  setSaving,
  onSaved,
}: {
  base: string;
  today: string;
  busy: boolean;
  saving: boolean;
  setSaving: (value: boolean) => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(today);
  const [feedback, setFeedback] = useState<IntegrationFeedback | null>(null);
  const [options, setOptions] = useState<Options>(EMPTY_OPTIONS);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [reloadOptions, setReloadOptions] = useState(0);
  const [customerId, setCustomerId] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [reason, setReason] = useState("001");
  const optionsUrl = `${base}/no-compra?reload=${reloadOptions}`;
  const unavailable = busy || optionsLoading || !!optionsError;
  const hasOptions = options.customers.length > 0 && options.sellers.length > 0;
  const showEmptyOptions = !(optionsLoading || optionsError || hasOptions);

  useEffect(() => {
    const controller = new AbortController();
    setOptionsLoading(true);
    setOptionsError("");
    setCustomerId("");
    setSellerId("");
    fetchOptions(optionsUrl, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setOptions(data);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setOptions(EMPTY_OPTIONS);
          setCustomerId("");
          setSellerId("");
          setOptionsError(
            error instanceof Error
              ? error.message
              : "No se pudieron cargar clientes y vendedores"
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setOptionsLoading(false);
        }
      });
    return () => controller.abort();
  }, [optionsUrl]);

  const recordNoPurchase = async () => {
    if (unavailable || !date || !customerId || !sellerId) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch(`${base}/no-compra`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, sellerId, reason, date }),
      });
      if (!response.ok) {
        throw new Error(
          await responseError(response, "No se pudo guardar el motivo")
        );
      }
      setFeedback({
        type: "success",
        message:
          "Motivo guardado. Si ya descargaste MNC, volvé a generarlo antes de enviarlo.",
      });
      onSaved();
    } catch (error) {
      setFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo guardar el motivo",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Registrar no compra</CardTitle>
        <CardDescription>
          Solo registrar una visita real. MNC no se deduce automáticamente de la
          falta de ventas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {optionsError && (
          <div className="space-y-2">
            <IntegrationMessage
              feedback={{ type: "error", message: optionsError }}
            />
            <Button
              onClick={() => setReloadOptions((current) => current + 1)}
              size="sm"
              type="button"
              variant="outline"
            >
              Reintentar carga
            </Button>
          </div>
        )}
        {optionsLoading && (
          <output className="text-muted-foreground text-sm">
            Cargando clientes y vendedores…
          </output>
        )}
        {showEmptyOptions && (
          <p className="text-muted-foreground text-sm">
            No hay clientes o vendedores configurados para registrar motivos.
          </p>
        )}
        <div className="space-y-2">
          <label className="font-medium text-sm" htmlFor="sig-visit-date">
            Fecha de la visita
          </label>
          <Input
            disabled={unavailable}
            id="sig-visit-date"
            max={today}
            onChange={(event) => {
              setDate(event.target.value);
              setFeedback(null);
            }}
            type="date"
            value={date}
          />
        </div>
        <div className="space-y-2">
          <label className="font-medium text-sm" htmlFor="sig-customer">
            Cliente
          </label>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            disabled={unavailable}
            id="sig-customer"
            onChange={(event) => {
              setCustomerId(event.target.value);
              setFeedback(null);
            }}
            value={customerId}
          >
            <option value="">Seleccionar cliente</option>
            {options.customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="font-medium text-sm" htmlFor="sig-seller">
            Vendedor
          </label>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            disabled={unavailable}
            id="sig-seller"
            onChange={(event) => {
              setSellerId(event.target.value);
              setFeedback(null);
            }}
            value={sellerId}
          >
            <option value="">Seleccionar vendedor</option>
            {options.sellers.map((seller) => (
              <option key={seller.id} value={seller.id}>
                {seller.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="font-medium text-sm" htmlFor="sig-reason">
            Motivo
          </label>
          <select
            className="h-9 w-full rounded-md border bg-background px-3 text-sm"
            disabled={unavailable}
            id="sig-reason"
            onChange={(event) => {
              setReason(event.target.value);
              setFeedback(null);
            }}
            value={reason}
          >
            {REASONS.map(([code, name]) => (
              <option key={code} value={code}>
                {code} · {name}
              </option>
            ))}
          </select>
        </div>
        <Button
          disabled={unavailable || !(customerId && sellerId && date)}
          loading={saving}
          loadingText="Guardando…"
          onClick={recordNoPurchase}
          type="button"
          variant="outline"
        >
          Guardar motivo
        </Button>
        <IntegrationMessage feedback={feedback} />
      </CardContent>
    </Card>
  );
}
