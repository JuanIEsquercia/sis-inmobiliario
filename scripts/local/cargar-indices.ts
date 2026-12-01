// Carga los valores de ICL (BCRA) e IPC (INDEC) en la base local — el
// mismo proceso que el cron diario /api/indices. Solo corre contra el
// entorno local: ver guard.ts.
//
// Uso: npm run local:indices
import { assertLocalEnvironment } from "./guard";

assertLocalEnvironment();

async function main() {
  const { actualizarValoresIndices } = await import("../../src/lib/indices-fuentes");
  const { prisma } = await import("../../src/lib/prisma");
  const resumen = await actualizarValoresIndices();
  console.table(resumen);
  await prisma.$disconnect();
  if (resumen.some((r) => !r.ok)) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
