export type CollectionsAccessContext = {
  scope: "all" | "own";
  userId: string | null;
};

type Related<T> = T | T[] | null;

export type CollectionCustomerAssignment = {
  assigned_seller_id?: string | null;
};

export function canAccessCollectionCustomer(
  customer: Related<CollectionCustomerAssignment>,
  access: CollectionsAccessContext
): boolean {
  if (access.scope === "all") {
    return true;
  }
  const row = Array.isArray(customer) ? customer[0] : customer;
  return Boolean(
    access.userId &&
      row &&
      (row.assigned_seller_id === null ||
        row.assigned_seller_id === access.userId)
  );
}

export function canAccessCollectionReceivable(
  row: {
    customer: Related<CollectionCustomerAssignment>;
    sale: Related<{ user_id?: string | null }>;
    manual_invoice: Related<{ created_by?: string | null }>;
  },
  access: CollectionsAccessContext
): boolean {
  if (access.scope === "all") {
    return true;
  }
  const sale = Array.isArray(row.sale) ? row.sale[0] : row.sale;
  const invoice = Array.isArray(row.manual_invoice)
    ? row.manual_invoice[0]
    : row.manual_invoice;
  return (
    canAccessCollectionCustomer(row.customer, access) &&
    (sale?.user_id === access.userId || invoice?.created_by === access.userId)
  );
}
