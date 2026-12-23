export type GroupPickerCustomer = {
  id: string;
  name: string;
  fantasyName: string | null;
  clientNumber: string | null;
  cuit: string | null;
  sellerId: string | null;
  city: string | null;
  province: string | null;
  isActive: boolean;
};

export type GroupCustomerFilters = {
  search: string;
  sellerId: string;
  city: string;
  province: string;
  status: "all" | "active" | "inactive";
};

export const ALL_CUSTOMERS = "__all__";
export const UNASSIGNED_SELLER = "__unassigned__";

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase();
}

export function getLocationOptions(
  customers: GroupPickerCustomer[],
  field: "city" | "province"
): string[] {
  const options = new Map<string, string>();
  for (const customer of customers) {
    const value = customer[field]?.trim();
    if (value && !options.has(normalize(value))) {
      options.set(normalize(value), value);
    }
  }
  return [...options.values()].sort((a, b) => a.localeCompare(b, "es"));
}

export function filterGroupCustomers(
  customers: GroupPickerCustomer[],
  filters: GroupCustomerFilters
): GroupPickerCustomer[] {
  const search = normalize(filters.search);
  return customers.filter(
    (customer) =>
      (!search ||
        [
          customer.name,
          customer.fantasyName,
          customer.clientNumber,
          customer.cuit,
        ].some((value) => normalize(value ?? "").includes(search))) &&
      (filters.sellerId === ALL_CUSTOMERS ||
        (filters.sellerId === UNASSIGNED_SELLER
          ? !customer.sellerId
          : customer.sellerId === filters.sellerId)) &&
      (filters.city === ALL_CUSTOMERS ||
        normalize(customer.city ?? "") === normalize(filters.city)) &&
      (filters.province === ALL_CUSTOMERS ||
        normalize(customer.province ?? "") === normalize(filters.province)) &&
      (filters.status === "all" ||
        customer.isActive === (filters.status === "active"))
  );
}
