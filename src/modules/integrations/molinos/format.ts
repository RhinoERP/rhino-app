export type MolinosKind = "pop" | "zon" | "sto" | "sal" | "mnc";
export type Field = {
  name: string;
  type: "C" | "N" | "D";
  width: number;
  decimals?: number;
  required?: boolean;
};
const C = (name: string, width: number, required = false): Field => ({
  name,
  type: "C",
  width,
  required,
});
const N = (name: string, width: number, decimals = 0): Field => ({
  name,
  type: "N",
  width,
  decimals,
});
const D = (name: string): Field => ({
  name,
  type: "D",
  width: 8,
  required: true,
});

export const layouts: Record<MolinosKind, Field[]> = {
  pop: [
    C("distributor", 15, true),
    C("customer", 15, true),
    C("name", 50, true),
    C("cluster", 15, true),
    C("clusterName", 50, true),
    C("cuit", 20),
    C("address", 50),
    C("locality", 50),
    C("city", 50),
    C("province", 50),
    C("postalCode", 10),
    C("phone", 20),
    C("sellerName", 30),
    C("seller", 15),
    C("status", 1),
    C("activated", 8),
    N("latitude", 20, 7),
    N("longitude", 20, 7),
    N("branch", 5),
    C("visitDays", 7),
  ],
  zon: [
    C("distributor", 15, true),
    C("seller", 15, true),
    C("name", 50, true),
    N("branch", 5),
  ],
  sto: [
    C("distributor", 15, true),
    C("product", 15, true),
    C("ean", 15, true),
    N("quantity", 20, 2),
    D("date"),
    N("branch", 5),
  ],
  sal: [
    C("distributor", 15, true),
    C("customer", 15, true),
    C("promotion", 1, true),
    C("seller", 15, true),
    C("product", 15, true),
    C("ean", 15, true),
    N("quantity", 20, 2),
    N("net", 24, 6),
    D("start"),
    D("end"),
    N("discount", 24, 6),
    N("beforeDiscount", 24, 6),
    N("internalTax", 24, 6),
    N("branch", 5),
    C("returnReason", 3),
  ],
  mnc: [
    C("distributor", 15, true),
    C("customer", 15, true),
    C("seller", 15, true),
    D("date"),
    N("branch", 5),
    C("reason", 3, true),
  ],
};

const NO_NEWLINE = /[\r\n]/;
const DATE = /^\d{8}$/;
const DIGITS = /^\d+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DISTRIBUTOR = /^\w+$/;
const RETURN_REASONS = new Set(
  Array.from({ length: 14 }, (_, i) => String(i + 1).padStart(3, "0"))
);
const NO_PURCHASE_REASONS = new Set(["001", "002", "003", "004", "005"]);

function decimal(value: number, width: number, places: number): string {
  if (!Number.isFinite(value)) {
    throw new Error("Número inválido");
  }
  const scaled = Math.round(Math.abs(value) * 10 ** places);
  if (
    !Number.isSafeInteger(scaled) ||
    Math.abs(scaled / 10 ** places - Math.abs(value)) > 1e-7
  ) {
    throw new Error("Número con más decimales que los permitidos");
  }
  const negative = value < 0 ? "-" : "";
  const digits = String(scaled);
  if (digits.length + negative.length > width) {
    throw new Error("Número excede el ancho");
  }
  return `${negative}${digits.padStart(width - negative.length, "0")}`;
}

function fieldValue(
  field: Field,
  raw: string | number | null | undefined
): string {
  const value = raw == null ? "" : String(raw).trim();
  if (field.required && !value) {
    throw new Error(`${field.name} obligatorio`);
  }
  if (field.type === "N") {
    return decimal(value ? Number(value) : 0, field.width, field.decimals ?? 0);
  }
  if (NO_NEWLINE.test(value)) {
    throw new Error(`${field.name}: salto de línea inválido`);
  }
  if (
    field.type === "D" &&
    (!DATE.test(value) ||
      new Date(
        `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}T12:00:00Z`
      )
        .toISOString()
        .slice(0, 10)
        .replaceAll("-", "") !== value)
  ) {
    throw new Error(`${field.name}: fecha inválida`);
  }
  const bytes = Buffer.byteLength(value, "utf8");
  if (bytes > field.width) {
    throw new Error(`${field.name}: excede ${field.width} bytes`);
  }
  return `${value}${" ".repeat(field.width - bytes)}`;
}

