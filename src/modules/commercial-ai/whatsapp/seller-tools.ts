import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { normalizeCompetitor } from "../reports/competitors";
import { insertCompetitorPrice } from "../reports/competitors.service";
import type { AssistantChannel } from "../service/assistant.service";
import type { CommercialAiSnapshot, VisitResult } from "../types";
import {
  OrderToolError,
  prepareOrderDraft,
  searchProducts,
} from "./seller-orders";

/**
 * Herramientas que el asistente solo tiene por WhatsApp: el vendedor cuenta lo
 * que pasó ("pasé por X, pidieron 20 kg") y el asistente lo anota en Rhinos.
 * El cliente siempre tiene que estar en la cartera visible del usuario.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RESULTS: VisitResult[] = [
  "pedido",
  "interesado",
  "noestaba",
  "seguimiento",
  "nofue",
];
const RESULT_TEXT: Record<VisitResult, string> = {
  pedido: "Pedido",
  interesado: "Interesado",
  noestaba: "No estaba",
  seguimiento: "Seguimiento",
  nofue: "No fue",
};
const MAX_NOTE = 1000;

class SellerToolError extends OrderToolError {}

const SELLER_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "registrar_visita",
    description:
      "Anota en Rhinos una visita o charla con un cliente de la cartera del vendedor: el resultado y una nota con lo que pasó (qué pidió, qué dijo, qué quedó pendiente). Si la parada está en la ruta de hoy, la marca como hecha.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        cliente_id: {
          type: "string",
          description: "Id del cliente (de buscar_clientes o del resumen).",
        },
        resultado: {
          type: "string",
          enum: RESULTS,
          description:
            "pedido: hizo o va a hacer un pedido; interesado: le interesó algo; noestaba: no lo atendieron; seguimiento: hay que volver a contactarlo; nofue: no llegó a ir.",
        },
        nota: {
          type: "string",
          description: "Lo que contó el vendedor, en una o dos frases.",
        },
      },
      required: ["cliente_id", "resultado", "nota"],
      additionalProperties: false,
    },
  },
  {
    name: "crear_recordatorio",
    description:
      "Crea un pendiente (próximo paso) para un cliente en una fecha. Aparece en Hoy y en el resumen diario del vendedor.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        cliente_id: { type: "string" },
        fecha: {
          type: "string",
          description: "AAAA-MM-DD. 'El jueves' es el próximo jueves.",
        },
        que: { type: "string", description: "Qué hay que hacer." },
      },
      required: ["cliente_id", "fecha", "que"],
      additionalProperties: false,
    },
  },
  {
    name: "registrar_precio_competencia",
    description:
      "Anota un precio de la competencia que vio el vendedor (en un cliente, una góndola o una lista): producto nuestro equivalente, competidor y precio por unidad o por kilo, igual que nuestra lista. Buscá antes el producto con buscar_productos.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        producto_id: { type: "string", description: "De buscar_productos." },
        competidor: {
          type: "string",
          description: "Nombre del distribuidor o marca competidora.",
        },
        precio: {
          type: "number",
          description: "Precio por unidad, o por kilo en productos por peso.",
        },
        lugar: {
          type: ["string", "null"],
          description: "Dónde lo vio (cliente, local, zona), si lo dijo.",
        },
        cliente_id: {
          type: ["string", "null"],
          description: "Id del cliente donde lo vio, si es de la cartera.",
        },
      },
      required: ["producto_id", "competidor", "precio", "lugar", "cliente_id"],
      additionalProperties: false,
    },
  },
  {
    name: "buscar_productos",
    description:
      "Busca productos activos del catálogo por nombre, código o marca. Devuelve producto_id, unidad, si se vende por peso o cuenta piezas, stock y precio. Pasá cliente_id para ver el precio de ese cliente (su lista).",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        texto: {
          type: "string",
          description: "Lo que dijo el vendedor, ej. 'cremoso cremac'.",
        },
        cliente_id: {
          type: ["string", "null"],
          description: "Id del cliente si ya se sabe, para el precio.",
        },
      },
      required: ["texto", "cliente_id"],
      additionalProperties: false,
    },
  },
  {
    name: "preparar_pedido",
    description:
      "Arma un pedido (preventa) para un cliente de la cartera con precios de su lista e impuestos, y lo deja esperando confirmación. NO lo carga: se carga recién cuando el vendedor responde 'sí'. Armar otro reemplaza al anterior, así que para corregir mandá el pedido completo de nuevo.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        cliente_id: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              producto_id: {
                type: "string",
                description: "De buscar_productos.",
              },
              cantidad: {
                type: "number",
                description:
                  "Cantidad pedida: unidades, o kg/lt en productos por peso.",
              },
              en_piezas: {
                type: "boolean",
                description:
                  "true si en un producto por peso que cuenta piezas el vendedor pidió piezas/hormas/unidades en vez de kilos.",
              },
            },
            required: ["producto_id", "cantidad", "en_piezas"],
            additionalProperties: false,
          },
        },
        nota: {
          type: ["string", "null"],
          description: "Aclaración para el depósito, si la dijo.",
        },
      },
      required: ["cliente_id", "items", "nota"],
      additionalProperties: false,
    },
  },
];

function customerOf(snapshot: CommercialAiSnapshot, id: unknown) {
  const customer = snapshot.customers.find((c) => c.id === String(id ?? ""));
  if (!customer) {
    throw new SellerToolError(
      "Ese cliente no está en tu cartera. Buscalo con buscar_clientes."
    );
  }
  return customer;
}

function text(value: unknown): string {
  return String(value ?? "")
    .trim()
    .slice(0, MAX_NOTE);
}

async function registerVisit(
  snapshot: CommercialAiSnapshot,
  input: Record<string, unknown>
) {
  const customer = customerOf(snapshot, input.cliente_id);
  const result = String(input.resultado) as VisitResult;
  if (!RESULTS.includes(result)) {
    throw new SellerToolError("Resultado inválido.");
  }
  const note = text(input.nota);
  const admin = createAdminClient();

  const route = snapshot.prospecting.routes.find(
    (r) => r.date === snapshot.today && r.sellerId === snapshot.currentUserId
  );
  const stop = route?.stops.find(
    (s) => s.kind === "cliente" && s.accountId === customer.id
  );
  if (stop) {
    const { error } = await admin
      .from("commercial_ai_route_stops")
      .update({ result, note, result_at: new Date().toISOString() })
      .eq("id", stop.id)
      .eq("organization_id", snapshot.organizationId);
    if (error) {
      throw new Error(error.message);
    }
  }

  const [checkin, event] = await Promise.all([
    admin.from("commercial_ai_checkins").insert({
      organization_id: snapshot.organizationId,
      user_id: snapshot.currentUserId,
      user_name: snapshot.currentUserName,
      route_id: route && stop ? route.id : null,
      stop_id: stop?.id ?? null,
      customer_id: customer.id,
      result,
      note,
      location_error: "Cargado por WhatsApp",
    }),
    admin.from("commercial_ai_events").insert({
      organization_id: snapshot.organizationId,
      customer_id: customer.id,
      kind: "note",
      body: `Visita (WhatsApp) · ${RESULT_TEXT[result]}${note ? `: ${note}` : ""}`,
      actor_id: snapshot.currentUserId,
      actor_name: snapshot.currentUserName,
    }),
  ]);
  if (checkin.error || event.error) {
    throw new Error((checkin.error ?? event.error)?.message);
  }
  return {
    guardado: true,
    cliente: customer.name,
    resultado: RESULT_TEXT[result],
    en_ruta_de_hoy: Boolean(stop),
  };
}

async function createReminder(
  snapshot: CommercialAiSnapshot,
  input: Record<string, unknown>
) {
  const customer = customerOf(snapshot, input.cliente_id);
  const date = String(input.fecha ?? "");
  if (!ISO_DATE.test(date)) {
    throw new SellerToolError("La fecha tiene que ser AAAA-MM-DD.");
  }
  if (date < snapshot.today) {
    throw new SellerToolError("La fecha ya pasó. Pedile otra al vendedor.");
  }
  const body = text(input.que);
  if (!body) {
    throw new SellerToolError("Falta qué hay que hacer.");
  }
  const { error } = await createAdminClient()
    .from("commercial_ai_tasks")
    .insert({
      organization_id: snapshot.organizationId,
      customer_id: customer.id,
      seller_id: snapshot.currentUserId,
      body,
      due_date: date,
      created_by: snapshot.currentUserId,
    });
  if (error) {
    throw new Error(error.message);
  }
  return { guardado: true, cliente: customer.name, fecha: date, que: body };
}

async function registerCompetitorPrice(
  snapshot: CommercialAiSnapshot,
  input: Record<string, unknown>
) {
  const price = Number(input.precio);
  const competitor = normalizeCompetitor(String(input.competidor ?? ""));
  if (!(price > 0)) {
    throw new SellerToolError("Falta el precio.");
  }
  if (competitor.length < 2) {
    throw new SellerToolError("Falta el nombre del competidor.");
  }
  const place =
    String(input.lugar ?? "")
      .trim()
      .slice(0, 120) || null;
  const customerId = input.cliente_id ? String(input.cliente_id) : null;
  try {
    const { product } = await insertCompetitorPrice({
      organizationId: snapshot.organizationId,
      userId: snapshot.currentUserId,
      productId: String(input.producto_id ?? ""),
      competitor,
      price,
      date: snapshot.today,
      place,
      note: null,
      customerId,
      source: "whatsapp",
    });
    return {
      guardado: true,
      producto: product,
      competidor: competitor,
      precio: price,
    };
  } catch (error) {
    throw new SellerToolError(
      error instanceof Error ? error.message : "No se pudo guardar."
    );
  }
}

const HANDLERS: Record<
  string,
  (snapshot: CommercialAiSnapshot, input: Record<string, unknown>) => unknown
> = {
  registrar_visita: registerVisit,
  crear_recordatorio: createReminder,
  buscar_productos: searchProducts,
  registrar_precio_competencia: registerCompetitorPrice,
  preparar_pedido: prepareOrderDraft,
};

const WEEKDAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

const WHATSAPP_PROMPT = `CANAL: WhatsApp. El vendedor te escribe desde la calle.
- Respondé corto (hasta 80 palabras), en texto plano de WhatsApp: *negrita* con un asterisco, viñetas con "• ". No uses links [[...]] ni tablas.
- Si cuenta una visita o charla con un cliente, usá registrar_visita. Si dice que tiene que volver, llamar o mandar algo otro día, usá crear_recordatorio. Si no sabés qué cliente es, usá buscar_clientes; si hay más de uno parecido, preguntale cuál.
- Después de guardar, confirmá en una línea qué anotaste. No inventes datos que no dijo.
- Si pide un mensaje para un cliente, escribilo listo para reenviar.
- PRECIOS DE LA COMPETENCIA: si cuenta a cuánto vende otro distribuidor o marca ("Lácteos Sur tiene el cremoso a 7200"), buscá nuestro producto equivalente con buscar_productos y anotalo con registrar_precio_competencia. Confirmá en una línea comparando con nuestro precio de lista.
- PEDIDOS: si quiere cargar un pedido, identificá el cliente (buscar_clientes) y cada producto (buscar_productos con cliente_id). Si un producto tiene varias opciones parecidas, preguntá cuál antes de seguir. En productos por peso que cuentan piezas, si dijo "5 cremosos" u "hormas" son piezas (en_piezas true); si dijo kilos, en_piezas false. Después llamá preparar_pedido y respondé con el resumen_para_el_vendedor tal cual, sin agregar nada. Nunca digas que el pedido está cargado: se carga solo cuando él responde "sí". Si pide cambios, volvé a llamar preparar_pedido con el pedido completo.`;

function scopeRule(snapshot: CommercialAiSnapshot): string {
  if (snapshot.role === "gerente") {
    return "- ALCANCE: este usuario es gerente y por WhatsApp ve toda la empresa. Igual, solo puede cargar pedidos de clientes asignados a él.";
  }
  return `- ALCANCE: solo tenés la cartera de ${snapshot.currentUserName} (clientes asignados a él en Rhinos) y las herramientas devuelven solo eso. Si pregunta por otros vendedores, clientes que no son suyos o totales de la empresa, decile que por acá solo ves su cartera; no estimes ni completes con otros datos.`;
}

/** Canal WhatsApp para askAssistant: prompt y herramientas de escritura. */
export function whatsappChannel(
  snapshot: CommercialAiSnapshot
): AssistantChannel {
  const weekday = WEEKDAYS[new Date(`${snapshot.today}T12:00:00Z`).getUTCDay()];
  return {
    prompt: `${WHATSAPP_PROMPT}\n- Hoy es ${weekday} ${snapshot.today}.\n${scopeRule(snapshot)}`,
    tools: SELLER_TOOLS,
    runTool: (block) => {
      const handler = HANDLERS[block.name];
      if (!handler) {
        return null;
      }
      return (async () => {
        try {
          const result = await handler(
            snapshot,
            (block.input ?? {}) as Record<string, unknown>
          );
          return {
            type: "tool_result" as const,
            tool_use_id: block.id,
            content: JSON.stringify(result),
          };
        } catch (error) {
          const known = error instanceof OrderToolError;
          if (!known) {
            console.error(`IA Comercial: falló ${block.name}`, error);
          }
          return {
            type: "tool_result" as const,
            tool_use_id: block.id,
            is_error: true,
            content: known
              ? error.message
              : "Falló por un error del sistema, no por el pedido. Decile al vendedor que no se guardó nada y que lo reintente en un rato; no inventes otra causa.",
          };
        }
      })();
    },
  };
}
