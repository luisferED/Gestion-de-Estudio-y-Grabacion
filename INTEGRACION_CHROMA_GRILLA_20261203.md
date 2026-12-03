# Integración de Chroma y grilla fija

**Fecha:** 3 de diciembre de 2026, Bolivia  
**Base Git:** `c71f67d` de `despliegue/grabaciones-dokploy`  
**Dictamen:** integración local validada. Pendiente la validación de la imagen y de un entorno Dokploy de pruebas antes de autorizar producción.

El directorio `PARCHE_CHROMA_GRILLA_20261203` indicado no existía. Se usó el ZIP `CANDIDATO_CHROMA_GRILLA_2026-12-03.zip` localizado en Documentos. Se leyó su `LEEME_PRIMERO.md` y se compararon los cinco archivos con el árbol limpio de Git antes de integrar cambios puntuales.

## Funcionalidades y archivos

| Archivo | Resultado |
| --- | --- |
| `app/page.tsx` | Chroma en pestañas, formulario, disponibilidad y métricas. El panel operativo permite desactivar bloques previa confirmación y reactivarlos explícitamente. |
| `app/api/reservations/route.ts` | Chroma como recurso independiente. Se retiró la regla de mediodía de Estudio II. Se conservaron la validación de horarios, los márgenes, las aprobaciones, las cancelaciones y la confirmación de sobrescritura vigente. |
| `lib/operator-roster.ts` | Chroma queda en modo manual. Los demás recursos conservan el cálculo vigente desde los turnos configurados en la base. |
| `app/api/schedule/route.ts` | El retiro cambia `active` a falso y conserva la fila, sus horarios y su personal. Las filas inactivas cuentan como existentes en la carga de datos de demostración. La carga de Radio usa un lote para respetar el límite de parámetros por sentencia de D1. |
| `app/api/metrics/route.ts` | Chroma aparece en el reporte por recurso con horas solicitadas, horas reales de reservas completadas, porcentaje real sobre solicitado y cancelaciones. |
| `app/admin/page.tsx` | Chroma en formularios y agrupación de programación y en el reporte administrativo. Los controles muestran el retiro como desactivación y conservan las filas visibles para su gestión. |
| `app/api/operators/route.ts` | Catálogo acotado a operadores activos de los cargos solicitados para Chroma. Lo pueden consultar Administración, Jefatura de Operaciones y el rol Productor desde su sesión. |
| `app/api/programs/route.ts` | Al retirar un programa, sus bloques se desactivan en el mismo lote que elimina la entrada del catálogo. Se conservan los datos de la grilla. |
| `tests/chroma-grilla.test.mjs` | Prueba nueva de rutas reales sobre D1 aislada con las 24 migraciones. |
| `tests/fixed-overrides.test.mjs` | Se actualizó la base simulada de la prueba de sobrescritura para admitir la nueva referencia al catálogo técnico. |
| `INTEGRACION_CHROMA_GRILLA_20261203.md` | Informe de integración y validación. |

Chroma se puede solicitar sin personal asignado. La designación se hace al editar una reserva existente, con los mismos roles operativos ya autorizados. La API comprueba que las personas designadas estén activas, que tengan el cargo solicitado y que haya una persona como máximo por cargo. En las métricas de Chroma el porcentaje representa horas reales sobre solicitadas, según el criterio del candidato.

## Conflictos resueltos

- **Sobrescritura controlada.** El candidato sustituía la lógica compartida, prescindía de la clave de confirmación y simplificaba la proyección del calendario. Se conservó el flujo vigente con `fixed_override`, permiso de Administrador o Jefe de Producción para sobrescribir, confirmación vinculada a fecha, recurso, horario y bloques afectados, y registro en bitácora.
- **Turnos y asignaciones.** El candidato volvía a las reglas estáticas. Se conservó la consulta asíncrona de turnos activos y personal vigente, que sustenta los 31 turnos. Para Chroma se habilitó la designación manual a partir del catálogo activo.
- **Grilla y mediodía.** El candidato intentaba sembrar la grilla en cada consulta y mantenía una proyección local heredada. Se conservó la carga de demostración detrás de `SEED_DEMO_DATA` y la validación desde los bloqueos activos de cada fecha y recurso. El retiro de un bloque conserva su fila y la franja se libera si los demás bloqueos y reservas lo permiten.
- **Esquema y seguridad.** El candidato reactivaba `ALTER TABLE` desde API. Las columnas y los tipos de texto existentes admiten el cambio y se retiraron auxiliares de DDL sin uso en las rutas modificadas. Las 24 migraciones, el manifiesto de hashes, Keycloak y su esquema de sesiones, SMTP NTLMv2, sus diagnósticos y la configuración de Dokploy conservaron sus versiones de Git.

