"use server";

import type { CustomerCreditDisplay } from "../service/collections.service";
import { getCustomerCreditsForDisplay } from "../service/collections.service";
import { ensureCollectionsRead } from "../utils/permissions";

export async function getCustomerCreditsDisplayAction(
  orgSlug: string,
  customerId: string
): Promise<CustomerCreditDisplay[]> {
  await ensureCollectionsRead(orgSlug);
  try {
    return await getCustomerCreditsForDisplay(orgSlug, customerId);
  } catch {
    return [];
  }
}
