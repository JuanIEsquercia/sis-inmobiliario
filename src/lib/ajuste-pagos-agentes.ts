// Al bajar el monto de una comisión, a un agente le puede quedar pagado
// más de lo que ahora le corresponde. Si quien corrige el monto lo pide
// (ver actualizarMontoComisionAlquiler), se reducen sus pagos hasta el
// tope nuevo: primero el más nuevo, y un pago que queda en cero se borra.
// Todo en centavos (enteros), para no arrastrar errores de redondeo.

export interface PagoAjustable {
  id: number;
  role: string;
  centavos: number;
}

export interface PlanAjuste {
  borrar: number[];
  actualizar: { id: number; centavos: number }[];
}

export const aCentavos = (monto: number | string | { toString(): string }) => Math.round(Number(String(monto)) * 100);

// `pagos` tiene que venir ordenado del más nuevo al más viejo.
// `tope`: lo que le corresponde ahora a cada rol, en centavos. Un rol que
// no figura en `tope` no se toca.
export function planAjustePagos(pagos: PagoAjustable[], tope: Record<string, number>): PlanAjuste {
  const plan: PlanAjuste = { borrar: [], actualizar: [] };
  for (const [role, limite] of Object.entries(tope)) {
    const delRol = pagos.filter((p) => p.role === role);
    let sobrante = delRol.reduce((s, p) => s + p.centavos, 0) - limite;
    for (const p of delRol) {
      if (sobrante <= 0) break;
      if (p.centavos <= sobrante) {
        plan.borrar.push(p.id);
        sobrante -= p.centavos;
      } else {
        plan.actualizar.push({ id: p.id, centavos: p.centavos - sobrante });
        sobrante = 0;
      }
    }
  }
  return plan;
}
