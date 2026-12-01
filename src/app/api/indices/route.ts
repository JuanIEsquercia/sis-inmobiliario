import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { timingSafeEqual } from "crypto";
import { actualizarValoresIndices } from "@/lib/indices-fuentes";

// Carga diaria de los valores de ICL (BCRA) e IPC (INDEC) — ver
// lib/indices-fuentes.ts. Solo guarda valores de índice: no aplica
// ninguna actualización a ningún contrato (eso es siempre con el botón y
// confirmación, desde Administraciones > Actualizaciones).
//
// La primera corrida carga toda la historia (~2.400 valores de ICL);
// después son unos pocos por día.
export const maxDuration = 120;

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// GET = cron de Vercel (ver vercel.json), autenticado con CRON_SECRET
// igual que /api/sync. El horario "30 21 * * *" es UTC = 18:30 de
// Argentina: después de las 16 h, cuando el INDEC publica el IPC.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET no configurado en el servidor" }, { status: 500 });
  }
  const provided = request.headers.get("authorization");
  if (!provided || !secretsMatch(provided, `Bearer ${cronSecret}`)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const resumen = await actualizarValoresIndices();
  revalidatePath("/backoffice/administraciones/actualizaciones");
  const huboError = resumen.some((r) => !r.ok);
  return NextResponse.json({ resumen }, { status: huboError ? 502 : 200 });
}
