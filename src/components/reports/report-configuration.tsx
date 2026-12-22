"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { updateOrgSettingsAction } from "@/modules/organizations/actions/update-org-settings.action";
import {
  getDashboardAction,
  getReportConfigurationAction,
} from "@/modules/reports/dashboard.actions";
import type { DashboardData } from "@/modules/reports/dashboard.service";
import {
  type ReportExclusions,
  setReportExclusion,
} from "@/modules/reports/exclusions";
import { DashboardDeliveryBox } from "./dashboard-delivery-box";
import { DashboardGoalsDialog } from "./dashboard-goals-dialog";

type Config = Extract<
  Awaited<ReturnType<typeof getReportConfigurationAction>>,
  { success: true }
>;
const PAGE_SIZE = 30;

export function ReportExclusionSwitch({
  id,
  label,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <Switch
        checked={checked}
        disabled={disabled}
        id={id}
        onCheckedChange={onCheckedChange}
      />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

export function ReportConfiguration({ orgSlug }: { orgSlug: string }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [draft, setDraft] = useState<ReportExclusions | null>(null);
  const [salesByDispatch, setSalesByDispatch] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const requestId = useRef(0);
  const load = useCallback(
    async (syncDraft = false) => {
      requestId.current += 1;
      const id = requestId.current;
      const [settings, goals] = await Promise.all([
        getReportConfigurationAction(orgSlug),
        getDashboardAction(orgSlug, {}),
      ]);
      if (id !== requestId.current) {
        return;
      }
      if (!settings.success) {
        setError(settings.error);
        return;
      }
      setConfig(settings);
      if (syncDraft) {
        setDraft(settings.exclusions);
        setSalesByDispatch(settings.salesByDispatch);
      }
      if (goals.success) {
        setDashboard(goals.data);
      }
      setError("");
    },
    [orgSlug]
  );
  useEffect(() => {
    load(true);
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  const customers = useMemo(
    () =>
      config?.customers.filter((c) =>
        c.name
          .toLocaleLowerCase("es")
          .includes(query.trim().toLocaleLowerCase("es"))
      ) ?? [],
    [config, query]
  );
  const pages = Math.max(1, Math.ceil(customers.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const toggle = (
    key: keyof ReportExclusions,
    id: string,
    checked: boolean
  ) => {
    setDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return setReportExclusion(prev, key, id, checked);
    });
  };
  if (error) {
    return <p className="rounded-xl border p-4 text-destructive">{error}</p>;
  }
  if (!(config && draft)) {
    return <Skeleton className="h-72 rounded-xl" />;
  }
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-xl">Configuración de reportes</h2>
      </div>
      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Fecha para contabilizar las ventas</h3>
        <ReportExclusionSwitch
          checked={salesByDispatch}
          disabled={saving}
          id="report-sales-by-dispatch"
          label="Usar la fecha de despacho en lugar de la fecha de venta"
          onCheckedChange={setSalesByDispatch}
        />
        <p className="text-muted-foreground text-sm">
          {salesByDispatch
            ? "Solo se cuentan ventas despachadas o entregadas con fecha de despacho registrada, según la hora de Argentina."
            : "Las ventas se cuentan por su fecha de venta, aunque todavía no se hayan despachado."}
        </p>
        <p className="text-muted-foreground text-sm">
          El criterio rige para toda la organización, incluidos el tablero, el
          avance de objetivos y los períodos anteriores de los reportes de
          ventas. No modifica comprobantes, cobranzas ni reportes fiscales.
        </p>
        <Button
          disabled={saving || salesByDispatch === config.salesByDispatch}
          onClick={async () => {
            setSaving(true);
            try {
              const result = await updateOrgSettingsAction(orgSlug, {
                report_sales_by_dispatch: salesByDispatch,
              });
              if (!result.success) {
                toast.error(result.error);
                return;
              }
              toast.success("Criterio de ventas guardado.");
              await load();
            } catch {
              toast.error("No se pudo guardar el criterio de ventas.");
            } finally {
              setSaving(false);
            }
          }}
        >
          Guardar criterio
        </Button>
      </section>
      <div>
        <p className="text-muted-foreground text-sm">
          Las exclusiones se aplican al tablero comercial y a los reportes de
          clientes, ventas y cobranzas, también en los períodos comparados. No
          borran datos ni modifican ventas.
        </p>
      </div>
      <section className="space-y-2 rounded-xl border p-4">
        <h3 className="font-semibold">Objetivos del tablero comercial</h3>
        <p className="text-muted-foreground text-sm">
          Configurá unidades, puntos de venta, KG, cajas y proveedores por zona.
        </p>
        <Button
          disabled={!dashboard}
          onClick={() => setGoalsOpen(true)}
          variant="outline"
        >
          Editar objetivos
        </Button>
      </section>
      <section className="space-y-2 rounded-xl border p-4">
        <h3 className="font-semibold">Envíos por WhatsApp</h3>
        <DashboardDeliveryBox
          isManager
          orgSlug={orgSlug}
          sellers={config.sellers}
        />
      </section>
      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Zonas excluidas</h3>
        <p className="text-muted-foreground text-sm">
          Una zona corresponde al vendedor asignado a sus clientes.
        </p>
        {config.sellers.map((seller) => (
          <ReportExclusionSwitch
            checked={draft.report_excluded_seller_ids.includes(seller.id)}
            disabled={saving}
            id={`exclude-seller-${seller.id}`}
            key={seller.id}
            label={`Excluir ${seller.name}`}
            onCheckedChange={(checked) =>
              toggle("report_excluded_seller_ids", seller.id, checked)
            }
          />
        ))}
      </section>
      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Clientes excluidos</h3>
        <Input
          aria-label="Buscar clientes para excluir"
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
          placeholder="Buscar cliente..."
          value={query}
        />
        <p className="text-muted-foreground text-xs">
          {customers.length} clientes ·{" "}
          {draft.report_excluded_customer_ids.length} excluidos individualmente
        </p>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {customers
            .slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
            .map((customer) => (
              <ReportExclusionSwitch
                checked={draft.report_excluded_customer_ids.includes(
                  customer.id
                )}
                disabled={saving}
                id={`exclude-customer-${customer.id}`}
                key={customer.id}
                label={customer.name}
                onCheckedChange={(checked) =>
                  toggle("report_excluded_customer_ids", customer.id, checked)
                }
              />
            ))}
        </div>
        {pages > 1 ? (
          <nav
            aria-label="Páginas de clientes para excluir"
            className="flex items-center gap-2"
          >
            <Button
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
              size="sm"
              variant="outline"
            >
              Anterior
            </Button>
            <span className="text-sm">
              Página {currentPage} de {pages}
            </span>
            <Button
              disabled={currentPage === pages}
              onClick={() => setPage(currentPage + 1)}
              size="sm"
              variant="outline"
            >
              Siguiente
            </Button>
          </nav>
        ) : null}
      </section>
      <Button
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          try {
            const result = await updateOrgSettingsAction(orgSlug, draft);
            if (!result.success) {
              toast.error(result.error);
              return;
            }
            toast.success("Exclusiones guardadas.");
            await load();
          } catch {
            toast.error("No se pudieron guardar las exclusiones.");
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? "Guardando…" : "Guardar exclusiones"}
      </Button>
      {dashboard ? (
        <DashboardGoalsDialog
          data={dashboard}
          onOpenChange={setGoalsOpen}
          onSaved={() => load()}
          open={goalsOpen}
          orgSlug={orgSlug}
          sellers={config.sellers}
        />
      ) : null}
    </div>
  );
}
