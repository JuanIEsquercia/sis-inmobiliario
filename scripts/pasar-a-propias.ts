// Corte con Adinco: pasa TODAS las fichas de origen Adinco a propias, de
// una vez y sin tocar ningún dato. Se conserva todo lo que vino de Adinco
// (descripción, características, estados, propietario, responsable,
// direcciones, el aviso original en rawData) y TODAS las fotos.
//
// A diferencia del botón "Pasar a ficha propia" de la ficha, no borra las
// fotos sin copia propia: por eso antes hay que correr
//   npm run copiar-fotos -- --todas --confirmar=<host>
// y este script se niega a seguir si queda alguna foto que dependa de
// Adinco (salvo --aceptar-fotos-sin-copia, que las deja como están).
//
// Desde el pase, el sync (apagado igual) ya no las tocaría y se editan
// completas desde el backoffice.
//
// Uso:
//   npm run pasar-a-propias                                   (muestra qué haría)
//   npm run pasar-a-propias -- --aplicar --confirmar=<host>    (aplica)
import "dotenv/config";
import { confirmarDestino } from "./destino";

const aplicar = process.argv.includes("--aplicar");
const aceptarSinCopia = process.argv.includes("--aceptar-fotos-sin-copia");
if (aplicar) confirmarDestino();

async function main() {
  const { prisma } = await import("../src/lib/prisma");

  const [adinco, propias, publicadas, sinCopia] = await Promise.all([
    prisma.listing.count({ where: { origin: "ADINCO" } }),
    prisma.listing.count({ where: { origin: "PROPIA" } }),
    prisma.listing.count({ where: { origin: "ADINCO", isActive: true } }),
    prisma.listingImage.findMany({
      where: { storagePath: null, listing: { origin: "ADINCO" } },
      select: { listing: { select: { code: true } } },
    }),
  ]);
  const fichasSinCopia = [...new Set(sinCopia.map((f) => f.listing.code ?? "s/c"))];

  console.log(`Fichas de Adinco: ${adinco} (${publicadas} publicadas) · ya propias: ${propias}`);
  console.log(`Fotos sin copia propia: ${sinCopia.length}${fichasSinCopia.length ? ` en las fichas ${fichasSinCopia.join(", ")}` : ""}`);

  if (sinCopia.length > 0 && !aceptarSinCopia) {
    console.log("\nQuedan fotos que dependen de Adinco: correr antes copiar-fotos con --todas. No se cambió nada.");
    process.exitCode = 1;
  } else if (!aplicar) {
    console.log("\nNo se cambió nada. Para aplicar, agregar --aplicar.");
  } else {
    const r = await prisma.listing.updateMany({ where: { origin: "ADINCO" }, data: { origin: "PROPIA" } });
    console.log(`\nListo: ${r.count} fichas pasadas a propias. Datos y fotos sin cambios.`);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
