"use server";

import { revalidatePath } from "next/cache";
import type {
  CreateIssuedCheckInput,
  CreateReceivedCheckInput,
} from "@/lib/accounting-client";
import {
  createChequeEmitidoServer,
  createChequeRecibidoServer,
  debitarChequeEmitidoServer,
  devolverChequeEndosadoServer,
  rechazarChequeEmitidoServer,
  rechazarChequeRecibidoServer,
} from "@/lib/accounting-server";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";

type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string };

// ── Cheques recibidos ─────────────────────────────────────────────────────────

export async function createChequeRecibidoAction(
  orgSlug: string,
  input: Omit<CreateReceivedCheckInput, "orgId" | "receivablePaymentId">
): Promise<ActionResult<{ id: string }>> {
  await ensure("treasury.checks.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { success: false, error: "Organización no encontrada" };
  }

  try {
    const cheque = await createChequeRecibidoServer({
      ...input,
      receivablePaymentId: undefined,
      orgId: org.id,
    });
    revalidatePath(`/org/${orgSlug}/tesoreria`);
    return { success: true, data: { id: cheque.id } };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Error al registrar cheque recibido",
    };
  }
}

export async function rechazarChequeRecibidoAction(
  orgSlug: string,
  chequeId: string,
  preserveWithholdings = true
): Promise<ActionResult<{ id: string }>> {
  await ensure("treasury.checks.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { success: false, error: "Organización no encontrada" };
  }

  try {
    const cheque = await rechazarChequeRecibidoServer(
      chequeId,
      org.id,
      preserveWithholdings
    );
    revalidatePath(`/org/${orgSlug}/tesoreria`);
    revalidatePath(`/org/${orgSlug}/cobranzas`);
    return { success: true, data: { id: cheque.id } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Error al rechazar cheque",
    };
  }
}

export async function devolverChequeEndosadoAction(
  orgSlug: string,
  chequeId: string,
  endorsementId?: string
): Promise<ActionResult<{ id: string }>> {
  await ensure("treasury.checks.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { success: false, error: "Organización no encontrada" };
  }
  try {
    const cheque = await devolverChequeEndosadoServer(
      chequeId,
      org.id,
      endorsementId
    );
    revalidatePath(`/org/${orgSlug}/tesoreria`);
    revalidatePath(`/org/${orgSlug}/cobranzas`);
    return { success: true, data: { id: cheque.id } };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo devolver el cheque",
    };
  }
}

// ── Cheques emitidos ──────────────────────────────────────────────────────────

export async function createChequeEmitidoAction(
  orgSlug: string,
  input: Omit<CreateIssuedCheckInput, "orgId">
): Promise<ActionResult<{ id: string }>> {
  await ensure("treasury.checks.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { success: false, error: "Organización no encontrada" };
  }

  try {
    const cheque = await createChequeEmitidoServer({
      ...input,
      orgId: org.id,
    });
    revalidatePath(`/org/${orgSlug}/tesoreria`);
    return { success: true, data: { id: cheque.id } };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Error al registrar cheque emitido",
    };
  }
}

export async function debitarChequeEmitidoAction(
  orgSlug: string,
  chequeId: string
): Promise<ActionResult<{ id: string }>> {
  await ensure("treasury.checks.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { success: false, error: "Organización no encontrada" };
  }

  try {
    const cheque = await debitarChequeEmitidoServer(chequeId, org.id);
    revalidatePath(`/org/${orgSlug}/tesoreria`);
    return { success: true, data: { id: cheque.id } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Error al debitar cheque",
    };
  }
}

export async function rechazarChequeEmitidoAction(
  orgSlug: string,
  chequeId: string
): Promise<ActionResult<{ id: string }>> {
  await ensure("treasury.checks.manage", orgSlug);
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    return { success: false, error: "Organización no encontrada" };
  }

  try {
    const cheque = await rechazarChequeEmitidoServer(chequeId, org.id);
    revalidatePath(`/org/${orgSlug}/tesoreria`);
    return { success: true, data: { id: cheque.id } };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error ? err.message : "Error al rechazar cheque emitido",
    };
  }
}
