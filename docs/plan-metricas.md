# Plan del tablero de métricas del sitio

_Plan armado el 2026-11-30 en una sesión de Claude Code en la nube. Versión web: https://claude.ai/artifact/VcpqJRyKtGgHhFHtGRiKb4_

## Estado

**En producción.** La migración `20261130120000_site_events` está aplicada y el tablero (Backoffice → Métricas) funciona: al 2026-12-21 la tabla `SiteEvent` tiene unos 4.500 eventos.

### Al 2026-11-30

**Código hecho y probado en el entorno local** (rama `metricas-sitio`). La migración `prisma/migrations/20261130120000_site_events` estaba aplicada en la base local y pendiente en producción.

Cambios respecto del plan original:

- **Evento `VISITA` nuevo:** uno por pestaña, al entrar al sitio. Lleva el origen del tráfico y el dispositivo, y es lo que cuentan las tarjetas de visitas y de origen. Sin él, quien entraba a la portada y se iba no quedaba registrado.
- **El origen se calcula una sola vez**, al entrar, y viaja con cada evento de esa visita. Después de navegar adentro del sitio, la procedencia ya sería el propio sitio.
- **Fichas y búsquedas se cuentan una vez por visita:** volver atrás o pasar de página no suma de nuevo.
- **WhatsApp:** `CrmChatButton` es el chat de Kommo, no un botón de WhatsApp, y no se puede medir porque es un script externo. Se miden los enlaces de WhatsApp de la ficha, del pie de página y de `/equipo`, marcados con `data-evento="whatsapp"`.
- **Acceso:** permiso nuevo `metricas.ver`, en vez de `requireAdmin`. El administrador lo tiene automáticamente, porque los permisos de ADMIN se calculan en memoria, y se le puede dar a otro usuario desde Usuarios. No hace falta tocar datos en la base.
- **No se registra:** bots y previsualizadores de links, pedidos desde otros sitios, navegadores con "no rastrear", ni a quien tenga abierta una sesión del backoffice en ese navegador.
- **Dispositivo y sistema:** el dispositivo distingue celular, tablet y computadora, y una columna nueva, `os`, guarda Android, iOS, Windows, Mac o Linux. El tablero muestra visitas, clics a WhatsApp, formularios y la tasa de consulta para cada uno. Como sale del user-agent, el iPad con Safari cuenta como computadora (se presenta como una Mac).
- **Pedidos del formulario:** la tarjeta lee la tabla `Pedido` (los que tienen `creadoPorId` vacío). El evento `CONTACTO` solo se usa para la tasa de visitas que consultan.

Archivos: `src/lib/eventos.ts` (reglas puras), `src/lib/eventos-cliente.ts` (envío), `src/components/MetricasSitio.tsx`, `src/app/api/eventos/route.ts`, `src/lib/metricas.ts` y `src/lib/metricas-periodo.ts` (consultas), `src/app/backoffice/(app)/metricas/page.tsx`. Las pruebas están en `scripts/tests/reglas.test.ts`.

**Orden para producción:**

1. Respaldo: `npm run respaldo:base`.
2. `npx prisma migrate status`: tiene que figurar `20261130120000_site_events` como pendiente.
3. `npx prisma migrate deploy`.
4. Recién después, mergear y desplegar el código. Si el código llega antes que la tabla, el sitio público no se rompe (los eventos se descartan en silencio), pero `/backoffice/metricas` da error hasta que exista la tabla.

El sitio va a registrar en nuestra propia base, sin cookies ni datos personales, qué se busca, qué propiedades se miran y consultan, y de dónde llega cada visita. El dueño lo ve en un tablero nuevo del backoffice. Primero hay que crear una tabla en la base desde Antigravity; después se suma el código.

## Por qué

Hoy el sitio no mide nada: no tiene Web Analytics y no guarda qué se busca ni qué se mira. Lo único registrado son los pedidos del formulario de contacto (`crearPedidoPublico` → `Pedido`). Sin datos no se sabe qué demanda hay, qué propiedades atraen, ni si el trabajo de SEO y de buscadores con IA está rindiendo.

## Enfoque: medición propia, sin cookies

- **Los datos quedan en nuestra base**, y se cruzan con el inventario: "buscan casas en Barrio X y tenemos 2".
- **Sin cookies ni datos personales:** no hace falta cartel de consentimiento. No se guarda la IP. El identificador de visita es un número al azar que vive solo en la pestaña del navegador.
- **Costo casi nulo:** con el tráfico actual son miles de filas por mes.
- Bots y precargas se descartan. Si el navegador declara "no rastrear", no se registra nada.

## Qué se registra

| Evento | Cuándo | Datos propios |
| --- | --- | --- |
| Búsqueda | Al cargar `/propiedades` con filtros (también desde el buscador de la home) | Operación, tipo, ciudad, precio mínimo y máximo, dormitorios, apto crédito, calle o código buscado, cantidad de resultados |
| Vista de ficha | Al abrir `/propiedades/{código}` | Propiedad |
| Clic en WhatsApp | Botón de consulta de la ficha y botón flotante | Propiedad, si corresponde |
| Compartir | Botón compartir de la ficha | Propiedad |
| Contacto | Formulario de contacto enviado | — |

Todos los eventos llevan además: página, origen del tráfico (Google, Bing, ChatGPT, Perplexity, Gemini, Copilot, Claude, Instagram, Facebook, directo u otro, sacado del sitio de procedencia y del `utm_source`), dispositivo (celular o computadora), identificador anónimo de visita y fecha y hora.

