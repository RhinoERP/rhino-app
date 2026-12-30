# RhinosApp — contexto para trabajar en este repo

Leé esto antes de tocar nada. Es la memoria del proyecto: reglas, cómo está
armado y en qué quedó cada cosa. Actualizalo cuando cierres algo importante.

## Reglas que no se rompen

- **Rama de trabajo: `feat/inteligencia-comercial`.** Todo el trabajo de IA
  Comercial (y lo que se pida en estas sesiones) va ahí.
- **NUNCA cambiar nada de `main`.** Ni commits, ni merges, ni PRs que lo toquen.
- Push siempre así: `git push origin HEAD:refs/heads/feat/inteligencia-comercial`.
- Secretos (tokens de Meta, Mercado Pago, Supabase, Resend, VAPID…): **nunca**
  por chat ni en el código. El dueño los pega directo en Vercel / Meta / MP.
- Términos y condiciones, datos de tarjeta y cambios de cuenta los hace el
  dueño, no el asistente.
- Idioma de la app y de los mensajes: español rioplatense, con voseo.

## Quién y para qué

- Dueño: Manuel "Manete" Isaac, fundador de RhinosApp SRL. Perfil no técnico:
  quiere resultados probados, explicaciones cortas y directas.
- Producto: ERP + CRM para distribuidoras de alimentos (quesos, fiambres,
  almacén). Flujo: Compra → Stock → Preventa → Venta → Despacho → Cobro.
- Diferencial: **IA Comercial** (vender más: recuperar clientes, cross-sell,
  metas, rutas, prospección) e integración con **WhatsApp**.

## Stack

- Next.js 16 (App Router, server actions, `after()`), React, TanStack Query,
  shadcn/ui, Tailwind, Phosphor icons, Recharts, Sonner.
- Supabase (Postgres + RLS + Storage). Bucket `documents`, rutas `<orgSlug>/…`.
- pnpm · Biome (complejidad cognitiva máx. 15, regex a nivel módulo, sin
  ternarios anidados) · Vitest · `tsc` con `NODE_OPTIONS=--max-old-space-size=7000`.
- Deploy en Vercel, proyecto `rhino-app-dev`. Preview de esta rama:
  https://rhino-app-dev-git-feat-inteligencia-bd522e-rhino-apps-projects.vercel.app
  (para redeployar sin cambios: commit vacío y push).
- Base de prueba de esta rama: Supabase `mzfmkptebjmporfojaei`, rama
  `feat/inteligencia-comercial`; aplica sola las migraciones de git
  (una migración ya aplicada no se vuelve a correr: hacer una nueva).
- Org de prueba: `prueba-conectando` (id `e94db657-3862-477f-9ff9-74cea7c99748`).
- `src/types/supabase.ts` está en UTF-16 y puede estar desfasado respecto de la
  base de prueba (ej.: `sales_orders.tipo_factura` no existe; usar `invoice_type`).
- `getCurrentUser()` devuelve los *claims* (usar `user.sub`, no `user.id`).
- Server actions: límite de 1 MB → archivos se suben al Storage con URL firmada
  emitida por el servidor (`createSignedUploadUrl`) y se pasa la ruta.
- El cliente admin (service role) necesita `GRANT` explícito por tabla; si da
  "permission denied", agregar migración con los grants.

## Checks antes de cada push

```
pnpm exec biome check --write <archivos>
NODE_OPTIONS=--max-old-space-size=7000 pnpm exec tsc --noEmit -p .
pnpm exec vitest run
```

## Mapa del código

- Páginas: `src/app/org/[orgSlug]/…` (ventas, compras, stock, cobranzas,
  ia-comercial, etc.). Layout de org: `src/app/org/[orgSlug]/layout.tsx`.
- Lógica: `src/modules/<módulo>/{actions,service,…}`.
- UI: `src/components/<módulo>/…`.
- Docs técnicas: `docs/*.md` (créditos, WhatsApp, factura PDF, multidepósito…).

## IA Comercial (`src/modules/commercial-ai`, `src/components/commercial-ai`)

Pantalla: IA Comercial con secciones Hoy, **RHINO**, Oportunidades, Objetivos,
Rutas, Aprendizajes, **Reportes**, Campañas, Prospectos, Clientes, Configuración.
Se puede abrir una sección o ficha por URL: `?seccion=reportes|rhino|…`,
`?cliente=ID`, `?oportunidad=ID`, `?prospecto=ID`.

