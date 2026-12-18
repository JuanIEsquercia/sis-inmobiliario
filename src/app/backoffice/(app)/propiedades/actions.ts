"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { requireAdmin, requirePermission } from "@/lib/auth";
import { SYNC_ADINCO_APAGADO } from "@/lib/sync-config";
import { conAviso, conAvisoDato } from "@/lib/accion";
import { optionalDecimal, optionalInt, optionalStr, requiredStr } from "@/lib/form-utils";
import { normalizeForSearch } from "@/lib/search-text";
import { resolveClientOptional } from "@/lib/backoffice-resolvers";
import { PROPERTY_TYPES } from "@/lib/property-types";
import { ESTADOS, ESTADOS_NO_PUBLICABLES, MONEDAS, OPERACIONES, publicadaSegunEstado, siguienteCodigoPropio } from "@/lib/propiedades";
import {
  AGUA_A_CARGO_DE,
  AMENITIES_EDIFICIO,
  A_CARGO_DE,
  INSTALACIONES_PROPIEDAD,
  SERVICIOS_EDIFICIO,
  SERVICIOS_PROPIEDAD,
} from "@/lib/property-features";
import { createAdminClient } from "@/lib/supabase/admin";
import { lineasPorCompletar } from "@/lib/plantilla-descripcion";
import { procesarFoto } from "@/lib/property-image-processing";
import { asegurarBucketPropiedades, copiarFotosDeListing } from "@/lib/property-image-copy";
import { parseFeed } from "@/lib/feed";
import { planFotosDesdeAdinco } from "@/lib/fotos-adinco";
import type { ActionResult } from "@/app/backoffice/(app)/usuarios/actions";
import {
  MAX_FOTOS_POR_PROPIEDAD,
  PROPERTY_IMAGES_BUCKET,
  PROPERTY_IMAGE_WIDTHS,
  storageObjectName,
} from "@/lib/property-images";
import type { ListingStatus } from "@/generated/prisma/client";

// Acciones de la sección Propiedades. Regla hasta el corte con Adinco:
// en una ficha de origen ADINCO solo se editan los datos internos
// (estado, captador, notas); lo publicado (precio, descripción, fotos,
// publicar o no) se sigue manejando en Adinco, porque el próximo sync lo
// pisaría. Las fichas PROPIA se editan completas. Estar publicada en el
// sitio no se elige aparte: sigue al estado comercial (ver
// publicadaSegunEstado en lib/propiedades.ts).

function revalidarFicha(id: number) {
  revalidatePath("/backoffice/propiedades");
  revalidatePath(`/backoffice/propiedades/${id}`);
  // El sitio público lee la misma tabla.
  revalidatePath("/", "layout");
}

async function fichaPropia(id: number) {
  const listing = await withRetry(() =>
    prisma.listing.findUnique({ where: { id }, select: { id: true, origin: true, status: true, isActive: true } })
  );
  if (!listing) throw new Error("La propiedad ya no existe.");
  if (listing.origin !== "PROPIA") {
    throw new Error("Esta ficha viene de Adinco: sus datos publicados se editan en Adinco hasta el corte.");
  }
  return listing;
}

// Publicar en el sitio sigue siendo un permiso aparte: quien solo edita
// fichas no puede dejar una publicada (pasarla a Disponible o Reservada).
function exigirPermisoPublicar(profile: { permissions: string[] }) {
  if (!profile.permissions.includes("propiedades.publicar")) {
    throw new Error(
      "Disponible o Reservada la publica en el sitio, y no tenés permiso para publicar. Dejala Suspendida y pedile a quien tenga el permiso que la pase a Disponible."
    );
  }
}

function estadoDe(formData: FormData): ListingStatus {
  const v = String(formData.get("status") ?? "");
  const estado = ESTADOS.find((e) => e.value === v);
  if (!estado) throw new Error("Elegí un estado válido.");
  return estado.value;
}

