# Integración de turnos y cargos del 17 de diciembre de 2026

Gestión de Estudios ED · Rama `despliegue/grabaciones-dokploy` · Base local `b4cb8db`

## Alcance

Se compararon los archivos de `Documents/PARCHE_TURNOS_CARGOS_2026-12-17/archivos` con el árbol local limpio y HEAD. La carpeta encontrada lleva guiones en la fecha. Se conservaron los cambios recientes de autenticación, Chroma y programación fija. No se ejecutó el instalador del parche.

- El comunicado muestra TURNO y la fecha del turno. La fecha de emisión sigue separada. Se mantienen la referencia, el formato, las filas del personal, los espacios, los horarios y las observaciones. La clasificación de feriados para el cálculo de horas sigue vigente.
- Administrador y Jefe de Operaciones pueden agregar cargos desde Personal operativo. El formulario, el Worker y la API comprueban permisos. La lectura del catálogo está disponible para las sesiones autenticadas.
- El registro y la edición de personal, las solicitudes y los selectores de funciones y turnos usan el catálogo. La grilla por función muestra cargos según el personal activo del espacio y los turnos visibles. Técnico conserva su grupo en solicitudes y queda fuera de la selección operativa y del balance extraordinario.

## Archivos

| Acción | Archivos |
| --- | --- |
| Modificados | `app/admin/page.tsx`, `app/page.tsx`, `worker/index.ts` |
| Agregados | `app/api/staff-roles/route.ts`, `app/use-staff-roles.ts`, `lib/staff-roles.ts` |
| Esquema y registro modificados | `db/schema.ts`, `drizzle/meta/_journal.json`, `tools/migrations-approved.json` |
| Migración y metadatos nuevos | `drizzle/0025_staff_roles.sql`, `drizzle/meta/0025_snapshot.json` |
| Pruebas modificadas | `tests/security.test.mjs`, `tests/fixed-migration.py`, `tests/fixed-overrides.test.mjs`, `tests/chroma-grilla.test.mjs` |
| Informe nuevo | `INTEGRACION_TURNOS_CARGOS_20261217.md` |

## Datos y compatibilidad

El historial SQL, el diario Drizzle y el manifiesto terminaban en 0024. El migrador de `tools/db-admin.py` comprueba el conjunto de archivos y sus hashes antes de aplicar cambios. La única migración nueva es `0025_staff_roles.sql`. Crea, si falta, `staff_roles` con clave primaria de texto `name`. No cambia filas anteriores ni migra automáticamente los cargos escritos libremente en personal. No hay DDL en la nueva API.

El alta normaliza Unicode NFC, espacios y mayúsculas antes de insertar. La clave primaria y la inserción con control de conflicto evitan duplicados simultáneos. Se rechazan los cargos base, incluido Técnico con o sin tilde, y separadores como la coma que se usa en las solicitudes. Si ya existe una tabla creada manualmente, revisar su esquema y la normalización de nombres antes de publicar. La migración no corrige tablas preexistentes.

Se conserva la configuración de Dokploy de `gestion-ed` en `172.20.16.195`, puerto publicado 18030 y volumen `gestion_ed_dokploy_data`. No hubo cambios en Dockerfile, Compose, dependencias, variables ni migraciones anteriores. La compatibilidad se evaluó localmente. No se consultó el servidor ni se modificó la base de producción.

La imagen local `gestion-ed:revision-final-20261217` se construyó con el Dockerfile existente. Pasaron los controles internos de SMTP con Python y programación fija. En un contenedor de solo lectura, sin red ni volúmenes, se cotejaron las 18 rutas API con el código compilado y se verificaron el cliente, las consultas del catálogo en el módulo compilado de la ruta, Chroma, fixed_override, el comunicado, el migrador, la migración, el runtime y SMTP. Docker señaló el nombre LOCAL_AUTH_BYPASS en la instrucción ENV existente, que mantiene el valor false. No se arrancó el servicio con datos reales.

## Pruebas y riesgos

- Pasaron 64 pruebas de `npm test`, el control TypeScript con `--noEmit`, `npm run build`, `npm run check:fixed` y `npm run check:smtp:files`. Se cubrieron permisos con cabeceras falsificadas, reservas, excepciones por fecha, fixed_override, margen operativo, grilla, migraciones y SMTP NTLMv2 con datos de prueba.
- Pasaron 16 pruebas adicionales con `node --test tests/chroma-grilla.test.mjs tests/logout.test.mjs tests/origin-proxy.test.mjs tests/unicode-session.test.mjs`. Se repitió la de Chroma después de añadir comprobaciones de turnos extraordinarios.
- SQLite temporal con el migrador real y D1 aislada con Miniflare. Se verificaron conservación de registros, repetición de la migración y las 26 migraciones del manifiesto. Se creó COLORISTA SÉNIOR, se rechazaron duplicados y un alta de Productor, y se verificaron empleado, función, turno semanal, turno extraordinario y solicitud. Una asignación solo de Técnico se rechazó y la mixta conservó únicamente al operativo.
- Renderizado local de React con catálogo y usuarios simulados para comprobar formulario, solicitudes y selectores. El PDF de Edge generado desde la función real se inspeccionó visualmente y por extracción de texto. Una página con «TURNO · sábado, 19 de diciembre de 2026», ANA PRUEBA, COLORISTA, 08:00 a 12:00 y «Revisar consola». Muestra local en `outputs/turn.pdf`, fuera del repositorio.
- Se corrigieron una colisión de nombres detectada por TypeScript y la primera compilación Docker, el recuento de migraciones y las importaciones de la prueba de grilla. npm informó 23 vulnerabilidades durante la instalación completa (17 moderadas, 4 altas y 2 críticas) y tres altas tras retirar las dependencias de desarrollo. Evaluarlas por separado antes de publicar. No se aplicaron actualizaciones forzadas.
- No se hizo un recorrido interactivo completo con usuarios reales, inicio de sesión contra Keycloak corporativo ni entrega SMTP real. Las pruebas locales de sesiones, origen, logout y NTLMv2 no verifican la conectividad de esos servicios. Las pestañas abiertas antes del alta pueden requerir recarga.

## Verificación posterior a una publicación autorizada

1. Confirmar volumen y copia restaurable. Comprobar en los registros del arranque que el migrador valida los hashes y aplica 0025 una sola vez. Ante incompatibilidades detener la publicación y revisar el historial sin borrar datos.
2. Abrir https://grabaciones.media.ed y comprobar acceso Keycloak, persistencia de sesión, cierre y permisos con Administrador, Jefe de Operaciones y un perfil restringido.
3. Con un cargo real aprobado, verificar alta, rechazo de una variante en minúsculas y persistencia al recargar. Comprobar que un perfil restringido no ve el formulario y recibe 403 al intentar crear.
4. Comprobar personal, solicitud, función y turno del espacio correspondiente. Verificar que Técnico se solicite por separado y no sume horas. Revisar la impresión de un fin de semana y una fecha marcada como feriado.
5. Revisar reservas existentes, Chroma, grilla fija, edición y omisión por fecha, margen de 15 minutos, métricas, bitácoras y reportes. Verificar configuración SMTP sin enviar correos. Si se detecta una regresión, volver a la imagen previa conservando el volumen y el historial de migraciones.
