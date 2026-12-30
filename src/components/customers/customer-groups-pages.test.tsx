import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CustomerGroupDetail } from "./customer-group-detail";
import { CustomerGroupsList } from "./customer-groups-list";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/modules/customers/actions/customer-groups.action", () => ({
  changeCustomerGroupAction: vi.fn(),
}));

const singleCurrencyGrid = /aria-label="Resumen de deuda".*?class="grid gap-4"/;

const shared = {
  orgSlug: "empresa",
  groups: [{ id: "group-1", name: "Sucursales Norte" }],
  group: { id: "group-1", name: "Sucursales Norte" },
  members: [
    {
      customer_id: "customer-1",
      group_id: "group-1",
      business_name: "Local A",
    },
  ],
  customers: [
    {
      id: "customer-2",
      name: "Local B",
      fantasyName: null,
      clientNumber: null,
      cuit: null,
      sellerId: null,
      city: "Rosario",
      province: "Santa Fe",
      isActive: true,
    },
  ],
  accounts: [
    {
      id: "account-1",
      customerId: "customer-1",
      currency: "ARS",
      pendingBalance: 150,
      totalAmount: 200,
      invoiceNumber: "FC-100",
      saleNumber: 100,
      dueDate: "2020-01-01",
      lastPaymentDate: null,
    },
  ],
  canManage: false,
  canReadCollections: true,
  canFilterBySeller: true,
};

describe("pantallas de grupos de clientes", () => {
  it("muestra el listado con acceso a la ficha y alerta de deuda vencida", () => {
    const html = renderToStaticMarkup(<CustomerGroupsList {...shared} />);
    expect(html).toContain("grupos-de-clientes/group-1");
    expect(html).toContain("Sucursales Norte");
    expect(html).toContain("Deuda vencida");
    expect(html).not.toContain("Crear grupo");
  });

  it("muestra resumen, integrantes y facturas con estado vencido en la ficha", () => {
    const html = renderToStaticMarkup(<CustomerGroupDetail {...shared} />);
    expect(html).toContain("Resumen de deuda");
    expect(html).toMatch(singleCurrencyGrid);
    expect(html).toContain("Local A");
    expect(html).toContain("FC-100");
    expect(html).toContain("Vencida");
    expect(html).toContain("Volver a grupos");
  });

  it("distribuye en columnas el resumen solo cuando hay varias monedas", () => {
    const html = renderToStaticMarkup(
      <CustomerGroupDetail
        {...shared}
        accounts={[
          ...shared.accounts,
          { ...shared.accounts[0], id: "account-usd", currency: "USD" },
        ]}
      />
    );
    expect(html).toContain('class="grid gap-4 lg:grid-cols-2"');
  });

  it("muestra solo diez comprobantes por página inicialmente", () => {
    const accounts = Array.from({ length: 12 }, (_, index) => ({
      ...shared.accounts[0],
      id: `account-${index + 1}`,
      invoiceNumber: `Factura-${index + 1}`,
    }));
    const html = renderToStaticMarkup(
      <CustomerGroupDetail {...shared} accounts={accounts} />
    );
    expect(html).toContain("Factura-10");
    expect(html).not.toContain("Factura-11");
    expect(html).toContain("Página 1 de 2");
    expect(html).toContain("Mostrando 1–10 de 12 comprobantes");
  });

  it("no expone importes si no hay acceso a cobranzas", () => {
    const html = renderToStaticMarkup(
      <CustomerGroupDetail {...shared} canReadCollections={false} />
    );
    expect(html).toContain("No tenés permiso");
    expect(html).not.toContain("FC-100");
    expect(html).not.toContain("Resumen de deuda");
  });
});
