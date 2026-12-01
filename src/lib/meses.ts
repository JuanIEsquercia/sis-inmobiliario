// Aritmética de meses sobre fechas guardadas a medianoche UTC. Módulo
// puro (sin base de datos) para poder usarlo desde lib/indices.ts y sus
// tests; lib/alquileres.ts lo reexporta.

export function addMonths(date: Date, months: number): Date {
  const año = date.getUTCFullYear();
  const mes = date.getUTCMonth();
  const dia = date.getUTCDate();

  // Día 1 del mes destino, para que normalizar el desborde de meses
  // (negativos o más de 12) no arrastre también el día.
  const destino = new Date(Date.UTC(año, mes + months, 1));
  const añoDestino = destino.getUTCFullYear();
  const mesDestino = destino.getUTCMonth();

  // Día 0 del mes siguiente = último día del mes destino.
  const diasDelMesDestino = new Date(Date.UTC(añoDestino, mesDestino + 1, 0)).getUTCDate();

  return new Date(
    Date.UTC(
      añoDestino,
      mesDestino,
      Math.min(dia, diasDelMesDestino),
      // La hora se conserva tal cual venía: estas fechas se guardan a
      // medianoche UTC, pero no es tarea de esta función decidirlo.
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}
