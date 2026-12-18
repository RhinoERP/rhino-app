# Exportación Moët

Aplicar las migraciones `20261210000000_moet_customer_fields.sql` y
`20261217000000_brand_export_settings.sql` antes de habilitar el conector.
Configurar `MOET_EXPORT_START_DATE=AAAA-MM-DD` con la fecha de inicio autorizada
por el cliente. Sin esa fecha válida, **ni GET ni POST generan archivos**. SO y
ST solo se admiten si el primer día del mes informado es igual o posterior a
esa fecha; VE exige fecha de archivo posterior. No reconstruir meses anteriores
ni usar un acumulado de un mes que comenzó antes del inicio.
La restricción aplica a descargas y envíos de esta integración, no a las
vistas internas de Rhinos.
Configurar `MOET_ORG_SLUG` (slug de `/org/<slug>`) y `MOET_DISTRIBUTOR_CODE`
en el servidor; el código solo se usa para esa organización. En la pantalla de configuración
seleccionar el proveedor de Rhinos y completar MATERIAL y botellas por unidad
vendida para cada producto, los códigos de vendedores y los datos de consumidor
final acordados con Moët. Rhinos precarga los productos y usuarios; no equiparar
automáticamente el SKU con MATERIAL. El borrador se guarda en una tabla privada,
por organización y marca; una configuración incompleta impide descargar y enviar.

Configurar `MOET_FTP_HOST` (sin ruta), `MOET_FTP_PORT` (21 por defecto),
`MOET_FTP_USER`, `MOET_FTP_PASSWORD` y `MOET_FTP_DIRECTORY` (la carpeta
remota del distribuidor; usar `.` solo si el usuario ya ingresa en ella).
Por defecto se usa **FTPS explícito**. Solo si el servidor no lo soporta,
`MOET_FTP_TLS=false` y `MOET_FTP_ALLOW_INSECURE=true` habilitan FTP sin cifrar
de manera consciente. El puerto 2222 de Chess **no demuestra el protocolo**:
confirmar si es FTP, FTPS o SFTP antes de probarlo. Este conector no soporta
SFTP; en ese caso se necesita implementar un cliente SSH/SFTP. Pedir
credenciales nuevas; no usar las del PDF.
El envío queda bloqueado mientras `MOET_FTP_SEND_ENABLED` no sea `true`:
confirmar primero el protocolo y el alcance del depósito. Chess selecciona
«Casa Central», pero hoy el exportador de Rhinos incluye ventas y stock de
**toda** la organización; si hay más depósitos, filtrar antes de activar envíos.

En `/org/<slug>/configuracion/moet` un administrador puede descargar cada CSV y
enviar cada archivo por separado. También están disponibles `GET` (descarga) y
`POST` (envío) en `/api/org/<slug>/integraciones/moet?kind=SO|ST|VE&date=AAAA-MM-DD`;
ambos requieren sesión y permiso `organization.admin`. No hay envío automático
activado hasta validar archivos y credenciales con Moët.

El CSV de Chess vigente difiere del PDF: SO usa `COD_DIST;PERIODO`, repite
`RAZON_SOCIAL` en la cabecera (el segundo valor es el nombre de fantasía),
incluye `PRECIO` (18 caracteres, coma decimal) y termina en `VENDEDOR`; ST usa
`COD_DIST` y VE conserva `COD_DISTRIBUIDOR`. Los archivos originales son
ISO-8859-1/CRLF, por lo que hay que verificar la codificación aceptada por el
FTP antes del primer envío con acentos. El archivo `Errores_Exportacion` de
Chess enumera productos sin código de proveedor y **no** es un cuarto archivo
solicitado en el instructivo de Moët. Los productos sin mapeo detienen el
archivo, no se exportan como errores separados.

El sell-out es acumulado desde el día 1 del mes hasta la fecha seleccionada y
comprende ventas con factura/remito, POS completado y devoluciones cerradas. El
stock revierte los movimientos posteriores al cierre sobre los lotes actuales;
no sirve si se eliminan lotes o si hay cambios de saldo fuera del registro de
movimientos. Probarlo contra el cierre real antes del primer envío. Los productos
del proveedor sin mapeo y los clientes/vendedores incompletos detienen la
exportación en vez de enviar datos parciales. Verificar con Moët qué comprobantes
sin cargo y notas de crédito figuran en cada fuente antes de automatizar. El
precio actual se toma del `unit_price` de cada ítem (venta, POS o devolución),
sin conversión a precio por botella; comparar en `develop`/contra registros
reales la unidad, descuentos y moneda del `PRECIO` de Chess antes de habilitar
FTP: el PDF antiguo no especifica este campo. El SO recibido del 30/11/2026
solo contiene transacciones desde el 20/11; no asumir que es todo el mes.
