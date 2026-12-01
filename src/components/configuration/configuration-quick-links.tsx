"use client";

import {
  ArrowRightIcon,
  CalendarCheckIcon,
  EnvelopeSimpleIcon,
  FoldersIcon,
  LightningIcon,
  PercentIcon,
  ReceiptIcon,
  ShoppingCartSimpleIcon,
  UserGearIcon,
  UsersIcon,
  WarehouseIcon,
  WhatsappLogo,
} from "@phosphor-icons/react";
import Link from "next/link";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { isOrganizationModuleEnabled } from "@/modules/organizations/utils/module-flags";

type QuickLink = {
  title: string;
  description: string;
  icon: typeof UsersIcon;
  href: string;
  module?: "pos" | "accounting" | "whatsapp";
};

type ConfigurationQuickLinksProps = {
  orgSlug: string;
  posEnabled: boolean;
  accountingEnabled: boolean;
  whatsappEnabled: boolean;
};

export function ConfigurationQuickLinks({
  orgSlug,
  posEnabled,
  accountingEnabled,
  whatsappEnabled,
}: ConfigurationQuickLinksProps) {
  const quickLinks: QuickLink[] = [
    {
      title: "Administrar Depósitos",
      description:
        "Creá depósitos, definí sus canales y asigná el acceso de los usuarios",
      icon: WarehouseIcon,
      href: `/org/${orgSlug}/configuracion/depositos`,
    },
    {
      title: "Gestionar Miembros",
      description:
        "Invita nuevos miembros, gestiona roles y permisos de usuarios",
      icon: UsersIcon,
      href: `/org/${orgSlug}/configuracion/miembros`,
    },
    {
      title: "Configurar Roles",
      description: "Crea y edita roles personalizados con permisos específicos",
      icon: UserGearIcon,
      href: `/org/${orgSlug}/configuracion/roles`,
    },
    {
      title: "Organizar Categorías",
      description: "Administra las categorías y subcategorías de tus productos",
      icon: FoldersIcon,
      href: `/org/${orgSlug}/configuracion/categorias`,
    },
    {
      title: "Descuentos",
      description:
        "Configurá los descuentos de compra y la base del costo operativo",
      icon: PercentIcon,
      href: `/org/${orgSlug}/configuracion/descuentos`,
    },
    {
      title: "Contabilidad",
      description:
        "Activa la integración contable y define el comportamiento de notas de crédito",
      icon: ReceiptIcon,
      href: `/org/${orgSlug}/configuracion/contabilidad`,
      module: "accounting",
    },
    {
      title: "Venta Directa",
      description: "Define impuesto favorito y recargo para consumidor final",
      icon: ShoppingCartSimpleIcon,
      href: `/org/${orgSlug}/configuracion/venta-directa`,
      module: "pos",
    },
    {
      title: "Configurar Cajas POS",
      description: "Crea terminales de caja para operar venta directa",
      icon: ReceiptIcon,
      href: `/org/${orgSlug}/configuracion/terminales-pos`,
      module: "pos",
    },
    {
      title: "Comprobantes",
      description:
        "Configurá la numeración automática y formato de remitos y documentos",
      icon: ReceiptIcon,
      href: `/org/${orgSlug}/configuracion/comprobantes`,
    },
    {
      title: "Emails de factura",
      description: "Configurá asunto, contenido y adjuntos de facturas",
      icon: EnvelopeSimpleIcon,
      href: `/org/${orgSlug}/configuracion/emails-de-factura`,
    },
    {
      title: "Condiciones de Venta",
      description:
        "Configurá los plazos de vencimiento por defecto para las ventas",
      icon: CalendarCheckIcon,
      href: `/org/${orgSlug}/configuracion/condiciones-de-venta`,
    },
    {
      title: "Configurar ARCA",
      description:
        "Define el ambiente, el punto de venta y las credenciales ARCA de tu organización",
      icon: LightningIcon,
      href: `/org/${orgSlug}/configuracion/arca`,
    },
    {
      title: "WhatsApp comercial",
      description:
        "Configurá el número, lista de precios y responsable del asistente comercial",
      icon: WhatsappLogo,
      href: `/org/${orgSlug}/configuracion/whatsapp`,
      module: "whatsapp",
    },
  ];
  const moduleFlags = {
    wholesale_enabled: true,
    pos_enabled: posEnabled,
    accounting_enabled: accountingEnabled,
    whatsapp_enabled: whatsappEnabled,
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {quickLinks
        .filter((link) => {
          if (!link.module) {
            return true;
          }
          return isOrganizationModuleEnabled(moduleFlags, link.module);
        })
        .map((link) => {
          const IconComponent = link.icon;
          return (
            <Link href={link.href} key={link.title}>
              <Card className="group transition-all hover:border-primary hover:shadow-md">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10">
                        <IconComponent
                          className="size-5 text-primary"
                          weight="duotone"
                        />
                      </div>
                      <div>
                        <CardTitle className="text-base group-hover:text-primary">
                          {link.title}
                        </CardTitle>
                      </div>
                    </div>
                    <ArrowRightIcon
                      className="size-5 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary"
                      weight="bold"
                    />
                  </div>
                  <CardDescription className="pt-2 text-sm">
                    {link.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          );
        })}
    </div>
  );
}
