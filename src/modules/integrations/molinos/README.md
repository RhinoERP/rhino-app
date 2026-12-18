# Integración Molinos / SIG ETL

Aplicar `20261210000000_moet_customer_fields.sql` (campos compartidos de clientes),
`20261210010000_molinos_no_purchase_events.sql` y
`20261217000000_brand_export_settings.sql`. Configurar **en el servidor**,
sin agregar claves al repositorio:

`MOLINOS_EXPORT_START_DATE=AAAA-MM-DD` debe ser la fecha de puesta en marcha
autorizada. Sin fecha válida no se puede generar ni enviar archivos. SAL y MNC
exigen que el lunes de la semana esté dentro del intervalo autorizado; POP,
ZON y STO exigen una fecha de archivo permitida. El registro de MNC tampoco
admite semanas anteriores al inicio. Esto evita reenvíos parciales que
reemplazarían semanas completas en SIG ETL.
La restricción aplica a descargas y envíos de esta integración, no a las
vistas internas de Rhinos.

Configurar `MOLINOS_ORG_SLUG` y `MOLINOS_DISTRIBUTOR_CODE` en el servidor
(una organización por código en este despliegue). Seleccionar proveedor,
sucursal, depósitos, productos, vendedores, canales, motivos de devolución y
consumidor final desde la pantalla. Los SKU, EAN y unidades de Rhinos se
muestran como referencias, no se envían sin confirmación. Los borradores se
guardan por organización y marca en una tabla privada y no habilitan exportación
hasta que todos los datos exigidos estén completos. `unitsPerItem` es la
conversión a unidad mínima (por ejemplo, 6 para caja de 6). `internalTaxPerUnit`
debe reflejar el impuesto interno en pesos por unidad mínima: no se calcula
automáticamente desde la factura. Configurar `MOLINOS_TEST_TOKEN` para develop;
para producción, `MOLINOS_PRODUCTION_TOKEN` **y**
`MOLINOS_PRODUCTION_ENABLED=true` después de validar en develop. El servidor
solo usa los hosts oficiales, nunca una URL suministrada por el navegador.

`/org/<slug>/configuracion/molinos` permite descargar y enviar individualmente
POP, ZON, STO, SAL y MNC. La API interna
`GET/POST /api/org/<slug>/integraciones/molinos?kind=sal&date=AAAA-MM-DD`
requiere sesión y permiso `organization.admin`. POST sube el TXT plano con
`X-Auth-Token`, exige un número de importación y luego ejecuta el POST
`procesar_api.php`; un 200 de ingreso **no** implica aceptación de datos.
El entorno por defecto es develop; para producción añadir
`&environment=secure` y habilitar el flag de servidor. Reenviar una semana
**reemplaza** lo previamente cargado; una corrección requiere volver a enviar
el acumulado completo desde el lunes. El lunes se debe reenviar también el
domingo de la semana anterior antes del archivo del lunes actual.

El maestro POP incluye clientes con código y un consumidor final configurado.
Las coordenadas faltantes se informan como 0; los días de visita, si no están
definidos, van en blanco. Ajustar esos criterios con SIG ETL en develop.
MNC **solo** sale de motivos registrados expresamente desde la pantalla: las
visitas sin venta no se interpretan como no compra. Una semana sin motivos
registrados no produce archivo MNC vacío sin confirmación de SIG ETL.
SAL incluye ventas con factura/remito, POS completado y notas de crédito /
devoluciones por separado; moneda distinta de ARS, vendedores o motivos sin
mapear detienen el archivo. Confirmar especialmente la naturaleza de
`subtotal` POS, impuestos internos y los códigos de motivos en develop antes
de habilitar producción.

No se activó todavía el envío programado 21:00–22:00: requiere probar los
cinco archivos y la política de semanas sin MNC y evitar reenvíos parciales
que borrarían datos en SIG ETL.
