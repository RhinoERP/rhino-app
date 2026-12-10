export type MoetKind = "SO" | "ST" | "VE";

// Chess repite RAZON_SOCIAL en la cabecera: la segunda posición contiene el
// nombre de fantasía. Mantener clave interna distinta para conservar ambos datos.
const columns: Record<MoetKind, readonly { header: string; key: string }[]> = {
  SO: [
    "COD_DIST",
    "PERIODO",
    "CLIENTE",
    "RAZON_SOCIAL",
    { header: "RAZON_SOCIAL", key: "NOMBRE_FANTASIA" },
    "DIRECCION",
    "COD_POSTAL",
    "LOCALIDAD",
    "PROVINCIA",
    "MATERIAL",
    "CANTIDAD",
    "PRECIO",
    "RUBRO",
    "CUIT",
    "VENDEDOR",
  ].map((column) =>
    typeof column === "string" ? { header: column, key: column } : column
  ),
  ST: ["COD_DIST", "MATERIAL", "CANTIDAD", "PERIODO"].map((key) => ({
    header: key,
    key,
  })),
  VE: ["COD_DISTRIBUIDOR", "VENDEDOR", "COD_VENDEDOR"].map((key) => ({
    header: key,
    key,
  })),
};

const lengths: Record<string, number> = {
  COD_DIST: 10,
  COD_DISTRIBUIDOR: 10,
  CLIENTE: 15,
  RAZON_SOCIAL: 40,
  NOMBRE_FANTASIA: 40,
  DIRECCION: 100,
  COD_POSTAL: 10,
  LOCALIDAD: 30,
  PROVINCIA: 30,
  MATERIAL: 15,
  CANTIDAD: 15,
  RUBRO: 100,
  CUIT: 18,
  COD_VENDEDOR: 10,
  VENDEDOR: 40,
  PERIODO: 6,
  PRECIO: 18,
};
const NEEDS_CSV_QUOTES = /[;"\r\n]/;
const NEWLINE = /[\r\n]/;
const INTEGER = /^-?\d+$/;
const PRICE = /^ *\d+,\d{2}$/;
const UNSAFE_PREFIX = /^[=+\-@\t]/;

function encode(value: string): string {
  return NEEDS_CSV_QUOTES.test(value)
    ? `"${value.replaceAll('"', '""')}"`
    : value;
}

function validateQuantity(kind: MoetKind, value: string, index: number) {
  if (!INTEGER.test(value)) {
    throw new Error(`Fila ${index + 1}: CANTIDAD debe ser un entero`);
  }
  if (kind === "SO" && Number(value) === 0) {
    throw new Error(`Fila ${index + 1}: CANTIDAD cero no admitida en sell-out`);
  }
  if (kind === "ST" && Number(value) < 0) {
    throw new Error(`Fila ${index + 1}: STOCK negativo`);
  }
}

function validateField(
  kind: MoetKind,
  field: string,
  value: string,
  index: number
) {
  if (
    !value ||
    value.length >
      (field === "PERIODO" && kind === "SO" ? 8 : lengths[field]) ||
    NEWLINE.test(value)
  ) {
    throw new Error(
      `Fila ${index + 1}: ${field} vacío, inválido o demasiado largo`
    );
  }
  if (field === "CLIENTE" && value === "0") {
    throw new Error(`Fila ${index + 1}: CLIENTE no puede ser cero`);
  }
  if (field === "CANTIDAD") {
    validateQuantity(kind, value, index);
  } else if (field === "PRECIO") {
    if (!PRICE.test(value)) {
      throw new Error(
        `Fila ${index + 1}: PRECIO debe tener coma y dos decimales`
      );
    }
  } else if (UNSAFE_PREFIX.test(value)) {
    throw new Error(
      `Fila ${index + 1}: ${field} comienza con un carácter no permitido`
    );
  }
}

export function csvForMoet(
  kind: MoetKind,
  rows: Record<string, string | number>[]
): string {
  const header = columns[kind];
  const lines = rows.map((row, index) =>
    header
      .map(({ key }) => {
        const value =
          key === "PRECIO"
            ? String(row[key] ?? "")
            : String(row[key] ?? "").trim();
        validateField(kind, key, value, index);
        return encode(value);
      })
      .join(";")
  );
  return `${[header.map(({ header: label }) => label).join(";"), ...lines].join("\r\n")}\r\n`;
}

export function chessPrice(value: number): string {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error("Precio Moët inválido");
  }
  const formatted = value.toFixed(2).replace(".", ",");
  if (formatted.length > 18) {
    throw new Error("Precio Moët excede 18 caracteres");
  }
  return formatted.padStart(18, " ");
}

export function chessCsvBytes(content: string): Buffer {
  // Los cuatro archivos reales de Chess tienen bytes ISO-8859-1, no UTF-8.
  for (const character of content) {
    const point = character.codePointAt(0) ?? 0;
    if (point > 255 || (point >= 128 && point <= 159)) {
      throw new Error("Carácter no representable en el CSV Latin-1 de Chess");
    }
  }
  return Buffer.from(content, "latin1");
}

export function bottles(quantity: number, factor: number): number {
  const value = quantity * factor;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("La conversión a botellas debe dar un entero no negativo");
  }
  return value;
}
