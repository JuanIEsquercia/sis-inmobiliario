import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { createAdminClient } from "@/lib/supabase/admin";
import { procesarFoto } from "@/lib/property-image-processing";
import {
  MAX_FOTOS_POR_PROPIEDAD,
  PROPERTY_IMAGES_BUCKET,
  storageObjectName,
} from "@/lib/property-images";

// Copia las fotos de una propiedad desde Adinco a nuestro Storage
// (bucket público "propiedades"): las primeras MAX_FOTOS_POR_PROPIEDAD,
// con la destacada primero, procesadas por procesarFoto. Idempotente:
// las que ya tienen storagePath no se vuelven a copiar. Con `todas`
// copia todas las fotos, sin el tope (corte con Adinco: no perder ninguna
// de las que había allá).

type AdminClient = ReturnType<typeof createAdminClient>;

export async function asegurarBucketPropiedades(admin: AdminClient = createAdminClient()): Promise<void> {
  const { data } = await admin.storage.getBucket(PROPERTY_IMAGES_BUCKET);
  if (data) return;
  // Público: las fotos se muestran en el sitio sin login, igual que hoy
  // las de Adinco. Solo imágenes WebP y con tope de tamaño por archivo.
  const { error } = await admin.storage.createBucket(PROPERTY_IMAGES_BUCKET, {
    public: true,
    allowedMimeTypes: ["image/webp"],
    fileSizeLimit: "2MB",
  });
  if (error) throw new Error(`No se pudo crear el bucket ${PROPERTY_IMAGES_BUCKET}: ${error.message}`);
}

// Ruta estable por foto: depende de la URL de origen, así volver a
// correr la copia (o un sync que recrea las filas) cae en el mismo
// archivo en vez de duplicarlo.
function rutaBase(listingId: number, urlOrigen: string): string {
  const hash = createHash("sha1").update(urlOrigen).digest("hex").slice(0, 16);
  return `listings/${listingId}/${hash}`;
}

export interface ResultadoCopia {
  copiadas: number;
  yaEstaban: number;
  recortadas: number;
  bytesSubidos: number;
  errores: { url: string; motivo: string }[];
}

export async function copiarFotosDeListing(
  listingId: number,
  admin: AdminClient = createAdminClient(),
  opciones: { todas?: boolean } = {}
): Promise<ResultadoCopia> {
  const resultado: ResultadoCopia = { copiadas: 0, yaEstaban: 0, recortadas: 0, bytesSubidos: 0, errores: [] };

  const fotos = await withRetry(() =>
    prisma.listingImage.findMany({
      where: { listingId },
      orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }],
      take: opciones.todas ? undefined : MAX_FOTOS_POR_PROPIEDAD,
      select: { id: true, url: true, storagePath: true },
    })
  );

  for (const foto of fotos) {
    if (foto.storagePath) {
      resultado.yaEstaban++;
      continue;
    }
    try {
      const res = await fetch(foto.url);
      if (!res.ok) throw new Error(`HTTP ${res.status} al bajar la foto`);
      const procesada = await procesarFoto(Buffer.from(await res.arrayBuffer()));

      const base = rutaBase(listingId, foto.url);
      for (const version of procesada.versiones) {
        const { error } = await admin.storage
          .from(PROPERTY_IMAGES_BUCKET)
          .upload(storageObjectName(base, version.ancho), version.buffer, {
            contentType: "image/webp",
            // El nombre depende de la foto de origen y no cambia: se puede
            // cachear un año en el navegador y en el CDN.
            cacheControl: "31536000",
            upsert: true,
          });
        if (error) throw new Error(`Storage: ${error.message}`);
        resultado.bytesSubidos += version.buffer.length;
      }

      // Recién con todas las versiones subidas se marca como copiada: si
      // algo falla a mitad de camino, la foto sigue mostrándose desde
      // Adinco y la próxima corrida la reintenta.
      await withRetry(() => prisma.listingImage.update({ where: { id: foto.id }, data: { storagePath: base } }));
      resultado.copiadas++;
      if (procesada.recortada) resultado.recortadas++;
    } catch (err) {
      resultado.errores.push({ url: foto.url, motivo: err instanceof Error ? err.message : String(err) });
    }
  }

  return resultado;
}

// Copia a nuestro Storage TODAS las fotos que todavía se sirven desde
// Adinco (storagePath vacío), de cualquier ficha. Se corre después de
// cada sync, para que las propiedades nuevas que se cargan en Adinco no
// dependan de su CDN, que deja de funcionar cuando se dé de baja Adinco.
//
// Busca lo pendiente en la base en vez de usar lo que trajo el último
// sync: así, si una copia falla o se corta, la próxima corrida la
// reintenta aunque el aviso no haya vuelto a cambiar en Adinco.
//
// Tope de tiempo: se corre dentro de la acción del botón, que tiene un
// límite en Vercel. Con lo que entra día a día (unas pocas propiedades)
// sobra; si alguna vez hay muchas, corta entre tandas y lo que falta
// queda para la próxima vez.
const CONCURRENCIA_PENDIENTES = 4;

export interface ResultadoPendientes extends ResultadoCopia {
  propiedades: number;
  propiedadesQueFaltan: number;
}

export async function copiarFotosPendientes(
  opciones: { limiteMs?: number; admin?: AdminClient } = {}
): Promise<ResultadoPendientes> {
  const limiteMs = opciones.limiteMs ?? 120_000;
  const inicio = Date.now();
  const total: ResultadoPendientes = {
    copiadas: 0,
    yaEstaban: 0,
    recortadas: 0,
    bytesSubidos: 0,
    errores: [],
    propiedades: 0,
    propiedadesQueFaltan: 0,
  };

  const pendientes = await withRetry(() =>
    prisma.listing.findMany({
      where: { images: { some: { storagePath: null } } },
      select: { id: true },
      orderBy: { id: "desc" }, // las más nuevas primero
    })
  );
  if (pendientes.length === 0) return total;

  const admin = opciones.admin ?? createAdminClient();
  await asegurarBucketPropiedades(admin);

  for (let i = 0; i < pendientes.length; i += CONCURRENCIA_PENDIENTES) {
    if (Date.now() - inicio > limiteMs) {
      total.propiedadesQueFaltan = pendientes.length - i;
      break;
    }
    const tanda = pendientes.slice(i, i + CONCURRENCIA_PENDIENTES);
    // `todas`: sin el tope de 8, igual que en el corte, para no perder
    // ninguna foto de las que hay en Adinco.
    const resultados = await Promise.all(tanda.map((l) => copiarFotosDeListing(l.id, admin, { todas: true })));
    for (const r of resultados) {
      total.copiadas += r.copiadas;
      total.yaEstaban += r.yaEstaban;
      total.recortadas += r.recortadas;
      total.bytesSubidos += r.bytesSubidos;
      total.errores.push(...r.errores);
    }
    total.propiedades += tanda.length;
  }

  return total;
}
