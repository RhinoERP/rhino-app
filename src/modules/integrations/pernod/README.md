# Integración Pernod Ricard / SIG ETL

Usa los mismos diseños de ancho fijo de SIG ETL que Molinos, con **cuenta,
productos, token, fechas y motivos MNC independientes**. La excepción confirmada
del manual Pernod es que `mnc.sucursal` es `C(5)` (Molinos indica `N(5)`).
Cada renglón usa UTF-8, ancho en **bytes** y CRLF; los negativos llevan el
signo en el primer carácter del campo numérico. Los nombres de archivo usan
semana ISO 8601 y hora argentina.

Aplicar las migraciones `20261210000000_moet_customer_fields.sql` y
`20261210020000_pernod_no_purchase_events.sql`. Configurar solo en el servidor:

```text
PERNOD_EXPORT_START_DATE=AAAA-MM-DD
PERNOD_EXPORT_CONFIG='{"orgSlug":"mi-organizacion","distributorCode":"CODIGO_REAL",
  "branch":"0001","supplierId":"uuid-proveedor-pernod",
  "warehouseIds":["uuid-deposito"],
  "products":{"uuid-producto":{"code":"SKU","ean":"7791234567890",
    "unitsPerItem":6,"internalTaxPerUnit":0}},
  "sellers":{"uuid-usuario":{"code":"V01","name":"Apellido Nombre"}},
  "clusters":{"ALMACEN":"01"},
  "returnReasons":{"SIN_MOTIVO":"008","Devolución parcial":"004"},
  "consumer":{"code":"CF","name":"Consumidor Final","cluster":"01",
    "cuit":"","address":"","city":"","province":"","postalCode":""}}'
PERNOD_TEST_TOKEN=token_entorno_develop
```

Los UUID y códigos son ilustrativos, **no valores reales**. `unitsPerItem` es
el multiplicador a unidad mínima y `internalTaxPerUnit` el impuesto interno
por unidad mínima, en pesos; validar sus valores con Pernod antes de enviar.
También hay que configurar canales, motivos de devolución, EAN13, vendedores,
depósitos y consumidor final reales; revisar las advertencias de cálculo de
ventas y stock en `../molinos/README.md`.

La pantalla `/org/<slug>/configuracion/pernod` y los endpoints
`GET/POST /api/org/<slug>/integraciones/pernod?kind=sal&date=AAAA-MM-DD`
requieren permiso `organization.admin`. Permiten descargar y, manualmente,
enviar cada uno de `pop`, `zon`, `sto`, `sal` y `mnc`. POST usa el token
`X-Auth-Token` y realiza **ingreso → procesar** en
`https://develop.sigetl.com/etl/pernodricard/modules/importaciones`.
La producción requiere `PERNOD_PRODUCTION_TOKEN` y
`PERNOD_PRODUCTION_ENABLED=true` explícitos; no está habilitada por defecto.
La URL remota no proviene del cliente.

**No se implementó carga histórica**, pese a lo solicitado por el manual:
contradice la instrucción del cliente de no reportar datos anteriores al
inicio. Sin `PERNOD_EXPORT_START_DATE` válido no se genera ni descarga ni
envía ningún TXT. Para `sal` y `mnc` el lunes de la semana debe ser igual o
posterior a esa fecha; `pop`, `zon` y `sto` usan la fecha del archivo. La fecha
de activación de un cliente anterior al inicio queda en blanco en POP. MNC
solo sale de motivos registrados explícitamente desde la pantalla en la tabla
privada del proveedor. No se generan archivos vacíos.
La restricción aplica a descargas y envíos de esta integración, no a las
vistas internas de Rhinos.

Un segundo archivo de la misma semana **reemplaza por completo** al primero
para la sucursal. Los lunes el procedimiento exige cerrar la semana previa
y comenzar la actual; no hay automatización programada de 21:00–22:00 hasta
probar los cinco archivos con `develop`, acordar semanas sin MNC y validar
datos reales y respuestas de SIG ETL. No se ha realizado ningún envío.

Antes de habilitar producción: confirmar por escrito la fecha de inicio y los
mapeos con Pernod; descargar y revisar ancho, CRLF y registros de cada archivo
con datos posteriores al inicio; enviar manualmente los cinco tipos a
`develop` y comprobar el número de importación, la respuesta de procesamiento
y los datos aceptados por SIG ETL. Recién después, configurar el token de
producción y activar el flag; no programar envíos hasta acordar el cierre del
lunes y el comportamiento de semanas sin MNC.
