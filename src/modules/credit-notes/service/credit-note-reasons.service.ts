import { createClient } from "@/lib/supabase/server";

export type CreditNoteReasonOption = {
  code: number;
  description: string;
};

export async function getCreditNoteReasonOptions(): Promise<
  CreditNoteReasonOption[]
> {
  const supabase = await createClient();
  // Los tipos generados aún no incluyen el catálogo incorporado por migración.
  const { data, error } = await supabase
    .from("credit_note_reason_codes" as never)
    .select("code, description")
    .order("code");
  if (error) {
    throw new Error(`No se pudieron cargar los motivos: ${error.message}`);
  }
  return (data ?? []) as unknown as CreditNoteReasonOption[];
}

export async function getCreditNoteReasonByCode(
  code: number
): Promise<CreditNoteReasonOption> {
  if (!Number.isInteger(code) || code < 1 || code > 28) {
    throw new Error("Seleccioná un motivo de nota de crédito válido");
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("credit_note_reason_codes" as never)
    .select("code, description")
    .eq("code", code)
    .maybeSingle();
  if (error || !data) {
    throw new Error("Seleccioná un motivo de nota de crédito válido");
  }
  return data as unknown as CreditNoteReasonOption;
}
