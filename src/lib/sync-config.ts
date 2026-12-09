// Después del corte (diciembre 2026) todas las fichas son propias y el
// sync no las toca (ver processListing). Queda encendido solo el botón
// "Sincronizar ahora" del backoffice, mientras el equipo termina de
// dejar de cargar en Adinco: trae únicamente las propiedades NUEVAS que
// se carguen allá. El cron diario no vuelve (no está en vercel.json y el
// GET de /api/sync responde apagado). Cuando nadie cargue más en Adinco,
// las fichas que hayan entrado así se pasan a propias y esto vuelve a
// true para siempre.
export const SYNC_ADINCO_APAGADO = false;
export const SYNC_ADINCO_AUTOMATICO = false;