// Búsqueda de clientes para elegir el propietario de la ficha.
export async function buscarClientesPropiedades(query: string) {
  await requirePermission("propiedades.editar");
  const q = query.trim();
  if (q.length < 2) return [];
  return withRetry(() =>
    prisma.client.findMany({
      where: {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { docId: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, firstName: true, lastName: true, docId: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 8,
    })
  );
}

// --- Datos internos (cualquier origen) ---------------------------------

export const actualizarDatosInternos = conAviso(async function actualizarDatosInternos(id: number, formData: FormData) {
  const profile = await requirePermission("propiedades.editar");
  const actual = await withRetry(() =>
    prisma.listing.findUnique({ where: { id }, select: { status: true, origin: true, isActive: true, priceCurrency: true } })
  );
  if (!actual) throw new Error("La propiedad ya no existe.");

  const status = estadoDe(formData);
  const cambiaEstado = status !== actual.status;

  // Vuelve al sitio (de vendida, alquilada o suspendida a disponible o
  // reservada): casi siempre con otro precio. Se exige confirmar que se
  // revisó y, en las propias, se puede cargar el nuevo acá mismo. Ver
  // EstadoComercialField.
  const vuelveAlSitio = ESTADOS_NO_PUBLICABLES.includes(actual.status) && !ESTADOS_NO_PUBLICABLES.includes(status);
  if (vuelveAlSitio && formData.get("precioRevisado") !== "on") {
    throw new Error("Vuelve a publicarse en el sitio: revisá el precio y marcá \"Revisé el precio\".");
  }
  const precioNuevo = vuelveAlSitio && actual.origin === "PROPIA" ? optionalDecimal(formData.get("precioNuevo")) : null;
  if (precioNuevo && Number(precioNuevo) <= 0) throw new Error("El precio nuevo tiene que ser mayor a cero.");
  if (precioNuevo && !actual.priceCurrency) {
    throw new Error("La ficha no tiene moneda cargada: cargá el precio desde Publicación.");
  }

  // La publicación sigue al estado (publicadaSegunEstado). En las propias
  // se aplica en cada guardado, así una ficha Disponible nunca queda fuera
  // del sitio. En las de Adinco, solo cuando alguien cambia el estado: una
  // que dejó de venir en el feed quedó sin publicar aunque diga
  // Disponible, y guardar una nota no tiene que volver a publicarla.
  const isActive = actual.origin === "PROPIA" || cambiaEstado ? publicadaSegunEstado(status) : actual.isActive;
  if (isActive && !actual.isActive) exigirPermisoPublicar(profile);

  await withRetry(() =>
    prisma.$transaction(async (tx) => {
      // Propietario: se busca o se crea en Clientes (vacío = sin cargar).
      const ownerClientId = await resolveClientOptional(tx, formData, "owner", "Propietario");
      await tx.listing.update({
        where: { id },
        data: {
          status,
          // Marca que el estado lo decidió alguien acá: desde entonces el
          // sync de Adinco ya no lo cambia (ver sync.ts).
          statusChangedAt: cambiaEstado ? new Date() : undefined,
          captadorAgentId: optionalStr(formData.get("captadorAgentId")),
          ownerClientId,
          internalNotes: optionalStr(formData.get("internalNotes")),
          isActive,
          ...(precioNuevo ? { priceAmount: precioNuevo, priceRaw: null, sourceUpdatedAt: new Date() } : {}),
        },
      });
    })
  );
  revalidarFicha(id);
});

// --- Datos publicados (solo fichas propias) ----------------------------

// Un borrador de "Armar descripción" con líneas sin completar no se
// publica: en el sitio se vería "[completar: plazo]".
function descripcionLista(texto: string): string {
  const faltan = lineasPorCompletar(texto);
  if (faltan.length > 0) {
    throw new Error(`La descripción tiene ${faltan.length} línea(s) para completar (las que dicen "[completar: ...]"). Completalas o borralas antes de guardar.`);
  }
  return texto;
}

function datosPublicados(formData: FormData) {
  const operationType = requiredStr(formData.get("operationType"), "Operación");
  if (!OPERACIONES.some((o) => o.value === operationType)) throw new Error("Elegí si es venta o alquiler.");
  const propertyType = requiredStr(formData.get("propertyType"), "Tipo de propiedad");
  if (!(PROPERTY_TYPES as readonly string[]).includes(propertyType)) throw new Error("Elegí un tipo de propiedad de la lista.");

  const titulo = requiredStr(formData.get("contentTitle"), "Título");
  // Como en Adinco: el monto se guarda siempre y "No publicar precio" solo
  // lo oculta en el sitio. Sin monto, el sitio muestra "Consultar precio".
  const hidePrice = marcado(formData, "hidePrice");
  const priceAmount = optionalDecimal(formData.get("priceAmount"));
  const priceCurrency = priceAmount ? optionalStr(formData.get("priceCurrency")) : null;
  if (priceAmount && !priceCurrency) throw new Error("Elegí la moneda del monto.");
  if (priceCurrency && !MONEDAS.includes(priceCurrency)) throw new Error("Moneda inválida.");

  const addressName = optionalStr(formData.get("addressName"));
  const addressNumber = optionalStr(formData.get("addressNumber"));
  const address = [addressName, addressNumber].filter(Boolean).join(" ") || null;
  const esAlquiler = operationType === "For Rent";
  const deLista = (campo: string, opciones: readonly string[]) => {
    const v = optionalStr(formData.get(campo));
    return v && opciones.includes(v) ? v : null;
  };
  const casillas = (campo: string, opciones: readonly string[]) =>
    formData.getAll(campo).map(String).filter((v) => opciones.includes(v));

  return {
    // `title` es el título armado que usa Adinco; en las propias es el
    // mismo título que se escribe a mano.
    title: titulo,
    contentTitle: titulo,
    description: descripcionLista(requiredStr(formData.get("description"), "Descripción")),
    operationType,
    propertyType,
    priceAmount,
    priceCurrency,
    priceRaw: priceAmount ? null : "Consultar precio",
    hidePrice,
    expenses: optionalDecimal(formData.get("expenses")),
    expensesApproximate: marcado(formData, "expensesApproximate"),
    aptoProfesional: marcado(formData, "aptoProfesional"),
    aceptaMascotas: siNo(formData, "aceptaMascotas"),
    ocupada: marcado(formData, "ocupada"),
    propertySubtype: optionalStr(formData.get("propertySubtype")),
    depositMonths: esAlquiler ? optionalInt(formData.get("depositMonths")) : null,
    taxesPaidBy: esAlquiler ? deLista("taxesPaidBy", A_CARGO_DE.map((o) => o.value)) : null,
    waterPaidBy: esAlquiler ? deLista("waterPaidBy", AGUA_A_CARGO_DE.map((o) => o.value)) : null,
    gatedCommunity: marcado(formData, "gatedCommunity"),
    showExactAddress: marcado(formData, "showExactAddress"),
    betweenStreet1: optionalStr(formData.get("betweenStreet1")),
    betweenStreet2: optionalStr(formData.get("betweenStreet2")),
    nearStreet: optionalStr(formData.get("nearStreet")),
    uncoveredArea: optionalDecimal(formData.get("uncoveredArea")),
    backyardArea: optionalDecimal(formData.get("backyardArea")),
    condition: optionalStr(formData.get("condition")),
    ageYears: optionalInt(formData.get("ageYears")),
    isNew: marcado(formData, "isNew"),
    floorsCount: optionalInt(formData.get("floorsCount")),
    orientation: optionalStr(formData.get("orientation")),
    hotWater: optionalStr(formData.get("hotWater")),
    disposition: optionalStr(formData.get("disposition")),
    heating: optionalStr(formData.get("heating")),
    buildingType: optionalStr(formData.get("buildingType")),
    buildingCategory: optionalStr(formData.get("buildingCategory")),
    buildingFloors: optionalInt(formData.get("buildingFloors")),
    buildingApartmentsPerFloor: optionalInt(formData.get("buildingApartmentsPerFloor")),
    buildingMainElevators: optionalInt(formData.get("buildingMainElevators")),
    buildingServiceElevators: optionalInt(formData.get("buildingServiceElevators")),
    garageOptional: marcado(formData, "garageOptional"),
    openGarages: optionalInt(formData.get("openGarages")),
    semiCoveredGarages: optionalInt(formData.get("semiCoveredGarages")),
    services: casillas("services", SERVICIOS_PROPIEDAD),
    installations: casillas("installations", INSTALACIONES_PROPIEDAD),
    buildingServices: casillas("buildingServices", SERVICIOS_EDIFICIO),
    buildingAmenities: casillas("buildingAmenities", AMENITIES_EDIFICIO),
    virtualTourUrl: urlOpcional(formData.get("virtualTourUrl"), "tour virtual"),
    address,
    addressSearch: address ? normalizeForSearch(address) : null,
    addressName,
    addressNumber,
    addressFloor: optionalStr(formData.get("addressFloor")),
    addressApartment: optionalStr(formData.get("addressApartment")),
    neighborhood: optionalStr(formData.get("neighborhood")),
    city: optionalStr(formData.get("city")),
    region: optionalStr(formData.get("region")),
    country: "Argentina",
    latitude: optionalDecimal(formData.get("latitude")),
    longitude: optionalDecimal(formData.get("longitude")),
    floorArea: optionalDecimal(formData.get("floorArea")),
    plotArea: optionalDecimal(formData.get("plotArea")),
    rooms: optionalInt(formData.get("rooms")),
    bathrooms: optionalInt(formData.get("bathrooms")),
    coveredGarages: optionalInt(formData.get("coveredGarages")),
    year: optionalInt(formData.get("year")),
    aptoCredito: siNo(formData, "aptoCredito"),
  };
}

// Desplegable Sí / No / Sin dato.
function siNo(formData: FormData, campo: string): boolean | null {
  const v = optionalStr(formData.get(campo));
  return v === "true" ? true : v === "false" ? false : null;
}

function marcado(formData: FormData, campo: string): boolean {
  return formData.get(campo) === "on";
}

function urlOpcional(v: FormDataEntryValue | null, que: string): string | null {
  const s = optionalStr(v);
  if (!s) return null;
  if (!/^https?:\/\/\S+$/.test(s)) throw new Error(`El link de ${que} tiene que empezar con http:// o https://`);
  return s;
}

// Videos: un link por línea en el formulario; se guardan en ListingVideo
// (la misma tabla que llena el sync con los videos de Adinco).
function videosDe(formData: FormData): string[] {
  return String(formData.get("videoUrls") ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((u) => urlOpcional(u, "video")!);
}

// Devuelve el id de la ficha nueva: el formulario de alta sube las fotos
// elegidas una por una contra esa ficha y después navega a ella.
export const crearPropiedad = conAvisoDato(async function crearPropiedad(formData: FormData): Promise<number> {
  const profile = await requirePermission("propiedades.editar");
  const datos = datosPublicados(formData);
  const videos = videosDe(formData);
  const captadorAgentId = optionalStr(formData.get("captadorAgentId"));
  const status = estadoDe(formData);
  const isActive = publicadaSegunEstado(status);
  if (isActive) exigirPermisoPublicar(profile);

  const creada = await withRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const code = await siguienteCodigoPropio(tx);
        const ownerClientId = await resolveClientOptional(tx, formData, "owner", "Propietario");
        return tx.listing.create({
          data: {
            ...datos,
            code,
            // externalId es la clave del sync con Adinco; una ficha propia
            // nunca viene en el XML, pero la columna es obligatoria y única.
            externalId: `propia-${code}`,
            origin: "PROPIA",
            status,
            // Disponible o Reservada nace publicada; para cargarla sin
            // publicar todavía, se elige Suspendida.
            statusChangedAt: new Date(),
            isActive,
            captadorAgentId,
            ownerClientId,
            internalNotes: optionalStr(formData.get("internalNotes")),
            createdById: profile.id,
            sourceUpdatedAt: new Date(),
            rawData: {},
            videos: { create: videos.map((url) => ({ url })) },
          },
          select: { id: true },
        });
      },
      { timeout: 20000, maxWait: 10000 }
    )
  );
  if (isActive) revalidarFicha(creada.id);
  else revalidatePath("/backoffice/propiedades");
  return creada.id;
});

