import { describe, expect, it } from "vitest";
import {
  ALL_CUSTOMERS,
  filterGroupCustomers,
  type GroupCustomerFilters,
  type GroupPickerCustomer,
  getLocationOptions,
  UNASSIGNED_SELLER,
} from "./customer-group-customer-filters";

const customers: GroupPickerCustomer[] = [
  {
    id: "1",
    name: "Almacén Norte",
    fantasyName: "Mercadito",
    clientNumber: "100",
    cuit: "20-12345678-9",
    sellerId: "seller-1",
    city: "Rosario",
    province: "Santa Fe",
    isActive: true,
  },
  {
    id: "2",
    name: "Distribuidora Sur",
    fantasyName: null,
    clientNumber: "200",
    cuit: null,
    sellerId: "seller-2",
    city: "Córdoba",
    province: "Córdoba",
    isActive: false,
  },
  {
    id: "3",
    name: "La Esquina",
    fantasyName: null,
    clientNumber: null,
    cuit: null,
    sellerId: null,
    city: " rosario ",
    province: "santa fe",
    isActive: true,
  },
];

const defaults: GroupCustomerFilters = {
  search: "",
  sellerId: ALL_CUSTOMERS,
  city: ALL_CUSTOMERS,
  province: ALL_CUSTOMERS,
  status: "all",
};

describe("filtros de selección de clientes para grupos", () => {
  it("permite combinar vendedor, localidad, provincia y estado", () => {
    expect(
      filterGroupCustomers(customers, {
        ...defaults,
        sellerId: "seller-1",
        city: "Rosario",
        province: "Santa Fe",
        status: "active",
      }).map((customer) => customer.id)
    ).toEqual(["1"]);
    expect(
      filterGroupCustomers(customers, {
        ...defaults,
        sellerId: "seller-1",
        status: "inactive",
      })
    ).toEqual([]);
  });

  it("encuentra clientes sin vendedor y permite filtrar inactivos", () => {
    expect(
      filterGroupCustomers(customers, {
        ...defaults,
        sellerId: UNASSIGNED_SELLER,
      }).map((customer) => customer.id)
    ).toEqual(["3"]);
    expect(
      filterGroupCustomers(customers, {
        ...defaults,
        status: "inactive",
      }).map((customer) => customer.id)
    ).toEqual(["2"]);
  });

  it("busca por razón social, nombre de fantasía, CUIT o número de cliente", () => {
    for (const search of ["almacen", "mercadito", "12345678", "100"]) {
      expect(
        filterGroupCustomers(customers, {
          ...defaults,
          search,
        }).map((customer) => customer.id)
      ).toEqual(["1"]);
    }
  });

  it("ofrece solo localidades y provincias disponibles, sin duplicados ni vacíos", () => {
    expect(getLocationOptions(customers, "province")).toEqual([
      "Córdoba",
      "Santa Fe",
    ]);
    expect(getLocationOptions(customers, "city")).toEqual([
      "Córdoba",
      "Rosario",
    ]);
    expect(
      filterGroupCustomers(customers, {
        ...defaults,
        city: "ROSARIO",
        province: "Santa Fe",
      }).map((customer) => customer.id)
    ).toEqual(["1", "3"]);
  });

  it("maneja búsqueda vacía, valores ausentes y combinaciones sin resultados", () => {
    expect(
      filterGroupCustomers(customers, { ...defaults, search: "   " })
    ).toHaveLength(3);
    expect(
      filterGroupCustomers(customers, {
        ...defaults,
        sellerId: UNASSIGNED_SELLER,
        city: "Córdoba",
      })
    ).toEqual([]);
    expect(getLocationOptions([], "province")).toEqual([]);
    expect(
      getLocationOptions(
        [{ ...customers[0], province: null, city: "   " }],
        "province"
      )
    ).toEqual([]);
  });
});
