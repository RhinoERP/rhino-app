export const DASHBOARD_WIDGETS = [
  "whatsapp",
  "units",
  "kilos",
  "boxes",
  "outlets",
  "revenue",
  "price",
  "evolution",
  "breakdown",
  "suppliers",
  "buyers",
  "buyer_dejo_de_comprar",
  "buyer_no_compro_mes",
  "buyer_en_baja",
  "buyer_nuevo",
  "buyer_en_alza",
  "buyer_volumetricos",
  "buyer_top_up",
  "buyer_top_down",
  "buyer_customers",
  "zones",
] as const;

export type DashboardWidgetKey = (typeof DASHBOARD_WIDGETS)[number];

export const SELLER_DASHBOARD_WIDGETS = [
  "units",
  "kilos",
  "boxes",
  "outlets",
  "revenue",
  "evolution",
] as const satisfies readonly DashboardWidgetKey[];
