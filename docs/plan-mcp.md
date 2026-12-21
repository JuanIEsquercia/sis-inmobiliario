# Plan: consultar y cargar liquidaciones desde el chat (servidor MCP)

_Estado al 2026-12-21: propuesta, sin implementar._

## Objetivo

Que cada empleado pueda trabajar desde su chat de IA, por ejemplo: "¿qué liquidaciones de diciembre faltan enviar?", "¿cuánto paga el inquilino del 182?", "cargale a la liquidación de diciembre del 318 expensas $85.000 y agua $12.400".

- **Consultar**: contratos, liquidaciones, actualizaciones pendientes y estado de cobro.
- **Escribir**: solo **liquidaciones**, es decir cargar los montos del mes y marcarlas como enviadas.
- Cobros, pagos a propietarios, actualizaciones de alquiler y contratos se siguen haciendo en el backoffice.

Para conectar un chat con el sistema existe un estándar, MCP (Model Context Protocol). El sistema publica un "servidor MCP" con herramientas ("buscar contrato", "cargar montos de una liquidación"…), y el chat las usa cuando hace falta.

## Lo que hay que saber antes de decidir: qué permite ChatGPT

Según la ayuda oficial de OpenAI (consultada el 01/12/2026):

| Plan de ChatGPT | ¿Puede conectar nuestro servidor? | ¿Puede cargar datos (escritura)? |
|---|---|---|
| Gratis, Go, Plus | No | No |
| Pro | Sí | **No**, solo consultas |
| **Business**, Enterprise, Edu | Sí | **Sí**, con confirmación de cada acción |

Además:
- Solo funciona en **ChatGPT web**: la app del celular no permite conectar servidores propios.
- En Business, el servidor lo agrega un **administrador del espacio de trabajo**, una sola vez para todos.
- Cada acción de escritura pide confirmación en el chat antes de ejecutarse.
- El modelo de GPT que se use no importa: lo que habilita esto es el plan.

**Conclusión**: del lado nuestro el servidor no cuesta nada, porque es una ruta más de la app que ya está en Vercel. Del lado de OpenAI, cargar liquidaciones desde ChatGPT exige el plan Business para cada empleado que lo use. Con Pro se podría consultar, pero no cargar.

### Alternativas si no se quiere pagar Business

1. **Claude** (claude.ai) también acepta servidores MCP propios ("conectores personalizados"). Hay que verificar qué permite en cada plan antes de elegirlo.
2. **Un chat propio dentro del backoffice**: una pantalla "Asistente" que usa la API de OpenAI pagando por uso (centavos por consulta) en lugar de una suscripción por usuario. Funciona en el celular, usa el mismo login del backoffice y es la opción más barata con muchos usuarios, pero es más trabajo.
3. **Clientes de chat de código abierto** (LibreChat, Open WebUI) con una clave de la API: aceptan MCP, pero hay que instalarlos y mantenerlos en algún servidor.

El servidor MCP sirve igual para ChatGPT, Claude y los clientes abiertos. Lo que se construya no queda atado a un proveedor.

## Herramientas propuestas

**Consulta** (marcadas como solo lectura, el chat no pide confirmación):

| Herramienta | Qué responde |
|---|---|
| `buscar_contratos` | Por N° de contrato, código, dirección, inquilino o propietario (la misma búsqueda del backoffice). |
| `ver_contrato` | Partes, alquiler vigente, índice, próximo ajuste, vencimiento, alias/CBU. |
| `liquidaciones_del_mes` | Liquidaciones de un mes, con estado (pendiente, enviada, parcial, pagada), total, comisión y neto. Filtrable por estado o búsqueda. |
| `ver_liquidacion` | Detalle por concepto, lo cobrado y el saldo. |
| `liquidaciones_impagas` | Lo vencido y sin cobrar, por contrato. |
| `actualizaciones_pendientes` | Ajustes vencidos o próximos con el aumento ya calculado (ICL/IPC). Solo informa: aplicar se hace desde el backoffice. |

**Escritura** (piden confirmación en el chat):

| Herramienta | Qué hace | Límites |
|---|---|---|
| `cargar_montos_liquidacion` | Carga o corrige los montos de los conceptos del mes (expensas, agua, luz…) y agrega conceptos que falten. | Solo liquidaciones **pendientes**. Una enviada hay que reabrirla en el backoffice. |
| `marcar_liquidacion_enviada` | La pasa a Enviada, igual que el botón del backoffice. Devuelve el enlace para imprimirla. | Solo desde Pendiente. |

## Seguridad y permisos

- **Cada empleado entra con su propio usuario del backoffice**, mediante OAuth (es la opción que acepta ChatGPT), nunca con una clave compartida.
- **Mismos permisos que en el backoffice**: para consultar hace falta `administraciones.ver`, para cargar `administraciones.pagos`, y cada uno ve solo **su cartera**. Se reutilizan `requirePermission` y los filtros de cartera que ya existen.
- **Registro de auditoría**: cada acción de escritura queda guardada con quién la hizo, cuándo y desde el chat.
- **Las respuestas solo llevan lo necesario**: no se exponen datos que el empleado no vería en su pantalla.

## Cómo se construye

1. **Separar la lógica de las pantallas.** Hoy cargar montos y marcar enviada viven en server actions, que reciben un formulario y dependen de la sesión del navegador. Se pasan a funciones en `src/lib/` que reciben el usuario y los datos, para que el backoffice y el servidor MCP usen **exactamente la misma lógica** y las mismas reglas (por ejemplo, que no se pueda editar una liquidación enviada).
2. **Ruta `/api/mcp`** en la misma app de Next.js en Vercel, con la librería oficial de MCP y el transporte "streamable HTTP" que pide ChatGPT. Pública por HTTPS: `https://www.inmogp.com/api/mcp`.
3. **Login OAuth** contra los usuarios del backoffice (Supabase Auth). Hay que confirmar si Supabase puede hacer de servidor OAuth directamente o si conviene implementarlo en la app.
4. **Primero en local y con un usuario de prueba**, después en producción.

### Fases

1. **Consultas** (no escribe nada). Ya sirve con ChatGPT Pro o Business, o con Claude. Valida el login, los permisos y que las respuestas sean útiles.
2. **Escritura de liquidaciones**: cargar montos y marcar enviada, con auditoría.
3. Según el uso: propiedades, pedidos, visitas.

## Cambios en la base de datos

- Fase 1: ninguno, salvo los que requiera el login OAuth.
- Fase 2: una tabla de auditoría (quién, qué herramienta, qué liquidación, valores antes y después, fecha), creada con una migración aditiva igual que las anteriores.

## Decisiones pendientes

1. **Qué chat van a usar**: ChatGPT Business (pago por usuario, solo web), ChatGPT Pro (solo consultas), Claude, o un chat propio en el backoffice.
2. **"Generar una liquidación"**: confirmar que es cargar los montos del mes y marcarla enviada. Las liquidaciones ya se crean solas al dar de alta el contrato, una por mes.
3. **Quiénes**: todos los usuarios del backoffice o solo algunos (se puede controlar con un permiso nuevo, por ejemplo `chat.usar`).

## Fuentes

- [Connecting custom MCP servers in ChatGPT — OpenAI Help](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)
- [Add custom MCP server — OpenAI Developers](https://developers.openai.com/api/docs/guides/custom-mcp-server.md)
