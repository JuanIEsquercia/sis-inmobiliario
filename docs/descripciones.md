# Descripciones de las fichas: marcadores

_Desde el 2026-12-16 (PR #26)._

## El problema

El precio de una ficha se cargaba dos veces: en su campo y escrito a mano en la descripción ("Valor: $450.000 + Servicios"). Cuando cambiaba, por ejemplo una alquilada que volvía a estar disponible con otro valor, se actualizaba el campo y en la descripción quedaba el precio viejo. Al revisar las descripciones reales, 223 de 302 tenían el precio escrito y unas 20 no coincidían con la ficha.

## Cómo funciona

En la descripción se escribe un marcador y el sistema lo completa al mostrarla, con el dato actual de la ficha:

| Marcador | Se muestra como |
|---|---|
| `{precio}` | `$450.000` en pesos, `USD 47.000` en dólares. Con "No publicar precio", `Consultar` |
| `{expensas}` | `$45.000`, o `$45.000 aprox.` si están marcadas como aproximadas. Sin expensas, `Consultar` |
| `{direccion}` | La dirección como se publica en el sitio (con dirección aproximada, `España al 1000`) |

También funciona `[precio]`, con mayúsculas o con espacios: `{ Precio }`. Un marcador que no existe queda escrito tal cual.

En la base se guarda el texto con el marcador. Se completa en la ficha pública, en la descripción para buscadores y redes, en los datos estructurados (JSON-LD) y en el resumen del backoffice. La lógica está en `src/lib/descripcion.ts`, con pruebas en `scripts/tests/reglas.test.ts`.

## En el backoffice

- **Editor de la descripción** (Publicación, fichas propias): botones para insertar cada marcador donde está el cursor y una vista previa con los datos cargados en el formulario. Si hay montos escritos a mano, aparece un aviso con un botón que los reemplaza por `{precio}` o `{expensas}`.
- **Volver a publicar:** cuando una ficha pasa de Vendida, Alquilada o Suspendida a Disponible o Reservada, "Datos internos" muestra el precio actual y no deja guardar sin marcar "Revisé el precio". En las fichas propias se puede cargar el precio nuevo ahí mismo. Si la descripción tiene montos escritos a mano, también lo avisa. El servidor exige lo mismo (`actualizarDatosInternos`).

## Las descripciones existentes

`npm run descripciones-marcadores` arma una propuesta en `respaldos/descripciones/propuesta-<fecha>.md` **sin escribir nada**. Con `--aplicar --confirmar=<host>`, guarda primero las descripciones originales en `respaldos/descripciones/antes-<fecha>.json` y después aplica.

Solo reemplaza los montos que **coinciden** con el precio o las expensas de la ficha. Un precio escrito distinto puede ser viejo, pero también el de contado contra el financiado, o "con cochera": esos quedan en la sección "Para decidir". Si el bueno es el de la ficha, se pasan con `--usar-precio-de-la-ficha=<códigos>`. Si el bueno es el escrito, primero hay que corregir el precio de la ficha.

No toca montos que no son el precio: señas, valor del m², permutas, cuotas, requisitos de ingresos.

**Aplicado el 2026-12-16:** 194 descripciones. Respaldo: `respaldos/descripciones/antes-2026-12-16-21-03.json`, en la Mac.

**Pendiente:** las fichas disponibles con un precio escrito distinto al de la ficha (10, 20, 110, 127, 139, 217, 220, 224, 232, 246, 295, 352 y 393) las revisa el equipo y las corrige desde el backoffice.

**Detalle conocido:** en la sección "Para decidir", la propuesta también lista fichas cuyo precio ya pasó a `{precio}` y que tienen otro monto en la misma línea, como el de contado o las expensas (por ejemplo 317 y 372). No hace falta tocarlas.

## "Armar descripción" (plantilla)

_Desde el 2026-12-17._

Botón opcional del editor de la descripción: arma un borrador con los datos cargados en el formulario y la plantilla de la inmobiliaria. No es obligatorio: la descripción se puede seguir escribiendo a mano. Si ya había texto, pide confirmación antes de reemplazarlo. La lógica está en `src/lib/plantilla-descripcion.ts`, con pruebas en `scripts/tests/reglas.test.ts`.

La estructura es siempre la misma según la operación:

| Alquiler | Venta |
|---|---|
| ALQUILA + tipo + dormitorios en letras | VENDE + tipo + dormitorios en letras |
| Ubicación (`{direccion}`, piso, barrio) | Ubicación |
| Superficie cubierta / descubierta | Medidas del terreno y superficie construida |
| Características (dormitorios, baños, cocheras, instalaciones, calefacción, amenities) | Características |
| Valor `{precio}` + servicios, expensas `{expensas}` | Estado (a estrenar, estado, antigüedad) |
| Mascotas, apto profesional, depósito, contrato | Valor `{precio}`, apto crédito |
| Requisitos de inquilino y garante | Permuta y financiación |

Terrenos, campos, cocheras, galpones y quintas no llevan dormitorios ni baños: muestran superficie total, medidas y servicios de la zona.

Lo que la ficha no tiene como dato sale como `[completar: ...]`: destacados que solo conoce el agente, plazo e índice del contrato, permuta, financiación, requisitos, frente × fondo. El editor lista esas líneas y el servidor no deja guardar mientras quede alguna, así nunca llega "[completar" al sitio.

El borrador es tan completo como los datos de la ficha: con subtipo, piso, instalaciones y superficies cargados sale casi listo; con la ficha vacía sale el esqueleto.

Dos reglas de la plantilla:

- **Solo afirma lo cargado.** Un dato vacío no se convierte en "no tiene": sin ascensores cargados no escribe "Acceso por escalera" (sí con 0), y mascotas o expensas sin cargar salen como `[completar]` en vez de "No se aceptan mascotas" / "No tiene expensas". "Acepta mascotas" es un desplegable Sí / No / Sin dato (como Apto crédito) desde el 2026-12-18; antes era una casilla, que sin marcar guardaba "no" aunque nadie lo hubiera cargado.
- **Un concepto, una línea.** Lo que la ficha guarda en dos lugares se junta: ascensores y el amenity "Ascensor"; el desplegable de calefacción y las instalaciones (aire, tiro balanceado, radiadores, losa/piso radiante, hogar); agua caliente y Termotanque / Calefón; Lavadero en instalaciones y amenities.

## Control de coherencia

_Desde el 2026-12-17._

Debajo del editor, avisos que se recalculan al cambiar cualquier dato del formulario (`src/lib/coherencia-descripcion.ts`). No impiden guardar:

- **No coincide con la ficha** (rojo): el título dice VENDE y la ficha es de alquiler; dice 3 dormitorios y la ficha tiene 2; "piso 3 por escalera" con ascensor cargado; "no se aceptan mascotas" con la casilla marcada; "no tiene expensas" con monto; apto crédito al revés; "sin cochera" con cocheras; piso distinto.
- **Está en la descripción pero no en la ficha** (gris): menciona aire, pileta, cochera, ascensor, mascotas, apto crédito o profesional, piso, dormitorios o baños y la ficha no lo tiene cargado. Sin el dato la propiedad no aparece en los filtros.

Es conservador a propósito: dormitorios y baños se comparan con el número del título o con un único renglón que los mencione; listas por ambiente ("Un dormitorio… / 3 dormitorios…") o renglones que suman ("un baño y uno social") no se cuentan. Probado sobre las 302 descripciones de producción el 2026-12-17: 90 fichas con algún aviso: 3 diferencias reales (#90, #139, #182) y el resto datos para cargar (sobre todo aire, cochera, pileta y piso).

**Más adelante (sin hacer):** pasar a campos de la ficha los datos que hoy salen como `[completar]` (permuta, financiación, contrato, destacados) y un texto estándar de requisitos editable desde Sitio. Para eso hacen falta columnas nuevas en la base. Opcionalmente, una IA que redacte o sugiera destacados a partir de las fotos.
