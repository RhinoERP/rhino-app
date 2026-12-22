import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, upload, signedUrl, ensure, ensureCollectionsRead } =
  vi.hoisted(() => ({
    createClient: vi.fn(),
    upload: vi.fn(),
    signedUrl: vi.fn(),
    ensure: vi.fn(),
    ensureCollectionsRead: vi.fn(),
  }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("@/modules/collections/utils/permissions", () => ({
  ensureCollectionsRead,
}));
vi.mock("@/modules/organizations/utils/with-permission-guard", () => ({
  ensure,
}));
vi.mock("@/modules/organizations/service/organizations.service", () => ({
  getOrganizationBySlug: vi.fn(async () => ({ id: "org" })),
}));
vi.mock("@/modules/documents/server/documents-storage.service", () => ({
  createDocumentSignedUrl: signedUrl,
}));

import {
  getWithholdingCertificateUrlAction,
  uploadWithholdingCertificateAction,
} from "./withholding-certificate.action";

const CERTIFICATE_PATH = /^safe\/retenciones\/.+\.pdf$/;
const CERTIFICATE_FOLDER = /^safe\/retenciones\//;

function certificateForm(file: File) {
  const data = new FormData();
  data.set("orgSlug", "safe");
  data.set("file", file);
  return data;
}
describe("certificados de retención", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it("adjunta un PDF a la carpeta de la organización con permiso de gestión", async () => {
    upload.mockResolvedValue({ error: null });
    createClient.mockResolvedValue({
      storage: { from: vi.fn(() => ({ upload })) },
    });
    const file = new File(["%PDF-1.7"], "retencion.pdf", {
      type: "application/pdf",
    });
    const result = await uploadWithholdingCertificateAction(
      certificateForm(file)
    );
    expect(result).toMatchObject({
      success: true,
      filename: "retencion.pdf",
      path: expect.stringMatching(CERTIFICATE_PATH),
    });
    expect(ensure).toHaveBeenCalledWith("collections.manage", "safe");
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(CERTIFICATE_FOLDER),
      file,
      { contentType: "application/pdf", upsert: false }
    );
  });
  it("rechaza archivos de tipo incorrecto sin llamar al almacenamiento", async () => {
    const result = await uploadWithholdingCertificateAction(
      certificateForm(new File(["text"], "archivo.txt", { type: "text/plain" }))
    );
    expect(result.success).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });
  it.each([
    ["safe/retenciones/cert.pdf", true],
    ["otra/retenciones/cert.pdf", false],
  ])("verifica la organización en el comprobante %s", async (path, allowed) => {
    const eq = vi.fn().mockReturnThis();
    createClient.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq,
        maybeSingle: vi.fn(async () => ({
          data: {
            withholdings: [
              {
                type: "ganancias",
                amount: 100,
                certificateStoragePath: path,
                certificateFileName: "cert.pdf",
              },
            ],
          },
          error: null,
        })),
      })),
    });
    signedUrl.mockResolvedValue("https://storage.example/signed");
    const result = await getWithholdingCertificateUrlAction(
      "safe",
      "payment",
      0
    );
    expect(result.success).toBe(allowed);
    expect(ensureCollectionsRead).toHaveBeenCalledWith("safe");
    expect(eq).toHaveBeenCalledWith("organization_id", "org");
    expect(eq).toHaveBeenCalledWith("id", "payment");
    if (allowed) {
      expect(signedUrl).toHaveBeenCalledWith(
        path,
        expect.anything(),
        "cert.pdf"
      );
    } else {
      expect(signedUrl).not.toHaveBeenCalled();
    }
  });
});
