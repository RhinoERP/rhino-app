// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BulkSaleDetailPdf } from "./bulk-sale-detail-pdf";

const sales = [
  { id: "venta-a", sale_number: 12, status: "CONFIRMED" },
  { id: "preventa-b", sale_number: 20, status: "DRAFT" },
  { id: "preventa-c", sale_number: 21, status: "DRAFT" },
] as const;

const createObjectURL = vi.fn(() => "blob:test-pdf");
const revokeObjectURL = vi.fn();
const fetchPdf = vi.fn<typeof fetch>();

let container: HTMLDivElement;
let root: Root;
let initiated: string[];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchPdf);
  createObjectURL.mockReturnValue("blob:test-pdf");
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL })
  );
  initiated = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    initiated.push(this.download);
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(<BulkSaleDetailPdf orgSlug="mi-org" sales={[...sales]} />)
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function clickButton(label: string) {
  const button = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === label
  );
  if (!button) {
    throw new Error(`No se encontró el botón: ${label}`);
  }
  button.click();
}

function pdf(filename: string) {
  return new Response("%PDF", {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

describe("descarga masiva de detalles PDF", () => {
  it("procesa en serie, saltea un error y deja enlaces manuales para toda la selección", async () => {
    let finishFirst: (response: Response) => void = () => {
      throw new Error("No se inició el primer PDF");
    };
    const first = new Promise<Response>((resolve) => {
      finishFirst = resolve;
    });
    fetchPdf
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(pdf("detalle-preventa-21.pdf"));

    await act(async () => clickButton("Descargar detalles PDF"));
    expect(fetchPdf).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Procesando 0 de 3 PDF");

    await act(async () => finishFirst(pdf("detalle-venta-12.pdf")));

    const urls = sales.map(
      ({ id }) => `/api/org/mi-org/ventas/${id}/detalle-pdf`
    );
    expect(fetchPdf.mock.calls.map(([url]) => url)).toEqual(urls);
    expect(initiated).toEqual([
      "detalle-venta-12.pdf",
      "detalle-preventa-21.pdf",
    ]);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain(
      "2 de 3 descargas iniciadas · 1 con error"
    );
    expect(document.body.textContent).toContain(
      "No se encontró la venta o no tenés acceso."
    );
    expect(
      Array.from(document.querySelectorAll("a[download]"), (link) =>
        link.getAttribute("href")
      )
    ).toEqual(urls);
    act(() => clickButton("Cerrar"));
    expect(container.textContent).toContain("Descargar detalles PDF");
  });

  it("detiene la cola y deja disponibles los enlaces individuales", async () => {
    fetchPdf.mockImplementationOnce(
      (_url, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason)
          );
        })
    );

    await act(async () => clickButton("Descargar detalles PDF"));
    await act(async () => clickButton("Detener descargas"));

    expect(fetchPdf).toHaveBeenCalledTimes(1);
    expect(initiated).toEqual([]);
    expect(document.body.textContent).toContain(
      "0 de 3 descargas iniciadas · 3 sin procesar"
    );
    expect(document.querySelectorAll("a[download]")).toHaveLength(3);
  });
});