type RecordRow = Record<string, string | number | null | undefined>;

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: valida los motivos y signos exigidos según cada tipo de archivo.
function validateRow(kind: MolinosKind, row: RecordRow) {
  if (kind === "sal") {
    const qty = Number(row.quantity);
    const net = Number(row.net);
    if (!["Y", "N"].includes(String(row.promotion)) || qty < 0 !== net < 0) {
      throw new Error("promoción o signos de venta inválidos");
    }
    if (row.start !== row.end) {
      throw new Error("fechas inicio/fin distintas");
    }
    if (qty < 0 && !RETURN_REASONS.has(String(row.returnReason))) {
      throw new Error("motivo de devolución obligatorio");
    }
    if (qty >= 0 && row.returnReason) {
      throw new Error("motivo de devolución solo para negativos");
    }
  }
  if (kind === "mnc" && !NO_PURCHASE_REASONS.has(String(row.reason))) {
    throw new Error("motivo de no compra inválido");
  }
  if (kind === "sto" && Number(row.quantity) < 0) {
    throw new Error("stock negativo");
  }
}

export function fixedFile(
  kind: MolinosKind,
  rows: RecordRow[],
  provider: "MOLINOS" | "PERNOD" = "MOLINOS"
): string {
  if (!rows.length) {
    throw new Error(`Sin registros para ${kind}: no se envía un archivo vacío`);
  }
  // El manual de Pernod marca la sucursal MNC como C(5), Molinos como N(5).
  const fields =
    kind === "mnc" && provider === "PERNOD"
      ? layouts.mnc.map((field) =>
          field.name === "branch" ? C("branch", 5, true) : field
        )
      : layouts[kind];
  const size = fields.reduce((total, field) => total + field.width, 0);
  return `${rows
    .map((row, index) => {
      try {
        validateRow(kind, row);
        const line = fields
          .map((field) => fieldValue(field, row[field.name]))
          .join("");
        if (Buffer.byteLength(line, "utf8") !== size) {
          throw new Error("longitud de registro incorrecta");
        }
        return line;
      } catch (error) {
        throw new Error(
          `Línea ${index + 1} (${kind}): ${error instanceof Error ? error.message : "error"}`
        );
      }
    })
    .join("\r\n")}\r\n`;
}

export function weekRange(date: string): {
  monday: string;
  sunday: string;
  week: string;
} {
  if (!ISO_DATE.test(date)) {
    throw new Error("Fecha inválida");
  }
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) {
    throw new Error("Fecha inválida");
  }
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const monday = day.toISOString().slice(0, 10);
  const sunday = new Date(day);
  sunday.setUTCDate(day.getUTCDate() + 6);
  const thursday = new Date(day);
  thursday.setUTCDate(day.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4, 12));
  jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7));
  const number = Math.round((day.getTime() - jan4.getTime()) / 604_800_000) + 1;
  return {
    monday,
    sunday: sunday.toISOString().slice(0, 10),
    week: `${String(number).padStart(2, "0")}${year}`,
  };
}

export function molinosFilename({
  distributor,
  branch,
  date,
  kind,
  now = new Date(),
}: {
  distributor: string;
  branch: string;
  date: string;
  kind: MolinosKind;
  now?: Date;
}): string {
  if (
    !DIGITS.test(branch) ||
    branch.length !== 4 ||
    !DISTRIBUTOR.test(distributor)
  ) {
    throw new Error("Código de distribuidor o sucursal inválido");
  }
  const stamp = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) =>
    stamp.find((item) => item.type === type)?.value ?? "";
  return `${distributor}-${branch}-${weekRange(date).week}-${kind}-${part("year")}${part("month")}${part("day")}${part("hour")}${part("minute")}.txt`;
}
