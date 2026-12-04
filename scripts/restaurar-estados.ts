// Devuelve cada ficha al estado de una foto tomada con `foto-estados`
// (estado comercial y si está publicada). Es el paso que sigue a importar
// el XML de la ventana "todo Vigente": esa importación deja todas como
// disponibles y publicadas, y esto las vuelve a como estaban.
//
// - Sin --aplicar solo muestra qué cambiaría.
// - No toca las fichas cuyo estado alguien cambió en el backoffice
//   después de la foto (manda lo más nuevo).
// - Las fichas que no estaban en la foto (avisos nuevos) no se tocan.
// - Contra producción pide además --confirmar=<host> (scripts/destino.ts).
//
// Uso:
//   npm run restaurar-estados -- respaldos/estados/<foto>.json
//   npm run restaurar-estados -- respaldos/estados/<foto>.json --aplicar --confirmar=<host>
import "dotenv/config";
import { readFileSync } from "node:fs";
import { confirmarDestino } from "./destino";

const aplicar = process.argv.includes("--aplicar");
if (aplicar) confirmarDestino();

type Estado = "DISPONIBLE" | "RESERVADA" | "VENDIDA" | "ALQUILADA" | "SUSPENDIDA";
interface FilaFoto {
  externalId: string;
  code: string | null;
  status: Estado;
  isActive: boolean;
}

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const archivo = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!archivo) throw new Error("Falta el archivo de la foto (respaldos/estados/estados-reales-....json).");
  const foto = JSON.parse(readFileSync(archivo, "utf8")) as { tomadoEl: string; fichas: FilaFoto[] };
  const tomadoEl = new Date(foto.tomadoEl);
  const porId = new Map(foto.fichas.map((f) => [f.externalId, f]));

  const actuales = await prisma.listing.findMany({
    select: { id: true, externalId: true, code: true, status: true, isActive: true, statusChangedAt: true },
  });

  const cambios: { id: number; code: string | null; de: string; a: string; status: Estado; isActive: boolean }[] = [];
  const respetadas: string[] = [];
  let nuevas = 0;
  for (const a of actuales) {
    const f = porId.get(a.externalId);
    if (!f) {
      nuevas++;
      continue;
    }
    if (a.status === f.status && a.isActive === f.isActive) continue;
    if (a.statusChangedAt && a.statusChangedAt > tomadoEl) {
      respetadas.push(`${a.code ?? a.externalId} (${a.status}, cambiada en el backoffice)`);
      continue;
    }
    cambios.push({
      id: a.id,
      code: a.code,
      de: `${a.status}${a.isActive ? " publicada" : ""}`,
      a: `${f.status}${f.isActive ? " publicada" : ""}`,
      status: f.status,
      isActive: f.isActive,
    });
  }

  console.log(`Foto del ${tomadoEl.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short", hourCycle: "h23" })} · ${foto.fichas.length} fichas.`);
  console.log(`A restaurar: ${cambios.length} · respetadas (cambiadas después en el backoffice): ${respetadas.length} · sin foto (avisos nuevos): ${nuevas}`);
  for (const c of cambios) console.log(`  ${c.code ?? c.id}: ${c.de} → ${c.a}`);
  for (const r of respetadas) console.log(`  se respeta ${r}`);

  if (!aplicar) {
    console.log("\nNo se cambió nada. Para aplicar, agregar --aplicar.");
  } else if (cambios.length > 0) {
    await prisma.$transaction(
      async (tx) => {
        for (const c of cambios) {
          await tx.listing.update({ where: { id: c.id }, data: { status: c.status, isActive: c.isActive } });
        }
      },
      { timeout: 120000, maxWait: 15000 }
    );
    console.log(`\nListo: ${cambios.length} fichas restauradas.`);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
