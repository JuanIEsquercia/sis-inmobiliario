# Rendición de cuentas a propietarios

_Planificado el 2026-12-21. Estado: publicado el 2026-12-21, sin cambios de base._

## Para qué

Cada mes la inmobiliaria tiene que rendirle a cada propietario lo que pasó con los alquileres que le administra: qué se cobró, a quién entró la plata, cuánto es la comisión de administración, qué se descontó y cuál es el saldo (giro al propietario o comisión que nos debe).

Un mismo propietario real (una persona, una familia o un grupo de empresas) suele tener contratos firmados por titulares distintos.

## Datos de partida (producción, 2026-12-21)

- 66 contratos administrados activos, todos en ARS, con 28 titulares distintos. Hay titulares con hasta 22 contratos.
- El inquilino casi siempre le paga directo al propietario: 33 de los últimos 34 cobros. La rendición típica termina en "nos debe la comisión", no en "le giramos el neto".
- Las comisiones son de 0 %, 5 %, 6 % y 7,5 %, siempre sobre el alquiler y nunca sobre expensas o servicios (`paymentBreakdown` en `src/lib/alquileres.ts`).
- Ningún contrato tiene `tenantPaysCommission`.

## Decisiones

- **Período:** la rendición de un mes toma las liquidaciones de ese período, se hayan cobrado cuando se hayan cobrado. Lo no cobrado aparece como impago o parcial, con su saldo.
- **A quién se rinde:** no hay una ficha fija de "propietario real" (decisión del 2026-12-21: no crear grupos de propietarios). Cada vez, quien administra elige los titulares (por ejemplo, buscando "Sottile" y marcando todos) y, si quiere, un nombre para la rendición ("Familia Sottile"). Sale una sola rendición consolidada, agrupada por titular, con un total general.
- **Quién la gestiona:** el encargado del grupo de contratos (`ContractGroup`). Solo ve y rinde los contratos de sus grupos.
- **Vendedor y captador:** en un contrato administrado que no es de su grupo, ven solo los datos de la colocación, en lectura (partes, fechas, monto inicial), y su comisión en Caja. Pueden cargar la comisión de colocación. No ven liquidaciones, cobros ni rendiciones, y no editan.
- **IVA:** no. La comisión es solo el % sobre el alquiler.
- **Descuentos:** salen de la propia liquidación (ítems en negativo, "Descuento", "Arreglo", cuando el propietario los aceptó). La rendición los muestra por unidad.
- **El inquilino no ve la comisión:** la copia del inquilino de la liquidación no muestra el % ni el monto de la comisión de administración.

## Qué está hecho

### PDF de la liquidación del inquilino sin comisión

En `administraciones/[id]/liquidaciones/[paymentId]/imprimir`, la copia del inquilino muestra solo los conceptos, el total a pagar y dónde pagar. La del propietario mantiene la comisión y el neto. Si un contrato usa `tenantPaysCommission`, el inquilino ve el monto a transferir como "honorarios de administración", sin el %.

### Permisos de Administraciones en dos niveles

Antes (`contractGroupWhere` / `assertContractInScope` en `src/lib/auth.ts`) un agente veía **y operaba** un contrato administrado si estaba en uno de sus grupos o si lo había cargado, o si era el vendedor o el captador.

Ahora:

- **Administrar** (liquidaciones, cobros, giros, actualizaciones, rendiciones, editar): solo los encargados del grupo y quien tenga `administraciones.ver_todos` (`contractGroupWhere`, `administraContrato`, `assertContractInScope`).
- **Ver la colocación** (ficha del contrato en lectura, sin el cronograma de liquidaciones): además, quien lo cargó, el vendedor y el captador (`contractPlacementWhere`, `assertPlacementInScope` para cargar la comisión de colocación).
- **Alta:** un contrato administrado exige elegir la cartera, y se puede elegir cualquiera (la del encargado que lo va a administrar). Una renovación hereda la del contrato que renueva, y solo la puede hacer el encargado.

Se publicó con 16 contratos administrados sin grupo (#68, #70, #89–#93, #102–#104, #106–#110, #112). Hasta que se les asigne uno (Usuarios > Grupos de contratos, permiso `administraciones.grupos.gestionar`), solo los administra quien tiene `ver_todos`; vendedor y captador los siguen viendo en solo lectura.

### Rendiciones

Administraciones > Rendiciones (`administraciones/rendiciones`). Se elige el período (por defecto, el mes anterior), el grupo y uno o más titulares, y opcionalmente el nombre que sale en el PDF.

- Cálculo puro en `src/lib/rendicion.ts`, con pruebas; datos en `src/lib/rendicion-datos.ts`.
- **Por unidad:** conceptos de la liquidación, total liquidado, cobrado, a quién entró (propietario o inmobiliaria, según `receivedBy`), comisión (solo con la liquidación cobrada completa), a girar y comisión a cobrar.
- **Resultado:** a girar menos comisión a cobrar. Positivo: le giramos. Negativo: nos debe.
- **PDF para el propietario** (`rendiciones/imprimir`), con formato de estado de cuenta: tres cifras arriba, un renglón por unidad con los conceptos debajo, subtotal por titular, lo pendiente de cobro aparte y el cierre.

Se calcula en el momento con los datos actuales: no se guarda ni se numera.

## Más adelante (sin hacer)

- Guardar cada rendición emitida con número, fecha y montos congelados, y marcarla como saldada (necesita tablas nuevas).
- Enviar la rendición por mail desde el sistema.
- Estado de cuenta acumulado (lo que el propietario debe de meses anteriores).
