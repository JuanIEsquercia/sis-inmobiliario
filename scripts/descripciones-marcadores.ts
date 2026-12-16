// Pasa los precios escritos a mano en las descripciones a marcadores
// ({precio}, {expensas}; ver src/lib/descripcion.ts), para que la
// descripción muestre siempre el precio actual de la ficha.
//
// Solo fichas propias: las de Adinco las pisa el sync con lo que manda
// Adinco.
//
// Dos pasos:
//   1. Revisar (NO escribe nada): arma un archivo con la propuesta, ficha
//      por ficha, en respaldos/descripciones/.
//        npm run descripciones-marcadores
//   2. Aplicar: guarda antes una copia de las descripciones originales
//      (para volver atrás) y escribe solo la descripción.
//        npm run descripciones-marcadores -- --aplicar --confirmar=<host>
//      Para dejar afuera fichas: --excluir=220,10,224 (códigos).
//      Para aplicar solo algunas: --solo=351,118.
//
// Solo se reemplazan los montos que COINCIDEN con el precio (o las
// expensas) de la ficha. Un precio escrito distinto puede ser viejo, o el
// de contado contra el financiado, o "con cochera": esos van a la sección
// "Para decidir" de la propuesta. Si el bueno es el de la ficha, se
// reemplaza igual con --usar-precio-de-la-ficha=220,10 (códigos).
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { confirmarDestino } from "./destino";

const APLICAR = process.argv.includes("--aplicar");
if (APLICAR) confirmarDestino();

function codigosDe(flag: string): Set<string> | null {
  const arg = process.argv.find((a) => a.startsWith(`--${flag}=`));
  if (!arg) return null;
  return new Set(arg.slice(flag.length + 3).split(",").map((c) => c.trim()).filter(Boolean));
}
const EXCLUIR = codigosDe("excluir") ?? new Set<string>();
const SOLO = codigosDe("solo");
const USAR_FICHA = codigosDe("usar-precio-de-la-ficha") ?? new Set<string>();

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const { proponerMarcadores, precioEnTexto, expensasEnTexto } = await import("../src/lib/descripcion");

  const fichas = await prisma.listing.findMany({
    where: { origin: "PROPIA", description: { not: null } },
    select: {
      id: true, code: true, isActive: true, status: true, description: true,
      priceAmount: true, priceCurrency: true, priceRaw: true, hidePrice: true,
      expenses: true, expensesApproximate: true,
      address: true, addressName: true, addressNumber: true, showExactAddress: true,
    },
    orderBy: { id: "asc" },
  });

  const conCambios: { id: number; code: string; antes: string; despues: string }[] = [];
  const lineas: string[] = [];
  const paraDecidir: string[] = [];
  let paraRevisar = 0;

  for (const f of fichas) {
    const code = f.code ?? `id ${f.id}`;
    if (SOLO && !SOLO.has(code)) continue;
    const usarFicha = USAR_FICHA.has(code);
    const r = proponerMarcadores(f.description!, f, { soloCoincidentes: !usarFicha });
    if (r.cambios.length === 0 && r.sinTocar.length === 0) continue;

    // Lo que se reemplazaría tomando el precio de la ficha como bueno: si
    // es más que lo que coincide, hay un precio escrito distinto.
    const conFicha = usarFicha ? r : proponerMarcadores(f.description!, f);
    const distintos = conFicha.cambios.filter((c) => !c.coincide);
    if (!usarFicha && distintos.length > 0) {
      paraDecidir.push(
        `- #${code} (${f.isActive ? "publicada" : "no publicada"}, ${f.status}): la ficha dice ${precioEnTexto(f)}; la descripción, "${distintos[0].linea}"`
      );
    }
    if (r.sinTocar.length > 0) paraRevisar++;
    const excluida = EXCLUIR.has(code);

    lineas.push(
      `## #${code} · ${f.isActive ? "publicada" : "no publicada"} · ${f.status} · precio de la ficha: ${precioEnTexto(f)}` +
        (f.expenses ? ` · expensas: ${expensasEnTexto(f)}` : "") +
        (usarFicha ? " · se usa el precio de la ficha" : "") +
        (excluida ? " · (EXCLUIDA)" : "")
    );
    for (const c of r.cambios) {
      lineas.push(`- ${c.coincide ? "" : "⚠ "}"${c.linea}" → ${c.antes} pasa a ${c.marcador}${c.coincide ? "" : " (se va a mostrar el precio de la ficha)"}`);
    }
    for (const s of r.sinTocar) lineas.push(`- queda escrito: "${s.linea}" (${s.texto}): no parece el precio, revisar a mano`);
    lineas.push("");

    if (r.cambios.length > 0 && !excluida) conCambios.push({ id: f.id, code, antes: f.description!, despues: r.texto });
  }

  const carpeta = join(process.cwd(), "respaldos", "descripciones");
  mkdirSync(carpeta, { recursive: true });
  const fecha = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

  const resumen =
    `Fichas propias con descripción: ${fichas.length}\n` +
    `Con montos a reemplazar: ${conCambios.length}${EXCLUIR.size ? ` (excluidas: ${EXCLUIR.size})` : ""}\n` +
    `Para decidir (precio escrito distinto al de la ficha): ${paraDecidir.length}\n` +
    `Con montos que quedan escritos (revisar a mano): ${paraRevisar}\n`;

  if (!APLICAR) {
    const archivo = join(carpeta, `propuesta-${fecha}.md`);
    const decidir = paraDecidir.length
      ? `## Para decidir\n\nEl precio escrito no coincide con el de la ficha. No se tocan salvo que se pasen en --usar-precio-de-la-ficha (si el bueno es el de la ficha); si el bueno es el escrito, hay que corregir el precio de la ficha.\n\n${paraDecidir.join("\n")}\n\n## Detalle por ficha\n\n`
      : "";
    writeFileSync(archivo, `# Propuesta: precios escritos → marcadores\n\n${resumen}\n${decidir}${lineas.join("\n")}`);
    console.log(resumen);
    console.log(`Propuesta en: ${archivo}`);
    console.log("No se escribió nada en la base. Para aplicar: --aplicar --confirmar=<host> (y --excluir=... si hace falta).");
    await prisma.$disconnect();
    return;
  }

  // Copia de lo que había, para volver atrás.
  const respaldo = join(carpeta, `antes-${fecha}.json`);
  writeFileSync(respaldo, JSON.stringify(conCambios.map(({ id, code, antes }) => ({ id, code, description: antes })), null, 1));
  console.log(`Respaldo de las descripciones originales: ${respaldo}`);

  let hechas = 0;
  for (const c of conCambios) {
    await prisma.listing.update({ where: { id: c.id }, data: { description: c.despues } });
    hechas++;
  }
  console.log(resumen);
  console.log(`Aplicado: ${hechas} descripciones actualizadas.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
