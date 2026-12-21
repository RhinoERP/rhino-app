# Backlog de retenciones sufridas y cheques endosados

Base: `main` actualizado a `a83f49da`. Rama: `codex/retenciones-y-cheques-endosados`.

## Alcance

- [x] Actualizar main, crear rama y revisar caminos de cobros, pagos, recibos y Tesorería.
- [x] Cheques: exponer cliente de origen, registrar origen manual, identificar endoso en historial y Tesorería.
- [x] Retenciones: persistencia, validación, cálculo de saldo y consistencia en modificaciones.
- [x] Retenciones: integrar formulario de cobranza y edición, recibo, cuenta corriente y reportes.
- [x] Retenciones: integrar contabilización de cobros, moneda y rechazo de cheques.
- [x] Cobranzas masivas: distribuir dinero recibido y certificados, guardar la operación en una transacción y ofrecer revisión contable.
- [x] Pagos a proveedores: el flujo individual existente endosa varios cheques. El pago masivo indica cómo acceder al flujo individual; la distribución de cheques físicos entre varias deudas requeriría un endoso por grupo.
- [x] Pruebas de regresión y validación de migraciones.
- [x] Chequeo de tipos final del monorepo y del servicio contable.
- [ ] Prueba del circuito completo con Safe en ambiente de prueba, después de aplicar las migraciones.

## Criterios de aceptación

- Una factura de $1.000.000 queda saldada con $950.000 recibidos y $50.000 retenidos.
- Cada cobranza admite varias retenciones de Ganancias, IVA, IIBB y Seguridad Social, con datos complementarios opcionales.
- El importe efectivamente recibido mantiene su significado en caja, Tesorería y reportes financieros.
- El recibo y el historial reflejan el detalle y el total aplicado a la deuda.
- Un cheque recibido puede endosarse desde el pago a un proveedor y queda identificada su procedencia, destino y estado.
- Respeto por permisos, organización, saldos, moneda y comportamiento de cobranzas históricas.

## Contraste con los pedidos de Safe

Revisión del chat de Rhinos de todo el viernes 11/12/2026 y de la conversación directa con Axel del 21/12/2026. Juan reenvió cinco mensajes de texto, un audio de 44 segundos y dos imágenes entre las 14:47 y las 14:48 del viernes.

| Pedido de Axel | Cobertura en la rama |
| --- | --- |
| Apartado de retenciones sufridas con Ganancias, Seguridad Social, IVA e IIBB. | Formulario de cobro individual y masivo con los cuatro impuestos. |
| Importe ingresado a mano porque la alícuota depende del cliente. | Importe editable por retención y alícuota opcional. |
| Varias retenciones en una misma cobranza. | Lista de retenciones por cobranza. |
| Completar recibos y saldar facturas por el importe abonado más el retenido (ejemplo del audio). | Cancelación de deuda por ambos conceptos, recibo con importes discriminados y posibilidad de adjuntar el certificado recibido. |
| Registrar el endoso de un cheque recibido de un cliente al pagar a un proveedor, identificando su procedencia. | Medio de pago de cheque endosado desde la deuda individual del proveedor, vinculado con el cheque recibido y su cliente de origen. |

La implementación representa las retenciones en el recibo de cobranza. El ejemplo del audio y la confirmación posterior de Axel apuntan a ese flujo. La prueba funcional con Safe sigue pendiente. Los mensajes del 14 y 15 de diciembre sobre errores de emisión fiscal de ARCA corresponden a otro incidente.

## Validación

- Migraciones ensayadas en PostgreSQL 17 aislado con un esquema de prueba (sin tocar una base de Rhino): saldo de $1M con $950k recibidos y $50k retenidos; edición, anulación, distribución masiva, ajuste contable posterior y contra-asientos; rechazo de otra organización, protección contra modificaciones directas, cobro solo con retenciones y rollback masivo ante un saldo obsoleto.
- Los datos adicionales de cada certificado y su archivo adjunto son opcionales.
- La comisión sobre una cobranza con retención toma el total cancelado por esa cobranza. La caja utiliza el importe recibido.
- Aplicar ambas migraciones (Supabase y servicio contable) antes de desplegar la aplicación.

- Pruebas automatizadas: 87 pruebas de Cobranzas, comisiones y componentes, y 51 pruebas de Tesorería, esquema y motor contable. Todas aprobaron.
- TypeScript sin errores y lint sobre archivos TypeScript modificados: aprobado.
- La revisión de cheques endosados cubrió el pago individual con múltiples cheques; el pago masivo a proveedores conserva su flujo actual de otros medios de pago.
