import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CommercialReviewBadge } from "./commercial-review-badge";

describe("commercial review badge", () => {
  it("uses the existing amber palette for pending review", () => {
    const html = renderToStaticMarkup(
      <CommercialReviewBadge approved={false} />
    );
    expect(html).toContain("Pendiente de aprobación comercial");
    expect(html).toContain("bg-amber-50");
    expect(html).toContain("dark:bg-amber-950");
  });

  it("uses the existing emerald palette for approved sales", () => {
    const html = renderToStaticMarkup(<CommercialReviewBadge approved />);
    expect(html).toContain("Aprobada por comercial");
    expect(html).toContain("bg-emerald-50");
    expect(html).toContain("dark:bg-emerald-950");
  });

  it("keeps the short pending label in sales tables", () => {
    const html = renderToStaticMarkup(
      <CommercialReviewBadge approved={false} compact />
    );
    expect(html).toContain("Pendiente comercial");
    expect(html).toContain("whitespace-nowrap");
  });
});
