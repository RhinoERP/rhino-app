import { beforeEach, describe, expect, it, vi } from "vitest";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { getSalesAccessContext } from "@/modules/sales/service/sales.service";
import {
  addCustomerToGroup,
  createCustomerGroup,
} from "./customer-groups.service";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => db),
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: vi.fn(),
}));
vi.mock("@/modules/sales/service/sales.service", () => ({
  getSalesAccessContext: vi.fn(),
}));

let activeResult: {
  data: { id: string }[] | null;
  error: { message: string } | null;
};
const activeOr = vi.fn(async () => activeResult);
const activeQuery = {
  select: vi.fn(() => activeQuery),
  eq: vi.fn(() => activeQuery),
  in: vi.fn(() =>
    Object.assign(Promise.resolve(activeResult), { or: activeOr })
  ),
};
const groupInsert = vi.fn(() => ({
  select: () => ({
    single: async () => ({ data: { id: "grupo" }, error: null }),
  }),
}));
const memberInsert = vi.fn(async () => ({ error: null }));
const db = {
  from: vi.fn((table: string) => {
    if (table === "customers") {
      return activeQuery;
    }
    return { insert: table === "customer_groups" ? groupInsert : memberInsert };
  }),
};

beforeEach(() => {
  vi.clearAllMocks();
  activeResult = { data: [{ id: "cliente" }], error: null };
  vi.mocked(getOrganizationBySlug).mockResolvedValue({ id: "org" } as never);
  vi.mocked(getSalesAccessContext).mockResolvedValue({
    userId: "vendedor-1",
    permissions: ["customers.read.all"],
  } as never);
});

describe("altas de integrantes de grupos", () => {
  it("rechaza clientes inactivos antes de agregar o crear un grupo", async () => {
    activeResult = { data: [], error: null };

    await expect(
      addCustomerToGroup("empresa", "grupo", "cliente")
    ).rejects.toThrow("Solo se pueden agregar clientes activos");
    await expect(
      createCustomerGroup("empresa", "Nuevo grupo", ["cliente"])
    ).rejects.toThrow("Solo se pueden agregar clientes activos");
    expect(groupInsert).not.toHaveBeenCalled();
    expect(memberInsert).not.toHaveBeenCalled();
  });

  it("acepta clientes activos de la organización", async () => {
    await addCustomerToGroup("empresa", "grupo", "cliente");
    await createCustomerGroup("empresa", "Nuevo grupo", ["cliente"]);

    expect(activeQuery.eq).toHaveBeenCalledWith("organization_id", "org");
    expect(activeQuery.eq).toHaveBeenCalledWith("is_active", true);
    expect(activeQuery.in).toHaveBeenCalledWith("id", ["cliente"]);
    expect(groupInsert).toHaveBeenCalledOnce();
    expect(memberInsert).toHaveBeenCalledTimes(2);
    expect(activeOr).not.toHaveBeenCalled();
  });

  it("limita las altas del vendedor a su cartera y los no asignados", async () => {
    vi.mocked(getSalesAccessContext).mockResolvedValue({
      userId: "vendedor-1",
      permissions: ["customers.manage"],
    } as never);
    await addCustomerToGroup("empresa", "grupo", "cliente");
    expect(activeOr).toHaveBeenCalledWith(
      "assigned_seller_id.eq.vendedor-1,assigned_seller_id.is.null"
    );

    activeResult = { data: [], error: null };
    await expect(
      addCustomerToGroup("empresa", "grupo", "cliente-ajeno")
    ).rejects.toThrow("Solo se pueden agregar clientes activos");
    expect(memberInsert).toHaveBeenCalledOnce();
  });
});
