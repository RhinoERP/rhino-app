"use client";

import {
  BookOpenIcon,
  ChartBarIcon,
  ChartLineUpIcon,
  ClipboardTextIcon,
  ClockCounterClockwiseIcon,
  CurrencyDollarSimpleIcon,
  HandCoinsIcon,
  HandshakeIcon,
  LightningIcon,
  ListBulletsIcon,
  MapPinIcon,
  PackageIcon,
  ReceiptIcon,
  ScissorsIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SparkleIcon,
  SquaresFourIcon,
  StorefrontIcon,
  TreeStructureIcon,
  TruckIcon,
  UploadSimpleIcon,
  UsersIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react/ssr";
import { usePermissions } from "@/components/auth/permissions-provider";
import { NotificationBell } from "@/components/notifications/notification-bell";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { getCollectionsSectionsAccess } from "@/modules/collections/utils/sections-access";
import {
  canReadKardex as hasKardexReadPermission,
  KARDEX_READ_PERMISSIONS,
} from "@/modules/inventory/kardex/kardex-permissions";
import {
  MELI_PAYMENT_READ_PERMISSIONS,
  MELI_READ_PERMISSIONS,
} from "@/modules/mercadolibre/permissions";
import { useOrgSettings } from "@/modules/organizations/hooks/use-org-settings";
import type { Organization } from "@/modules/organizations/types";
import {
  isOrganizationModuleEnabled,
  type OrganizationModule,
} from "@/modules/organizations/utils/module-flags";
import { READ_PERMISSIONS } from "@/modules/organizations/utils/permission-groups";
import { LOT_COST_READ_PERMISSIONS } from "@/modules/purchases/lot-costs/access";
import { AppLogo } from "./app-logo";
import { NavMain } from "./nav-main";
import { OrganizationSwitcher } from "./organization-switcher";
import { SettingsNavItem } from "./settings-nav-item";
import { UserMenu } from "./user-menu";

type AppSidebarProps = {
  orgSlug: string;
  user: {
    email?: string;
    name?: string;
    avatar?: string;
  } | null;
  organizations: Organization[];
  sellerReportsEnabled?: boolean;
};

type NavItem = {
  title: string;
  url: string;
  icon: React.ReactNode;
  requiredPermission?: string | string[];
  module?: OrganizationModule;
  requiresSalesAdvances?: boolean;
  requiresCollectionsAccess?: boolean;
  requiresProductionDisabledOrMercadoLibre?: boolean;
  comingSoon?: boolean;
  wrapLabel?: boolean;
};

type NavCategory = {
  title: string;
  items: NavItem[];
};

function isNavItemAvailable(
  item: NavItem,
  organization: Organization | undefined,
  can: (permission: string) => boolean
): boolean {
  if (item.module && !isOrganizationModuleEnabled(organization, item.module)) {
    return false;
  }
  if (item.requiresCollectionsAccess) {
    if (!organization) {
      return false;
    }
    const sections = getCollectionsSectionsAccess(
      organization,
      [
        "organization.admin",
        ...READ_PERMISSIONS.collections,
        ...MELI_PAYMENT_READ_PERMISSIONS,
      ].filter((permission) => can(permission))
    );
    if (!(sections.currentAccounts || sections.mercadoLibre)) {
      return false;
    }
  }
  if (
    item.requiresSalesAdvances &&
    organization?.sales_advances_enabled === false
  ) {
    return false;
  }
  if (
    item.requiresProductionDisabledOrMercadoLibre &&
    isOrganizationModuleEnabled(organization, "production") &&
    !MELI_READ_PERMISSIONS.some((permission) => can(permission))
  ) {
    return false;
  }
  return true;
}

export function AppSidebar({
  orgSlug,
  user,
  organizations,
  sellerReportsEnabled = false,
}: AppSidebarProps) {
  const { can } = usePermissions();
  const isAdmin = can("organization.admin");
  const canReadCosts =
    isAdmin || LOT_COST_READ_PERMISSIONS.some((permission) => can(permission));
  const canReadKardex = hasKardexReadPermission(
    KARDEX_READ_PERMISSIONS.filter((permission) => can(permission))
  );
  const { data: settings } = useOrgSettings(
    orgSlug,
    canReadCosts || canReadKardex
  );
  const currentOrganization = organizations.find((org) => org.slug === orgSlug);

  const navCategories: NavCategory[] = [
    {
      title: "Dashboard",
      items: [
        {
          title: "Torre de Control",
          url: `/org/${orgSlug}/`,
          icon: <SquaresFourIcon weight="duotone" />,
          requiredPermission: "dashboard.read",
        },
        {
          title: "Cobranzas",
          url: `/org/${orgSlug}/cobranzas`,
          icon: <HandCoinsIcon weight="duotone" />,
          requiredPermission: [
            ...READ_PERMISSIONS.collections,
            ...MELI_PAYMENT_READ_PERMISSIONS,
          ],
          requiresCollectionsAccess: true,
        },
        {
          title: "Finanzas",
          url: `/org/${orgSlug}/finanzas`,
          icon: <ChartLineUpIcon weight="duotone" />,
          requiredPermission: ["finances.read", "finances.read.all"],
        },
      ],
    },
    {
      title: "Análisis",
      items: [
        {
          title: "Reportes",
          url: `/org/${orgSlug}/reportes`,
          icon: <ChartBarIcon weight="duotone" />,
          requiredPermission: sellerReportsEnabled
            ? [
                "organization.admin",
                "reports.manage",
                "sales.read",
                "sales.read.all",
                "sales.manage",
                "sales.manage.all",
              ]
            : ["organization.admin", "reports.manage"],
        },
        {
          title: "Progreso comercial",
          url: `/org/${orgSlug}/mi-progreso`,
          icon: <ChartLineUpIcon weight="duotone" />,
          requiredPermission: [
            "sales.read",
            "sales.read.all",
            "sales.manage",
            "sales.manage.all",
            "organization.admin",
          ],
        },
      ],
    },
    {
      title: "Comisiones",
      items: [
        {
          title: "Comisiones",
          url: `/org/${orgSlug}/comisiones`,
          icon: <CurrencyDollarSimpleIcon weight="duotone" />,
          requiredPermission: "commissions.read",
          module: "commissions",
        },
      ],
    },
    {
      title: "Ventas",
      items: [
        {
          title: "Presupuestos",
          url: `/org/${orgSlug}/listas-de-presupuestos`,
          icon: <ListBulletsIcon weight="duotone" />,
          requiredPermission: [
            "quotes.read",
            "quotes.read.all",
            "quotes.manage",
            "quotes.manage.all",
          ],
          module: "production",
        },
        {
          title: "Ventas",
          url: `/org/${orgSlug}/ventas`,
          icon: <ShoppingBagIcon weight="duotone" />,
          requiredPermission: [
            "sales.read",
            "sales.read.all",
            "sales.manage",
            "sales.manage.all",
            "sales.commercial.approve",
          ],
          module: "wholesale",
        },
        {
          title: "Anticipos",
          url: `/org/${orgSlug}/anticipos`,
          icon: <HandCoinsIcon weight="duotone" />,
          requiredPermission: "sales.read",
          module: "wholesale",
          requiresSalesAdvances: true,
        },
        {
          title: "Hoja de Ruta",
          url: `/org/${orgSlug}/hoja-de-ruta`,
          icon: <MapPinIcon weight="duotone" />,
          requiredPermission: [
            "sales.read",
            "sales.read.all",
            "sales.manage",
            "sales.manage.all",
          ],
          module: "route_sheets",
        },
        {
          title: "Visitas",
          url: `/org/${orgSlug}/visitas`,
          icon: <MapPinIcon weight="duotone" />,
          requiredPermission: [
            "sales.manage",
            "sales.manage.all",
            "organization.admin",
          ],
        },
        {
          title: "Clientes",
          url: `/org/${orgSlug}/clientes`,
          icon: <UsersIcon weight="duotone" />,
          requiredPermission: [
            "customers.read",
            "customers.read.all",
            "customers.manage",
          ],
        },
        {
          title: "Grupos de clientes",
          url: `/org/${orgSlug}/grupos-de-clientes`,
          icon: <UsersIcon weight="duotone" />,
          requiredPermission: READ_PERMISSIONS.customers,
        },
        {
          title: "Notas de Crédito",
          url: `/org/${orgSlug}/notas-de-credito`,
          icon: <ReceiptIcon weight="duotone" />,
          requiredPermission: ["creditnotes.read", "creditnotes.read.all"],
        },
        {
          title: "Notas de Débito",
          url: `/org/${orgSlug}/notas-de-debito`,
          icon: <ReceiptIcon weight="duotone" />,
          requiredPermission: "debitnotes.read",
        },
      ],
    },
    {
      title: "Históricos",
      items: [
        {
          title: "Ventas",
          url: `/org/${orgSlug}/ventas/historicas`,
          icon: <ClockCounterClockwiseIcon weight="duotone" />,
          requiredPermission: ["sales.read.all", "sales.manage.all"],
        },
        {
          title: "Compras",
          url: `/org/${orgSlug}/compras/historicas`,
          icon: <ClockCounterClockwiseIcon weight="duotone" />,
          requiredPermission: ["purchases.read.all", "purchases.manage.all"],
        },
      ],
    },
    {
      title: "WhatsApp",
      items: [
        {
          title: "Conversaciones de WhatsApp",
          wrapLabel: true,
          url: `/org/${orgSlug}/whatsapp/conversaciones`,
          module: "whatsapp",
          icon: <WhatsappLogoIcon weight="duotone" />,
          requiredPermission: "whatsapp.read",
        },
        {
          title: "Simulador WhatsApp",
          url: `/org/${orgSlug}/whatsapp/simulador`,
          module: "whatsapp_sandbox",
          icon: <SparkleIcon weight="duotone" />,
          requiredPermission: "whatsapp.read",
        },
      ],
    },
    {
      title: "Cotizaciones",
      items: [
        {
          title: "Mis cotizaciones",
          url: `/org/${orgSlug}/solicitudes-venta`,
          icon: <ClipboardTextIcon weight="duotone" />,
          requiredPermission: ["sales.manage", "sales.manage.all"],
        },
        {
          title: "Aprobación de cotizaciones",
          url: `/org/${orgSlug}/solicitudes-venta/aprobacion`,
          icon: <ClipboardTextIcon weight="duotone" />,
          requiredPermission: "organization.admin",
        },
      ],
    },
    {
      title: "Venta directa",
      items: [
        {
          title: "Venta directa",
          url: `/org/${orgSlug}/venta-directa`,
          icon: <ReceiptIcon weight="duotone" />,
          requiredPermission: [
            "pos.read",
            "pos.read.all",
            "pos.manage",
            "mercadolibre.access",
            "mercadolibre.manage",
            "mercadolibre.invoice",
          ],
          module: "pos",
          requiresProductionDisabledOrMercadoLibre: true,
        },
        {
          title: "Reportes del local",
          url: `/org/${orgSlug}/venta-directa/reportes`,
          icon: <ChartBarIcon weight="duotone" />,
          requiredPermission: ["pos.read", "pos.read.all", "pos.manage"],
          module: "pos",
        },
      ],
    },
    {
      title: "Compras",
      items: [
        {
          title: "Compras",
          url: `/org/${orgSlug}/compras`,
          icon: <ShoppingCartIcon weight="duotone" />,
          requiredPermission: ["purchases.read", "purchases.read.all"],
        },
        {
          title: "Facturas proveedor",
          url: `/org/${orgSlug}/compras/facturas-proveedor`,
          icon: <ReceiptIcon weight="duotone" />,
          requiredPermission: ["purchases.read", "purchases.read.all"],
        },
        {
          title: "Proveedores",
          url: `/org/${orgSlug}/proveedores`,
          icon: <HandshakeIcon weight="duotone" />,
          requiredPermission: ["suppliers.read", "suppliers.read.all"],
        },
      ],
    },
    {
      title: "Pedidos",
      items: [
        {
          title: "Pedidos",
          url: `/org/${orgSlug}/pedidos`,
          icon: <ClipboardTextIcon weight="duotone" />,
          requiredPermission: [
            "orders.read",
            "orders.finance_review",
            "orders.stock_review",
            "orders.production",
            "orders.dispatch",
          ],
          module: "production",
        },
        {
          title: "Aprobación Finanzas",
          url: `/org/${orgSlug}/finanzas/aprobacion-pedidos`,
          icon: <HandCoinsIcon weight="duotone" />,
          requiredPermission: "orders.finance_review",
          module: "production",
        },
        {
          title: "Stock Pedidos",
          url: `/org/${orgSlug}/compras/stock-pedidos`,
          icon: <ShoppingCartIcon weight="duotone" />,
          requiredPermission: "orders.stock_review",
          module: "production",
        },
        {
          title: "Producción",
          url: `/org/${orgSlug}/produccion`,
          icon: <ScissorsIcon weight="duotone" />,
          requiredPermission: "orders.production",
          module: "production",
        },
        {
          title: "Despacho",
          url: `/org/${orgSlug}/despacho`,
          icon: <TruckIcon weight="duotone" />,
          requiredPermission: "orders.dispatch",
          module: "production",
        },
      ],
    },
    {
      title: "Inventario",
      items: [
        {
          title: "Productos y Stock",
          url: `/org/${orgSlug}/stock`,
          icon: <PackageIcon weight="duotone" />,
          requiredPermission: [
            "inventory.read",
            "inventory.read.all",
            "inventory.manage",
            "mercadolibre.access",
          ],
        },
        ...(settings?.kardex_enabled && canReadKardex
          ? [
              {
                title: "Kardex",
                url: `/org/${orgSlug}/stock/kardex`,
                icon: <ChartLineUpIcon weight="duotone" />,
                requiredPermission: [...KARDEX_READ_PERMISSIONS],
              },
            ]
          : []),
      ],
    },
    {
      title: "Catálogo",
      items: [
        {
          title: "Catálogo Distribuidor",
          url: `/org/${orgSlug}/catalogo-distribuidor`,
          icon: <StorefrontIcon weight="duotone" />,
          requiredPermission: "distributor.catalog",
        },
      ],
    },
    {
      title: "Listas de precio",
      items: [
        {
          title: "Listas proveedores",
          url: `/org/${orgSlug}/precios/listas-de-precios`,
          icon: <ListBulletsIcon weight="duotone" />,
          requiredPermission: ["pricelists.read", "pricelists.read.all"],
        },
        {
          title: "Listas especiales",
          url: `/org/${orgSlug}/precios/listas-de-precios-venta`,
          icon: <ListBulletsIcon weight="duotone" />,
          requiredPermission: READ_PERMISSIONS.pricelists,
        },
        ...(canReadCosts && settings?.lot_cost_tracking_enabled
          ? [
              {
                title: "Consolidado de costos",
                url: `/org/${orgSlug}/precios/consolidado-costos`,
                icon: <ChartLineUpIcon weight="duotone" />,
                requiredPermission: LOT_COST_READ_PERMISSIONS,
              },
            ]
          : []),
        {
          title: "Venta mayorista",
          url: `/org/${orgSlug}/precios/venta-mayorista`,
          icon: <ListBulletsIcon weight="duotone" />,
          requiredPermission: ["pricelists.read", "pricelists.read.all"],
          module: "wholesale",
        },
        {
          title: "Venta directa",
          url: `/org/${orgSlug}/precios/venta-directa`,
          icon: <ListBulletsIcon weight="duotone" />,
          requiredPermission: ["pricelists.read", "pricelists.read.all"],
          module: "pos",
        },
      ],
    },
    {
      title: "Cargas masivas",
      items: [
        {
          title: "Importar",
          url: `/org/${orgSlug}/import`,
          icon: <UploadSimpleIcon weight="duotone" />,
          requiredPermission: "organization.admin",
        },
      ],
    },
    {
      title: "ARCA",
      items: [
        {
          title: "Facturas",
          url: `/org/${orgSlug}/arca/facturas`,
          icon: <ReceiptIcon weight="duotone" />,
          requiredPermission: ["arca.read", "organization.admin"],
        },
        {
          title: "Configuración",
          url: `/org/${orgSlug}/configuracion/arca`,
          icon: <LightningIcon weight="duotone" />,
          requiredPermission: "organization.admin",
        },
      ],
    },
    {
      title: "Contabilidad",
      items: [
        {
          title: "Libros contables",
          url: `/org/${orgSlug}/contabilidad`,
          icon: <BookOpenIcon weight="duotone" />,
          requiredPermission: ["accounting.read", "accounting.manage"],
          module: "accounting",
        },
        {
          title: "Plan de Cuentas",
          url: `/org/${orgSlug}/contabilidad/plan-de-cuentas`,
          icon: <TreeStructureIcon weight="duotone" />,
          requiredPermission: ["accounting.read", "accounting.manage"],
          module: "accounting",
        },
      ],
    },
    {
      title: "Tesorería",
      items: [
        {
          title: "Tesorería",
          url: `/org/${orgSlug}/tesoreria`,
          icon: <HandCoinsIcon weight="duotone" />,
          requiredPermission: [
            "treasury.read",
            "treasury.manage",
            "treasury.checks.manage",
          ],
        },
      ],
    },
    {
      title: "Integraciones e IA",
      items: [
        {
          title: "IA Comercial",
          url: "#",
          icon: <SparkleIcon weight="duotone" />,
          comingSoon: true,
        },
      ],
    },
  ];

  // Filter categories and items based on permissions
  function canShowItem(item: NavItem): boolean {
    if (item.comingSoon) {
      return true;
    }
    if (!isNavItemAvailable(item, currentOrganization, can)) {
      return false;
    }
    if (isAdmin) {
      return true;
    }
    if (!item.requiredPermission) {
      return true;
    }
    if (Array.isArray(item.requiredPermission)) {
      return item.requiredPermission.some((permission) => can(permission));
    }
    return can(item.requiredPermission);
  }

  const filteredCategories = navCategories
    .map((category) => ({
      ...category,
      items: category.items
        .filter((item) => canShowItem(item))
        .map(
          ({
            requiredPermission,
            requiresSalesAdvances,
            requiresProductionDisabledOrMercadoLibre,
            ...item
          }) => item
        ),
    }))
    .filter((category) => category.items.length > 0);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <AppLogo />
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:items-center">
          <NotificationBell orgSlug={orgSlug} />
          <OrganizationSwitcher
            organizations={organizations}
            orgSlug={orgSlug}
          />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavMain categories={filteredCategories} />
        {can("organization.admin") && <SettingsNavItem orgSlug={orgSlug} />}
      </SidebarContent>
      <SidebarFooter>
        <UserMenu
          user={{
            email: user?.email,
            name: user?.name,
            avatar: user?.avatar,
          }}
        />
      </SidebarFooter>
    </Sidebar>
  );
}
