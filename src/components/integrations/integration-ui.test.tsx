import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExportWindowNotice } from "./export-window-notice";
import { IntegrationMessage, responseError } from "./integration-feedback";
import { MoetExportPanel } from "./moet-export-panel";
import { MolinosExportPanel } from "./molinos-export-panel";

const DISABLED_SEND = /disabled=""[^>]*>Enviar al FTP<\/button>/;

describe("pantallas de integraciones", () => {
  it("muestra el límite de fechas también para las vistas internas", () => {
    const html = renderToStaticMarkup(<ExportWindowNotice />);
    expect(html).toContain("No se descargan ni envían datos anteriores");
    expect(html).toContain("no afecta las vistas internas de Rhinos");
  });

  it("distingue un error de una confirmación accesiblemente", () => {
    const error = renderToStaticMarkup(
      <IntegrationMessage feedback={{ type: "error", message: "Sin fecha" }} />
    );
    const success = renderToStaticMarkup(
      <IntegrationMessage
        feedback={{ type: "success", message: "Descargado" }}
      />
    );
    expect(error).toContain('role="alert"');
    expect(success).toContain('role="status"');
  });

  it("mantiene deshabilitado el envío FTP hasta revisar el CSV", () => {
    const html = renderToStaticMarkup(<MoetExportPanel orgSlug="org" />);
    expect(html).toMatch(DISABLED_SEND);
    expect(html).toContain("Revisé el CSV descargado");
  });

  it("separa fecha de visita y de archivo y no habilita producción de inicio", () => {
    for (const provider of ["molinos", "pernod"] as const) {
      const html = renderToStaticMarkup(
        <MolinosExportPanel orgSlug="org" provider={provider} />
      );
      expect(html).toContain("Fecha del archivo");
      expect(html).toContain("Fecha de la visita");
      expect(html).toContain("Cargando clientes y vendedores");
      expect(html).toContain("Pruebas · develop");
    }
  });

  it("conserva el mensaje útil del servidor y maneja respuestas inesperadas", async () => {
    expect(
      await responseError(
        new Response(JSON.stringify({ error: "Falta fecha autorizada" }), {
          status: 400,
        }),
        "Error"
      )
    ).toBe("Falta fecha autorizada");
    expect(
      await responseError(
        new Response("<html>Error</html>", { status: 500 }),
        "Error"
      )
    ).toBe("Error");
  });
});
