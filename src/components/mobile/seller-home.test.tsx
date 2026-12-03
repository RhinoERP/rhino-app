import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SellerBillingProgressCard } from "./seller-billing-progress-card";
import { SellerMobileHome } from "./seller-home";

describe("seller mobile home", () => {
  it("uses one link per card without a nested interactive button", () => {
    const html = renderToStaticMarkup(
      <SellerMobileHome
        canManageSales
        orgSlug="acme"
        posEnabled={false}
        productionEnabled={false}
        wholesaleEnabled
      />
    );
    expect(html).toContain('href="/org/acme/ventas"');
    expect(html).toContain('href="/org/acme/visitas"');
    expect(html).toContain('href="/org/acme/mi-progreso"');
    expect(html).not.toContain("<button");
    expect(html.match(/<a /g)).toHaveLength(6);
  });

  it("agrega Cómo venís como enlace sin reemplazar la tarjeta Mi progreso", () => {
    const html = renderToStaticMarkup(
      <SellerMobileHome
        billingProgress={
          <SellerBillingProgressCard
            progress={{
              month: "2026-12-01",
              actual: 40,
              target: 100,
              goalsAvailable: true,
            }}
          />
        }
        canManageSales
        orgSlug="acme"
        posEnabled={false}
        productionEnabled={false}
        wholesaleEnabled
      />
    );
    expect(html).toContain("Cómo venís");
    expect(html).toContain("Mi progreso");
    expect(html.match(/href="\/org\/acme\/mi-progreso"/g)).toHaveLength(2);
    expect(html).not.toContain("<button");
  });
});
