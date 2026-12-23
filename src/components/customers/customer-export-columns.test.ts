import { describe, expect, it } from "vitest";
import type { Customer } from "@/modules/customers/types";
import { requiredCustomerExportColumns } from "./customer-export-columns";

describe("columnas de exportación de clientes", () => {
  it("incluye los datos de contacto y fiscales, aun si no están visibles en la tabla", () => {
    const customer = {
      email: "ventas@cliente.com",
      business_name: "Cliente SRL",
      phone: "11 1234 5678",
      address: "Calle 123",
      tax_condition: "RESPONSABLE_INSCRIPTO",
    } as Customer;
    const values = Object.fromEntries(
      requiredCustomerExportColumns.map((column) => [
        column.id,
        column.value(customer),
      ])
    );

    expect(values).toMatchObject({
      email: "ventas@cliente.com",
      business_name: "Cliente SRL",
      phone: "11 1234 5678",
      address: "Calle 123",
    });
    expect(values.tax_condition).toBeTruthy();
  });
});
