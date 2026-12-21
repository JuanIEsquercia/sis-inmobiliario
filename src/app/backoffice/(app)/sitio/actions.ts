"use server";

import { formatDateTime } from "@/lib/format";
import { conAviso } from "@/lib/accion";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { requirePermission } from "@/lib/auth";
import { uploadPartnerLogo, deletePartnerLogo } from "@/lib/supabase/storage";
import { optionalInt, optionalStr, requiredStr } from "@/lib/form-utils";
import { runSync, SYNC_ADINCO_APAGADO } from "@/lib/sync";
import { copiarFotosPendientes, type ResultadoPendientes } from "@/lib/property-image-copy";
import type { ActionResult } from "@/app/backoffice/(app)/usuarios/actions";

export const crearMarca = conAviso(async function crearMarca(formData: FormData) {
  const profile = await requirePermission("sitio.gestionar");

  const name = requiredStr(formData.get("name"), "Nombre");
  const linkUrl = optionalStr(formData.get("linkUrl"));
  const sortOrder = optionalInt(formData.get("sortOrder")) ?? 0;

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Elegí una imagen");

  const { storagePath, imageUrl } = await uploadPartnerLogo(file);

  await withRetry(() =>
    prisma.partnerLogo.create({
      data: { name, linkUrl, sortOrder, storagePath, imageUrl, createdById: profile.id },
    })
  );

  revalidatePath("/backoffice/sitio");
  revalidatePath("/");
});

export const actualizarMarca = conAviso(async function actualizarMarca(id: number, formData: FormData) {
  await requirePermission("sitio.gestionar");

  const name = requiredStr(formData.get("name"), "Nombre");
  const linkUrl = optionalStr(formData.get("linkUrl"));
  const sortOrder = optionalInt(formData.get("sortOrder")) ?? 0;
  const isActive = formData.get("isActive") === "on";

  await withRetry(() =>
    prisma.partnerLogo.update({
      where: { id },
      data: { name, linkUrl, sortOrder, isActive },
    })
  );

  revalidatePath("/backoffice/sitio");
  revalidatePath("/");
});

export const eliminarMarca = conAviso(async function eliminarMarca(id: number) {
  await requirePermission("sitio.gestionar");

  const marca = await withRetry(() => prisma.partnerLogo.delete({ where: { id } }));
  await deletePartnerLogo(marca.storagePath);

  revalidatePath("/backoffice/sitio");
  revalidatePath("/");
});

// Dispara el sync del feed de Adinco a mano, desde el backoffice.
//
// Llama a runSync directo en vez de pegarle a /api/sync: así queda
// sujeto al permiso del usuario (requirePermission) y no hace falta
// tener ningún secreto a mano. El endpoint HTTP sigue existiendo para el
// cron diario y para dispararlo desde afuera.
//
// El requirePermission va FUERA del try, como en el resto del sistema:
// si falta el permiso hace redirect(), que se propaga como excepción, y
// atraparla la convertiría en un cartel de error en vez de una
// redirección.
// La firma (estado previo, formData) es la que pide useActionState, que
// es lo que usa FormWithFeedback para mostrar el resultado al lado del
// botón. Acá no se usa ninguno de los dos argumentos: no hay campos que
// leer, el botón es el formulario entero.
export async function sincronizarFeed(_prev: ActionResult | null, _formData: FormData): Promise<ActionResult> {
  void _prev;
  void _formData;
  await requirePermission("sitio.gestionar");

  if (SYNC_ADINCO_APAGADO) {
    return {
      ok: false,
      error: "La sincronización con Adinco está apagada: las propiedades se cargan y se editan solo desde este sistema.",
    };
  }

  try {
    const r = await runSync();

    // Después de cada sync (haya traído algo o no) se copian a nuestro
    // Storage las fotos que siguen en Adinco: las de las propiedades
    // recién entradas y las que hayan fallado en una corrida anterior.
    const fotos = await copiarFotosConAviso();
    // "layout": todo el sitio, fichas incluidas (están en caché, ver
    // propiedades/[id]/page.tsx).
    if (fotos.copiadas > 0) revalidatePath("/", "layout");

    const archivo = r.feedLastModified ? formatDateTime(r.feedLastModified) : null;

    if (r.skippedUnchanged) {
      return {
        ok: true,
        message:
          (archivo
            ? `Adinco todavía no regeneró su archivo: sigue siendo el del ${archivo}, así que no había nada nuevo para traer. Lo que se cargó en Adinco después de esa hora va a entrar cuando Adinco lo actualice: volvé a probar más tarde.`
            : "Adinco todavía no regeneró su archivo desde la última sincronización, así que no había nada nuevo para traer. Los cambios recientes en Adinco van a entrar cuando Adinco lo actualice.") +
          fotos.texto,
      };
    }

    revalidatePath("/backoffice/sitio");
    revalidatePath("/", "layout");

    // Se informan los cuatro números aunque den cero: "0 bajas" dice algo
    // distinto a no mostrar la línea, sobre todo cuando lo que se quiere
    // confirmar es justamente que se dieron de baja las que ya no están.
    const partes = [
      `${r.created} alta${r.created === 1 ? "" : "s"}`,
      `${r.updated} actualizada${r.updated === 1 ? "" : "s"}`,
      `${r.delisted} baja${r.delisted === 1 ? "" : "s"}`,
      `${r.unchanged} sin cambios`,
    ];

    const errores = r.parseErrors.length > 0 ? ` · ${r.parseErrors.length} aviso(s) no se pudieron leer` : "";
    const repetidos =
      r.codigosRepetidos.length > 0
        ? ` · NO se importaron ${r.codigosRepetidos.length} propiedad(es) nueva(s) porque su código ya lo usa otra ficha: ${r.codigosRepetidos.join(", ")}. Cargalas acá en el sistema y dalas de baja en Adinco.`
        : "";

    return {
      ok: true,
      message: `Listo: ${partes.join(", ")}${errores}${repetidos}. Tardó ${Math.round(r.durationMs / 1000)}s.${
        archivo ? ` Archivo de Adinco del ${archivo}.` : ""
      }${fotos.texto}`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo sincronizar" };
  }
}

// Copia las fotos pendientes y arma la frase para el cartel del botón.
// Nunca tira: si la copia falla, el sync ya quedó hecho y se informa igual;
// las fotos siguen mostrándose desde Adinco y la próxima vez se reintentan.
async function copiarFotosConAviso(): Promise<{ copiadas: number; texto: string }> {
  let r: ResultadoPendientes;
  try {
    r = await copiarFotosPendientes();
  } catch (err) {
    const motivo = err instanceof Error ? err.message : String(err);
    return { copiadas: 0, texto: ` · No se pudieron copiar las fotos a nuestro almacenamiento (${motivo}); se reintenta en la próxima sincronización.` };
  }
  if (r.propiedades === 0 && r.propiedadesQueFaltan === 0) return { copiadas: 0, texto: "" };

  let texto = ` · Fotos guardadas en nuestro almacenamiento: ${r.copiadas} de ${r.propiedades} propiedad${r.propiedades === 1 ? "" : "es"}.`;
  if (r.errores.length > 0) texto += ` ${r.errores.length} no se pudieron copiar; se reintentan en la próxima sincronización.`;
  if (r.propiedadesQueFaltan > 0) texto += ` Quedan ${r.propiedadesQueFaltan} propiedad(es) con fotos por copiar: volvé a sincronizar.`;
  return { copiadas: r.copiadas, texto };
}
