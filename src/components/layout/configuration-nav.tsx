"use client";

import type { Icon } from "@phosphor-icons/react";
import {
  BuildingIcon,
  CalendarCheckIcon,
  EnvelopeSimpleIcon,
  FoldersIcon,
  LightningIcon,
  PercentIcon,
  ReceiptIcon,
  ShoppingCartSimpleIcon,
  StorefrontIcon,
  TruckIcon,
  UserGearIcon,
  UsersIcon,
  WarehouseIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePermissions } from "@/components/auth/permissions-provider";
import { cn } from "@/lib/utils";
import { isOrganizationModuleEnabled } from "@/modules/organizations/utils/module-flags";

type ConfigNavItem = {
  title: string;
  url: (slug: string) => string;
  icon: Icon;
  exact?: boolean;
  module?: "pos" | "accounting" | "whatsapp";
  requiredPermission?: string;
};

const ADMIN_PERMISSION = "organization.admin";

const configNavItems: ConfigNavItem[] = [
  {
    title: "Organización",
    url: (slug: string) => `/org/${slug}/configuracion`,
    icon: BuildingIcon,
    exact: true,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Depósitos",
    url: (slug: string) => `/org/${slug}/configuracion/depositos`,
    icon: WarehouseIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Miembros",
    url: (slug: string) => `/org/${slug}/configuracion/miembros`,
    icon: UsersIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Roles",
    url: (slug: string) => `/org/${slug}/configuracion/roles`,
    icon: UserGearIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Categorías",
    url: (slug: string) => `/org/${slug}/configuracion/categorias`,
    icon: FoldersIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Contabilidad",
    url: (slug: string) => `/org/${slug}/configuracion/contabilidad`,
    icon: ReceiptIcon,
    module: "accounting",
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Impuestos",
    url: (slug: string) => `/org/${slug}/configuracion/impuestos`,
    icon: PercentIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Preventa",
    url: (slug: string) => `/org/${slug}/configuracion/preventa`,
    icon: ReceiptIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Venta directa",
    url: (slug: string) => `/org/${slug}/configuracion/venta-directa`,
    icon: ShoppingCartSimpleIcon,
    module: "pos",
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Terminales POS",
    url: (slug: string) => `/org/${slug}/configuracion/terminales-pos`,
    icon: ReceiptIcon,
    module: "pos",
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Comprobantes",
    url: (slug: string) => `/org/${slug}/configuracion/comprobantes`,
    icon: ReceiptIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Transportes",
    url: (slug: string) => `/org/${slug}/configuracion/transportes`,
    icon: TruckIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Condiciones de Venta",
    url: (slug: string) => `/org/${slug}/configuracion/condiciones-de-venta`,
    icon: CalendarCheckIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Catálogo Distribuidor",
    url: (slug: string) => `/org/${slug}/configuracion/catalogo-distribuidor`,
    icon: StorefrontIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Exportación Moët",
    url: (slug: string) => `/org/${slug}/configuracion/moet`,
    icon: FoldersIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Integración Molinos",
    url: (slug: string) => `/org/${slug}/configuracion/molinos`,
    icon: FoldersIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "Integración Pernod Ricard",
    url: (slug: string) => `/org/${slug}/configuracion/pernod`,
    icon: FoldersIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "ARCA",
    url: (slug: string) => `/org/${slug}/configuracion/arca`,
    icon: LightningIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
  {
    title: "WhatsApp",
    url: (slug: string) => `/org/${slug}/configuracion/whatsapp`,
    icon: WhatsappLogoIcon,
    module: "whatsapp",
    requiredPermission: "whatsapp.configure",
  },
  {
    title: "Emails de factura",
    url: (slug: string) => `/org/${slug}/configuracion/emails-de-factura`,
    icon: EnvelopeSimpleIcon,
    requiredPermission: ADMIN_PERMISSION,
  },
];

type ConfigurationNavProps = {
  orgSlug: string;
  posEnabled: boolean;
  accountingEnabled: boolean;
  whatsappEnabled: boolean;
};

export function ConfigurationNav({
  orgSlug,
  posEnabled,
  accountingEnabled,
  whatsappEnabled,
}: ConfigurationNavProps) {
  const pathname = usePathname();
  const { can } = usePermissions();
  const moduleFlags = {
    wholesale_enabled: true,
    pos_enabled: posEnabled,
    accounting_enabled: accountingEnabled,
    whatsapp_enabled: whatsappEnabled,
  };

  return (
    <nav className="space-y-1.5">
      <h2 className="font- mb-4 px-3 text-muted-foreground text-sm">
        Configuración
      </h2>
      {configNavItems
        .filter((item) => {
          if (item.requiredPermission && !can(item.requiredPermission)) {
            return false;
          }
          if (item.module) {
            return isOrganizationModuleEnabled(moduleFlags, item.module);
          }
          return true;
        })
        .map((item) => {
          const url = item.url(orgSlug);
          const isActive = item.exact
            ? pathname === url
            : pathname === url || pathname.startsWith(`${url}/`);
          const IconComponent = item.icon;

          return (
            <Link
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
              href={url}
              key={url}
            >
              <IconComponent className="size-5" weight="duotone" />
              <span>{item.title}</span>
            </Link>
          );
        })}
    </nav>
  );
}