export const actualizarPublicacion = conAviso(async function actualizarPublicacion(id: number, formData: FormData) {
  await requirePermission("propiedades.editar");
  await fichaPropia(id);
  const datos = datosPublicados(formData);
  const videos = videosDe(formData);
  await withRetry(() =>
    prisma.listing.update({
      where: { id },
      data: {
        ...datos,
        sourceUpdatedAt: new Date(),
        videos: { deleteMany: {}, create: videos.map((url) => ({ url })) },
      },
    })
  );
  revalidarFicha(id);
});

// Pasa una ficha de Adinco a propia: desde ahí el sync deja de
// actualizarla y se edita completa desde acá. Es el paso del corte; antes
// de eso sirve para probar. Las fotos que todavía no se copiaron a
// nuestro Storage dejarían de verse el día que Adinco se dé de baja, así
// que se exige que tenga al menos una copiada.
export const convertirAPropia = conAviso(async function convertirAPropia(id: number) {
  await requirePermission("propiedades.editar");
  await requirePermission("propiedades.publicar");
  const listing = await withRetry(() =>
    prisma.listing.findUnique({
      where: { id },
      select: { origin: true, status: true, _count: { select: { images: { where: { storagePath: { not: null } } } } } },
    })
  );
  if (!listing) throw new Error("La propiedad ya no existe.");
  if (listing.origin === "PROPIA") return;
  if (listing._count.images === 0) {
    throw new Error("Primero hay que copiar sus fotos a nuestro Storage; si no, quedaría sin fotos al dar de baja Adinco.");
  }
  await withRetry(() =>
    prisma.$transaction([
      // Las fotos que no entraron en el tope de copias apuntan a Adinco:
      // en una ficha propia se borran para no depender de su CDN.
      prisma.listingImage.deleteMany({ where: { listingId: id, storagePath: null } }),
      // Desde que es propia, la publicación sigue a su estado como en
      // cualquier otra propia (publicadaSegunEstado).
      prisma.listing.update({ where: { id }, data: { origin: "PROPIA", isActive: publicadaSegunEstado(listing.status) } }),
    ])
  );
  revalidarFicha(id);
});

