# Cambios de base de datos pendientes

Lista de cambios en la base de datos que surgieron trabajando en ramas `claude/*` y que hay que aplicar **desde una sesión local** (Antigravity o Claude Code en la Mac o en la PC con Windows, con el `.env` de producción).

Formato de cada entrada:

```
## AAAA-MM-DD — Título corto
- Rama de origen: claude/...
- Por qué: qué mejora habilita
- Qué cambiar: cambio exacto en prisma/schema.prisma (o SQL)
- Pasos: comandos a correr y en qué orden
- Riesgo y verificación: qué puede romper y cómo comprobar que salió bien
- Código que depende de esto: archivos o commits de la rama
- Estado: pendiente / aplicado (fecha)
```

---

## 2026-12-01 — Actualizaciones automáticas por ICL / IPC
- Rama de origen: actualizaciones-automaticas
- Por qué: el sistema calcula el aumento de los contratos ICL/IPC con los índices oficiales (BCRA / INDEC) y se aplica con un botón y confirmación. Guarda además la fecha de vigencia de cada actualización (no solo el día de carga) y de qué índices sale.
- Qué cambiar: migración `prisma/migrations/20261201120000_indices_actualizacion` — solo agrega: tabla `IndexValue` (con RLS) y columnas nuevas, todas opcionales o con default, en `Indexation` (`effectiveDate`, `automatic`, `coefficient`, `baseIndexDate`, `baseIndexValue`, `finalIndexDate`, `finalIndexValue`, `appliedById`). No modifica ni borra datos.
- Pasos:
  1. Aplicar la migración en producción **antes** de desplegar el código: `npx prisma migrate deploy` (con `.env` de producción). El código actual sigue funcionando con las columnas nuevas.
  2. Mergear la rama a `main` y desplegar. `vercel.json` suma el cron `/api/indices` (18:30 AR), que usa el mismo `CRON_SECRET` que `/api/sync`.
  3. En Administraciones > Actualizaciones, apretar **Actualizar índices ahora** (primera carga: ~2.400 valores de ICL y ~120 de IPC; después lo hace el cron).
  4. Corregir el contrato 83 (propiedad 182): en su ficha, **Revertir esta actualización** dos veces (la de +10% y la de +6,04%); después, en Actualizaciones, **Aplicar** el ajuste de sep-26 (tiene que dar +7,42% → $644.545) y el de dic-26 (+6,04% → $683.499). Ensayado igual en local (`npm run local:prueba-182`).
- Riesgo y verificación: bajo (migración aditiva). Verificar que la pantalla de Actualizaciones muestre "ICL cargado hasta …" e "IPC último publicado: …", y que el contrato 83 quede con jun-ago $600.000, sep-nov $644.545, dic en adelante $683.499 y próximo ajuste 01/03/2027.
- Código que depende de esto: `src/lib/indices.ts`, `src/lib/indices-fuentes.ts`, `src/lib/actualizaciones.ts`, `src/app/api/indices/route.ts`, `administraciones/actions.ts`, pantallas de Actualizaciones, ficha y comprobante.
- Estado: aplicado (2026-12-01) — migración aplicada, PR #7 desplegado, índices cargados (ICL hasta 16/12/2026, IPC hasta oct-2026) y contrato 83 corregido desde la pantalla (verificado en producción: jun-ago $600.000, sep-nov $644.545, dic en adelante $683.499, próximo ajuste 01/03/2027). Respaldo previo: `respaldos/base/aws-0-us-west-2-2026-12-01_2042.dump` (también en la base local `respaldo_prod_20261201`).

---

## 2026-12-21 — Responsable del cierre de un contrato (opcional)
- Rama de origen: auditoria-controles
- Por qué: la auditoría del 21/12 (ERP-03) pide que el cierre de un contrato deje registro de quién lo hizo. Hoy se guarda la fecha efectiva (`terminatedAt`) y el motivo, y el responsable solo queda en los logs de Vercel (`[finalizarContrato] … por <id>`), que en el plan actual se conservan 1 hora.
- Qué cambiar: columna opcional `Contract.terminatedById` (uuid, FK a `Profile`, nullable) y guardarla en `finalizarContrato` y `anularContrato`.
- Pasos: migración aditiva con `prisma migrate dev` en `main`; después, en `administraciones/actions.ts`, agregar `terminatedById: profile.id` al `update` de las dos acciones y mostrarlo en la ficha del contrato.
- Riesgo y verificación: bajo (columna nueva nullable). Cerrar un contrato de prueba en local y ver el responsable en la ficha.
- Código que depende de esto: ninguno todavía.
- Estado: pendiente, a decidir.
