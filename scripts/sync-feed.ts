// Sync del feed de Adinco a mano, contra la base del .env.
//   npm run sync                            -> feed en vivo
//   npm run sync -- --force                 -> feed en vivo aunque no haya cambiado
//   npm run sync -- --archivo <xml>         -> un XML guardado con `npm run respaldo` (siempre forzado)
// No respeta SYNC_ADINCO_APAGADO a propósito: es la vía manual para la
// ventana de migración.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { runSync } from "../src/lib/sync";
import { prisma } from "../src/lib/prisma";

async function main() {
  const i = process.argv.indexOf("--archivo");
  const archivo = i >= 0 ? process.argv[i + 1] : undefined;
  if (i >= 0 && !archivo) throw new Error("Falta la ruta del XML después de --archivo.");
  const xml = archivo ? readFileSync(archivo, "utf8") : undefined;
  if (archivo) console.log(`Importando ${archivo}`);
  const force = !!archivo || process.argv.includes("--force");
  const result = await runSync({
    xml,
    force,
    onProgress: (done, total) => {
      if (done % 10 === 0 || done === total) console.log(`  ...${done}/${total}`);
    },
  });

  if (result.skippedUnchanged) {
    console.log("Feed sin cambios (Last-Modified/ETag iguales) — nada que sincronizar.");
    return;
  }

  console.log(
    `Sync completo en ${result.durationMs}ms — creados: ${result.created}, actualizados: ${result.updated}, sin cambios: ${result.unchanged}, dados de baja: ${result.delisted}`
  );

  if (result.parseErrors.length > 0) {
    console.warn(`${result.parseErrors.length} aviso(s) no se pudieron parsear:`);
    for (const err of result.parseErrors) {
      console.warn(`  - ad #${err.index}: ${err.reason}`);
    }
  }
}

main()
  .catch((err) => {
    console.error("Error en la sincronización:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