## Cambios en la base de datos (desde Antigravity en main)

Es una tabla nueva y no toca ninguna existente. Se aplica antes de mergear el código del tablero.

**1. Agregar al final de `prisma/schema.prisma`:**

```prisma
// Eventos anónimos del sitio público para el tablero de métricas.
// Sin cookies, sin IP, sin datos personales.
enum SiteEventType {
  BUSQUEDA
  VISTA_FICHA
  CLIC_WHATSAPP
  COMPARTIR
  CONTACTO
}

model SiteEvent {
  id           BigInt        @id @default(autoincrement())
  type         SiteEventType
  listingId    Int?
  listing      Listing?      @relation(fields: [listingId], references: [id], onDelete: SetNull)
  filters      Json?         // filtros de la búsqueda (solo BUSQUEDA)
  resultsCount Int?          // resultados que vio (solo BUSQUEDA)
  path         String        @db.VarChar(300)
  origin       String        @db.VarChar(30)  // google, chatgpt, instagram, directo...
  referrerHost String?       @db.VarChar(200)
  device       String        @db.VarChar(10)  // mobile | desktop
  visitId      String        @db.VarChar(40)  // al azar, vive en la pestaña
  createdAt    DateTime      @default(now())

  @@index([type, createdAt])
  @@index([listingId, createdAt])
  @@index([visitId])
}
```

**2. En el modelo `Listing`, agregar la relación inversa:**

```prisma
  siteEvents SiteEvent[]
```

**3. Pasos:**

1. Generar la migración contra la base local: `npx prisma migrate dev --name site_events`.
2. Revisar el SQL generado: tiene que ser solo `CREATE TYPE`, `CREATE TABLE`, los tres índices y la clave foránea a `Listing`.
3. Activar seguridad a nivel de fila en la tabla nueva, igual que en las demás tablas del proyecto (si las otras la tienen): la tabla se usa solo desde el servidor con Prisma, y así no queda expuesta por la API pública de Supabase.
4. Hacer el respaldo de la base, como en las ventanas anteriores.
5. Aplicar en producción: `npx prisma migrate deploy`.
6. Comprobar en Supabase que la tabla `SiteEvent` existe y está vacía.

**Riesgo:** bajo. Es una tabla nueva, sin datos y sin cambios en las existentes. Si algo falla, se borra la tabla y el tipo sin afectar nada más.

**Retención:** se guardan todos los eventos. Si algún día pesan, se suma un resumen mensual; con el volumen actual no hace falta.

## Cambios en el código

1. **Recepción de eventos:** `src/app/api/eventos/route.ts`. Valida tipo y tamaño, descarta bots, deduce origen y dispositivo, y guarda. Si falla, nunca rompe la página.
2. **Envío desde el sitio:** `src/lib/eventos-cliente.ts`, con `navigator.sendBeacon`. Se usa en el listado de propiedades (`src/app/(site)/propiedades/page.tsx`), la ficha (`src/app/(site)/propiedades/[id]/page.tsx`: vista, WhatsApp, compartir con `ShareButton`), el botón flotante de WhatsApp (`src/components/CrmChatButton.tsx`) y el formulario de contacto (`src/components/ContactForm.tsx`).
3. **Tablero:** `/backoffice/metricas`, solo para el dueño (`requireAdmin` de `src/lib/auth.ts`), con entrada en `src/lib/nav-links.ts` y consultas en `src/lib/metricas.ts`. Período: 7, 30 o 90 días, o un mes puntual. Reutiliza `KpiStatCard`.

## Qué muestra el tablero

- **Tarjetas:** visitas al sitio, búsquedas, fichas vistas, clics a WhatsApp, pedidos del formulario y tasa de vista a consulta.
- **Propiedades más vistas:** las 10 primeras, con vistas, consultas y su relación. Además, las disponibles con cero vistas en el período.
- **Qué se busca:** combinaciones más buscadas (tipo, operación y ciudad), rangos de precio y dormitorios más pedidos, y calles o zonas escritas a mano.
- **Búsquedas sin resultados:** demanda que hoy no tenemos, señal para salir a captar.
- **Demanda contra oferta:** búsquedas por tipo y zona al lado del stock disponible del mismo tipo y zona.
- **Origen del tráfico:** Google, cada IA por separado, redes y directo.
- **Evolución diaria:** gráfico de visitas, búsquedas y consultas.

## Orden de trabajo

1. Antigravity: crear la tabla `SiteEvent` en producción (sección de base de datos).
2. Programar el registro de eventos y el tablero en una rama, con pruebas, y pasarlo a main con aprobación.
3. Deploy. El tablero se llena desde ese día; no hay datos hacia atrás.

## Fuera del código (lo hace el dueño)

- Google Search Console y Bing Webmaster Tools: verificar el dominio y enviar el sitemap. De ahí salen las posiciones en Google y qué búsquedas traen visitas. Más adelante se pueden traer al tablero con la API de Search Console, con credenciales cargadas desde la sesión principal.
- Agregar a la política de privacidad que el sitio mide visitas de forma anónima.

## Verificación

- Pruebas de la función que clasifica el origen (ChatGPT, Google, Instagram, directo) y del filtro de bots, en `scripts/tests`.
- Tipos, lint y compilación sin errores.
- En la preview: buscar, abrir una ficha y tocar WhatsApp, y ver los tres eventos en el tablero. Un agente que no es administrador no puede entrar al tablero.
- A la semana en producción: revisar que los números sean razonables.
