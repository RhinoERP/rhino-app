import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteReportDialog } from "./delete-report-dialog";

const mocks = vi.hoisted(() => ({
  deleteAction: vi.fn(),
  error: vi.fn(),
  handlers: new Map<string, () => Promise<void> | void>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/modules/reports/reports.actions", () => ({
  deleteReportAction: mocks.deleteAction,
}));
vi.mock("sonner", () => ({ toast: { error: mocks.error } }));
vi.mock("@/components/ui/dialog", () => {
  const Container = ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  );
  return {
    Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
      open ? <div>{children}</div> : null,
    DialogContent: Container,
    DialogDescription: Container,
    DialogFooter: Container,
    DialogHeader: Container,
    DialogTitle: Container,
  };
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onClick,
    disabled,
    variant,
  }: {
    children: string;
    onClick: () => Promise<void> | void;
    disabled?: boolean;
    variant?: string;
  }) => {
    mocks.handlers.set(children, onClick);
    return (
      <button data-variant={variant} disabled={disabled} type="button">
        {children}
      </button>
    );
  },
}));

const report = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Mi reporte",
};

describe("confirmación para borrar reportes", () => {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  const render = () =>
    renderToStaticMarkup(
      <DeleteReportDialog
        onClose={onClose}
        onDeleted={onDeleted}
        orgSlug="demo"
        report={report}
      />
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.handlers.clear();
  });

  it("muestra el nombre, la advertencia y el botón destructivo sin borrar al abrir", () => {
    const html = render();
    expect(html).toContain("Eliminar reporte");
    expect(html).toContain("Mi reporte");
    expect(html).toContain("no se puede deshacer");
    expect(html).toContain('data-variant="destructive"');
    expect(html).toContain("Cancelar");
    expect(mocks.deleteAction).not.toHaveBeenCalled();
  });

  it("cancelar cierra sin solicitar la eliminación", () => {
    render();
    mocks.handlers.get("Cancelar")?.();
    expect(onClose).toHaveBeenCalledOnce();
    expect(mocks.deleteAction).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("actualiza la lista y cierra solo cuando el backend confirma", async () => {
    const saved: [] = [];
    mocks.deleteAction.mockResolvedValue({ success: true, saved });
    render();
    await mocks.handlers.get("Eliminar")?.();
    expect(mocks.deleteAction).toHaveBeenCalledOnce();
    expect(mocks.deleteAction).toHaveBeenCalledWith("demo", report.id);
    expect(onDeleted).toHaveBeenCalledWith(saved);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("mantiene el diálogo y la lista intactos si el servidor rechaza el borrado", async () => {
    mocks.deleteAction.mockResolvedValue({
      success: false,
      error: "No tenés permiso.",
    });
    render();
    await mocks.handlers.get("Eliminar")?.();
    expect(mocks.error).toHaveBeenCalledWith("No tenés permiso.");
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("informa errores de red e impide dos solicitudes simultáneas", async () => {
    let rejectRequest: (error: Error) => void = vi.fn();
    mocks.deleteAction.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectRequest = reject;
        })
    );
    render();
    const confirm = mocks.handlers.get("Eliminar");
    const first = confirm?.();
    await confirm?.();
    expect(mocks.deleteAction).toHaveBeenCalledOnce();
    rejectRequest(new Error("Red no disponible"));
    await first;
    expect(mocks.error).toHaveBeenCalledWith("No se pudo eliminar el reporte.");
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
