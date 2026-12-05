// Búsqueda del selector de propiedad (UnitPicker) para contratos, ventas
// y tasaciones. Busca en dos lugares:
//   - las unidades del Historial (Unit), que son las que ya tuvieron una
//     operación;
//   - las fichas (Listing) que todavía no tienen su unidad: si no, una
//     propiedad sin operaciones previas no aparecía aunque su ficha
//     existiera. Al elegir una, resolveUnit crea la unidad vinculada.
//
// Un código ("4", "GARC1-0004") busca ese código exacto primero, después
// sus unidades ("4/Lote 2") y después los códigos que empiezan igual
// (40, 41…). Desde 3 cifras también busca en la dirección (alturas).
import { prisma } from "@/lib/prisma";
import { withRetry } from "@/lib/db-retry";
import { normalizarCodigo, SEPARADOR_UNIDAD } from "@/lib/property-codes";
import { normalizeForSearch } from "@/lib/search-text";
import type { Prisma } from "@/generated/prisma/client";

export interface UnitOption {
  /** Unidad del Historial; null si es una ficha sin unidad todavía. */
  id: number | null;
  /** Ficha sin unidad: resolveUnit crea la unidad al guardar. */
  listingId?: number | null;
  propertyCode: string;
  address: string;
  city: string | null;
  propertyType: string | null;
}

const MAX = 10;

function pareceCodigo(q: string): boolean {
  return /^\d+$/.test(q) || /^[a-z]+\d*-\d+$/i.test(q);
}

function direccionDeFicha(l: { addressName: string | null; addressNumber: string | null; addressSearch: string | null; title: string }) {
  const calle = [l.addressName, l.addressNumber].filter(Boolean).join(" ").trim();
  return calle || l.addressSearch || l.title;
}

export async function buscarUnidadesYFichas(query: string): Promise<UnitOption[]> {
  const q = query.trim();
  const codigo = pareceCodigo(q) ? normalizarCodigo(q) : null;
  if (!codigo && q.length < 2) return [];
  const buscaDireccion = !codigo || q.length >= 3;

  const unitWhere: Prisma.UnitWhereInput = {
    OR: [
      ...(codigo ? [{ propertyCode: codigo }, { propertyCode: { startsWith: codigo } }] : [{ propertyCode: { contains: q, mode: "insensitive" as const } }]),
      ...(buscaDireccion ? [{ address: { contains: q, mode: "insensitive" as const } }] : []),
    ],
  };
  const qNorm = normalizeForSearch(q);
  const listingWhere: Prisma.ListingWhereInput = {
    code: { not: null },
    OR: [
      ...(codigo ? [{ code: codigo }, { code: { startsWith: codigo } }] : [{ code: { contains: q, mode: "insensitive" as const } }]),
      ...(buscaDireccion ? [{ addressSearch: { contains: qNorm } }, { title: { contains: q, mode: "insensitive" as const } }] : []),
    ],
  };

  const [unidades, fichas] = await Promise.all([
    withRetry(() =>
      prisma.unit.findMany({
        where: unitWhere,
        select: { id: true, propertyCode: true, address: true, city: true, propertyType: true },
        take: 50,
      })
    ),
    withRetry(() =>
      prisma.listing.findMany({
        where: listingWhere,
        select: {
          id: true, code: true, title: true, addressName: true, addressNumber: true, addressSearch: true,
          city: true, propertyType: true, units: { select: { propertyCode: true } },
        },
        take: 50,
      })
    ),
  ]);

  // Una ficha cuya unidad "entera" ya existe no se repite: aparece la unidad.
  const codigosConUnidad = new Set(unidades.map((u) => u.propertyCode));
  const soloFichas: UnitOption[] = fichas
    .filter((f) => f.code && !codigosConUnidad.has(f.code) && !f.units.some((u) => u.propertyCode === f.code))
    .map((f) => ({
      id: null,
      listingId: f.id,
      propertyCode: f.code!,
      address: direccionDeFicha(f),
      city: f.city,
      propertyType: f.propertyType,
    }));

  const todas: UnitOption[] = [...unidades.map((u) => ({ ...u, listingId: null })), ...soloFichas];

  // Orden: código exacto, sus unidades ("4/…"), códigos que empiezan
  // igual (por número), y al final lo encontrado por dirección.
  const rango = (o: UnitOption) => {
    if (!codigo) return 0;
    if (o.propertyCode === codigo) return 0;
    if (o.propertyCode.startsWith(codigo + SEPARADOR_UNIDAD)) return 1;
    if (o.propertyCode.startsWith(codigo)) return 2;
    return 3;
  };
  const numero = (o: UnitOption) => Number.parseInt(o.propertyCode, 10) || Number.MAX_SAFE_INTEGER;
  return todas
    .sort((a, b) => rango(a) - rango(b) || numero(a) - numero(b) || a.propertyCode.localeCompare(b.propertyCode))
    .slice(0, MAX);
}
