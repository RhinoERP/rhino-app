# Kardex: implementación focalizada

## Decisiones acordadas

- Método **oficial por organización**: LOTE (inicial), PPP o PEPS. El MVP no
  permite comparar métodos en pantalla ni modifica listas de precios.
- Cada renglón de recepción conserva su costo confirmado. Las variantes y lotes
  recibidos en el mismo renglón comparten costo unitario; recepciones distintas
  conservan sus costos independientes. Para una entrada: factura confirmada →
  costo de recepción/compra → lista capturada al ingresar. Nunca usar una lista
  editable de hoy para afirmar el costo histórico. `SIN_COSTO` no equivale a $0.
- Una factura registrada no es automáticamente costo conciliado: debe
  vincularse a la compra y confirmarse contra el renglón recibido. El saldo de
  apertura se concilia por separado con una atribución manual auditada. Las
  recepciones sin asignación confirmada siguen marcadas como **sin conciliar**.
- Al confirmarse la asignación se recalcula el Kardex desde los importes
  guardados en la asignación de factura del renglón recibido y la cantidad
  original de ese renglón; no se ejecuta ninguno de los escenarios de descuentos del
  simulador. La base provisional implementada en el motor es neto confirmado
  más impuestos internos, excluyendo IVA recuperable. Validar con el contador
  antes de activar valorizaciones oficiales. Si la factura está en USD y no
  consta una cotización de esa factura, el costo es faltante: no volver al
  costo viejo de recepción y presentar la factura como conciliada.
- Valorizar en ARS por unidad de stock; peso y piezas son cantidades distintas.
  Sin tipo de cambio histórico documentado, marcar el costo como faltante.
- Kardex y Consolidado pueden estar habilitados independientemente. Reutilizar
  las confirmaciones y el historial de correcciones del Consolidado cuando
  existan; no habilitar su pantalla por el solo hecho de habilitar Kardex.

## Estado de este cambio

La rama contiene motor, lectura del libro, captura de costo al registrar
movimientos, configuración por organización, permisos por depósito, pantalla y
conciliación de facturas por recepción o apertura. La migración
`20261222090000_kardex_foundation.sql` está aplicada en DEV. La nueva migración
`20261222110000_kardex_receipt_costs.sql` agrega el vínculo movimiento→renglón
de recepción, las asignaciones auditadas por factura y el RPC de apertura
manual; también migra conciliaciones viejas solo cuando identifican una
recepción única y su cantidad coincide. Si hay una asignación ambigua, aborta
para no elegir una recepción incorrecta. **Falta aplicarla en DEV**. La tabla
de activaciones sigue vacía y ninguna organización quedó activada.

Verificación de la implementación por recepción: TypeScript y Biome pasan; los
30 tests del módulo Kardex pasan. La corrida global de Vitest ejecutó 385
archivos: 379 pasaron, 3 fallaron y 3 quedaron omitidos. Los fallos son ajenos
a Kardex: dos en MercadoLibre (una prueba anidada y una expectativa de objeto)
y una suite que no resuelve `server-only` en Vitest.

El flujo está implementado, pero aún no debe habilitarse para una organización
hasta completar la validación contable de impuestos y validar un corte real
contra Souverain. La conciliación de factura en moneda extranjera sin tipo de
cambio guardado queda sin costo valorizable; no se infiere una cotización.

## Validación pendiente antes de la primera activación

1. Validar con el contador si corresponde incluir todos los impuestos internos
   en el costo; el IVA recuperable se excluye. Confirmar también la regla de
   tipo de cambio y de ajustes retroactivos antes del primer cierre. Los
   descuentos del simulador no se aplican otra vez al neto ya confirmado.
2. Validar contra un período cerrado de Souverain, incluyendo movimientos,
   costo por lote y saldos por depósito. No activar organizaciones reales hasta
   resolver discrepancias.
3. Probar el recorrido autenticado de activación, consulta y conciliación con
   una organización de prueba autorizada; por ahora DEV conserva cero
   activaciones.
4. Definir cierres atómicos y política de correcciones retroactivas antes de
   presentar reportes como cierres contables oficiales.

## Verificaciones esenciales

- Un renglón de recepción compartido por variantes valoriza cada variante con
  el mismo costo; dos recepciones sucesivas pueden conservar costos diferentes.
- Una transferencia conserva cantidad y valor global y mueve ambas magnitudes
  entre depósitos, también con varias líneas y lotes del mismo producto.
- La cantidad de lotes y el stock al corte coinciden con `product_lots`; unidades
  KG/LT y piezas se controlan por separado.
- Lotes sin costo, monedas sin cotización y páginas incompletas bloquean un
  total valorizado presentado como definitivo.
- La corrección de costo de un lote ya vendido no altera silenciosamente un
  cierre histórico. Un usuario sin acceso a un depósito no ve sus costos ni
  puede conciliarlos.
