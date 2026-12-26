// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Withholding } from "@/modules/collections/utils/withholdings";
import { WithholdingsSection } from "./withholdings-section";

vi.mock("@/modules/collections/actions/withholding-certificate.action", () => ({
  uploadWithholdingCertificateAction: vi.fn(),
}));

function Fixture() {
  const [items, setItems] = useState<Withholding[]>([
    { type: "ganancias", amount: 30_000 },
    { type: "iibb", amount: 20_000 },
  ]);
  return (
    <WithholdingsSection
      currency="ARS"
      items={items}
      onChange={setItems}
      orgSlug="safe"
      received={950_000}
    />
  );
}

it("muestra el total aplicado y deja agregar y quitar retenciones", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  try {
    await act(async () => root.render(<Fixture />));
    expect(container.textContent).toContain("50.000");
    expect(container.textContent).toContain("1.000.000");
    const button = (label: string) =>
      [...container.querySelectorAll("button")].find(
        (node) => node.textContent === label
      );
    await act(async () => button("Agregar retención")?.click());
    expect(
      container.querySelectorAll(
        'input[type="number"][id^="withholding-amount-"]'
      )
    ).toHaveLength(3);
    await act(async () => button("Quitar retención")?.click());
    expect(
      container.querySelectorAll(
        'input[type="number"][id^="withholding-amount-"]'
      )
    ).toHaveLength(2);
    expect(container.textContent).toContain("970.000");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
