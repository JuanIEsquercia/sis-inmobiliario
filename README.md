# Sistema Inmobiliario — Garcia Propiedades

Sitio público de propiedades (inmogp.com) y backoffice de gestión de la inmobiliaria, sobre una base de datos propia en Supabase.

- **Sitio público:** listado y fichas de propiedades, buscador, equipo, calculadora de alquileres. Las fotos se sirven desde nuestro Storage.
- **Backoffice** (`/backoffice`):
  - Propiedades: fichas propias, fotos, estado comercial, captador, propietario, llaves y visitas.
  - Clientes y pedidos de búsqueda.
  - Historial de operaciones (unidades, contratos, ventas, tasaciones).
  - Administraciones: contratos, liquidaciones, cobros, pagos a propietarios y actualizaciones por ICL e IPC.
  - Caja, agentes y comisiones.
  - Presupuestos y Central de Deudores.
  - Métricas del sitio.
  - Usuarios y permisos.

Desde el corte con Adinco (diciembre 2026) todas las fichas son propias y se editan en el backoffice. Adinco sigue activo un tiempo: las propiedades nuevas que todavía se cargan allá entran con el botón **Sitio → Sincronizar ahora**, que además copia sus fotos a nuestro Storage. Ver [docs/plan-migracion-adinco.md](docs/plan-migracion-adinco.md).

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS. Esta versión de Next trae cambios respecto de versiones anteriores: antes de escribir código, leer la guía en `node_modules/next/dist/docs/` (ver [AGENTS.md](AGENTS.md)).
- Prisma + Postgres en Supabase, con login y Storage de Supabase.
- Hosting en Vercel. Cada PR genera una vista previa, y lo que se mergea a `main` se publica solo en producción.

## Preparar una computadora (Mac o Windows)

El código vive en GitHub. Cada computadora tiene su propio clon, **fuera de OneDrive**: OneDrive y git sincronizan cada uno por su lado y pueden pisarse.

1. Instalar git, Node.js (versión 20 o más nueva) y la herramienta de GitHub (`gh`). En la Mac: las herramientas de desarrollo de Xcode, Homebrew y `brew install node gh`.
2. `gh auth login` (una sola vez).
3. Clonar en una carpeta local, por ejemplo `~/Proyectos` en la Mac o `C:\Proyectos` en Windows:
   ```bash
   git clone https://github.com/JuanIEsquercia/sis-inmobiliario.git sistema-inmobiliario
   cd sistema-inmobiliario
   ```
4. Copiar `.env` (y `.env.localdb` si se usa el entorno local) desde el lugar privado donde se guardan. No están en el repo porque tienen las credenciales. `.env.example` lista las variables.
5. `npm ci`: instala las dependencias para el sistema de esa computadora. Nunca copiar `node_modules` de una computadora a otra.

**`.env` apunta a producción.** `npm run dev`, `npx prisma ...` y los scripts sin el prefijo `local:` leen y escriben la base real. Por eso **nunca** se corre `npx prisma migrate dev` ni `prisma db push` con `.env`. Los scripts que escriben datos piden `--confirmar=<host de la base>` antes de tocarla (ver `scripts/destino.ts`). Para probar sin tocar producción está el entorno local en Docker: [docs/entorno-local.md](docs/entorno-local.md).

## Cómo se trabaja

- Al empezar en una computadora: `git pull`. Al terminar: commit y push. El trabajo que no se subió queda solo en esa computadora.
- Cada cambio va en una rama y se integra con un pull request. Antes de mergear tiene que pasar el build de Vercel.
- Verificación antes de subir:
  ```bash
  npx next typegen && npx tsc --noEmit   # tipos
  npx eslint                            # lint
  npm test                              # pruebas de funciones puras (no tocan la base)
  ```
- Cambios de base de datos: migración de Prisma en `prisma/migrations/`. Se aplican con respaldo previo (`npm run respaldo:base`) y con `npx prisma migrate deploy`, siempre **antes** de publicar el código que los necesita. Las sesiones de Claude en la nube no tocan la base: anotan lo que haga falta en [docs/pendientes-bd.md](docs/pendientes-bd.md) (ver [CLAUDE.md](CLAUDE.md)).

## Comandos útiles

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Sitio y backoffice en http://localhost:3000, **con la base de producción** |
| `npm test` | Pruebas de las reglas puras (turnos, códigos, índices, descripciones, etc.) |
| `npm run sync` | Sincroniza con el feed de Adinco contra producción, sin pedir confirmación y aunque el sync esté apagado. No copia fotos: preferir el botón del backoffice |
| `npm run copiar-fotos -- --todas --confirmar=<host>` | Copia a nuestro Storage las fotos que todavía apunten a Adinco. Se puede repetir sin duplicar |
| `npm run descripciones-marcadores` | Propone pasar los precios escritos en las descripciones a `{precio}`. Sin `--aplicar` no escribe nada |
| `npm run respaldo:base` | Copia de la base de producción en `respaldos/base/` |
| `npm run respaldo:semanal` | Respaldo completo (base + Storage). Ver [docs/respaldos.md](docs/respaldos.md) |
| `npm run local:*` | Entorno local en Docker. Ver [docs/entorno-local.md](docs/entorno-local.md) |

## Documentación

- [docs/plan-migracion-adinco.md](docs/plan-migracion-adinco.md): migración desde Adinco, corte y lo que falta para darlo de baja.
- [docs/descripciones.md](docs/descripciones.md): marcadores `{precio}`, `{expensas}` y `{direccion}` en la descripción de las fichas.
- [docs/respaldos.md](docs/respaldos.md): respaldo semanal de producción y cómo restaurar.
- [docs/entorno-local.md](docs/entorno-local.md): copia completa del sistema en Docker para probar sin tocar producción.
- [docs/pendientes-bd.md](docs/pendientes-bd.md): cambios de base de datos pendientes y aplicados.
- [docs/plan-metricas.md](docs/plan-metricas.md): métricas propias del sitio.
- [docs/plan-mcp.md](docs/plan-mcp.md): propuesta para consultar y cargar liquidaciones desde un chat (sin decidir).
- [docs/ventana-produccion.md](docs/ventana-produccion.md): registro de la ventana de migración del 26/11/2026.
