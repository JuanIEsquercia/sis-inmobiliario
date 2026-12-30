import { optionalInt, optionalStr, requiredStr } from "@/lib/form-utils";
import { toTitleCase } from "@/lib/text-normalize";
import { codigoDeUnidad, normalizarCodigo, unidadDelCodigo } from "@/lib/property-codes";
import type { Prisma } from "@/generated/prisma/client";

// Devuelve el id de un Client existente (si vino `${prefix}.clientId`
// desde ClientPicker) o crea uno nuevo con los campos `${prefix}.*`.
// Client es pura identidad/contacto — nunca guarda nada financiero, así
// que crearlo acá no arriesga mezclar mora/deuda entre roles.
export async function resolveClient(
  tx: Prisma.TransactionClient,
  formData: FormData,
  prefix: string,
  roleLabel: string
): Promise<number> {
  const existingId = optionalInt(formData.get(`${prefix}.clientId`));
  if (existingId) return existingId;

  const docId = optionalStr(formData.get(`${prefix}.docId`));

  // El error más común al cargar "cliente nuevo" a mano en vez de
  // buscarlo: la misma persona termina duplicada porque nadie la buscó
  // primero. El DNI es la clave real de identidad acá — si ya existe un
  // Client con este DNI, no se crea uno nuevo (nunca se fusiona solo:
  // podría ser un tipeo real de otro DNI), se corta con un error claro
  // para que se busque y se elija el que ya existe.
  if (docId) {
    const existing = await tx.client.findFirst({
      where: { docId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (existing) {
      throw new Error(
        `Ya existe un cliente con DNI ${docId}: ${existing.firstName} ${existing.lastName}. Buscalo por nombre o DNI en "${roleLabel}" en vez de cargarlo de nuevo.`
      );
    }
  }

  const birthDateRaw = optionalStr(formData.get(`${prefix}.birthDate`));

  const client = await tx.client.create({
    data: {
      firstName: toTitleCase(requiredStr(formData.get(`${prefix}.firstName`), `Nombre (${roleLabel})`)),
      lastName: toTitleCase(requiredStr(formData.get(`${prefix}.lastName`), `Apellido (${roleLabel})`)),
      docId,
      phone: optionalStr(formData.get(`${prefix}.phone`)),
      email: optionalStr(formData.get(`${prefix}.email`)),
      address: optionalStr(formData.get(`${prefix}.address`)),
      birthDate: birthDateRaw ? new Date(birthDateRaw) : null,
    },
  });
  return client.id;
}

// Mismo criterio que resolveClient, pero para partes que no siempre se
// conocen al momento del alta (comprador/vendedor de una Venta) — si el
// ClientPicker quedó sin tocar (ni eligieron uno existente ni tipearon
// uno nuevo), devuelve null en vez de exigir un nombre que el usuario
// nunca tuvo intención de cargar todavía. Si SÍ empezó a tipear algo
// (aunque sea un campo suelto), ahí sí exige nombre/apellido completos
// — a medio completar es un error real, en blanco no lo es.
export async function resolveClientOptional(
  tx: Prisma.TransactionClient,
  formData: FormData,
  prefix: string,
  roleLabel: string
): Promise<number | null> {
  const existingId = optionalInt(formData.get(`${prefix}.clientId`));
  if (existingId) return existingId;

  const touched = [
    "firstName",
    "lastName",
    "docId",
    "phone",
    "email",
    "address",
    "birthDate",
  ].some((field) => optionalStr(formData.get(`${prefix}.${field}`)) !== null);

  if (!touched) return null;

  return resolveClient(tx, formData, prefix, roleLabel);
}

// Mismo criterio que resolveClient, pero para Unit — con upsert por
// propertyCode como red de seguridad si se tipeó a mano un código que
// ya existe en vez de elegirlo con UnitPicker.
//
// Alcance de la operación (UnitPicker, "unit.alcance"): sobre la
// propiedad entera o sobre una unidad dentro de ella (un lote de un
// loteo, un departamento de un edificio). Si es una unidad, el código
// queda "4/Lote 2 Mz 3" y la unidad se vincula sola a la ficha 4. Vale
// tanto al crear la propiedad desde el selector como al elegir una ya
// cargada: en ese caso se crea (o se reutiliza, si ya existe) la unidad
// dentro de la elegida.
// Se eligió en el selector una ficha que todavía no tiene unidad en el
// Historial (nunca tuvo una operación): se crea la unidad "entera" con el
// código, la dirección y el tipo de la ficha, vinculada a ella. Si ya
// existe una unidad con ese código (cargada a mano), se reutiliza y se
// vincula a la ficha si no lo estaba.
async function unidadDeFicha(tx: Prisma.TransactionClient, listingId: number): Promise<number> {
  const ficha = await tx.listing.findUniqueOrThrow({
    where: { id: listingId },
    select: { code: true, title: true, addressName: true, addressNumber: true, addressSearch: true, city: true, region: true, propertyType: true },
  });
  if (!ficha.code) throw new Error("Esa ficha no tiene código de propiedad: cargale el código antes de usarla en una operación.");
  const existente = await tx.unit.findUnique({ where: { propertyCode: ficha.code }, select: { id: true, listingId: true } });
  if (existente) {
    if (existente.listingId === null) await tx.unit.update({ where: { id: existente.id }, data: { listingId } });
    return existente.id;
  }
  const calle = [ficha.addressName, ficha.addressNumber].filter(Boolean).join(" ").trim();
  const unit = await tx.unit.create({
    data: {
      propertyCode: ficha.code,
      address: calle || ficha.addressSearch || ficha.title,
      city: ficha.city,
      region: ficha.region,
      propertyType: ficha.propertyType,
      listingId,
    },
  });
  return unit.id;
}

export async function resolveUnit(tx: Prisma.TransactionClient, formData: FormData): Promise<number> {
  const esUnidad = formData.get("unit.alcance") === "unidad";
  const listingId = optionalInt(formData.get("unit.listingId"));
  const existingId = optionalInt(formData.get("unit.id")) ?? (listingId ? await unidadDeFicha(tx, listingId) : null);

  if (existingId) {
    if (!esUnidad) return existingId;
    const base = await tx.unit.findUniqueOrThrow({ where: { id: existingId } });
    // Ya es una unidad ("4/Lote 2"): no se anida otra adentro.
    if (unidadDelCodigo(base.propertyCode)) return existingId;
    const propertyCode = codigoDeUnidad(base.propertyCode, requiredStr(formData.get("unit.unidad"), "Lote o departamento"));
    const listingId =
      base.listingId ??
      (await tx.listing.findFirst({ where: { code: normalizarCodigo(base.propertyCode) ?? base.propertyCode }, select: { id: true } }))?.id ??
      null;
    const unit = await tx.unit.upsert({
      where: { propertyCode },
      create: {
        propertyCode,
        address: optionalStr(formData.get("unit.address")) ?? base.address,
        city: base.city,
        region: base.region,
        propertyType: base.propertyType,
        listingId,
      },
      update: {},
    });
    return unit.id;
  }

  const codigo = requiredStr(formData.get("unit.propertyCode"), "Código de propiedad");
  const propertyCode = esUnidad
    ? codigoDeUnidad(codigo, requiredStr(formData.get("unit.unidad"), "Lote o departamento"))
    : codigo;
  const ficha = esUnidad
    ? await tx.listing.findFirst({ where: { code: normalizarCodigo(codigo) ?? codigo }, select: { id: true } })
    : null;

  const unit = await tx.unit.upsert({
    where: { propertyCode },
    create: {
      propertyCode,
      address: requiredStr(formData.get("unit.address"), "Dirección de la unidad"),
      city: optionalStr(formData.get("unit.city")),
      propertyType: optionalStr(formData.get("unit.propertyType")),
      listingId: ficha?.id ?? null,
    },
    update: {},
  });
  return unit.id;
}
