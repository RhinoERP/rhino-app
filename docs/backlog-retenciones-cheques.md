# Backlog de retenciones sufridas y cheques endosados

Base: `main` actualizado a `a83f49da`. Rama: `codex/retenciones-y-cheques-endosados`.

## Alcance

- [x] Actualizar main, crear rama y revisar caminos de cobros, pagos, recibos y Tesorería.
- [x] Cheques: exponer cliente de origen, registrar origen manual, identificar endoso en historial y Tesorería.
- [x] Retenciones: persistencia, validación, cálculo de saldo y consistencia en modificaciones.
- [x] Retenciones: integrar formulario de cobranza y edición, recibo, cuenta corriente y reportes.
- [x] Retenciones: integrar contabilización de cobros, moneda y rechazo de cheques.
- [x] Cobranzas masivas: distribuir dinero recibido y certificados, guardar la operación en una transacción y ofrecer revisión contable.
- [x] Pagos a proveedores: endoso individual y masivo, distribución por vencimiento entre varias facturas en pesos, saldo a favor por excedente, devolución y rechazo.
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
| Registrar el endoso de un cheque recibido de un cliente al pagar a un proveedor, identificando su procedencia. | Medio de pago de cheque endosado desde la deuda individual o la orden masiva del proveedor, vinculado con el cheque recibido y su cliente de origen. |

La implementación representa las retenciones en el recibo de cobranza. El ejemplo del audio y la confirmación posterior de Axel apuntan a ese flujo. La prueba funcional con Safe sigue pendiente. Los mensajes del 14 y 15 de diciembre sobre errores de emisión fiscal de ARCA corresponden a otro incidente.

## Validación

- Migraciones ensayadas en PostgreSQL 17 aislado con un esquema de prueba (sin tocar una base de Rhino): saldo de $1M con $950k recibidos y $50k retenidos; edición, anulación, distribución masiva, ajuste contable posterior y contra-asientos; rechazo de otra organización, protección contra modificaciones directas, cobro solo con retenciones y rollback masivo ante un saldo obsoleto.
- Los datos adicionales de cada certificado y su archivo adjunto son opcionales.
- La comisión sobre una cobranza con retención toma el total cancelado por esa cobranza. La caja utiliza el importe recibido.
- Aplicar ambas migraciones (Supabase y servicio contable) antes de desplegar la aplicación.

- Pruebas automatizadas: 87 pruebas de Cobranzas, comisiones y componentes, y 51 pruebas de Tesorería, esquema y motor contable. Todas aprobaron.
- TypeScript sin errores y lint sobre archivos TypeScript modificados: aprobado.
- La primera entrega cubrió el pago individual con múltiples cheques. La segunda entrega incorporó distribución de endosos masivos.

## Segunda implementación y cierre de riesgos

- [x] **Concurrencia de cobranzas.** Unificar las altas, ediciones y anulaciones de cobros normales y con retenciones, incluyendo créditos y pagos masivos. Dos sesiones que compiten por la misma deuda solo pueden registrar una operación con el saldo leído originalmente.
- [x] **Concurrencia de pagos a proveedores.** Los pagos comunes (individuales y masivos), créditos y endosos utilizan el bloqueo de la misma deuda. Se corrigió el estado persistido de las deudas parcialmente pagadas y se conservó la compatibilidad con el estado histórico.
- [x] **Validación de Tesorería.** El recibo y el cheque recibido, y el pago y el cheque propio, se crean en la misma transacción. Los permisos de gestión de cheques se verifican dentro de la función de base de datos.
- [x] **Edición de ventas comerciales.** El saldo cancelado se obtiene a partir de la deuda y el saldo pendiente, incluyendo retenciones y créditos. La escritura verifica que el saldo y total no hayan cambiado.
- [x] **Recuperación contable.** El historial ofrece contabilizar operaciones pendientes después de un cierre de pantalla o un error. La contabilización verifica la vigencia de la operación y vincula el asiento dentro de la transacción. Los importes corregidos en operaciones ya contabilizadas generan ajustes, y su anulación genera contra-asientos.
- [x] **Reportes.** Se incorporó el importe retenido y el total aplicado al reporte general de cobranzas, además del detalle en el historial y el Excel.
- [x] **Endoso masivo.** Varios cheques pueden liquidar varias facturas en ARS en una orden, con identificación de cada distribución y registro del crédito del proveedor por excedente.
- [x] **Devolución y rechazo.** Devolver un cheque válido recupera su disponibilidad en cartera y reabre la deuda del proveedor. Rechazarlo también revierte la cobranza de origen cuando corresponde. El operador puede conservar las retenciones cuyos certificados mantienen vigencia. Se conservan los endosos históricos aun cuando el cheque vuelva a utilizarse.
- [x] **Pruebas automatizadas e integración aislada.** Verificar las regresiones del circuito, permisos, fallos y recuperación.
- [ ] **Prueba funcional con Safe.** Aplicar las migraciones a un ambiente de prueba con el esquema completo y recorrer los formularios con datos de ensayo. Revisar la conciliación de certificados y la presentación de recibos con el cliente.

