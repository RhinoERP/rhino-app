# Venta directa · comparación con POSBerry y QA de la PR #511

Fecha: 16/12/2026. Alcance: caja de minimercado **sin pedidos**. Referencias: [descripción de la PR #511](https://github.com/RhinoERP/rhino-app/pull/511), [venta de POSBerry](https://posberry.tawk.help/article/realizar-ventas), [supermercados](https://posberry.tawk.help/category/supermercadoss), [pesables](https://posberry.tawk.help/category/productos-pesables) y [manual](https://posberry.tawk.help/category/guias-de-uso/manual-del-sistema). POSBerry tiene además módulos de gastronomía, tienda en línea, gift cards y otras áreas que **no forman parte** de una caja rápida y no se están declarando equivalentes a esta PR.

| Flujo POSBerry para caja | Estado en venta directa |
| --- | --- |
| Buscar por nombre/SKU y lector de barras | Implementado. Código exacto, fallback SKU, resultados con stock; probado en navegador buscando producto. Lector físico pendiente. |
| Carrito, cantidades, descuentos, cliente opcional, cobro sin pedido | Implementado. Venta registrada directamente en `pos_sales`, descuento de stock y pago. Probado con una venta real de QA. |
| Suspender y retomar una venta | Añadido: carritos en espera **en memoria de esta pestaña**, sin crear pedidos ni reservar stock. No sobreviven a una recarga ni se comparten entre cajas. |
| F2, F3, F4, F10 | Implementado; se evita que los atajos cobren mientras hay un diálogo abierto y que una doble pulsación envíe dos veces. F3 requiere la migración pendiente en el entorno de QA. |
| Listas adicionales y precio propio | Implementado en PR; corregido precio propio por caja (antes se cobraba como unidad). Falta aplicar migración `20261210000000_pos_price_lists_and_scale.sql` en el entorno conectado. |
| Pesables, PLU/etiqueta y balanza conectada | Código y pruebas unitarias presentes. Se rechaza asignar peso de etiqueta a artículos que no se venden por KG y se ignora lectura inestable. Etiquetas y Web Serial físicos pendientes. |
| Cobro en efectivo y vuelto | Añadida entrada opcional de efectivo entregado, validación de importe insuficiente y vuelto. Solo el **total de la venta** entra a caja. |
| Impuestos por artículo / monto real a cobrar | Corregido: el resumen ahora usa los impuestos del producto y la misma regla de cálculo que el backend; antes se mostraban $100 y se guardaban $121. La impresión usa impuestos del comprobante persistido, no estimaciones del carrito. |
| Apertura, cierre y devoluciones en efectivo | Implementados; apertura $0, venta $121 y cierre $121 sin diferencia comprobados en LuchoBet. Las devoluciones (incluido medio original efectivo) se cubren con pruebas unitarias; no se ejecutó una devolución real. |
| Tickets y factura electrónica ARCA | Implementación previa de la app; no se verificó impresora USB ni autorización ARCA real. Error de impresora no debe interpretarse como error de venta. |
| Reportes, cajeros, medios, productos, cierres, Excel/PDF | PR incluye panel y exportaciones. Se verificó en navegador venta $121, neto $100, efectivo $121, stock -1 y cierre exacto. Exportación/hardware requieren comprobación adicional. |
| Compras pido y recibo | La opción está disponible en nueva compra; no se generó una compra de prueba por su impacto en stock y cuentas. |
| Pago mixto, cuotas y POSNet/Clover | **Pendiente**: la venta actual admite un solo método de pago. No declarar paridad con POSBerry en estos flujos. |
| Pantalla para cliente, verificador de precios, etiquetas para góndola | **Pendiente**: periféricos/experiencias adicionales no incluidos en el alcance de la PR. |
| Promociones automáticas, gift cards, ventas a crédito | **Pendiente** en esta pantalla de caja; hoy existen descuentos manuales. Requieren reglas de negocio propias. |

## Ejecución QA

- `pnpm exec tsc --noEmit`, `pnpm build`, Biome y tests de POS/ventas/reportes: correctos.
- Suite completa: 329 archivos aprobados, 3 fallas en archivos de Mercado Libre no modificados (una importación `server-only`, dos pruebas de fiscalización). No se confirmó aún si fallan también en `main`.
- Chrome autenticado, LuchoBet: acceso a configuración, terminales, caja, reportes y compras; se creó terminal **QA PR511**, se abrió caja con $0, se buscó Camisa manga larga, se añadió/pausó/retomó carrito, se probó F2 y se intentó cobrar. El primer intento falló por RLS en `pos_sale_taxes`: no dejó venta ni descontó stock; se corrigió la inserción del snapshot y se repitió. Venta de QA: **POS-20261216-256670**, precio manual $100, IVA $21, cobro total $121, stock de ese depósito **30 → 29**, caja **$0 → $121**, cierre con $121, diferencia $0. La venta y la terminal QA permanecen identificadas en el entorno; no borrar ni revertir sin revisar sus referencias.
- El precio de $100 es artificial (el precio habitual era $91.000): esta venta QA distorsiona el margen de los reportes del día; no usar ese margen para evaluar el negocio.
- Tras corregir la vista previa se abrió y cerró otra sesión QA sin operaciones ($0 → $0). En Chrome, el mismo producto con precio $100 mostró IVA $21, **total $121**, efectivo entregado $200 y **vuelto $79**; poner/retomar carrito conservó ese dato. No se generó una segunda venta.
- En la base conectada **no existen** `pos_price_lists`/`pos_price_list_items`/`pos_scale_settings`: la configuración ahora muestra el requisito de migración y la caja funciona con el precio general. Aplicar la migración en el entorno de ensayo antes de aceptar F3/etiquetas personalizadas.

## Riesgos y pendientes de aceptación

1. **Concurrencia de stock (importante):** `pos.service.ts` lee lotes, los actualiza y compensa fallas mediante varias peticiones, no una transacción SQL única. Dos cajas vendiendo simultáneamente el último artículo pueden pisar stock/rollback. Requiere transacción/RPC atómica y prueba con dos cajeros antes de habilitar múltiples cajas en producción.
2. **Pago mixto y cuotas:** no están implementados. Acordar si son requisito de salida para el mercadito. El vuelto y el pago único sí funcionan.
3. Migración pendiente para listas/balanza, hardware USB/serie no disponible, prueba física de lector, impresión, etiquetas y facturación ARCA; probar sobre una base de ensayo con las migraciones aplicadas.
4. Los carritos en espera son volátiles. Si se necesita suspender ventas entre turnos/dispositivos debe diseñarse persistencia sin generar pedidos, con permisos y caducidad.
