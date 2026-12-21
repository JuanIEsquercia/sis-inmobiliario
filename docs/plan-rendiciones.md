# Plan: rendición de cuentas a propietarios

_Planificado el 2026-12-21. Estado: sin empezar._

## Para qué

Cada mes la inmobiliaria tiene que rendirle a cada propietario lo que pasó con los alquileres que le administra: qué se cobró, a quién entró la plata, cuánto es la comisión de administración, qué se descontó y cuál es el saldo (giro al propietario o comisión que nos debe).

Hoy el sistema tiene la liquidación de cada contrato por mes, pero no hay una vista por propietario. Además, un mismo propietario real (una persona o un grupo de empresas) suele tener contratos firmados por titulares distintos.

## Datos de partida (producción, 2026-12-21)

- 66 contratos administrados activos, todos en ARS, con 28 titulares distintos. Hay titulares con hasta 22 contratos.
- El inquilino casi siempre le paga directo al propietario: 33 de los últimos 34 cobros. La rendición típica termina en "nos debe la comisión", no en "le giramos el neto".
- Las comisiones son de 0 %, 5 %, 6 % y 7,5 %, siempre sobre el alquiler y nunca sobre expensas o servicios (`paymentBreakdown` en `src/lib/alquileres.ts`).
- Ningún contrato tiene `tenantPaysCommission`.

## Decisiones

- **Período:** la rendición de un mes toma las liquidaciones de ese período, se hayan cobrado cuando se hayan cobrado. Lo no cobrado aparece como impago o parcial, con su saldo.
- **Propietario real:** puede ser una persona, una familia o un grupo de empresas. Se le hace una sola rendición consolidada, con los departamentos agrupados por titular y un total general.
- **Quién la gestiona:** el encargado del grupo de contratos (`ContractGroup`). Cada ficha "Rendir a" pertenece a un grupo y sus contratos toman ese grupo, así un propietario nunca queda repartido entre dos administradores.
- **Vendedor y captador:** en un contrato administrado que no es de su grupo, ven solo los datos de la colocación, en lectura (partes, fechas, monto inicial), y su comisión en Caja. No ven liquidaciones, cobros ni rendiciones, y no editan.
- **IVA:** no. La comisión es solo el % sobre el alquiler.
- **Descuentos:** salen de la propia liquidación. El sistema ya permite cargar ítems de descuento ("Descuento", "Arreglo") cuando el propietario los aceptó. La rendición los muestra por unidad; no hace falta un registro aparte de "cargos al propietario".
- **El inquilino no ve la comisión:** la copia del inquilino de la liquidación no muestra el % ni el monto de la comisión de administración. Eso es asunto entre el propietario y la inmobiliaria.

## Permisos de Administraciones (hoy y cambio)

Hoy (`contractGroupWhere` / `assertContractInScope` en `src/lib/auth.ts`) un agente ve **y opera** un contrato administrado si está en uno de sus grupos o si lo cargó, o si es el vendedor o el captador. Eso se agregó porque el alta no asigna grupo y quien cargaba el contrato lo perdía de vista.

El cambio separa dos niveles:

- **Administración** (liquidaciones, cobros, giros, indexaciones, rendiciones, edición): solo los encargados del grupo y quien tenga `administraciones.ver_todos`.
- **Colocación** (ficha del contrato en lectura, sin la pestaña de administración): además, quien lo cargó, el vendedor y el captador.

Para que ningún contrato quede sin encargado, el alta de un contrato administrado exige elegir el grupo o la ficha "Rendir a", que ya trae el grupo.

Datos al 2026-12-21: 16 de los 66 administrados activos no tienen grupo, 2 titulares tienen contratos repartidos en grupos distintos (o mezclados con sin grupo) y en 7 contratos el vendedor, el captador o el creador no es encargado del grupo. Antes de activar la restricción hay que asignar grupo a esos 16 y revisar los 2 titulares.

## Pasos

### 1. Sacar la comisión del PDF del inquilino (sin cambios de base)

En `administraciones/[id]/liquidaciones/[paymentId]/imprimir`, la copia del inquilino muestra solo los conceptos, el total a pagar y dónde pagar. La copia del propietario mantiene la comisión y el neto. Si algún día un contrato usa `tenantPaysCommission`, el inquilino necesita saber cuánto transferir a cada cuenta: en ese caso se muestra el monto como "Honorarios de administración", sin el %.

### 2. "Rendir a": el propietario real (cambio de base)

Tabla nueva, por ejemplo `OwnerAccount` ("Rendir a"), con nombre, tipo (persona, familia, empresas), CUIT/DNI opcional, mail, alias/CBU para giros, notas y `groupId` (el grupo que la gestiona). En `Contract` se agrega `ownerAccountId` (nullable). Cada contrato se asigna a una ficha "Rendir a", sin importar quién figure como titular, y al asignarlo pasa al grupo de esa ficha. Cambiar el grupo de la ficha mueve todos sus contratos.

- Al crear la ficha, el sistema sugiere los contratos de los titulares elegidos.
- No se reutiliza `ContractGroup`: ese modelo define qué empleado gestiona cada cartera, que es otra cosa.
- Contratos sin asignar: se listan para asignarlos; no entran en ninguna rendición.

### 2b. Permisos: administración solo para el encargado (sin cambios de base)

Lo descrito en "Permisos de Administraciones": dos niveles de acceso, grupo obligatorio en el alta y la lista de contratos a ordenar antes de activarlo.

### 3. Rendición mensual (cambio de base)

Se elige "Rendir a" y el mes. El sistema arma una fila por contrato y período:

| Unidad / inquilino | Conceptos (alquiler, expensas, descuentos...) | Cobrado | A quién entró | Comisión | Saldo |
|---|---|---|---|---|---|

- **Totales:** cobrado, comisión retenida y resultado ("a girar al propietario $X" / "comisión a cobrar $X"), según `receivedBy` de cada cobro (ver `OwnerSettlement`).
- **Impagos y parciales:** van en una sección aparte, con su saldo.
- **Emisión:** se guarda como registro con número, fecha y montos congelados (modelo nuevo, por ejemplo `OwnerStatement` con sus líneas), igual que una liquidación ENVIADA no cambia. Si algo se corrige después, se anula y se emite otra.
- **PDF:** solo para el propietario, consolidado y agrupado por titular.
- **Cierre:** se marca como saldada cuando se gira el neto o se cobra la comisión, reutilizando `ownerPaidAt` y la confirmación de comisión que ya existen en cada liquidación.

### 4. Después

- Enviar la rendición por mail desde el sistema.
- Historial de rendiciones por propietario y estado de cuenta acumulado (lo que debe de meses anteriores).

## Base de datos

Los pasos 2 y 3 necesitan tablas y columnas nuevas. Se aplican desde la sesión local con migración de Prisma y aprobación explícita, como el resto de los cambios de base (ver `docs/pendientes-bd.md`).
