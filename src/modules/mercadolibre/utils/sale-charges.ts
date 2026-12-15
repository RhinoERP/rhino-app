import { z } from "zod";

const chargesSchema = z.object({
  meli_charges: z
    .object({
      version: z.literal(1),
      shipping_amount: z.number().finite().nonnegative(),
    })
    .optional(),
});

/** Missing in historical sales; never reconstruct charges from today's catalog. */
export function readMeliShippingAmount(snapshot: unknown): number {
  if (snapshot === null || snapshot === undefined) {
    return 0;
  }
  return chargesSchema.parse(snapshot).meli_charges?.shipping_amount ?? 0;
}