## Pruebas y resultados

| Verificación | Resultado |
| --- | --- |
| `node --test tests/chroma-grilla.test.mjs` | Aprobada. Aplicó las 24 migraciones en D1 aislada. Comprobó reservas simultáneas en los cuatro recursos, alta, edición, aprobación, finalización y cancelación de Chroma. Verificó permisos de designación, catálogo activo, rechazo de personal inactivo y bitácora. |
| Grilla y concurrencia | Aprobadas. Se verificó la desactivación idempotente, la igualdad de la fila salvo `active`, la conservación de los demás bloques, la ausencia de reaparición en consultas sucesivas con la carga de demostración activada, la franja libre de mediodía y el bloqueo de la franja ocupada. En Chroma, el minuto 14 se rechazó y el 15 se aceptó. Con solicitudes concurrentes se aceptó una sola reserva, y una escritura directa concurrente fue rechazada por el disparador de SQLite. |
| Reportes | Aprobados en API. Se verificaron cuatro recursos, 1,5 horas solicitadas, 0,25 horas reales, porcentaje real sobre solicitado y una cancelación en el escenario de Chroma. |
| `npm.cmd test` | 64 aprobadas. Incluye validación OIDC y autorización, SMTP NTLMv2 en un servidor simulado de loopback, diagnósticos, empaquetado, turnos, sobrescrituras y migraciones. |
| `node --test tests/*.test.mjs` | 80 aprobadas de 82. Las dos fallas de `tests/rendered-html.test.mjs` se reprodujeron al compilar y probar una copia limpia de `c71f67d`. El ejecutor Node no admite `cloudflare:` y el archivo de previsualización `SkeletonPreview.tsx` que espera la segunda prueba ya falta en Git. |
| SQLite temporal y migrador | Aprobados. La suite existente verificó actualización a la migración 24, conservación de reservas y sesiones, adopción de una columna compatible, rechazo de un esquema incompatible, respaldo e idempotencia. El preflight confirmó los archivos de migración aprobados. |
| TypeScript y compilación | `tsc --noEmit --incremental false` y `npm.cmd run build` aprobados. Vite emitió avisos de mapas de código fuente, importaciones dinámicas y clasificación de rutas. |
| Dockerfile, exclusiones y dependencias | Revisión estática, `check:fixed:source`, `check:smtp:files`, `npm.cmd ls --depth=0` y `docker compose config --no-interpolate --quiet` aprobados. El motor local de Docker estaba indisponible para construir y arrancar la imagen. |
| Correo | Sin envíos reales. D1 de pruebas inició sin configuración SMTP y las operaciones evaluadas devolvieron `pendiente_configuracion`. Las pruebas de correo usaron dobles o un servidor simulado en loopback. |

## Pendientes para Dokploy

- Construir y arrancar la imagen en un entorno de pruebas, con un volumen temporal y datos aislados. Confirmar salud, persistencia tras reinicio y los flujos desde la interfaz.
- Completar una prueba de inicio y cierre de sesión con Keycloak de pruebas y confirmar el enrutamiento detrás del proxy. Usar un destino SMTP de pruebas durante la validación.
- Antes de autorizar una puesta en producción, cotejar la imagen y el manifiesto de migraciones efectivamente desplegados con la base revisada. Las comprobaciones locales tomaron como referencia la rama y el bloque de 24 migraciones del repositorio.

No se hizo commit, push ni deploy. No se accedió al servidor de producción ni se modificaron su base, credenciales, volúmenes, dominio, puerto o configuración.
