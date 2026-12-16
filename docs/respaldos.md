# Respaldo semanal de producción

> **Estado al 2026-12-16:** el respaldo semanal está instalado solo en la PC con Windows (tarea programada + Docker Desktop). Si esa PC no se prende, no hay respaldo. Desde la Mac todavía no corre: está pendiente decidir si se pasa a la Mac (con `pg_dump` instalado por Homebrew, sin Docker, guardando en OneDrive) o a un servicio en la nube que no dependa de ninguna computadora.
>
> Lo que dice abajo de OneDrive vale para la PC con Windows, donde el proyecto estaba dentro de OneDrive. En la Mac el clon está en `~/Proyectos`, **fuera** de OneDrive: su carpeta `respaldos/` no sube a la nube. Lo que se respalde desde la Mac hay que copiarlo a mano a una carpeta privada de OneDrive.

Una vez por semana, los **viernes a las 13:00**, se hace un respaldo completo de producción. Si la PC está apagada a esa hora, el respaldo corre apenas se prende. El proceso solo lee producción: no cambia nada allá.

## Qué se respalda y dónde

| Qué | Dónde | Cuánto se guarda |
|---|---|---|
| Base de datos: copia (`base.dump`) | `respaldos/semanal/AAAA-MM-DD/` en la PC | Las últimas 8 semanas |
| Base de datos: restaurada y lista para consultar | Docker, contenedor `inmogp-respaldos`, base `respaldo_AAAA_MM_DD` | Las últimas 4 semanas |
| Archivos de Supabase Storage (fotos, documentos de contratos, fotos del equipo) | `respaldos/storage/<bucket>/` en la PC | Copia incremental: cada semana se bajan solo los archivos nuevos o cambiados, y nunca se borra nada |
| Todo lo anterior | Disco externo, carpeta `INMOGP-respaldos/`, si está conectado | Las últimas 52 semanas |

Además, la carpeta del proyecto está dentro de OneDrive. Por eso `respaldos/` también sube a la nube.

**Atención:** los respaldos tienen datos personales (DNI, teléfonos, contratos). Conviene que la cuenta de OneDrive tenga verificación en dos pasos y que el disco externo se guarde en un lugar seguro.

**No se respaldan** los usuarios y contraseñas de acceso al backoffice, porque los administra Supabase Auth. Si se perdiera todo, habría que volver a crear los usuarios del equipo. Sus perfiles y permisos sí están en el respaldo.

## Cómo se hace

Docker es el motor del respaldo. `pg_dump` y `pg_restore` corren en la imagen oficial `postgres:17`, y cada respaldo queda restaurado en un contenedor propio. Ese contenedor está separado del entorno de desarrollo (`npm run local:*`): resetear el entorno local no borra los respaldos.

Cada viernes, `npm run respaldo:semanal` hace estos pasos:
1. Cuenta las filas de cada tabla de producción.
2. Copia la base con `pg_dump`.
3. La restaura en Docker y vuelve a contar las filas. Si alguna tabla no coincide con producción, el respaldo se marca como fallido.
4. Copia los archivos nuevos del Storage.
5. Si encuentra el disco externo, copia todo ahí.
6. Borra los respaldos que superan el período de guarda.
7. Deja un renglón en `respaldos/semanal/registro.log`.

La tarea programada de Windows abre Docker Desktop si hace falta y, al terminar, muestra una notificación con el resultado. Si el respaldo falla, el detalle queda en `respaldos/semanal/ultima-corrida.log`.

## Preparar el disco externo (una sola vez)

1. Conectá el disco.
2. En la raíz del disco, creá un archivo de texto vacío llamado **`INMOGP-RESPALDO.txt`**. Así lo reconoce el respaldo, cualquiera sea la letra que le asigne Windows.
3. Los viernes, dejalo conectado. Si no está, el respaldo se hace igual en la PC y la notificación avisa que faltó el disco.

## Instalar la tarea programada (una sola vez)

Desde la carpeta del proyecto, en PowerShell:

```
powershell -ExecutionPolicy Bypass -File scripts\instalar-respaldo-semanal.ps1
```

Para correr un respaldo a mano en cualquier momento: `npm run respaldo:semanal`, con Docker Desktop abierto.

## Consultar un respaldo

La base de cada semana está en Docker, en `127.0.0.1:54330`, con el usuario `postgres` y la contraseña `respaldos-local`. Solo se puede acceder desde esta PC.

```
docker exec -it inmogp-respaldos psql -U postgres -d respaldo_2026_12_11
```

## Restaurar producción (solo si algo salió mal)

1. Elegí la semana: `respaldos/semanal/AAAA-MM-DD/base.dump`, en la PC o en el disco externo.
2. Restaurá la base en producción, también con Docker. Esto **reemplaza** los datos de producción, así que primero hacé un `npm run respaldo:semanal` del estado actual:
   ```
   docker run --rm -e DBURL="<DIRECT_URL de .env>" -v "<carpeta de la semana>:/in" postgres:17 sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges --schema=public -d "$DBURL" /in/base.dump'
   ```
3. Archivos: subí los que falten desde `respaldos/storage/<bucket>/` al bucket del mismo nombre en Supabase. Se puede hacer desde el panel de Supabase o con un script.