// --- Fotos (solo fichas propias) ---------------------------------------

// "Actualizar fotos desde Adinco" de una ficha propia que vino de Adinco.
//
// Dos casos reales:
//   - código 393: el aviso entró desde Adinco sin fotos, el corte lo pasó a
//     propia y las fotos se cargaron en Adinco después;
//   - fotos cambiadas en Adinco en propiedades que ya tenían fotos.
// Como son propias, el sync ya no las toca y esos cambios no entraban.
//
// Busca el aviso en el archivo de Adinco por su id original (externalId,
// que la ficha conserva desde el corte) y deja las fotos iguales a las de
// Adinco (ver planFotosDesdeAdinco): suma las nuevas, quita las que Adinco
// ya no tiene y conserva las subidas a mano en el sistema. No toca ningún
// otro dato de la ficha.
//
// Orden de seguridad: primero se copian las nuevas a nuestro Storage; las
// viejas se quitan recién si entró al menos una nueva (o si no había nada
// para agregar). Si Adinco no tiene fotos en el aviso, no se quita nada.
//
// Firma (estado previo, formData) para FormWithFeedback: el mensaje dice
// qué cambió.
export async function traerFotosDeAdinco(
  id: number,
  _prev: ActionResult | null,
  _formData: FormData
): Promise<ActionResult> {
  void _prev;
  void _formData;
  await requirePermission("propiedades.editar");

  try {
    const ficha = await withRetry(() =>
      prisma.listing.findUnique({
        where: { id },
        select: { origin: true, externalId: true, images: { select: { id: true, url: true, storagePath: true } } },
      })
    );
    if (!ficha) return { ok: false, error: "La propiedad ya no existe." };
    if (ficha.origin !== "PROPIA") {
      return { ok: false, error: "Esta ficha todavía es de Adinco: sus fotos las trae el botón de sincronizar." };
    }
    if (ficha.externalId.startsWith("propia-")) {
      return { ok: false, error: "Esta ficha se cargó en el sistema: no tiene un aviso en Adinco del que traer fotos." };
    }

    const feedUrl = process.env.ADINCO_FEED_URL;
    if (!feedUrl) return { ok: false, error: "Falta la dirección del archivo de Adinco (ADINCO_FEED_URL)." };
    const res = await fetch(feedUrl, { cache: "no-store" });
    if (!res.ok) return { ok: false, error: `No se pudo bajar el archivo de Adinco (HTTP ${res.status}).` };
    const aviso = parseFeed(await res.text()).listings.find((l) => l.externalId === ficha.externalId);
    if (!aviso) {
      return {
        ok: false,
        error: "El aviso ya no está en el archivo de Adinco (o todavía no se regeneró). Si las fotos se cargaron hace poco, probá más tarde.",
      };
    }
    if (aviso.images.length === 0) {
      return {
        ok: true,
        message: "El aviso en Adinco no tiene fotos en su archivo: no se cambió nada. Si se cargaron hace poco, probá más tarde.",
      };
    }

    const plan = planFotosDesdeAdinco(ficha.images, aviso.images, MAX_FOTOS_POR_PROPIEDAD);
    if (plan.alDia) return { ok: true, message: "Las fotos ya están iguales a las del aviso de Adinco." };

    // 1) Agregar y copiar las nuevas.
    let entraron = 0;
    let fallaron = 0;
    let motivo: string | undefined;
    if (plan.agregar.length > 0) {
      await withRetry(() =>
        prisma.listingImage.createMany({
          data: plan.agregar.map((url, i) => ({ listingId: id, url, isFeatured: false, sortOrder: 1000 + i })),
        })
      );
      const admin = createAdminClient();
      await asegurarBucketPropiedades(admin);
      const copia = await copiarFotosDeListing(id, admin, { todas: true });
      motivo = copia.errores[0]?.motivo;
      // Las que no se pudieron copiar no quedan colgando de Adinco.
      const { count } = await withRetry(() =>
        prisma.listingImage.deleteMany({ where: { listingId: id, storagePath: null, url: { in: plan.agregar } } })
      );
      fallaron = count;
      entraron = plan.agregar.length - count;
      if (entraron === 0) {
        revalidarFicha(id);
        return {
          ok: false,
          error: `No se pudo copiar ninguna foto nueva (${motivo ?? "error desconocido"}): la ficha quedó como estaba. Probá de nuevo más tarde.`,
        };
      }
    }

    // 2) Quitar las de Adinco que ya no van (con sus archivos).
    const aQuitar = ficha.images.filter((f) => plan.quitar.includes(f.id));
    if (aQuitar.length > 0) {
      await withRetry(() => prisma.listingImage.deleteMany({ where: { id: { in: aQuitar.map((f) => f.id) } } }));
      for (const f of aQuitar) await borrarArchivos(f.storagePath);
    }

    // 3) Orden final: las de Adinco en su orden, después las subidas a mano.
    const ahora = await withRetry(() =>
      prisma.listingImage.findMany({ where: { listingId: id }, select: { id: true, url: true } })
    );
    const idPorUrl = new Map(ahora.map((f) => [f.url, f.id]));
    const existentes = new Set(ahora.map((f) => f.id));
    const idsEnOrden = plan.orden
      .map((o) => ("id" in o ? o.id : idPorUrl.get(o.url)))
      .filter((x): x is number => x !== undefined && existentes.has(x));
    await renumerar(id, idsEnOrden);
    revalidatePath("/propiedades");

    const partes = [
      entraron > 0 && `${entraron} foto${entraron === 1 ? "" : "s"} nueva${entraron === 1 ? "" : "s"}`,
      aQuitar.length > 0 && `${aQuitar.length} quitada${aQuitar.length === 1 ? "" : "s"} porque ya no está${aQuitar.length === 1 ? "" : "n"} en Adinco`,
    ].filter(Boolean);
    return {
      ok: true,
      message: `Listo: ${partes.join(", ")}.${fallaron > 0 ? ` ${fallaron} no se pudieron copiar; probá de nuevo más tarde.` : ""}`,
    };
  } catch (err) {
    console.error("[traerFotosDeAdinco]", err);
    return { ok: false, error: "No se pudieron actualizar las fotos por un problema de conexión. Probá de nuevo." };
  }
}

