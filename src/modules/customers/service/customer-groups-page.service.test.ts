import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCustomerGroupsPageData } from "./customer-groups-page.service";

const mocks = vi.hoisted(() => ({
  groups: vi.fn(),
  customers: vi.fn(),
  access: vi.fn(),
  receivables: vi.fn(),
}));

vi.mock("@/modules/customers/service/customer-groups.service", () => ({
  getCustomerGroups: mocks.groups,
}));
vi.mock("@/modules/customers/service/customers.service", () => ({
  getVisibleCustomersByOrgSlug: mocks.customers,
}));
vi.mock("@/modules/sales/service/sales.service", () => ({
  getSalesAccessContext: mocks.access,
}));
vi.mock("@/modules/collections/service/collections.service", () => ({
  getGroupReceivablesByOrgSlug: mocks.receivables,
}));

describe("carga de grupos de clientes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.groups.mockResolvedValue({
      groups: [{ id: "grupo-a", name: "Grupo A" }],
      members: [
        { group_id: "grupo-a", customer_id: "cliente-a" },
        { group_id: "grupo-a", customer_id: "cliente-oculto" },
        { group_id: "grupo-b", customer_id: "cliente-b" },
      ],
    });
    mocks.customers.mockResolvedValue([
      {
        id: "cliente-a",
        business_name: "Cliente A",
        fantasy_name: "Fantasía A",
        client_number: "1",
        cuit: "20-12345678-9",
        assigned_seller_id: "vendedor-1",
        city: "Rosario",
        province: "Santa Fe",
        is_active: true,
      },
      {
        id: "cliente-b",
        business_name: "Cliente B",
        fantasy_name: null,
        client_number: null,
        cuit: null,
        assigned_seller_id: null,
        city: null,
        province: null,
        is_active: false,
      },
    ]);
    mocks.access.mockResolvedValue({
      isOrganizationAdmin: false,
      permissions: ["collections.read"],
    });
    mocks.receivables.mockResolvedValue([]);
  });

  it("el listado pide solo deudas abiertas de los integrantes visibles", async () => {
    const result = await getCustomerGroupsPageData("org");
    expect(mocks.receivables).toHaveBeenCalledWith(
      "org",
      ["cliente-a", "cliente-b"],
      { openOnly: true, includeLastPayment: false }
    );
    expect(result.members).toHaveLength(2);
    expect(result.members.map((member) => member.customer_id)).toEqual([
      "cliente-a",
      "cliente-b",
    ]);
    expect(result.customers).toHaveLength(1);
    expect(result.customers[0]).toEqual({
      id: "cliente-a",
      name: "Cliente A",
      fantasyName: "Fantasía A",
      clientNumber: "1",
      cuit: "20-12345678-9",
      sellerId: "vendedor-1",
      city: "Rosario",
      province: "Santa Fe",
      isActive: true,
    });
  });

  it("el detalle pide solo las cuentas de ese grupo", async () => {
    await getCustomerGroupsPageData("org", "grupo-a");
    expect(mocks.receivables).toHaveBeenCalledWith("org", ["cliente-a"], {
      openOnly: false,
      includeLastPayment: true,
    });
  });

  it("no consulta cobranzas sin permiso", async () => {
    mocks.access.mockResolvedValue({
      isOrganizationAdmin: false,
      permissions: ["customers.read"],
    });
    await getCustomerGroupsPageData("org");
    expect(mocks.receivables).not.toHaveBeenCalled();
  });

  it("no consulta cuentas si todavía no hay integrantes", async () => {
    mocks.groups.mockResolvedValue({ groups: [], members: [] });
    await getCustomerGroupsPageData("org");
    expect(mocks.receivables).not.toHaveBeenCalled();
  });
});
