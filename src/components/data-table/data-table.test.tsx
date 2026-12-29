import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DataTable } from "./data-table";

function SearchTable({ loading }: { loading: boolean }) {
  const table = useReactTable({
    columns: [{ accessorKey: "name", header: "Cliente" }],
    data: [{ name: "Resultado anterior" }],
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <DataTable hidePagination loading={loading} table={table}>
      <input placeholder="Buscar cliente" />
    </DataTable>
  );
}

it("mantiene el buscador y los encabezados mientras carga las filas", () => {
  const pending = renderToStaticMarkup(<SearchTable loading />);
  expect(pending).toContain('placeholder="Buscar cliente"');
  expect(pending).toContain("Cliente");
  expect(pending).toContain('aria-busy="true"');
  expect(pending).toContain('data-slot="skeleton"');
  expect(pending).not.toContain("Resultado anterior");

  const ready = renderToStaticMarkup(<SearchTable loading={false} />);
  expect(ready).not.toContain('data-slot="skeleton"');
  expect(ready).toContain("Resultado anterior");
});