const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"];

export const subirFoto = conAviso(async function subirFoto(id: number, formData: FormData) {
  await requirePermission("propiedades.editar");
  await fichaPropia(id);

  const archivo = formData.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) throw new Error("Elegí una foto.");
  if (!TIPOS_FOTO.includes(archivo.type)) throw new Error("La foto tiene que ser JPG, PNG o WebP.");

  const cantidad = await withRetry(() => prisma.listingImage.count({ where: { listingId: id } }));
  if (cantidad >= MAX_FOTOS_POR_PROPIEDAD) {
    throw new Error(`Cada propiedad lleva hasta ${MAX_FOTOS_POR_PROPIEDAD} fotos. Eliminá una para subir otra.`);
  }

  let procesada;
  try {
    procesada = await procesarFoto(Buffer.from(await archivo.arrayBuffer()));
  } catch {
    throw new Error("No se pudo leer la imagen. Probá con otra foto.");
  }

  const base = `listings/${id}/${crypto.randomUUID().slice(0, 16)}`;
  const admin = createAdminClient();
  await asegurarBucketPropiedades(admin);
  for (const v of procesada.versiones) {
    const { error } = await admin.storage.from(PROPERTY_IMAGES_BUCKET).upload(storageObjectName(base, v.ancho), v.buffer, {
      contentType: "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
    if (error) throw new Error(`No se pudo guardar la foto: ${error.message}`);
  }

  const urlPrincipal = admin.storage
    .from(PROPERTY_IMAGES_BUCKET)
    .getPublicUrl(storageObjectName(base, PROPERTY_IMAGE_WIDTHS.principal)).data.publicUrl;

  await withRetry(() =>
    prisma.listingImage.create({
      data: { listingId: id, url: urlPrincipal, storagePath: base, sortOrder: cantidad, isFeatured: cantidad === 0 },
    })
  );
  revalidarFicha(id);
});

async function borrarArchivos(storagePath: string | null) {
  if (!storagePath) return;
  const nombres = [...new Set(Object.values(PROPERTY_IMAGE_WIDTHS))].map((w) => storageObjectName(storagePath, w));
  // Si falla, queda un archivo huérfano en el bucket: no rompe nada y no
  // vale la pena frenar el borrado de la foto por eso.
  await createAdminClient().storage.from(PROPERTY_IMAGES_BUCKET).remove(nombres).catch(() => undefined);
}

// Reordena 0..n-1 y deja como destacada la primera.
async function renumerar(listingId: number, idsEnOrden: number[]) {
  await withRetry(() =>
    prisma.$transaction(
      idsEnOrden.map((imageId, i) =>
        prisma.listingImage.update({ where: { id: imageId }, data: { sortOrder: i, isFeatured: i === 0 } })
      )
    )
  );
  revalidarFicha(listingId);
}

async function fotosEnOrden(listingId: number) {
  return withRetry(() =>
    prisma.listingImage.findMany({
      where: { listingId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, storagePath: true },
    })
  );
}

export const eliminarFoto = conAviso(async function eliminarFoto(id: number, imageId: number) {
  await requirePermission("propiedades.editar");
  await fichaPropia(id);
  const fotos = await fotosEnOrden(id);
  const foto = fotos.find((f) => f.id === imageId);
  if (!foto) throw new Error("La foto ya no existe.");
  await withRetry(() => prisma.listingImage.delete({ where: { id: imageId } }));
  await borrarArchivos(foto.storagePath);
  await renumerar(id, fotos.filter((f) => f.id !== imageId).map((f) => f.id));
});

export const moverFoto = conAviso(async function moverFoto(id: number, imageId: number, direccion: "antes" | "despues") {
  await requirePermission("propiedades.editar");
  await fichaPropia(id);
  const ids = (await fotosEnOrden(id)).map((f) => f.id);
  const i = ids.indexOf(imageId);
  const j = direccion === "antes" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await renumerar(id, ids);
});

// --- Eliminar una ficha cargada por error ------------------------------

// Solo ADMIN, y solo si la ficha no tiene historia: sin unidades
// (operaciones o contratos), visitas ni pedidos resueltos con ella. Una
// ficha con algo de eso no se borra: se pasa a Suspendida, que la saca
// del sitio sin perder nada. Las métricas del sitio quedan, sin la ficha
// (SiteEvent.listingId pasa a null).
export const eliminarPropiedad = conAviso(async function eliminarPropiedad(id: number) {
  await requireAdmin();
  const ficha = await withRetry(() =>
    prisma.listing.findUnique({
      where: { id },
      select: {
        externalId: true,
        images: { select: { storagePath: true } },
        _count: { select: { units: true, visits: true, matchedPedidos: true } },
      },
    })
  );
  if (!ficha) throw new Error("La propiedad ya no existe.");

  const asociado = [
    ficha._count.units > 0 && `${ficha._count.units} operación(es) o contrato(s)`,
    ficha._count.visits > 0 && `${ficha._count.visits} visita(s)`,
    ficha._count.matchedPedidos > 0 && `${ficha._count.matchedPedidos} pedido(s)`,
  ].filter(Boolean);
  if (asociado.length > 0) {
    throw new Error(`No se puede eliminar: tiene ${asociado.join(", ")}. Para sacarla del sitio, pasala a Suspendida.`);
  }
  // Una ficha que vino de Adinco: si sigue en el archivo de Adinco, el
  // botón de sincronizar la volvería a traer como nueva.
  if (!SYNC_ADINCO_APAGADO && !ficha.externalId.startsWith("propia-")) {
    throw new Error(
      "Esta ficha vino de Adinco: si la borrás acá, el botón de sincronizar la vuelve a traer mientras siga en Adinco. Dala de baja en Adinco primero, o pasala a Suspendida."
    );
  }

  // Fotos y videos se borran en cascada con la ficha.
  await withRetry(() => prisma.listing.delete({ where: { id } }));
  for (const f of ficha.images) await borrarArchivos(f.storagePath);

  revalidatePath("/backoffice/propiedades");
  revalidatePath("/", "layout");
});