- **RHINO** = el asistente (antes "Asistente"). Chat en la sección RHINO y
  **burbuja flotante abajo a la derecha en todos los módulos**
  (`components/commercial-ai/rhino/*`, montada en el layout de org). Misma
  conversación en ambos (localStorage, sincronizada). Responde con datos reales
  vía herramientas; además tiene `consultar_datos`, que usa el motor de
  reportes para cualquier dato del negocio.
- **Generador de reportes** (`modules/commercial-ai/reports/*`):
  - `catalog.ts`: 14 fuentes (ventas, ventas por producto, notas de crédito,
    mostrador, cartera, cobranzas, cuenta corriente clientes, compras, compras
    por producto, pagos y deuda con proveedores, gastos, stock, actividad) con
    dimensiones y métricas; `sanitizeSpec` valida cualquier pedido.
  - `loaders.ts`: lee con service role, **siempre** filtrando por organización
    y, si es vendedor, por su cartera. Permisos por fuente chequeados en código.
  - `aggregate.ts`/`periods.ts` puros y testeados; `templates.ts` 27 reportes
    listos; `ai-report.ts` pedido en palabras → spec y "Conclusiones de RHINO".
  - Reportes guardados: tabla `commercial_ai_saved_reports` (propios o
    compartidos). Export PDF (`report-pdf.ts`, jsPDF en vectores: encabezado,
    totales con variación, gráfico, conclusiones de RHINO, tabla paginada),
    Excel con formato (título, filtros, números, totales), CSV e imprimir.
  - **Reportes por WhatsApp** (`whatsapp-report.ts`, `report-delivery.service.ts`):
    cada reporte guardado propio se programa (diario / semanal / mensual, hora
    argentina) con el botón de WhatsApp de su tarjeta. Cron cada hora
    `/api/cron/ia-comercial-reportes`. Se arma con los permisos del dueño (sin
    sesión). Dentro de 24 h va el texto; fuera, la plantilla
    `WHATSAPP_REPORT_TEMPLATE` ({{1}} nombre, {{2}} reporte, botón "Ver
    reporte") y el texto queda en `whatsapp_pending_text` hasta que toca el
    botón. El gerente también puede cargar su propio celular en Configuración.
  - **Tablero comercial** (primera vista de Reportes; idea tomada de la
    reunión con Souverain 30/11): `dashboard.ts` (puro, testeado),
    `dashboard.service.ts`, `dashboard-text.ts`, `dashboard-delivery.service.ts`,
    UI `dashboard-view.tsx` + `dashboard-parts.tsx` + `buyers-panel.tsx` +
    `dashboard-goals-dialog.tsx`. Usa "ventas por producto" de los últimos 4
    meses: avance de unidades / puntos de venta / facturación neta contra
    objetivo, tendencia y ritmo diario (días hábiles lun-vie, sin feriados),
    evolución, categorías con top 5, proveedores clave con marcas, comprador /
    no comprador (dejó de comprar = 2 meses sin compra; no compró este mes; en
    baja; nuevo o reactivado; activo) y resumen por zona (vendedor).
    Objetivos en `commercial_ai_kpi_goals` (el de pesos sigue en
    `commercial_ai_goals`). Clientes volumétricos en
    `commercial_ai_customer_flags` (tilde en la ficha del cliente de IA
    Comercial): suman a facturación, no a unidades ni puntos de venta. Envío
    diario por WhatsApp (config `tablero_whatsapp` en `commercial_ai_settings`,
    lun-vie, solo si hay objetivo) desde el mismo cron; fuera de 24 h queda en
    `commercial_ai_whatsapp_pending` hasta "Ver reporte".
  - **Pedido de Souverain (30/12)**: Reportes tiene 5 vistas (Tablero
    comercial, Cobranzas, Desarrollo comercial, Precios de la competencia,
    Reportes a medida; `?vista=cobranzas|desarrollo|precios`). Migración
    20261230000000.
    - **Cobranzas** (`collections.ts` puro y testeado, `collections.service.ts`,
      `loadReceivableFacts` en loaders, UI `collections-view/parts.tsx`):
      deuda, vencido y DSO (saldo ÷ ventas de 90 días × 90) a cualquier fecha
      (saldo histórico = pendiente de hoy + lo cobrado después), días reales de
      cobro ponderados, mes a mes 12 meses (facturado, cobrado, "a cobrar"
      = vencido al empezar + lo que vencía, cobrado de eso = efectividad, %
      vencido, DSO), antigüedad, por vendedor/zona/cliente, etapas de gestión
      por días de vencido (default 1 recordatorio, 15 llamado, 30 visita, 60
      bloqueo; editables), compromisos de pago (`collection_promises`;
      cumplido si pagó el monto entre que se cargó y la fecha) y objetivos
      máximos de vencido, % vencido y DSO (`collection_settings`).
    - **Desarrollo comercial** (`development.ts`, `development.service.ts`):
      retención (90 días vs. los 90 anteriores), nuevos / recuperados /
      perdidos mes a mes, clientes perdidos para recuperar, cobertura de
      cartera por zona y vendedor, distribución (penetración por marca,
      categoría, proveedor; productos por cliente) y productividad (venta por
      cliente, ticket, acciones de `commercial_ai_events`, venta por acción).
    - **Precios de la competencia** (`competitors.ts`, `competitors.service.ts`,
      tabla `competitor_prices`): carga web y por WhatsApp del vendedor
      (`registrar_precio_competencia`); compara el último precio de cada
      competidor contra `calculated_sale_price` (±3% = parejo), índice de
      precio, posicionamiento por competidor.
  - UI interactiva (`components/commercial-ai/reports/*`): opciones plegadas
    (`builder-panel`), los números eligen la métrica del gráfico, tocar barra/
    porción/punto/fila abre la ficha y permite profundizar (`explore.ts`:
    `drillSpec`, con "Volver"), lo destacado (lidera / más creció / más cayó).
- **WhatsApp del vendedor** (`modules/commercial-ai/whatsapp/*`): consulta su
  cartera (o toda la empresa si tiene `team_view`), notas de voz, y **carga
  preventas** (`buscar_productos`, `preparar_pedido`, confirmación con "sí").
- **Créditos** (1 crédito = US$0,01 de costo nuestro): plan mensual (default
  1000) + créditos comprados que no vencen. WhatsApp 2,6 créditos/mensaje,
  audio 0,45/min, IA a costo real. Paquetes Inicial 1000 = US$38+IVA, Equipo
  5000 = US$160+IVA, Empresa 20000 = US$600+IVA, cobrados en pesos con
  Mercado Pago (Checkout Pro, webhook `/api/webhooks/mercadopago`).
  Features medidas: asistente, campana, prueba, whatsapp, audio, factura,
  reporte. Ver `docs/ia-comercial-creditos.md`.
- Modelos: Haiku por defecto; Sonnet para leer facturas
  (`COMMERCIAL_AI_INVOICE_MODEL`).

## Venta directa (caja) — agregado en esta rama

- Listas de precio de caja (F3): `pos_price_lists` (posición 2–9, % sobre la
  general) + `pos_price_list_items` (precio propio). Lista 1 = general de
  siempre. Config en Configuración → Venta directa
  (`pos-checkout-settings-card.tsx`); acciones en
  `modules/pos/actions/pos-checkout-settings.actions.ts`.
- Balanza: etiquetas EAN-13 con PLU y peso/importe (`modules/pos/utils/scale.ts`,
  formato en `pos_scale_settings`) y balanza conectada por Web Serial
  (`use-serial-scale.ts`, baudios/comando por PC en localStorage). El lector
  ahora busca por código de barras y, si no hay, por SKU exacto.
- Atajos en la caja (`pos-checkout-bar.tsx`): F2 buscar, F3 lista, F4 pesar,
  F10 cobrar e imprimir. Después de cobrar la caja queda lista para el próximo
  cliente (antes volvía al listado).
- Mostrador en IA Comercial: fuente `mostrador` con hora/caja/cajero/medio de
  pago/cliente, fuente nueva `mostrador_productos`, 6 reportes listos y bloque
  "Mostrador" en el tablero (también en el WhatsApp del gerente).
- Probado en vivo (09/12) en `prueba-conectando`: F3, F10, lector (SKU + Enter,
  repetir suma 1), pesables en gramos, fecha de venta atrasada, devolución y
  cierre con faltante. Arreglos de esa prueba: la "Fecha de venta" ahora se
  respeta, tras cobrar vuelve a la lista general, el % de listas acepta
  negativos, las devoluciones en efectivo restan del esperado al cerrar
  (`modules/pos/utils/cash-refund.ts`) y los medios de pago salen en castellano
  (`modules/pos/utils/payment-label.ts`, usado en reportes e IA Comercial).
- Sin probar con hardware: impresora térmica (WebUSB), balanza Web Serial y
  etiquetas de balanza reales (el PLU tiene que coincidir con código o SKU).

## Reportes del local (venta directa / PDV)

Página `venta-directa/reportes` ("Reportes del local" en el menú, debajo de
Venta directa). Solo con el módulo `pos` activo (superadmin) y permisos
pos.read / pos.read.all / pos.manage; con solo pos.read el cajero ve lo suyo.
Pensado para vender a puntos de venta sin distribución (pos on, wholesale off).
- Cálculos puros y testeados en `modules/pos-reports/pos-reports.ts`: tarjetas
  (vs. período anterior y año pasado), día×hora, 80/20, familias con margen
  (costo actual de `products_with_price`), pagos, cajeros, cajas, cierres con
  faltantes/sobrantes y alertas (bajo costo, faltantes, caída, sin costo,
  precios viejos por `active_price_list_valid_from`, dejaron de venderse,
  descuentos altos).
- Datos: `pos-reports.service.ts` (clave de servicio, siempre por org).
  Acciones: `pos-reports.actions.ts` (+ conclusiones de RHINO si hay IA
  Comercial). UI `components/pos-reports/*`, Excel (8 hojas) y PDF.

## Costos (Kardex)

Página `costos` ("Costos (Kardex)" en Inventario). Ven quienes tienen
`inventory.manage` o `columns.view_cost` (y admin); configuran admin e
`inventory.manage`. Pestañas: Kardex por producto, Valorización (a una fecha,
por depósito), Costo de lo vendido y margen (producto, categoría, cliente,
vendedor, canal), Alertas y Configuración. Excel y PDF.
- Motor puro y testeado: `modules/costs/kardex.ts` (PPP y PEPS, saldo
  inicial, transferencias con su costo, stock negativo, `balanceAt`,
  `costLookup`) y `costs.ts` (costo de compra, valorización, CMV, alertas).
- Datos: `costs.service.ts`. Movimiento = `new_stock − previous_stock` de
  `stock_movements` (embed `product_lots!stock_movements_lot_id_fkey`). Costo de
  compra: `purchase_receipt_items.unit_cost` con descuentos de línea y global,
  cotización de `supplier_invoices` si es en USD (sin cotización → alerta), +
  flete/gastos (`purchase_extra_costs`, por valor) e impuestos no recuperables
  si están activos. Lo que entra sin compra (devoluciones, reingresos, ajustes)
  entra al costo del stock. Saldo inicial (stock sin movimiento, p. ej.
  importado) = lista del proveedor vigente en la fecha del primer movimiento.
- Ojo unidades: en productos KG/LT el stock está en kilos, pero en
  `sales_order_items` `quantity` = piezas y `unit_quantity` = kilos → el CMV
  usa kilos.
- Config `cost_settings` (método PPP/PEPS, gastos, impuestos, auto-actualizar
  default ON, % de salto). Al recibir una compra (`applyAtomicPurchaseReceipt`,
  import dinámico, nunca hace fallar la recepción) el costo del ítem de la
  lista vigente (solo ARS) pasa a ser el del Kardex; queda en
  `product_cost_updates`. Botón "Actualizar todos los costos ahora".
- **Merma y ajustes** (pestaña): filas `ajuste` del Kardex (movimientos
  MANUAL/ADJUSTMENT) valuadas al costo de ese momento. Migración
  20261218020000: `shrinkage_motives` (por empresa, se cargan 8 de fábrica la
  primera vez: vencido, rotura, faltante/robo restringido, inventario, merma
  natural de peso, degustación, consumo interno, proveedor; cada uno normal o
  evitable, restringido y monto propio), `shrinkage_records` (cada merma con
  lote, motivo, valor al costo de lista, estado pendiente/aprobada/rechazada y
  `stock_movement_id`) y `shrinkage_settings` (monto que pide aprobación,
  0 = nunca; objetivo % de ventas, default 1; aviso WhatsApp).
  - "Registrar merma" (`register-shrinkage-dialog.tsx`, también en la ficha
    del producto): producto → lote (vencidos primero, sugiere "Vencido") →
    cantidad (+ piezas si KG con piezas) → motivo de la lista → detalle.
    Sale como OUTBOUND MANUAL con motivo "Merma · <motivo>: <detalle>".
  - Aprobación (`approvalReason` en `shrinkage.ts`): el admin
    (`organization.admin`) nunca queda pendiente; motivo restringido o valor
    ≥ monto → pendiente, sin tocar stock, con aviso a dueños/admins por
    campanita y WhatsApp (celular de IA Comercial, `deliverText`). Al aprobar
    se aplica el movimiento.
  - "Dar de baja vencidos": todos los lotes vencidos con stock, de una.
  - Reporte: % sobre ventas contra objetivo, normal vs evitable, quién la
    cargó, mes a mes, cantidad perdida. Probado en vivo 18/12: rotura 4,2 kg
    TYBO ($30.598, stock 400→395,8 kg y 100→99 piezas), aprobación de una
    pendiente cargada a mano y baja de un lote vencido. Falta probar el aviso
    (campanita/WhatsApp) con un usuario no administrador. Lo viejo sin registro agrupa el motivo
    del texto (`shrinkageMotive`). Motivos y montos en Configuración.
- **Rentabilidad** (pedido de Souverain, `profitability.ts`): Costo de lo
  vendido resta notas de crédito comerciales (sin devolución,
  `loadCommercialCreditLines`), Ingresos Brutos e impuesto al cheque (%
  en Configuración → `cost_settings.iibb_pct/bank_tax_pct`) → rentabilidad
  económica, y costo financiero = tasa mensual/30 × (venta × días reales de
  cobro del cliente − costo × días de pago a proveedores, reales o
  `supplier_days`) → rentabilidad ajustada. Mostrador cobra en 0 días. Nuevas
  vistas por marca y proveedor.
- **Costo de reposición** (`replacementCost`): lo más nuevo entre la lista del
  proveedor y la última compra; si la lista la escribió el Kardex (último
  `product_cost_updates` = costo de lista), vale la última compra. Se ve en
  Valorización, Costo de lo vendido (margen a reposición) y Kardex.
- **Cierres de mes** (pestaña): `cost_closings` + `cost_closing_items` (migración
  20261218010000). Cierra meses terminados (último día), guarda stock valuado,
  a reposición, CMV, venta neta y merma; avisa si después se cargaron
  movimientos de ese mes; "Reabrir mes" lo borra para volver a cerrarlo.
- Lista "vigente": la vista `products_with_price` toma la lista más nueva con
  `valid_from <= hoy`; la ficha del producto (`fetchPriceListItem`) ahora
  hace lo mismo (antes, con varias listas activas, mostraba una cualquiera).
  La actualización automática escribe en esa lista y en la activa del
  proveedor si es otra (`activePriceItems`).
- Probado en vivo 18/12: merma de 12,5 kg "hormas vencidas" ($91.067, motivo
  Vencido) y cierre de noviembre 2026 en `prueba-conectando`.
- Probado en vivo 18/12 (compra 000004 de TYBO CREMAC a $8.500/kg: 7.087,95 →
  7.285,33). En `prueba-conectando` el costo de lista = precio de venta, por
  eso el margen da ~0 y hay muchas alertas de "bajo costo": es el dato.

## Compras: pido y recibo

`receive-purchase-now.action.ts` + `direct-receive-card.tsx` en Nueva compra:
con "Ya la recibí" (on por defecto, se recuerda por navegador) guarda la
compra, la pasa a en tránsito y la recibe completa con la recepción de
siempre (lote = N° de factura, vencimiento elegido, depósito).

## Compras: factura del proveedor en PDF

`modules/purchases/invoice-import/*` + `components/purchases/invoice-import/*`.
Se sube el PDF (URL firmada), la IA lo lee, encuentra proveedor (CUIT/nombre) y
productos (equivalencias recordadas → código → nombre), convierte cajas/kilos,
y "Pasar a la compra" completa el formulario. Si un producto no existe se crea
desde la línea. Opcional: registrar la factura del proveedor con el PDF.
Ver `docs/compras-factura-pdf.md`.

## Pendientes / estado al 11/11/2026

- **WhatsApp caído**: venció el token de Meta. Falta token permanente del
  usuario de sistema "Rhinos Mensajeria" (Business "Rhinos App" 1301205354940425,
  app 1107856148668871) → pegarlo en Vercel `WHATSAPP_META_ACCESS_TOKEN` →
  redeploy. "Generate token" de Meta tiraba error: probar otro navegador.
- Asignar clientes (ej. Pendino) al vendedor para probar pedidos por WhatsApp.
- Mercado Pago: hoy token de prueba; falta cuenta de producción de Rhinos SRL,
  `MERCADOPAGO_WEBHOOK_SECRET` y migrar de Preferences a Orders API.
- Incluir en créditos al agente de WhatsApp de clientes.
- Facturas PDF: faltan facturas B/C (IVA incluido), notas de crédito, fotos
  JPG/PNG, dólares e IVA mezclado por línea.
- Producción: CRON_SECRET y plantillas de Meta (resumen diario y
  `WHATSAPP_REPORT_TEMPLATE` para reportes).