### Decisiones de operación

- El endoso masivo trabaja en ARS. Las deudas en USD se atienden con el flujo individual y la cotización de la factura. Se admiten varios cheques y créditos; las diferencias con otro medio de pago pueden resolverse con pagos parciales sucesivos.
- Si cambia el importe de una cobranza contabilizada, se registra la diferencia sobre la cuenta original y los impuestos. Los cambios de fecha, moneda o método requieren anular y registrar una nueva operación. Si el asiento original tiene varias contrapartidas de caja, se solicita la misma reversión explícita.
- El rechazo y la devolución bloquean la reversión si el saldo a favor creado por el cheque ya fue utilizado. Es necesario revertir esa aplicación primero.
- La validez fiscal del certificado se informa mediante la opción de conservación al rechazar el cheque.

### Evidencia de pruebas

- PostgreSQL 17 descartable: `supabase/tests/receivable-payment-withholdings.sql`, usando las dos migraciones reales, comprueba registros con retenciones y ordinarios, permisos de cheques, crédito, edición, anulación, sobrepago, rollback masivo, emisión de cheque propio en USD y ajustes y contra-asientos balanceados.
- Integración real del servicio con PostgreSQL de prueba: `services/accounting/tests/settlement-integration.ts` verifica dos clientes concurrentes, pago ordinario compitiendo con un endoso, endoso concurrente, idempotencia, distribución y crédito, rechazo tras uso de crédito, retorno a cartera, nuevo endoso del mismo cheque y rechazo con retenciones conservadas. El saldo comercial y la suma de los asientos se verifican en la base.
- Pruebas de archivos: certificado PDF, rechazo de tipo de archivo incorrecto, firma de URL dentro de la organización y protección frente a rutas de otra organización, comprobantes con varios impuestos, jurisdicciones y redondeo en USD.
- Se generó un PDF de recibo real en Chromium con los cuatro impuestos; se verificó su estructura y se repitieron las suites de paginación fiscal de facturas y remitos en ejecución serial.
- Suite específica final: 346 pruebas en 67 archivos, todas aprobadas. TypeScript de la aplicación y del servicio de contabilidad aprobado. Lint aprobado.
- Suite completa (anterior al último ajuste de devolución): 2.355 pruebas aprobadas y 38 omitidas; tres fallos de Mercado Libre confirmados mediante la misma ejecución sobre `a83f49da` (un módulo `server-only` no resuelto, un test anidado y una aserción de preparación fiscal). Dos timeouts de Chromium de una ejecución concurrente pasaron al repetir las suites en serie. Las pruebas de cobranzas, Tesorería, contabilidad, compras, comisiones, finanzas y reportes se ejecutaron nuevamente tras los últimos cambios.
- No se aplicaron migraciones a un ambiente real. Los ensayos de base usaron un esquema reducido y la configuración contable modelada para la prueba. Queda pendiente la validación del esquema completo y las políticas reales de Safe en un ambiente de ensayo.

## Integración con main y aplicación de las migraciones

- Se incorporó `origin/main` hasta `ea3ece74`, incluyendo el buscador de pagos masivos y los cambios de Reportes.
- Se verificaron 354 pruebas específicas (353 aprobadas en la ejecución conjunta, el PDF aprobado al repetirlo en serie), TypeScript de ambos proyectos y lint.
- Ejecutar las migraciones `supabase/migrations/20261221152539_receivable_payment_withholdings.sql` y `services/accounting/migrations/034_receivable_withholdings.sql` en ese orden en la misma base, o ejecutar el SQL unificado preparado a partir de ambas. La integración con PostgreSQL descartable se verificó también usando ese SQL en una única transacción.
- Coordinar la ejecución con el despliegue de la aplicación y el servicio contable. Las protecciones de escritura de la migración requieren que las operaciones de cobranzas y pagos pasen por las funciones nuevas de esta rama.
- Se agregó RLS explícito a `accounting.received_check_endorsement_allocations`, manteniendo revocados los permisos de `anon` y `authenticated`. El SQL unificado actualizado pasó las pruebas de permisos, cobranzas y pagos en PostgreSQL 17 y la integración real del servicio de endosos.
- La primera ejecución en producción devolvió `42830` y se confirmó por consulta de catálogo que la transacción se revirtió. Las tablas `payable_payments` y `supplier_credits` carecían de unicidad por `id`; los 233 pagos y los 5 créditos tenían IDs no nulos y distintos. La migración agrega índices únicos antes de definir las referencias de los endosos. La prueba reproduce esas tablas sin clave primaria y el enum real de métodos de pago. El SQL unificado y la integración de endosos volvieron a pasar en PostgreSQL 17 descartable.
