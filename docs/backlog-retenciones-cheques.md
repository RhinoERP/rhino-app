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

## Revisión de riesgos antes de la prueba con Safe

- [ ] **Alta — concurrencia de cobranzas.** Un cobro sin retenciones todavía escribe el saldo calculado previamente en una operación separada. Reproducción con la migración en PostgreSQL 17 aislado: deuda de $1.000, cobro ordinario de $800 intercalado con $300 recibidos más $100 retenidos; el saldo termina en $200 con $1.200 aplicados. Unificar la protección de saldo para altas, ediciones y anulaciones de ambos flujos.
- [ ] **Alta — validación de operaciones de Tesorería en la base.** La función de retenciones permite crear un cobro con medio cheque sin exigir `treasury.checks.manage` ni el registro del cheque. La aceptación se reprodujo con un esquema de prueba aislado y un usuario con permiso de cobranzas. Revisar el acceso RPC y hacer cumplir las invariantes del flujo desde el servidor/Base de Datos.
- [ ] **Alta — edición de ventas con deuda comercial.** `fetchReceivableRecord` en `sales.service.ts` suma solo `amount`; `updateExistingReceivable` utiliza ese importe para recalcular el saldo. Incorporar lo cancelado por retenciones y comprobar el efecto de créditos y devoluciones. Las facturas fiscales conservan su flujo específico de deuda.
- [ ] **Alta — recuperación contable.** Probar caída del servicio contable y cierre del modal de imputación tras guardar el cobro. El flujo actual puede devolver los eventos de imputación a la interfaz; verificar que queden disponibles para recuperar la contabilización sin duplicar el cobro ni el asiento.
- [ ] **Definición de negocio — rechazo o devolución de cheque.** Hoy solo se rechazan cheques depositados; el rechazo de un cheque vinculado a una cobranza con retenciones reabre el dinero y el total retenido. Confirmar si los certificados conservan validez y definir reversión de endosos rechazados/devueltos con sus saldos y asientos.
- [ ] **Definición de negocio — endoso en órdenes con múltiples facturas.** Confirmar si Safe necesita utilizar un cheque de terceros para cancelar varias deudas de un proveedor en una misma orden, y también si necesita combinar varios medios de pago o dejar saldo a favor por el excedente del cheque.
- [ ] **Prueba funcional de certificados y reportes.** Cargar cuatro tipos, dos del mismo impuesto con distintas jurisdicciones, adjuntar y volver a descargar el certificado, rectificar y regenerar el recibo. Verificar el Excel de Cobranzas y el reporte general (este último hoy expone solamente `cobrado`), descuentos, monedas y permisos.
- [ ] **Prueba funcional contable.** Cobranza parcial, retención sin dinero recibido, combinación con crédito existente, moneda USD y redondeo, comprobantes con fecha diferente a la cobranza, contabilidad automática/manual, correcciones y anulación. Verificar cuenta corriente, saldo, caja, asiento y comisión.
- [ ] **Prueba funcional de endosos.** Cheque manual y por cobranza, cliente de origen diferente del librador, selección de dos cheques, saldo restante, intento de doble endoso, cliente/proveedor y estado en el historial, cheque y e-cheq. Verificar los permisos y el aislamiento por organización.

En esta segunda revisión se volvieron a ejecutar 56 pruebas unitarias de cobranzas y contabilidad desde el Vitest del proyecto principal, y todas pasaron. Las dos reproducciones SQL se hicieron con un esquema reducido, sin conectar a datos de Safe ni a producción. Los casos abiertos requieren pruebas de integración además de las pruebas unitarias.
