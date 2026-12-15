# Reportes independientes

La pantalla `/org/[orgSlug]/reportes` adapta el generador del PR #446 sin
depender del módulo de IA Comercial. Conserva fuentes, plantillas, constructor,
comparaciones, gráficos, exploración y exportación (Excel, CSV, impresión/PDF).
No incluye pedidos a RHINO ni créditos. La configuración del tablero sí
contempla envíos programados por WhatsApp.
Tampoco incluye «Actividad comercial», porque su tabla no existe en esta rama.

## Tablero y configuración

- La pestaña **Configuración** (solo administradores) agrupa objetivos de
  unidades, puntos de venta, KG y cajas, envíos por WhatsApp y exclusiones de
  zonas (vendedor asignado) o clientes individuales. Las exclusiones se guardan
  en `organization_settings.settings`; no requieren una migración ni modifican
  las ventas originales.
- Las exclusiones se aplican antes de calcular tablero, grupos, filtros y
  comparaciones de reportes. Compras, pagos a proveedores, gastos y stock no
  tienen cliente/zona y no se afectan. Los objetivos de zonas excluidas no
  suman al tablero, pero se conservan para poder editarlos o reactivarlos.
- El detalle de compradores pagina de a cinco; la vista de volumétricos muestra
  ventas, unidades, actividad, importe y última venta de los cuatro meses del
  tablero, con desglose de cada venta disponible. Los clientes sin ventas en
  esos meses no aparecen en este análisis.
- Evolución y desglose permiten alternar entre unidades, puntos de venta,
  facturación y KG. El generador ofrece accesos directos a ventas por
  proveedor, facturas, cobranzas por cliente, vencimientos de cuenta corriente
  y pagos por medio, reutilizando las fuentes existentes.
- La fuente **Facturas autorizadas** toma las ventas con autorización ARCA y
  usa la fecha de autorización, no la fecha de la venta. No incluye facturas
  manuales ni tickets POS.
- Excel conserva importes numéricos y formatos de celda XLSX; los separadores
  visibles dependen de la configuración regional de Excel o WPS, no de la
  configuración del navegador. Se ajusta el ancho de las columnas con un
  máximo para nombres largos. La marca de generación de Excel usa
  `America/Argentina/Buenos_Aires` independientemente de la zona del equipo.

## Cierre de los requerimientos originales (14/12/2026)

Estado del código local, aún sin integrar. Las correcciones funcionales y
visuales, y su regresión en escritorio y móvil, fueron aprobadas manualmente
por el equipo en pruebas; no se repitió una sesión interactiva en este cierre.

| Requerimiento | Estado y ubicación |
| --- | --- |
| Pestaña independiente de Configuración | Completo: `src/components/reports/reports-page.tsx` y `report-configuration.tsx`; acceso solo para administradores. |
| Clasificación de clientes volumétricos | Completo: `buyers-panel.tsx`, `dashboard-view.tsx`, `src/modules/reports/dashboard.actions.ts`; cambio visual inmediato, escritura y sincronización. |
| Paginar el detalle mensual al superar cinco registros | Completo: `buyers-panel.tsx` muestra como máximo cinco por página y controles solo cuando hay más de cinco; las pruebas cubren 0, 5, 6 y 20 registros. |
| Exclusión de zonas y clientes sin perder información | Completo: `report-configuration.tsx`, `src/modules/reports/exclusions.ts`, `run-report.ts` y `dashboard.service.ts`; se guardan identificadores en configuración y se filtran los cálculos, sin borrar ventas ni objetivos. |
| Cobranzas, cuentas corrientes, deudas, pagos y facturas | Completo en catálogo, plantillas y lecturas de `src/modules/reports`; **Facturas autorizadas** no abarca facturas manuales ni POS. La exactitud fiscal real queda fuera de la validación manual. |
| Filtro y agrupación por proveedor en ventas | Completo en `catalog.ts`, `loaders.ts` y `templates.ts` mediante `ventas_productos` y la plantilla de proveedor. |
| KG parametrizables en el tablero | Completo: objetivo editable por zona en `dashboard-goals-dialog.tsx`, agregado y presentación en `dashboard.ts`, `dashboard-parts.tsx` y `dashboard-view.tsx`. |
| Objetivos de unidades, KG, puntos de venta y facturación | Completo como flujo integrado: los tres primeros se editan en Configuración de Reportes; la facturación se edita en **Progreso comercial** y el tablero la lee de `seller_progress_goals`. No hay editor de facturación dentro de Configuración de Reportes. |
| Referencias visuales originales | Aprobado manualmente según el equipo; las referencias originales no están disponibles aquí para una comparación documental o automatizada. |
| Escritorio y móvil | Aprobado manualmente según el equipo; el código usa distribución adaptable y desplazamiento interno en tablas. No se ejecutó otra prueba responsive en este cierre. |

