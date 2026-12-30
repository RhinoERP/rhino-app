import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  canViewAllCustomers,
  customerSellerScopeFilter,
} from "@/modules/customers/service/customer-visibility";
import { getOrganizationBySlug } from "@/modules/organizations/service/organizations.service";
import { getSalesAccessContext } from "@/modules/sales/service/sales.service";

export type CustomerGroup = { id: string; name: string };
export type GroupMember = {
  customer_id: string;
  group_id: string;
  business_name: string;
};

async function context(orgSlug: string) {
  const org = await getOrganizationBySlug(orgSlug);
  if (!org?.id) {
    throw new Error("Organización no encontrada");
  }
  // La migración nueva todavía no forma parte de los tipos generados de Supabase.
  const db = (await createClient()) as unknown as SupabaseClient;
  return { db, organizationId: org.id };
}

async function ensureActiveCustomers(
  db: SupabaseClient,
  organizationId: string,
  customerIds: string[],
  orgSlug: string
) {
  const access = await getSalesAccessContext(orgSlug);
  const canViewAll = canViewAllCustomers(access.permissions);
  if (!(canViewAll || access.userId)) {
    throw new Error("No se pueden agregar clientes fuera de tu cartera");
  }
  let query = db
    .from("customers")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("is_active", true)
    .in("id", customerIds);
  if (!canViewAll && access.userId) {
    query = query.or(customerSellerScopeFilter(access.userId));
  }
  const { data, error } = await query;
  if (error || data?.length !== customerIds.length) {
    throw new Error(
      canViewAll
        ? "Solo se pueden agregar clientes activos de esta organización"
        : "Solo se pueden agregar clientes activos de tu cartera o sin vendedor"
    );
  }
}

export async function getCustomerGroups(orgSlug: string) {
  const { db, organizationId } = await context(orgSlug);
  const [{ data: groups, error }, { data: memberships, error: membersError }] =
    await Promise.all([
      db
        .from("customer_groups")
        .select("id, name")
        .eq("organization_id", organizationId)
        .order("name"),
      db
        .from("customer_group_members")
        .select("customer_id, group_id")
        .eq("organization_id", organizationId),
    ]);
  if (error) {
    throw new Error(error.message);
  }
  if (membersError) {
    throw new Error(membersError.message);
  }
  return {
    groups: (groups ?? []) as CustomerGroup[],
    members: (memberships ?? []) as Pick<
      GroupMember,
      "customer_id" | "group_id"
    >[],
  };
}

export async function createCustomerGroup(
  orgSlug: string,
  name: string,
  customerIds: string[]
) {
  const { db, organizationId } = await context(orgSlug);
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 120) {
    throw new Error("Ingresá un nombre de hasta 120 caracteres");
  }
  if (
    customerIds.length < 1 ||
    new Set(customerIds).size !== customerIds.length
  ) {
    throw new Error("Seleccioná clientes sin repetir");
  }
  await ensureActiveCustomers(db, organizationId, customerIds, orgSlug);

  const { data: group, error } = await db
    .from("customer_groups")
    .insert({ organization_id: organizationId, name: trimmed })
    .select("id")
    .single();
  if (error) {
    throw new Error(error.message);
  }
  const { error: memberError } = await db.from("customer_group_members").insert(
    customerIds.map((customerId) => ({
      customer_id: customerId,
      group_id: group.id,
      organization_id: organizationId,
    }))
  );
  if (memberError) {
    await db
      .from("customer_groups")
      .delete()
      .eq("id", group.id)
      .eq("organization_id", organizationId);
    throw new Error(
      "No se pudo agregar los clientes. Verificá que no pertenezcan a otro grupo."
    );
  }
}

export async function addCustomerToGroup(
  orgSlug: string,
  groupId: string,
  customerId: string
) {
  const { db, organizationId } = await context(orgSlug);
  await ensureActiveCustomers(db, organizationId, [customerId], orgSlug);
  const { error } = await db.from("customer_group_members").insert({
    organization_id: organizationId,
    group_id: groupId,
    customer_id: customerId,
  });
  if (error) {
    throw new Error(
      "No se pudo agregar el cliente. Verificá que no pertenezca a otro grupo."
    );
  }
}

export async function removeCustomerFromGroup(
  orgSlug: string,
  groupId: string,
  customerId: string
) {
  const { db, organizationId } = await context(orgSlug);
  const { error } = await db
    .from("customer_group_members")
    .delete()
    .eq("organization_id", organizationId)
    .eq("group_id", groupId)
    .eq("customer_id", customerId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function renameCustomerGroup(
  orgSlug: string,
  groupId: string,
  name: string
) {
  const { db, organizationId } = await context(orgSlug);
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 120) {
    throw new Error("Ingresá un nombre de hasta 120 caracteres");
  }
  const { error } = await db
    .from("customer_groups")
    .update({ name: trimmed })
    .eq("id", groupId)
    .eq("organization_id", organizationId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteCustomerGroup(orgSlug: string, groupId: string) {
  const { db, organizationId } = await context(orgSlug);
  const { error } = await db
    .from("customer_groups")
    .delete()
    .eq("id", groupId)
    .eq("organization_id", organizationId);
  if (error) {
    throw new Error(error.message);
  }
}

export async function getGroupForCustomer(orgSlug: string, customerId: string) {
  const { db, organizationId } = await context(orgSlug);
  const { data: membership, error } = await db
    .from("customer_group_members")
    .select("group_id")
    .eq("organization_id", organizationId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  if (!membership) {
    return null;
  }
  const { data: group, error: groupError } = await db
    .from("customer_groups")
    .select("id, name")
    .eq("id", membership.group_id)
    .eq("organization_id", organizationId)
    .single();
  if (groupError) {
    throw new Error(groupError.message);
  }
  const { data: members, error: membersError } = await db
    .from("customer_group_members")
    .select("customer_id")
    .eq("organization_id", organizationId)
    .eq("group_id", group.id);
  if (membersError) {
    throw new Error(membersError.message);
  }
  return {
    id: group.id as string,
    name: group.name as string,
    customerIds: (members ?? []).map((member) => member.customer_id as string),
  };
}
