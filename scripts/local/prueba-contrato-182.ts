// Crea en la base LOCAL una copia del contrato 83 (propiedad 182, Alberdi
// 1600 1°) tal como estaba en producción el 01/12/2026, para probar las
// actualizaciones automáticas y la reversión sin tocar producción:
//   - inicio 01/06/2026, 24 meses, $600.000, ICL trimestral;
//   - liquidaciones jun-dic 2026 saldadas antes del sistema con $600.000;
//   - dos actualizaciones cargadas a mano ese día, mal: +6,04% y +10%
//     ($636.240 y $699.864), sin fecha de vigencia; las liquidaciones de
//     ene-2027 en adelante con $699.864; próximo ajuste 01/03/2027.
// Lo correcto (verificado con arquiler.com): sep-26 $644.545, dic-26
// $683.499.
//
// Datos tomados de una lectura (solo lectura) de producción; este script
// no se conecta a producción. Si la copia ya existe la borra y la vuelve
// a crear, así la prueba se puede repetir.
//
// Uso: npm run local:prueba-182
import { assertLocalEnvironment } from "./guard";

assertLocalEnvironment();

const CODIGO = "9182";
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

async function main() {
  const { prisma } = await import("../../src/lib/prisma");
  const { buildPaymentSchedule } = await import("../../src/lib/alquileres");

  const admin = await prisma.profile.findFirst({ where: { email: "admin@local.test" } });
  if (!admin) throw new Error("Falta el admin local: correr npm run local:seed-admin");
  const icl = await prisma.indexType.upsert({ where: { code: "ICL" }, update: {}, create: { code: "ICL" } });
  const alquiler =
    (await prisma.concept.findFirst({ where: { isSystem: true } })) ??
    (await prisma.concept.create({ data: { name: "Alquiler", isSystem: true } }));

  // Borrar una copia anterior.
  const previa = await prisma.unit.findUnique({ where: { propertyCode: CODIGO }, include: { contracts: true } });
  if (previa) {
    for (const c of previa.contracts) {
      await prisma.indexation.deleteMany({ where: { contractId: c.id } });
      await prisma.payment.deleteMany({ where: { contractId: c.id } });
      await prisma.contract.delete({ where: { id: c.id } });
    }
    await prisma.unit.delete({ where: { id: previa.id } });
  }

  const unit = await prisma.unit.create({ data: { propertyCode: CODIGO, address: "Alberdi 1600 1° (copia de prueba del contrato 83)" } });
  const contract = await prisma.contract.create({
    data: {
      unitId: unit.id,
      paymentDueDay: 10,
      startDate: d("2026-06-01"),
      durationMonths: 24,
      endDate: d("2028-06-01"),
      rentAmount: "699864",
      currency: "ARS",
      status: "ACTIVO",
      isAdministered: true,
      managementFeePercent: "5",
      indexationFrequencyMonths: 3,
      indexTypeId: icl.id,
      lastIndexedAt: new Date("2026-12-01T19:46:39.027Z"),
      nextIndexationDueAt: d("2027-03-01"),
      createdById: admin.id,
    },
  });

  const periodos = buildPaymentSchedule(d("2026-06-01"), 24, 10);
  for (const p of periodos) {
    const due = p.dueDate;
    const saldada = due < d("2027-01-01");
    await prisma.payment.create({
      data: {
        contractId: contract.id,
        periodMonth: p.periodMonth,
        periodYear: p.periodYear,
        dueDate: due,
        currency: "ARS",
        status: saldada ? "PAGADO" : "PENDIENTE",
        saldadaPreSistema: saldada,
        paidAt: saldada ? due : null,
        paidAmount: saldada ? "600000" : null,
        items: { create: [{ conceptId: alquiler.id, amount: saldada ? "600000" : "699864" }] },
      },
    });
  }

  await prisma.indexation.create({
    data: { contractId: contract.id, appliedAt: new Date("2026-12-01T18:47:19.681Z"), previousAmount: "600000", newAmount: "636240", percentage: "6.04", indexTypeId: icl.id },
  });
  await prisma.indexation.create({
    data: { contractId: contract.id, appliedAt: new Date("2026-12-01T19:46:39.005Z"), previousAmount: "636240", newAmount: "699864", percentage: "10", indexTypeId: icl.id },
  });

  console.log(`Contrato de prueba creado: id ${contract.id} (código ${CODIGO}) → /backoffice/administraciones/${contract.id}`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