**Estado del alcance original:** todos los puntos están implementados, con los
matices de edición de facturación y validación visual indicados arriba. La
paginación se ajustó al umbral de cinco sin cambiar filtros, datos ni diseño.
No se repitió una prueba manual responsive después de este ajuste puntual.
Tras la corrección pasan 96 pruebas automatizadas de Reportes (16 archivos);
Biome sobre los dos archivos de código afectados y `git diff --check` pasan.
Los resultados de la auditoría anterior, incluidos sus bloqueos ajenos, se
conservan debajo como registro de esa ejecución.

## Acceso

- La entrada requiere `organization.admin` o `reports.manage`; el rol vendedor
  puede entrar alternativamente si la organización habilitó
  `seller_reports_enabled` y tiene permiso de ventas. `reports.manage` se
  asigna manualmente desde Roles; la migración lo asigna por defecto solo a
  roles `admin`. Además se requieren los permisos de cada fuente: tener solo
  `reports.manage` no habilita ventas ni ningún otro dato.
- Los datos se consultan en el servidor, verificando membresía activa y permisos
  actuales en cada acción. La clave de servicio nunca se entrega al navegador.
- `ventas`, `ventas_productos` y `facturas` muestran solo ventas con
  `sales_orders.user_id = usuario` salvo que exista `sales.read.all`,
  `sales.manage.all` u `organization.admin`; el rol vendedor conserva su
  cartera aun con permisos elevados. La asignación actual del cliente no
  amplía ese alcance.
- Los reportes de cobranzas y deuda de clientes requieren acceso global a
  cobranzas: el permiso `collections.read` por sí solo no basta, porque los
  importes se originan en comprobantes cuyo alcance no es equivalente a la
  cartera asignada. Las notas de crédito propias se filtran por `created_by`.
- Los datos generales de compras, finanzas y mostrador solo están disponibles
  para `organization.admin`. Los guardados compartidos se recalculan con los
  permisos de quien los abre; no contienen resultados precalculados.

## Base de datos

`supabase/migrations/20261127140000_report_saved_views.sql` crea
`report_saved_views` con RLS para informes propios y compartidos dentro de la
organización. El usuario informó que **ya la aplicó**; no se volvió a ejecutar.
`supabase/migrations/20261127150000_reports_manage_permission.sql` agrega el
permiso y cierra las políticas RLS para que los vendedores sin acceso tampoco
puedan consultar reportes guardados por fuera de la pantalla. **Esta migración
constaba como no aplicada al documentar el módulo; su estado efectivo en el
entorno destino no se verificó en esta auditoría.** Antes de aplicarla,
reconciliar el historial de migraciones duplicadas por entorno según
`docs/pwa/database-migrations.md`; no usar
`supabase db push` a ciegas.

## Auditoría técnica previa a integración (14/12/2026)

- Se revisaron los cambios pendientes de Reportes (incluidos archivos nuevos),
  los puntos de entrada, acciones, consultas, permisos, RLS y caché PWA. La
  confirmación de borrado solo solicita la eliminación tras pulsar **Eliminar**;
  el servidor restringe edición y borrado al propietario y a la organización.
  Un reporte compartido conserva únicamente la especificación y se recalcula
  con los permisos actuales de quien lo abre. La exportación usa el resultado
  previamente autorizado por el servidor.
