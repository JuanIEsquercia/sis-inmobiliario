// Pone la publicación de cada ficha de acuerdo a su estado comercial
// (publicadaSegunEstado: Disponible o Reservada = publicada; Vendida,
// Alquilada o Suspendida = fuera del sitio). Corrige las fichas que
// quedaron desalineadas antes de que la regla fuera automática.
//
// - Fichas PROPIA: se alinean en los dos sentidos.
// - Fichas de Adinco: solo se despublican las vendidas, alquiladas o
//   suspendidas que sigan publicadas. Las que dicen Disponible o Reservada
//   pero no están publicadas casi siempre dejaron de venir en el feed (se
//   vendieron o se bajaron allá sin que nadie cambiara el estado acá): se
//   listan para revisarlas a mano, no se publican solas.
// - Sin --aplicar solo muestra qué cambiaría.
// - Contra producción pide además --confirmar=<host> (scripts/destino.ts).
//
// Uso:
//   npm run alinear-publicacion
//   npm run alinear-publicacion -- --aplicar --confirmar=<host>
import "dotenv/config";
import { confirmarDestino } from "./destino";
import { publicadaSegunEstado } from "../src/lib/propiedades";

const aplicar = process.argv.includes("--aplicar");
if (aplicar) confirmarDestino();

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const fichas = await prisma.listing.findMany({
    select: { id: true, code: true, title: true, origin: true, status: true, isActive: true },
    orderBy: { id: "asc" },
  });

  const cambios: { id: number; isActive: boolean; linea: string }[] = [];
  const aRevisar: string[] = [];
  for (const f of fichas) {
    const debe = publicadaSegunEstado(f.status);
    if (f.isActive === debe) continue;
    const linea = `${(f.code ?? `id ${f.id}`).padEnd(10)} ${f.origin.padEnd(7)} ${f.status.padEnd(11)} ${f.title.slice(0, 60)}`;
    if (f.origin === "PROPIA" || !debe) cambios.push({ id: f.id, isActive: debe, linea: `${debe ? "publicar  " : "despublicar"} ${linea}` });
    else aRevisar.push(linea);
  }

  console.log(`${fichas.length} fichas. A corregir: ${cambios.length} · de Adinco a revisar a mano: ${aRevisar.length}`);
  for (const c of cambios) console.log(`  ${c.linea}`);
  if (aRevisar.length) {
    console.log("\nDe Adinco, dicen Disponible/Reservada pero no están publicadas (no se tocan):");
    for (const r of aRevisar) console.log(`  ${r}`);
  }

  if (!aplicar) {
    console.log("\nNo se cambió nada. Para aplicar, agregar --aplicar.");
  } else if (cambios.length > 0) {
    await prisma.$transaction(
      async (tx) => {
        for (const c of cambios) await tx.listing.update({ where: { id: c.id }, data: { isActive: c.isActive } });
      },
      { timeout: 120000, maxWait: 15000 }
    );
    console.log(`\nListo: ${cambios.length} fichas corregidas.`);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
