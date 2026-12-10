"use client";

import {
  CalendarBlankIcon,
  EnvelopeIcon,
  MapPinIcon,
  PhoneIcon,
  TagIcon,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { CustomerOpenReceivablesSection } from "@/components/collections/pre-sale-customer-account";
import { AddCustomerDialog } from "@/components/customers/add-customer-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getCustomerTaxConditionLabel } from "@/modules/customers/tax-conditions";
import type { Customer } from "@/modules/customers/types";
import type { PriceLevel } from "@/modules/price-levels/types";
import type { SalesPriceList } from "@/modules/sales-price-lists/types";

/**
 * Formats a phone number for WhatsApp URL
 * Removes all non-digit characters and ensures it starts with country code
 */
function formatPhoneForWhatsApp(phone: string): string {
  // Remove all non-digit characters
  const digitsOnly = phone.replace(/\D/g, "");

  // If it doesn't start with country code (assuming Argentina +54), add it
  if (!digitsOnly.startsWith("54") && digitsOnly.length >= 10) {
    return `54${digitsOnly}`;
  }

  return digitsOnly;
}

const HAS_DIGIT = /\d/;

function CustomerPhoneActions({ phone }: { phone: string | null }) {
  const dialNumber = phone?.replace(/[^\d+]/g, "") ?? "";
  if (!HAS_DIGIT.test(dialNumber)) {
    return (
      <p className="text-muted-foreground text-sm">Teléfono no informado</p>
    );
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        <PhoneIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="break-all">{phone}</span>
      </div>
      <div className="flex flex-wrap gap-1">
        <Button asChild className="min-h-11" size="sm" variant="outline">
          <a href={`tel:${dialNumber}`}>
            <PhoneIcon className="mr-1.5 size-4" /> Llamar
          </a>
        </Button>
        <Button
          asChild
          className="min-h-11 bg-[#25D366] hover:bg-[#20BA5A]"
          size="sm"
        >
          <a
            href={`https://wa.me/${formatPhoneForWhatsApp(phone ?? "")}`}
            rel="noopener noreferrer"
            target="_blank"
          >
            <WhatsappLogo className="mr-1.5 h-4 w-4" weight="fill" />
            WhatsApp
          </a>
        </Button>
      </div>
    </div>
  );
}

type CustomerInfoCardProps = {
  customer: Customer;
  orgSlug: string;
  createdAt: string;
  updatedAt: string | null;
  mapsLink: string | null;
  assignedPriceList?: SalesPriceList | null;
  canReadCollections?: boolean;
  assignedPriceLevel?: PriceLevel | null;
};

function CustomerPriceLevelInfo({
  level,
  assignedId,
}: {
  level?: PriceLevel | null;
  assignedId: Customer["price_level_id"];
}) {
  return (
    <div className="space-y-3">
      <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
        Nivel de margen
      </p>
      {level ? (
        <div className="flex items-center gap-2 text-sm">
          <TagIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="font-medium">
            {level.name} · {level.margin}%
          </span>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          {assignedId
            ? "Nivel asignado no disponible"
            : "Margen de cada producto"}
        </p>
      )}
    </div>
  );
}

export function CustomerInfoCard({
  customer,
  orgSlug,
  createdAt,
  updatedAt,
  mapsLink,
  assignedPriceList,
  canReadCollections = false,
  assignedPriceLevel,
}: CustomerInfoCardProps) {
  const router = useRouter();

  const taxConditionLabel =
    getCustomerTaxConditionLabel(customer.tax_condition) ??
    customer.tax_condition ??
    "No informada";

  return (
    <Card className="lg:sticky lg:top-4">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="text-lg">Información del Cliente</CardTitle>
          <CardDescription>Datos fiscales y de contacto</CardDescription>
        </div>
        <AddCustomerDialog
          customer={customer}
          onUpdated={() => router.refresh()}
          orgSlug={orgSlug}
          trigger={
            <Button size="sm" variant="outline">
              Editar
            </Button>
          }
        />
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Basic Info */}
        <div className="space-y-3">
          <div>
            <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
              Número de cliente
            </p>
            <p className="font-medium text-sm">
              {customer.client_number || "—"}
            </p>
          </div>

          <div>
            <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
              Razón social
            </p>
            <p className="font-medium text-sm">{customer.business_name}</p>
            {customer.fantasy_name && (
              <p className="text-muted-foreground text-sm">
                {customer.fantasy_name}
              </p>
            )}
          </div>

          <div>
            <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
              CUIT
            </p>
            <p className="text-sm">{customer.cuit || "CUIT no informado"}</p>
          </div>

          <div>
            <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
              Condición fiscal
            </p>
            <p className="text-sm">{taxConditionLabel}</p>
          </div>
          <div>
            <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
              Rubro comercial
            </p>
            <p className="text-sm">{customer.rubro || "No informado"}</p>
          </div>
        </div>

        <Separator />

        <section aria-label="Deudas de cuenta corriente" className="space-y-3">
          <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
            Deudas de cuenta corriente
          </p>
          <p className="text-muted-foreground text-xs">
            Facturas pendientes visibles para tu usuario. Los saldos a favor
            figuran por separado y no se descuentan aquí.
          </p>
          <CustomerOpenReceivablesSection
            canReadCollections={canReadCollections}
            compact
            customerId={customer.id}
            customerName={customer.fantasy_name || customer.business_name}
            orgSlug={orgSlug}
          />
        </section>

        <Separator />

        {/* Contact - Mobile Optimized with Action Buttons */}
        <div className="space-y-3">
          <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
            Contacto
          </p>

          {customer.email ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                <EnvelopeIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{customer.email}</span>
              </div>
              <Button asChild size="sm" variant="outline">
                <a href={`mailto:${customer.email}`}>Email</a>
              </Button>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">Email no informado</p>
          )}

          <CustomerPhoneActions phone={customer.phone} />
        </div>

        <Separator />

        {/* Address */}
        <div className="space-y-3">
          <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
            Domicilio
          </p>
          {customer.address ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2 text-sm">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p>{customer.address}</p>
                  {customer.city && (
                    <p className="text-muted-foreground">{customer.city}</p>
                  )}
                  {customer.province && (
                    <p className="text-muted-foreground">{customer.province}</p>
                  )}
                  {customer.postal_code && (
                    <p className="text-muted-foreground">
                      Código postal: {customer.postal_code}
                    </p>
                  )}
                </div>
              </div>
              {mapsLink && (
                <Button asChild className="w-full" size="sm" variant="outline">
                  <a href={mapsLink} rel="noreferrer" target="_blank">
                    <MapPinIcon className="mr-2 h-4 w-4" />
                    Abrir en Maps
                  </a>
                </Button>
              )}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Dirección no informada
            </p>
          )}
        </div>

        <Separator />

        <CustomerPriceLevelInfo
          assignedId={customer.price_level_id}
          level={assignedPriceLevel}
        />

        <div className="space-y-3">
          <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
            Lista especial
          </p>
          {assignedPriceList ? (
            <div className="flex items-center gap-2 text-sm">
              <TagIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="font-medium">{assignedPriceList.name}</span>
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              Sin ajuste adicional
            </p>
          )}
        </div>

        <Separator className="hidden lg:block" />

        {/* Dates - Hide on mobile to save space */}
        <div className="hidden space-y-4 lg:block">
          <div className="flex items-start gap-2">
            <CalendarBlankIcon className="mt-0.5 h-4 w-4 text-muted-foreground" />
            <div>
              <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
                Cliente desde
              </p>
              <p className="text-sm">{createdAt}</p>
            </div>
          </div>

          {updatedAt && (
            <div className="flex items-start gap-2">
              <CalendarBlankIcon className="mt-0.5 h-4 w-4 text-muted-foreground" />
              <div>
                <p className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wide">
                  Última modificación
                </p>
                <p className="text-sm">{updatedAt}</p>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
