export const productImportColumns = [
  ["is_alcoholic", "Alcohólico", "Sí o No."],
  ["is_mobile_enabled", "Habilitado para móvil", "Sí o No (informativo)."],
  [
    "box_barcode",
    "Código de barras del bulto",
    "Guardar como texto para conservar los ceros iniciales.",
  ],
  [
    "unit_presentation",
    "Presentación individual",
    "Código del catálogo de la organización, por ejemplo BT.",
  ],
  [
    "box_presentation",
    "Presentación del bulto",
    "Código del catálogo de la organización, por ejemplo CA.",
  ],
  ["content_unit", "Unidad de contenido", "LT, KG o UN."],
  [
    "content_per_box",
    "Contenido por bulto",
    "Contenido total en la unidad indicada.",
  ],
  [
    "content_per_unit",
    "Contenido individual",
    "Si queda vacío se calcula con el contenido del bulto y las unidades por caja.",
  ],
  ["weight_per_box", "Peso por bulto", "Peso en kg."],
  ["original_created_at", "Fecha de alta original", "DD/MM/AAAA."],
  [
    "supplier_product_code",
    "Código del proveedor",
    "Código del artículo para el proveedor de la fila. Guardar como texto.",
  ],
] as const;
