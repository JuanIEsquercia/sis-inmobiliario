// Foto de los estados reales de las fichas, para la ventana "todo
// Vigente" en Adinco. SOLO LEE: no escribe en ninguna base.
//
// Guarda, por cada ficha, su estado comercial y si está publicada, y la
// cruza con un XML de Adinco tomado en el mismo momento (en el XML solo
// vienen las vigentes). Se toma ANTES de poner todo vigente en Adinco;
// después de importar todo, `restaurar-estados` devuelve cada ficha a lo
// que dice esta foto.
//
// Uso:
//   npm run respaldo                      (baja el XML actual)
//   npm run foto-estados -- respaldos/feed/<archivo>.xml
//
// Deja respaldos/estados/estados-reales-<fecha>.json (para restaurar) y
// .csv (para mirar en Excel), e informa las diferencias entre el XML y la
// base para revisarlas antes de la ventana.
import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseFeed } from "../src/lib/feed";

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const xmlPath = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!xmlPath) throw new Error("Falta el XML de Adinco (bajalo antes con npm run respaldo).");
  const enXml = new Set(parseFeed(readFileSync(xmlPath, "utf8")).listings.map((l) => l.externalId));

  const fichas = await prisma.listing.findMany({
    select: {
      id: true, externalId: true, code: true, addressSearch: true, operationType: true, propertyType: true, title: true,
      status: true, statusChangedAt: true, isActive: true, origin: true, priceAmount: true, priceCurrency: true,
    },
    orderBy: { id: "asc" },
  });
  const tomadoEl = new Date();
  const filas = fichas.map((f) => ({ ...f, priceAmount: f.priceAmount?.toString() ?? null, enXmlAdinco: enXml.has(f.externalId) }));

  mkdirSync("respaldos/estados", { recursive: true });
  const sello = tomadoEl.toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const base = `respaldos/estados/estados-reales-${sello}`;
  writeFileSync(`${base}.json`, JSON.stringify({ tomadoEl: tomadoEl.toISOString(), xml: xmlPath, fichas: filas }, null, 2));
  const cols = ["code", "status", "isActive", "enXmlAdinco", "operationType", "propertyType", "addressSearch", "title", "priceAmount", "priceCurrency", "origin", "externalId"] as const;
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  writeFileSync(`${base}.csv`, "\ufeff" + cols.join(";") + "\n" + filas.map((f) => cols.map((c) => esc(f[c])).join(";")).join("\n"));

  const porEstado: Record<string, number> = {};
  for (const f of filas) porEstado[f.status] = (porEstado[f.status] ?? 0) + 1;
  const vigenteAca = (f: (typeof filas)[number]) => f.status === "DISPONIBLE" || f.status === "RESERVADA";
  const linea = (f: (typeof filas)[number]) => `  ${f.code ?? "s/c"} · ${f.status} · ${f.addressSearch ?? f.title}`;

  console.log(`Foto guardada: ${base}.json / .csv`);
  console.log(`${filas.length} fichas:`, porEstado);
  console.log(`Publicadas en el sitio: ${filas.filter((f) => f.isActive).length} · vigentes en el XML de Adinco: ${enXml.size}`);
  const reportar = (titulo: string, lista: typeof filas) => {
    console.log(`\n${titulo}: ${lista.length}`);
    for (const f of lista) console.log(linea(f));
  };
  const sinFicha = [...enXml].filter((id) => !fichas.some((f) => f.externalId === id));
  console.log(`
En el XML de Adinco pero sin ficha acá: ${sinFicha.length}`);
  for (const id of sinFicha) console.log(`  aviso ${id}`);
  reportar("Vigentes en Adinco pero acá no disponibles", filas.filter((f) => f.enXmlAdinco && !vigenteAca(f)));
  reportar("Disponibles o reservadas acá pero no vigentes en Adinco", filas.filter((f) => !f.enXmlAdinco && vigenteAca(f) && f.origin === "ADINCO"));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
