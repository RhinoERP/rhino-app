"use server";

import { revalidatePath } from "next/cache";
import { ensure } from "@/modules/organizations/utils/with-permission-guard";
import {
  addCustomerToGroup,
  createCustomerGroup,
  deleteCustomerGroup,
  removeCustomerFromGroup,
  renameCustomerGroup,
} from "../service/customer-groups.service";

type GroupChange =
  | { type: "create"; name: string; customerIds: string[] }
  | { type: "rename"; groupId: string; name: string }
  | { type: "delete"; groupId: string }
  | { type: "add"; groupId: string; customerId: string }
  | { type: "remove"; groupId: string; customerId: string };

export async function changeCustomerGroupAction(
  orgSlug: string,
  change: GroupChange
) {
  await ensure("customers.manage", orgSlug);
  try {
    switch (change.type) {
      case "create":
        await createCustomerGroup(orgSlug, change.name, change.customerIds);
        break;
      case "rename":
        await renameCustomerGroup(orgSlug, change.groupId, change.name);
        break;
      case "delete":
        await deleteCustomerGroup(orgSlug, change.groupId);
        break;
      case "add":
        await addCustomerToGroup(orgSlug, change.groupId, change.customerId);
        break;
      case "remove":
        await removeCustomerFromGroup(
          orgSlug,
          change.groupId,
          change.customerId
        );
        break;
      default:
        throw new Error("Operación de grupo no válida");
    }
    revalidatePath(`/org/${orgSlug}/grupos-de-clientes`);
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo modificar el grupo",
    };
  }
}
