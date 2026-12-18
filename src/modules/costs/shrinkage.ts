/*
 * Merma: motivos, cuándo pide aprobación y agrupaciones del reporte.
 * Puro (sin base de datos) para poder testearlo.
 */

export type ShrinkageKind = "normal" | "anormal";

export type ShrinkageMotive = {
  id: string;
  code: string | null;
  name: string;
  kind: ShrinkageKind;
  restricted: boolean;
  approvalThreshold: number | null;
  sort: number;
  isActive: boolean;
};

export type ShrinkageSettings = {
  /** Mermas de este valor o más quedan pendientes (0 = nunca). */
  approvalThreshold: number;
  /** Objetivo de merma, % de las ventas. */
  targetPct: number;
  notifyWhatsapp: boolean;
};

export const DEFAULT_SHRINKAGE_SETTINGS: ShrinkageSettings = {
  approvalThreshold: 0,
  targetPct: 1,
  notifyWhatsapp: true,
};

export const KIND_LABELS: Record<ShrinkageKind, string> = {
  normal: "Normal",
  anormal: "Evitable",
};

export const KIND_HELP: Record<ShrinkageKind, string> = {
  normal: "Es parte del negocio (vencido, degustación): va al costo de ventas.",
  anormal: "Se podía evitar (rotura, robo): es una pérdida.",
};

/** Motivos que trae cada empresa la primera vez. */
export const DEFAULT_MOTIVES: Omit<ShrinkageMotive, "id" | "isActive">[] = [
  {
    code: "vencido",
    name: "Vencido",
    kind: "normal",
    restricted: false,
    approvalThreshold: null,
    sort: 10,
  },
  {
    code: "rotura",
    name: "Rotura o daño",
    kind: "anormal",
    restricted: false,
    approvalThreshold: null,
    sort: 20,
  },
  {
    code: "faltante",
    name: "Faltante o robo",
    kind: "anormal",
    restricted: true,
    approvalThreshold: null,
    sort: 30,
  },
  {
    code: "inventario",
    name: "Diferencia de inventario",
    kind: "anormal",
    restricted: false,
    approvalThreshold: null,
    sort: 40,
  },
  {
    code: "peso",
    name: "Merma natural de peso",
    kind: "normal",
    restricted: false,
    approvalThreshold: null,
    sort: 50,
  },
  {
    code: "degustacion",
    name: "Degustación o muestra",
    kind: "normal",
    restricted: false,
    approvalThreshold: null,
    sort: 60,
  },
  {
    code: "consumo",
    name: "Consumo interno",
    kind: "normal",
    restricted: false,
    approvalThreshold: null,
    sort: 70,
  },
  {
    code: "proveedor",
    name: "Calidad o devolución a proveedor",
    kind: "normal",
    restricted: false,
    approvalThreshold: null,
    sort: 80,
  },
];

export type ApprovalCheck = {
  value: number;
  motive: Pick<ShrinkageMotive, "restricted" | "approvalThreshold">;
  settings: Pick<ShrinkageSettings, "approvalThreshold">;
  canApprove: boolean;
};

/** Por qué queda pendiente (null = se aplica directo). */
export function approvalReason(input: ApprovalCheck): string | null {
  if (input.canApprove) {
    return null;
  }
  if (input.motive.restricted) {
    return "Este motivo lo aprueba un administrador.";
  }
  const threshold =
    input.motive.approvalThreshold ?? input.settings.approvalThreshold;
  if (threshold > 0 && input.value >= threshold) {
    return "Supera el monto que necesita aprobación.";
  }
  return null;
}

/** Un lote vence antes de hoy (fecha YYYY-MM-DD). */
export function isExpired(expiration: string | null, today: string): boolean {
  return Boolean(expiration && expiration.slice(0, 10) < today);
}

/** Días que faltan para el vencimiento (negativo = vencido). */
export function daysToExpiry(
  expiration: string | null,
  today: string
): number | null {
  if (!expiration) {
    return null;
  }
  const a = Date.parse(`${expiration.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

/** El motivo sugerido para un lote: vencido si ya venció. */
export function suggestedMotive(
  motives: ShrinkageMotive[],
  expired: boolean
): ShrinkageMotive | null {
  const active = motives.filter((m) => m.isActive);
  if (expired) {
    return active.find((m) => m.code === "vencido") ?? null;
  }
  return null;
}

/** Busca el motivo de la lista con ese nombre (sin mayúsculas ni acentos). */
const ACCENTS = /[\u0300-\u036f]/g;
const plain = (s: string) =>
  s.normalize("NFD").replace(ACCENTS, "").trim().toLowerCase();

export function motiveByName(
  motives: ShrinkageMotive[],
  name: string
): ShrinkageMotive | null {
  const key = plain(name);
  return motives.find((m) => plain(m.name) === key) ?? null;
}

/** % de merma sobre ventas contra el objetivo. */
export function targetStatus(
  loss: number,
  sales: number,
  targetPct: number
): { pct: number | null; over: boolean } {
  if (!(sales > 0)) {
    return { pct: null, over: false };
  }
  const pct = (loss / sales) * 100;
  return { pct, over: targetPct > 0 && pct > targetPct };
}

/** Texto del aviso al administrador (WhatsApp / campanita). */
export function approvalMessage(input: {
  userName: string;
  product: string;
  qty: string;
  motive: string;
  value: string;
  note: string | null;
  link: string | null;
}): string {
  const lines = [
    "*Merma para aprobar*",
    `${input.userName} cargó ${input.qty} de ${input.product}.`,
    `Motivo: ${input.motive}${input.note ? ` (${input.note})` : ""}.`,
    `Valor: ${input.value}.`,
  ];
  if (input.link) {
    lines.push(`Aprobala o rechazala acá: ${input.link}`);
  }
  return lines.join("\n");
}
