import { formatCellValue } from "@/lib/download-utils";
import { getCustomerTaxConditionLabel } from "@/modules/customers/tax-conditions";
import type { Customer } from "@/modules/customers/types";

export type CustomerExportColumn = {
  id: string;
  label: string;
  value: (customer: Customer) => string;
};

export const requiredCustomerExportColumns: CustomerExportColumn[] = [
  {
    id: "email",
    label: "Mail de contacto",
    value: (customer) => formatCellValue(customer.email),
  },
  {
    id: "business_name",
    label: "Razón social",
    value: (customer) => formatCellValue(customer.business_name),
  },
  {
    id: "phone",
    label: "Teléfono",
    value: (customer) => formatCellValue(customer.phone),
  },
  {
    id: "address",
    label: "Dirección",
    value: (customer) => formatCellValue(customer.address),
  },
  {
    id: "tax_condition",
    label: "Condición fiscal",
    value: (customer) =>
      getCustomerTaxConditionLabel(customer.tax_condition) ??
      formatCellValue(customer.tax_condition),
  },
];