- Correcciones incluidas: exclusiones con guardado explícito y protección frente
  a respuestas tardías; actualización visual optimista del switch volumétrico,
  bloqueado durante la escritura; diálogo de confirmación de borrado; anchos
  acotados y hora argentina en Excel. Hay además detalle paginado de clientes,
  métricas de KG y nuevas plantillas/fuente de facturas autorizadas.
- El service worker usa `NetworkOnly` para `/org/`, peticiones RSC y `/api/`:
  no cachea reportes privados entre organizaciones ni habilita Reportes sin
  conexión. No se ejecutó la prueba PWA de extremo a extremo, porque el build
  no completa.
- Validación automatizada local: 93 pruebas de Reportes (16 archivos), lint de
  todo el repositorio y `git diff --check` aprobados. Suite global: 331 archivos
  aprobados, 4 fallidos, 3 omitidos; 2150 pruebas aprobadas, 2 fallidas y 48
  omitidas. Las fallas globales corresponden a `pdf-lib` ausente en route-sheets
  y tres fallas de Mercado Libre (dos aserciones/ejecución y una importación de
  `server-only`), ajenas a Reportes. TypeScript y el build fallan por
  `pdf-lib` ausente de `node_modules`, pese a estar declarado en
  `package.json` y `pnpm-lock.yaml`. No se instalaron dependencias.
- Pendiente antes de producción: verificar el historial y las políticas RLS
  efectivas de `report_saved_views` en el entorno destino, incluida la
  habilitación del vendedor; repetir el build y la suite completa con
  dependencias consistentes. Revisar el límite superior inclusivo de fecha
  (`23:59:59`) de la fuente de facturas autorizadas: podría omitir comprobantes
  con fracciones de segundo al final del día. Verificar además que el recorte
  de `arca_authorized_at` a fecha y los límites del período coincidan con el
  día de Argentina cuando la marca temporal viene en UTC. Probar carreras de
  escrituras simultáneas sobre `organization_settings` y el flujo de permisos de
  reportes guardados; varias pruebas de UI usan marcado estático y mocks, no
  reproducen una sesión multiusuario ni verifican las políticas RLS reales.
- Las correcciones funcionales y visuales y la regresión manual fueron
  aprobadas en pruebas según el equipo. **No se validaron manualmente la
  facturación real, el envío efectivo de WhatsApp ni el aislamiento de datos
  entre organizaciones.** Tampoco se hizo una comprobación manual de Excel/WPS
  con distintas configuraciones regionales ni se modificó producción.

### Clasificación de los hallazgos adicionales (fuera de este cierre)

- **Errores comprobados:** el build y TypeScript fallan al faltar `pdf-lib` en
  `node_modules`, aunque consta en manifiesto y lockfile; la suite global tiene
  además fallos ajenos de Mercado Libre y de importación de `server-only`.
  Ninguna de estas fallas fue corregida en el cierre.
- **Riesgos potenciales:** el límite `23:59:59` y la zona horaria de las
  facturas autorizadas pueden afectar importes de días limítrofes; las
  escrituras simultáneas de `organization_settings` pueden perder cambios; el
  estado real de las políticas RLS/migraciones de reportes guardados requiere
  comprobación en cada entorno. No hay una fuga entre organizaciones demostrada.
- **Limitaciones del entorno y de la validación:** dependencias locales
  incompletas impiden build y prueba PWA integral; las pruebas unitarias con
  mocks no sustituyen RLS real ni una prueba multiusuario. No se validaron
  manualmente facturación real, envío efectivo de WhatsApp ni aislamiento entre
  organizaciones. Estos asuntos no alteran el estado funcional declarado de
  los requerimientos originales, pero sí condicionan una eventual integración.
