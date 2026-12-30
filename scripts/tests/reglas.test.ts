// Pruebas de las funciones puras (sin base de datos): turnos y estados
// de visitas, códigos de propiedad y reparto de características de Adinco.
// Uso: npm test
import assert from "node:assert/strict";
import * as R from "../../src/lib/visit-rules";
import { normalizarCodigo, codigoMaximo, codigoDeUnidad, unidadDelCodigo, condicionesDeCodigo } from "../../src/lib/property-codes";
import { clasificarCaracteristicas } from "../../src/lib/property-features";
import * as P from "../../src/lib/planilla-adinco";
import { compararDirecciones } from "../../src/lib/vinculacion";
import { publicAddress } from "../../src/lib/format";
import * as E from "../../src/lib/eventos";
import * as M from "../../src/lib/metricas-periodo";
import * as I from "../../src/lib/indices";
import * as N from "../../src/lib/navegacion";
import * as D from "../../src/lib/descripcion";
import * as PL from "../../src/lib/plantilla-descripcion";
import { revisarCoherencia } from "../../src/lib/coherencia-descripcion";
import { armarRendicion, filaDeRendicion, type LiquidacionParaRendir } from "../../src/lib/rendicion";
import { planFotosDesdeAdinco } from "../../src/lib/fotos-adinco";
import * as IM from "../../src/lib/imputacion";
import * as PC from "../../src/lib/periodo-caja";
import { planAjustePagos, aCentavos } from "../../src/lib/ajuste-pagos-agentes";

let n = 0;
const t = (nombre: string, fn: () => void) => { fn(); n++; console.log("OK ", nombre); };

t("30 turnos de 07:00 a 21:30", () => {
  assert.equal(R.TURNOS.length, 30);
  assert.equal(R.TURNOS[0], "07:00");
  assert.equal(R.TURNOS.at(-1), "21:30");
});
t("fin de turno", () => { assert.equal(R.finDeTurno("21:30"), "22:00"); assert.equal(R.finDeTurno("09:30"), "10:00"); });
t("turno inválido", () => { assert.ok(!R.esTurnoValido("06:30")); assert.ok(!R.esTurnoValido("22:00")); assert.ok(!R.esTurnoValido("10:15")); });
t("inicio de turno en hora argentina", () => assert.equal(R.inicioDelTurno("2026-11-25", "21:30").toISOString(), "2026-11-26T00:30:00.000Z"));
t("día argentino a la noche (UTC ya es mañana)", () => assert.equal(R.diaArgentina(new Date("2026-11-26T01:00:00Z")), "2026-11-25"));
t("día válido", () => { assert.ok(R.esDiaValido("2026-02-28")); assert.ok(!R.esDiaValido("2026-02-30")); assert.ok(!R.esDiaValido("hoy")); });

const v = (status: R.EstadoVisita, keyLocation: R.UbicacionLlave, devuelta = false, confirmada = false) => ({
  status, keyLocation, devueltaAt: devuelta ? new Date() : null, returnConfirmedAt: confirmada ? new Date() : null,
});
t("inmobiliaria: pedida -> retirar o cancelar", () => assert.deepEqual(R.accionesPosibles(v("PEDIDA", "INMOBILIARIA")), ["retirar", "cancelar"]));
t("contacto: pedida -> coordinar o cancelar", () => assert.deepEqual(R.accionesPosibles(v("PEDIDA", "CONTACTO")), ["coordinar", "cancelar"]));
t("contacto: no se puede marcar hecha sin coordinar", () => assert.ok(!R.puede(v("PEDIDA", "CONTACTO"), "realizar")));
t("retirada -> realizar o cancelar", () => assert.deepEqual(R.accionesPosibles(v("RETIRADA", "INMOBILIARIA")), ["realizar", "cancelar"]));
t("realizada inmobiliaria -> devolver", () => assert.deepEqual(R.accionesPosibles(v("REALIZADA", "INMOBILIARIA")), ["devolver"]));
t("realizada contacto -> nada (no hay devolución)", () => assert.deepEqual(R.accionesPosibles(v("REALIZADA", "CONTACTO")), []));
t("devuelta sin confirmar -> confirmar", () => assert.deepEqual(R.accionesPosibles(v("DEVUELTA", "INMOBILIARIA", true)), ["confirmarDevolucion"]));
t("devuelta y confirmada -> nada", () => assert.deepEqual(R.accionesPosibles(v("DEVUELTA", "INMOBILIARIA", true, true)), []));
t("cancelada con llave devuelta -> confirmar", () => assert.deepEqual(R.accionesPosibles(v("CANCELADA", "INMOBILIARIA", true)), ["confirmarDevolucion"]));
t("llave afuera", () => {
  assert.ok(R.llaveAfuera({ ...v("REALIZADA", "INMOBILIARIA"), retiradaAt: new Date() }));
  assert.ok(!R.llaveAfuera({ ...v("DEVUELTA", "INMOBILIARIA", true), retiradaAt: new Date() }));
  assert.ok(!R.llaveAfuera({ ...v("PEDIDA", "INMOBILIARIA"), retiradaAt: null }));
});

t("normalizar código", () => {
  assert.equal(normalizarCodigo("GARC1-359"), "359");
  assert.equal(normalizarCodigo("garc1-0359"), "359");
  assert.equal(normalizarCodigo(" 42 "), "42");
  assert.equal(normalizarCodigo("sin código"), null);
  assert.equal(normalizarCodigo("4/Lote 2 Mz 3"), "4");
  assert.equal(normalizarCodigo("GARC1-120/9° B"), "120");
});
t("código de lote o departamento", () => {
  assert.equal(codigoDeUnidad("GARC1-4", "  Lote 2   Mz 3 "), "4/Lote 2 Mz 3");
  assert.equal(codigoDeUnidad("120", "9° B / cochera"), "120/9° B - cochera");
  assert.equal(unidadDelCodigo("4/Lote 2 Mz 3"), "Lote 2 Mz 3");
  assert.equal(unidadDelCodigo("4"), null);
  assert.equal(unidadDelCodigo(null), null);
});
t("código máximo ignora relleno y basura", () => assert.equal(codigoMaximo(["0", "1", "GARC1-392", "388", null, "abc"]), 392));
t("clasificar características de Adinco", () => {
  const r = clasificarCaracteristicas(["Electricidad", "Servicio de limpieza"], ["Pileta", "Balcón Terraza", "Jardín trasero", "Vidriera", "Lavadero"]);
  assert.deepEqual(r.services, ["Electricidad", "Limpieza"]);
  assert.deepEqual(r.installations, ["Balcón terraza", "Lavadero"]);
  assert.deepEqual(r.buildingAmenities, ["Pileta", "Jardín"]);
  assert.deepEqual(r.otherData, ["Vidriera"]);
});
t("planilla: precios", () => {
  assert.deepEqual(P.precioDesdeAdinco("$ 1.300.000"), { amount: 1300000, currency: "ARS" });
  assert.deepEqual(P.precioDesdeAdinco("U$D 75.000"), { amount: 75000, currency: "USD" });
  assert.equal(P.precioDesdeAdinco("Consultar precio"), null);
  assert.equal(P.precioDesdeAdinco("$ 1"), null);
});
t("planilla: superficies, enteros y ubicación", () => {
  assert.equal(P.superficie("35 m2"), 35);
  assert.equal(P.superficie("2 ha"), 20000);
  assert.equal(P.superficie("-"), null);
  assert.equal(P.entero("+ 5"), 5);
  assert.equal(P.entero("Monoamb."), 0);
  assert.equal(P.entero("5 años"), 5);
  assert.deepEqual(P.ubicacion("Centro, Corrientes, Corrientes"), { neighborhood: "Centro", city: "Corrientes", region: "Corrientes" });
  assert.deepEqual(P.ubicacion("San Luis del Palmar, Corrientes"), { neighborhood: null, city: "San Luis del Palmar", region: "Corrientes" });
});
t("planilla: estados", () => {
  assert.equal(P.estadoDesdeAdinco("Vigente"), "DISPONIBLE");
  assert.equal(P.estadoDesdeAdinco("Alquilado Incompleta"), "ALQUILADA");
  assert.equal(P.estadoDesdeAdinco("Vigente Incompleta"), "SUSPENDIDA");
  assert.equal(P.estadoDesdeAdinco("Borrador"), "SUSPENDIDA");
  assert.equal(P.estadoDesdeAdinco("Otro"), null);
});
t("planilla: propietario descarta emails de la inmobiliaria y de relleno", () => {
  assert.deepEqual(P.propietario("Jorge  Lucki", "garciajpropiedades@gmail.com", "3794929092"), { firstName: "Jorge", lastName: "Lucki", email: null, phone: "3794929092" });
  assert.equal(P.propietario("Sergio Ricer", "nomail@gmail.com", "-")?.email, null);
  assert.equal(P.propietario("Laura Vischi", "DraVischi@yahoo.com.ar", "-")?.email, "dravischi@yahoo.com.ar");
  assert.equal(P.propietario("-", "-", "-"), null);
});
t("planilla: fila completa y operación deducida", () => {
  const fila = (estado: string, precio: string) =>
    ["6348356", "2025-05-16 16:13:24", "garc1-084", estado, "Jose Ramon Vidal 1768", "Corrientes, Corrientes, Corrientes", "Juan  Ignacio", "Departamento", "35 m2", "-", "-", "5 años", "Monoamb.", "-", "-", "-", "-", "-", "-", precio, "-", "-", "-", "-"];
  const a = P.leerFila(fila("Alquilado", "U$D 500"));
  assert.ok(!("error" in a));
  if (!("error" in a)) {
    assert.equal(a.code, "84");
    assert.equal(a.operationType, "For Rent");
    assert.equal(a.operacionDeducida, false);
    assert.equal(a.rooms, 0);
    assert.equal(a.responsable, "Juan Ignacio");
  }
  const s = P.leerFila(fila("Suspendido", "U$D 90.000"));
  assert.ok(!("error" in s) && s.operationType === "For Sale" && s.operacionDeducida);
  assert.ok("error" in P.leerFila(fila("Raro", "-")));
});
t("planilla: altura de la dirección", () => {
  assert.equal(P.alturaDeDireccion("Lavalle 1170 1° 3"), "1170");
  assert.equal(P.alturaDeDireccion("Avenida Independencia 4600"), "4600");
  assert.equal(P.alturaDeDireccion("Ruta 12 Y Avenida Libertad"), "12");
  assert.equal(P.alturaDeDireccion("Belgrano"), null);
});
t("dirección pública: exacta o aproximada", () => {
  const base = { address: "Lavalle 1170 1° 3", addressName: "Lavalle", addressNumber: "1170" };
  assert.equal(publicAddress({ ...base, showExactAddress: true }), "Lavalle 1170 1° 3");
  assert.equal(publicAddress({ ...base, showExactAddress: false }), "Lavalle al 1100");
  assert.equal(publicAddress({ ...base, addressNumber: "85", showExactAddress: false }), "Lavalle");
  assert.equal(publicAddress({ ...base, addressNumber: null, showExactAddress: false }), "Lavalle");
});
t("vinculación: comparar direcciones del Historial con la ficha", () => {
  assert.equal(compararDirecciones("Gdor Gallino 285", "Gobernador Gallino 285 2°"), "coincide");
  assert.equal(compararDirecciones("AVENIDA INDEPENDENCIA 4159 / 4163", "Avenida Independencia 4159"), "coincide");
  assert.equal(compararDirecciones("Junin 342 primer piso", "Junin 342 1°"), "coincide");
  assert.equal(compararDirecciones("Cordoba 1050 EDIFICIO ALMERIA", "Cordoba 1050"), "coincide");
  assert.equal(compararDirecciones("328 VIVIENDAS MANZANA K CASA 134", "328 Viviendas"), "coincide");
  assert.equal(compararDirecciones("Junin 1336", "Junin 2062"), "distinta");
  assert.equal(compararDirecciones("LAVALLE 1170", "Lavalle 1100 1°"), "distinta");
  assert.equal(compararDirecciones("lavalle 1202", "Mendoza Esquina Lavalle"), "parecida");
  assert.equal(compararDirecciones("Bonaire - amoblado", "Belgrano 1468"), "distinta");
  assert.equal(compararDirecciones(null, "Belgrano 1468"), "distinta");
});

// --- Métricas del sitio (src/lib/eventos.ts, src/lib/metricas.ts) ---
const origen = (ref: string | null, utm?: string) =>
  E.clasificarOrigen({ referrerHost: E.hostDeReferrer(ref), utmSource: utm, hostPropio: "garciapropiedades.com.ar" });
t("origen: buscadores", () => {
  assert.equal(origen("https://www.google.com/"), "google");
  assert.equal(origen("https://www.google.com.ar/"), "google");
  assert.equal(origen("https://www.bing.com/search?q=x"), "bing");
  assert.equal(origen("https://duckduckgo.com/"), "otro-buscador");
});
t("origen: IA antes que su buscador", () => {
  assert.equal(origen("https://gemini.google.com/app"), "gemini");
  assert.equal(origen("https://copilot.microsoft.com/"), "copilot");
  assert.equal(origen("https://chatgpt.com/"), "chatgpt");
  assert.equal(origen("https://www.perplexity.ai/search"), "perplexity");
  assert.equal(origen("https://claude.ai/chat/1"), "claude");
});
t("origen: utm manda sobre la procedencia", () => {
  assert.equal(origen(null, "chatgpt.com"), "chatgpt");
  assert.equal(origen("https://www.google.com/", "ig"), "instagram");
  assert.equal(origen(null, "campania-rara"), "otro");
});
t("origen: redes, directo y otros", () => {
  assert.equal(origen("https://l.instagram.com/"), "instagram");
  assert.equal(origen("https://m.facebook.com/"), "facebook");
  assert.equal(origen(null), "directo");
  assert.equal(origen("https://www.garciapropiedades.com.ar/propiedades"), "directo");
  assert.equal(origen("https://zonaprop.com.ar/"), "otro");
  assert.equal(origen("android-app://com.google.android.gm"), "directo");
  assert.equal(E.hostDeReferrer("no es url"), null);
});
t("dispositivo", () => {
  assert.equal(E.detectarDispositivo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"), "mobile");
  assert.equal(E.detectarDispositivo("Mozilla/5.0 (Linux; Android 14; SM-A146M) Chrome/120 Mobile Safari/537.36"), "mobile");
  assert.equal(E.detectarDispositivo("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36"), "desktop");
  assert.equal(E.detectarDispositivo("Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 Chrome/120 Safari/537.36"), "tablet");
  assert.equal(E.detectarDispositivo("Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) Mobile/15E148"), "tablet");
  assert.equal(E.detectarDispositivo(null), "desktop");
});
t("sistema", () => {
  assert.equal(E.detectarSistema("Mozilla/5.0 (Linux; Android 14; SM-A146M) Chrome/120 Mobile Safari/537.36"), "android");
  assert.equal(E.detectarSistema("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"), "ios");
  assert.equal(E.detectarSistema("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"), "windows");
  assert.equal(E.detectarSistema("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15"), "macos");
  assert.equal(E.detectarSistema("Mozilla/5.0 (X11; Linux x86_64) Firefox/120.0"), "linux");
  assert.equal(E.detectarSistema(null), "otro");
});
t("bots", () => {
  assert.ok(E.esBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"));
  assert.ok(E.esBot("facebookexternalhit/1.1"));
  assert.ok(E.esBot("WhatsApp/2.23.20.0"));
  assert.ok(E.esBot("Mozilla/5.0 HeadlessChrome/120.0"));
  assert.ok(E.esBot(null));
  assert.ok(E.esBot("curl/8.4.0"));
  assert.ok(!E.esBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"));
  assert.ok(!E.esBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Instagram 300.0"));
});
t("filtros: solo los conocidos y con valor", () => {
  assert.deepEqual(E.limpiarFiltros({ operacion: "For Sale", tipo: "", page: "2", utm_source: "x", calle: "  Junín " }), {
    operacion: "For Sale",
    calle: "Junín",
  });
  assert.equal(E.limpiarFiltros({ page: "3" }), null);
  assert.equal(E.limpiarFiltros({ aptoCredito: "false" }), null);
  assert.equal(E.limpiarFiltros(null), null);
  assert.equal(E.limpiarFiltros({ calle: "x".repeat(500) })!.calle!.length, 80);
});
t("clave de búsqueda estable", () =>
  assert.equal(E.claveBusqueda({ tipo: "Casa", operacion: "For Rent" }), E.claveBusqueda({ operacion: "For Rent", tipo: "Casa" })));
t("validar evento", () => {
  const base = { v: "123e4567-e89b-12d3-a456-426614174000", p: "/propiedades" };
  assert.equal(E.validarEvento({ ...base, t: "VISITA", r: "https://www.google.com/x?q=1" })?.referrerHost, "google.com");
  assert.equal(E.validarEvento({ ...base, t: "BORRAR_TODO" }), null);
  assert.equal(E.validarEvento({ ...base, t: "VISITA", v: "corto" }), null);
  assert.equal(E.validarEvento({ ...base, t: "VISITA", p: "https://otro.com" }), null);
  assert.equal(E.validarEvento({ ...base, t: "VISITA", p: "//otro.com" }), null);
  assert.equal(E.validarEvento({ ...base, t: "VISTA_FICHA" }), null, "ficha sin propiedad");
  assert.equal(E.validarEvento({ ...base, t: "VISTA_FICHA", l: "12" }), null, "id no numérico");
  assert.equal(E.validarEvento({ ...base, t: "VISTA_FICHA", l: 12 })?.listingId, 12);
  assert.equal(E.validarEvento({ ...base, t: "BUSQUEDA", f: { page: "2" } }), null, "búsqueda sin filtros");
  const b = E.validarEvento({ ...base, t: "BUSQUEDA", f: { tipo: "Casa" }, n: 0 });
  assert.deepEqual(b?.filtros, { tipo: "Casa" });
  assert.equal(b?.resultados, 0);
  assert.equal(E.validarEvento({ ...base, t: "CLIC_WHATSAPP", n: 5 })?.resultados, null, "resultados solo en búsquedas");
});
t("período: últimos 7 días en hora argentina", () => {
  const p = M.resolverPeriodo("7", new Date("2026-11-30T02:00:00Z")); // 29/11 23:00 en Argentina
  assert.equal(p.dias.length, 7);
  assert.equal(p.dias.at(-1), "2026-11-29");
  assert.equal(p.desde.toISOString(), "2026-11-23T03:00:00.000Z");
  assert.equal(p.hasta.toISOString(), "2026-11-30T03:00:00.000Z");
});
t("período: mes puntual y valor inválido", () => {
  const p = M.resolverPeriodo("2026-10", new Date("2026-11-30T12:00:00Z"));
  assert.equal(p.dias.length, 31);
  assert.equal(p.desde.toISOString(), "2026-10-01T03:00:00.000Z");
  assert.equal(p.hasta.toISOString(), "2026-11-01T03:00:00.000Z");
  const dic = M.resolverPeriodo("2026-12", new Date("2026-12-05T12:00:00Z"));
  assert.equal(dic.dias.length, 5, "el mes en curso llega hasta hoy");
  assert.equal(dic.hasta.toISOString(), "2027-01-01T03:00:00.000Z");
  assert.equal(M.resolverPeriodo("cualquier cosa").clave, "30");
});

// --- Actualizaciones por ICL / IPC (src/lib/indices.ts) ---
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
// Niveles reales del IPC (INDEC, base dic-2016) y del ICL (BCRA).
const IPC: Record<string, string> = {
  "2025-11-01": "9841.3581", "2025-12-01": "10121.3715", "2026-01-01": "10413.0309", "2026-02-01": "10714.6255",
  "2026-03-01": "11077.0608", "2026-04-01": "11363.0904", "2026-07-01": "12076.3937", "2026-08-01": "12276.766",
};
const ICL: Record<string, string> = {
  "2026-01-01": "29.39", "2026-05-01": "32.13", "2026-06-01": "33.27", "2026-09-01": "35.74", "2026-12-01": "37.90",
};
const valores = (tabla: Record<string, string>) => (f: Date) => tabla[I.claveFecha(f)];

t("ICL: ejemplo de arquiler (cuatrimestral desde ene-26, $100.000)", () => {
  const a = I.calcularAjuste("100000", ICL["2026-01-01"], ICL["2026-05-01"]);
  assert.equal(a.montoNuevo, "109323");
  assert.equal(a.porcentaje, "9.32");
  const b = I.calcularAjuste(a.montoNuevo, ICL["2026-05-01"], ICL["2026-09-01"]);
  assert.equal(b.montoNuevo, "121606");
  assert.equal(b.porcentaje, "11.24");
});
t("ICL: contrato 83 (prop. 182) trimestral desde jun-26, $600.000 — igual que arquiler", () => {
  const sep = I.proponerAjuste({ codigo: "ICL", startDate: d("2026-06-01"), frecuenciaMeses: 3, fechaAjuste: d("2026-09-01"), montoActual: "600000", valorEn: valores(ICL) });
  assert.ok(sep.estado === "lista");
  assert.equal(I.claveFecha(sep.inicioPeriodo), "2026-06-01");
  assert.equal(sep.montoNuevo, "644545");
  assert.equal(sep.porcentaje, "7.42");
  const dic = I.proponerAjuste({ codigo: "ICL", startDate: d("2026-06-01"), frecuenciaMeses: 3, fechaAjuste: d("2026-12-01"), montoActual: sep.montoNuevo, valorEn: valores(ICL) });
  assert.ok(dic.estado === "lista");
  assert.equal(I.claveFecha(dic.inicioPeriodo), "2026-09-01");
  assert.equal(dic.montoNuevo, "683499");
  assert.equal(dic.porcentaje, "6.04");
});
t("IPC: el redondeo coincide con arquiler usando el mes real (su regla, para validar la cuenta)", () => {
  const may = I.calcularAjuste("100000", IPC["2025-12-01"], IPC["2026-04-01"]);
  assert.equal(may.montoNuevo, "112268");
  const sep = I.calcularAjuste(may.montoNuevo, IPC["2026-04-01"], IPC["2026-08-01"]);
  assert.equal(sep.montoNuevo, "121295");
});
t("IPC: nuestra regla usa los índices publicados (mes de ajuste − 2)", () => {
  const f = I.fechasDeIndice("IPC", d("2026-01-01"), d("2026-05-01"));
  assert.equal(I.claveFecha(f.base), "2025-11-01");
  assert.equal(I.claveFecha(f.final), "2026-03-01");
  assert.deepEqual(I.mesesIPCIncluidos(f.base, f.final).map(I.claveFecha), ["2025-12-01", "2026-01-01", "2026-02-01", "2026-03-01"]);
  const may = I.proponerAjuste({ codigo: "IPC", startDate: d("2026-01-01"), frecuenciaMeses: 4, fechaAjuste: d("2026-05-01"), montoActual: "100000", valorEn: valores(IPC) });
  assert.ok(may.estado === "lista");
  assert.equal(may.montoNuevo, "112556");
  const sep = I.proponerAjuste({ codigo: "IPC", startDate: d("2026-01-01"), frecuenciaMeses: 4, fechaAjuste: d("2026-09-01"), montoActual: may.montoNuevo, valorEn: valores(IPC) });
  assert.ok(sep.estado === "lista");
  assert.equal(sep.montoNuevo, "122710");
});
t("IPC: el día del mes no cambia qué índices se usan", () => {
  const f = I.fechasDeIndice("IPC", d("2026-01-15"), d("2026-05-15"));
  assert.equal(I.claveFecha(f.base), "2025-11-01");
  assert.equal(I.claveFecha(f.final), "2026-03-01");
});
t("falta un índice: avisa cuál y no calcula", () => {
  // Ajuste nov-26 desde jul-26: necesita IPC de may-26 (base) y sep-26 (final), que no están en la tabla.
  const p = I.proponerAjuste({ codigo: "IPC", startDate: d("2026-07-01"), frecuenciaMeses: 4, fechaAjuste: d("2026-11-01"), montoActual: "100000", valorEn: valores(IPC) });
  assert.ok(p.estado === "faltaIndice");
  assert.deepEqual(p.faltan.map(I.claveFecha), ["2026-05-01", "2026-09-01"]);
});
t("inicio del período sale del cronograma (fin de mes no se corre)", () => {
  assert.equal(I.claveFecha(I.inicioDelPeriodo(d("2026-01-31"), 1, d("2026-02-28"))), "2026-01-31");
  assert.equal(I.claveFecha(I.inicioDelPeriodo(d("2026-01-31"), 1, d("2026-03-31"))), "2026-02-28");
  assert.equal(I.claveFecha(I.inicioDelPeriodo(d("2026-06-01"), 3, d("2026-12-01"))), "2026-09-01");
  // Fecha fuera del cronograma (editada a mano): se resta la frecuencia.
  assert.equal(I.claveFecha(I.inicioDelPeriodo(d("2026-06-01"), 3, d("2026-12-10"))), "2026-09-10");
});
t("siguiente corte sale del cronograma", () => {
  assert.equal(I.claveFecha(I.siguienteCorte(d("2026-01-31"), 1, d("2026-02-28"))), "2026-03-31");
  assert.equal(I.claveFecha(I.siguienteCorte(d("2026-06-01"), 3, d("2026-09-01"))), "2026-12-01");
  assert.equal(I.claveFecha(I.siguienteCorte(d("2026-06-01"), 3, d("2026-09-10"))), "2026-12-10");
});
t("redondeo a pesos: mitad para arriba, sin errores de coma flotante", () => {
  assert.equal(I.calcularAjuste("1", "2", "3").montoNuevo, "2"); // 1,5 → 2
  assert.equal(I.calcularAjuste("100000", "1", "1.000005").montoNuevo, "100001"); // 100000,5 → 100001
  assert.equal(I.calcularAjuste("100000", "1", "1.0000049").montoNuevo, "100000");
  assert.equal(I.calcularAjuste("636240.00", "35.74", "37.90").coeficiente, "1.0604364857");
});

// Navegación: "Volver" a la pantalla de origen.
t("desde: solo rutas internas del backoffice", () => {
  assert.equal(N.desdeSeguro("/backoffice/administraciones/morosidad"), "/backoffice/administraciones/morosidad");
  assert.equal(N.desdeSeguro("/backoffice#pendientes-cobro"), "/backoffice#pendientes-cobro");
  assert.equal(N.desdeSeguro(["/backoffice", "/otro"]), "/backoffice");
  assert.equal(N.desdeSeguro("https://malo.com"), null);
  assert.equal(N.desdeSeguro("//malo.com/backoffice"), null);
  assert.equal(N.desdeSeguro("/backoffice//malo.com"), null);
  assert.equal(N.desdeSeguro("/backofficex"), null);
  assert.equal(N.desdeSeguro("javascript:alert(1)"), null);
  assert.equal(N.desdeSeguro(undefined), null);
});
t("conDesde: agrega el parámetro respetando query y ancla", () => {
  assert.equal(N.conDesde("/backoffice/administraciones/5", null), "/backoffice/administraciones/5");
  assert.equal(
    N.conDesde("/backoffice/administraciones/5", "/backoffice/administraciones/liquidaciones?mes=11&anio=2026"),
    "/backoffice/administraciones/5?desde=%2Fbackoffice%2Fadministraciones%2Fliquidaciones%3Fmes%3D11%26anio%3D2026"
  );
  assert.equal(N.conDesde("/backoffice/x?a=1#sec", "/backoffice"), "/backoffice/x?a=1&desde=%2Fbackoffice#sec");
});
t("ida y vuelta: el desde anidado sobrevive", () => {
  const contrato = N.conDesde("/backoffice/administraciones/5", "/backoffice/administraciones/morosidad");
  const liq = N.conDesde("/backoffice/administraciones/5/liquidaciones/9", contrato);
  const desde = new URL(liq, "http://x").searchParams.get("desde");
  assert.equal(desde, contrato);
  assert.deepEqual(N.destinoVolver(desde, { href: "/", label: "x" }), { href: contrato, label: "Contrato N° 5" });
});
t("etiquetas de origen", () => {
  assert.equal(N.etiquetaDeRuta("/backoffice/administraciones/liquidaciones?mes=11&anio=2026&q=juan"), "Liquidaciones nov 2026");
  assert.equal(N.etiquetaDeRuta("/backoffice/administraciones/liquidaciones"), "Liquidaciones");
  assert.equal(N.etiquetaDeRuta("/backoffice/administraciones?q=juan"), "Contratos (búsqueda)");
  assert.equal(N.etiquetaDeRuta("/backoffice/administraciones/actualizaciones#contratos-por-vencer"), "Actualizaciones");
  assert.equal(N.etiquetaDeRuta("/backoffice#pendientes-cobro"), "Panel");
  assert.equal(N.etiquetaDeRuta("/backoffice/clientes/12"), "Ficha del cliente");
  assert.equal(N.etiquetaDeRuta("/backoffice/caja"), "Movimientos");
  assert.equal(N.etiquetaDeRuta("/backoffice/caja/administracion"), "Comisión de administración");
  assert.equal(N.etiquetaDeRuta("/backoffice/caja/ventas/7"), "Venta");
  assert.equal(N.etiquetaDeRuta("/backoffice/administraciones"), "Contratos");
  assert.equal(N.etiquetaDeRuta("/backoffice/otra-cosa"), "Pantalla anterior");
});
t("destinoVolver: sin desde válido va al nivel de arriba", () => {
  const arriba = { href: "/backoffice/administraciones/5", label: "Contrato N° 5" };
  assert.deepEqual(N.destinoVolver(undefined, arriba), arriba);
  assert.deepEqual(N.destinoVolver("https://malo.com", arriba), arriba);
});
t("rutaConParams omite vacíos", () => {
  assert.equal(N.rutaConParams("/backoffice/administraciones", { q: undefined }), "/backoffice/administraciones");
  assert.equal(N.rutaConParams("/backoffice/administraciones", { q: "a b" }), "/backoffice/administraciones?q=a+b");
});
t("sección de una ruta: el Panel solo en su raíz", () => {
  assert.equal(N.seccionDeRuta("/backoffice")?.href, "/backoffice");
  assert.equal(N.seccionDeRuta("/backoffice/administraciones/5/liquidaciones/9")?.href, "/backoffice/administraciones");
  assert.equal(N.seccionDeRuta("/backoffice/caja/ventas/nueva")?.href, "/backoffice/caja");
  assert.equal(N.seccionDeRuta("/backoffice/inexistente"), null);
});
t("pestaña activa: la de prefijo más largo", () => {
  const hijos = [{ href: "/backoffice/caja", label: "" }, { href: "/backoffice/caja/ventas", label: "" }];
  assert.equal(N.hijoActivo("/backoffice/caja/ventas/3", hijos), "/backoffice/caja/ventas");
  assert.equal(N.hijoActivo("/backoffice/caja", hijos), "/backoffice/caja");
  assert.equal(N.hijoActivo("/backoffice/cajas", hijos), null);
});
t("resaltar: la pestaña de origen dentro de la misma sección", () => {
  const liq = "/backoffice/administraciones/5/liquidaciones/9";
  assert.equal(N.rutaParaResaltar(liq, "/backoffice/administraciones/morosidad"), "/backoffice/administraciones/morosidad");
  // Cadena: liquidación ← contrato ← Liquidaciones de un mes.
  const contrato = N.conDesde("/backoffice/administraciones/5", "/backoffice/administraciones/liquidaciones?mes=11&anio=2026");
  assert.equal(N.rutaParaResaltar(liq, contrato), "/backoffice/administraciones/liquidaciones");
  // Origen de otra sección (Panel, ficha de cliente) o sin origen: la ruta propia.
  assert.equal(N.rutaParaResaltar(liq, "/backoffice#pendientes-cobro"), liq);
  assert.equal(N.rutaParaResaltar("/backoffice/administraciones/5", "/backoffice/clientes/3"), "/backoffice/administraciones/5");
  assert.equal(N.rutaParaResaltar(liq, null), liq);
});

// Buscador de Administraciones: "4" tiene que traer las unidades del loteo 4.
const coincide = (buscado: string, guardado: string) =>
  condicionesDeCodigo(buscado).some((c) =>
    "equals" in c ? guardado.toLowerCase() === c.equals.toLowerCase()
    : "startsWith" in c ? guardado.toLowerCase().startsWith(c.startsWith.toLowerCase())
    : guardado.toLowerCase().endsWith(c.endsWith.toLowerCase())
  );
t("buscar código: exacto", () => assert.ok(coincide("315", "315")));
t("buscar código: unidad de loteo", () => { assert.ok(coincide("4", "4/Lote 2 Mz 3")); assert.ok(coincide("315", "315/9° B")); });
t("buscar código: forma del panel de Adinco", () => assert.ok(coincide("4", "GARC1-4")));
t("buscar código: no trae otros números", () => {
  assert.ok(!coincide("4", "14")); assert.ok(!coincide("4", "40")); assert.ok(!coincide("4", "40/Lote 1"));
  assert.ok(!coincide("4", "GARC1-14")); assert.ok(!coincide("31", "315"));
});
t("buscar código: sin número no arma condiciones", () => assert.deepEqual(condicionesDeCodigo("lote"), []));

// Marcadores en la descripción ({precio}, {expensas}, {direccion}).
const ficha = (o: Partial<D.DatosParaDescripcion> = {}): D.DatosParaDescripcion => ({
  priceAmount: "450000", priceCurrency: "ARS", priceRaw: null, hidePrice: false, expenses: null, expensesApproximate: false,
  address: "España 1039", addressName: "España", addressNumber: "1039", showExactAddress: true, ...o,
});
t("descripción: {precio} en pesos y en dólares", () => {
  assert.equal(D.completarDescripcion("Valor: {precio} + Servicios", ficha()), "Valor: $450.000 + Servicios");
  assert.equal(D.completarDescripcion("Valor: {precio}", ficha({ priceAmount: "47000", priceCurrency: "USD" })), "Valor: USD 47.000");
});
t("descripción: [precio] y mayúsculas también", () => assert.equal(D.completarDescripcion("Valor: [ Precio ]", ficha()), "Valor: $450.000"));
t("descripción: no publicar precio -> Consultar", () => assert.equal(D.completarDescripcion("Valor: {precio}", ficha({ hidePrice: true })), "Valor: Consultar"));
t("descripción: expensas y dirección aproximada", () => {
  assert.equal(D.completarDescripcion("Expensas: {expensas}", ficha({ expenses: "45000", expensesApproximate: true })), "Expensas: $45.000 aprox.");
  assert.equal(D.completarDescripcion("Expensas: {expensas}", ficha()), "Expensas: Consultar");
  assert.equal(D.completarDescripcion("Ubicación: {dirección}", ficha({ showExactAddress: false })), "Ubicación: España al 1000");
});
t("descripción: marcador desconocido queda igual", () => assert.equal(D.completarDescripcion("Hola {nombre}", ficha()), "Hola {nombre}"));
t("descripción: detecta precios escritos", () => {
  const p = D.preciosEscritos("Valor: $450.000 + Servicios\nNo tiene expensas\nUSD 47.000\nMedidas 20 x 13");
  assert.deepEqual(p.map((x) => x.monto), [450000, 47000]);
});
t("descripción: propone {precio} en la línea de valor (precio viejo)", () => {
  const r = D.proponerMarcadores("ALQUILA Monoambiente\nValor: $300.000 mas Agua y CSP\nNo se aceptan mascotas", ficha({ priceAmount: "335000" }));
  assert.equal(r.texto, "ALQUILA Monoambiente\nValor: {precio} mas Agua y CSP\nNo se aceptan mascotas");
  assert.equal(r.cambios.length, 1);
  assert.equal(r.cambios[0].coincide, false);
});
t("descripción: monto suelto igual al precio", () => {
  const r = D.proponerMarcadores("71 m²\n USD 47.000\nNo se financia", ficha({ priceAmount: "47000", priceCurrency: "USD" }));
  assert.equal(r.texto, "71 m²\n {precio}\nNo se financia");
  assert.equal(r.cambios[0].coincide, true);
});
t("descripción: no toca m², permuta ni seña", () => {
  const texto = "VALOR DEL m2: USD 50\nAcepta permuta hasta el valor de usd 30.000\nSeña: USD 5.000";
  const r = D.proponerMarcadores(texto, ficha({ priceAmount: "68000", priceCurrency: "USD" }));
  assert.equal(r.texto, texto);
  assert.equal(r.sinTocar.length, 2); // "USD 50" no llega a ser un monto
});
t("descripción: venta y alquiler, solo el que coincide", () => {
  const texto = "Valor alquiler: $1.000.000 + servicios\nValor venta: USD 120.000";
  const r = D.proponerMarcadores(texto, ficha({ priceAmount: "1000000" }));
  assert.equal(r.texto, "Valor alquiler: {precio} + servicios\nValor venta: USD 120.000");
  assert.equal(r.sinTocar.length, 1);
});
t("descripción: dos líneas de valor y ninguna coincide -> no toca", () => {
  const texto = "Valor contado: USD 60.000\nValor financiado: USD 70.000";
  const r = D.proponerMarcadores(texto, ficha({ priceAmount: "75000", priceCurrency: "USD" }));
  assert.equal(r.texto, texto);
});
t("descripción: solo coincidentes no toca un precio distinto", () => {
  const texto = "Valor financiado: USD 35.000";
  const r = D.proponerMarcadores(texto, ficha({ priceAmount: "32000", priceCurrency: "USD" }), { soloCoincidentes: true });
  assert.equal(r.texto, texto);
  assert.equal(r.sinTocar.length, 1);
});
t("descripción: monto con moneda detrás no se come el espacio", () => {
  const r = D.proponerMarcadores("Valor: 220.000 usd contado", ficha({ priceAmount: "220000", priceCurrency: "USD" }));
  assert.equal(r.texto, "Valor: {precio} contado");
});
t("descripción: número mal tipeado no se toma a medias", () => {
  const texto = "Valor alquiler: $700.0000 + agua";
  assert.equal(D.proponerMarcadores(texto, ficha({ priceAmount: "700000" })).texto, texto);
});
t("descripción: USD$ va entero", () => {
  const r = D.proponerMarcadores("Valor: USD$ 500.000", ficha({ priceAmount: "500000", priceCurrency: "USD" }));
  assert.equal(r.texto, "Valor: {precio}");
});
t("descripción: alquiler + expensas en la misma línea", () => {
  const r = D.proponerMarcadores("Alquiler: Usd 2.000 + expensas y servicios", ficha({ priceAmount: "2000", priceCurrency: "USD", expenses: "280000" }));
  assert.equal(r.texto, "Alquiler: {precio} + expensas y servicios");
});
t("descripción: expensas distintas a la ficha quedan para revisar", () => {
  const r = D.proponerMarcadores("Expensas: $18.000", ficha({ expenses: "45000" }));
  assert.equal(r.texto, "Expensas: $18.000");
  assert.equal(r.sinTocar.length, 1);
});
t("descripción: expensas escritas iguales a las de la ficha", () => {
  const r = D.proponerMarcadores("Expensas: $45.000", ficha({ expenses: "45000" }));
  assert.equal(r.texto, "Expensas: {expensas}");
});

// Fotos desde Adinco
const ST = "https://x.supabase.co/storage/v1/object/public/propiedades/a.webp";
const fa = (url: string, sortOrder: number, isFeatured = false) => ({ url, sortOrder, isFeatured });
t("fotos Adinco: ficha sin fotos trae todas, la destacada primero", () => {
  const p = planFotosDesdeAdinco([], [fa("a1", 0), fa("a2", 1, true), fa("a3", 2)], 8);
  assert.deepEqual(p.agregar, ["a2", "a1", "a3"]);
  assert.deepEqual(p.quitar, []);
});
t("fotos Adinco: cambiadas allá se renuevan y se conservan las subidas a mano", () => {
  const p = planFotosDesdeAdinco(
    [{ id: 1, url: "viejo1" }, { id: 2, url: "a2" }, { id: 3, url: ST }],
    [fa("a2", 0, true), fa("nuevo", 1)],
    8
  );
  assert.deepEqual(p.agregar, ["nuevo"]);
  assert.deepEqual(p.quitar, [1]);
  assert.deepEqual(p.orden, [{ url: "a2" }, { url: "nuevo" }, { id: 3 }]);
  assert.ok(!p.alDia);
});
t("fotos Adinco: iguales queda al día", () => {
  const p = planFotosDesdeAdinco([{ id: 1, url: "a1" }, { id: 2, url: "a2" }], [fa("a1", 0, true), fa("a2", 1)], 8);
  assert.ok(p.alDia);
});
t("fotos Adinco: el tope deja lugar a las subidas a mano", () => {
  const manuales = Array.from({ length: 6 }, (_, i) => ({ id: 10 + i, url: `${ST}?${i}` }));
  const p = planFotosDesdeAdinco(manuales, [fa("a1", 0), fa("a2", 1), fa("a3", 2)], 8);
  assert.deepEqual(p.agregar, ["a1", "a2"]);
});

// Plantilla de "Armar descripción".
const depto: PL.DatosPlantilla = { operationType: "For Rent", propertyType: "Departamento", rooms: 2, bathrooms: 1, floorArea: 55, addressFloor: "3", buildingMainElevators: 1, installations: ["Aire acondicionado", "Balcón"], expenses: 45000, depositMonths: 1, neighborhood: "Corrientes", city: "Corrientes" };
t("plantilla: alquiler con la estructura fija", () => {
  const txt = PL.armarDescripcion(depto);
  const parrafos = txt.split("\n\n");
  assert.equal(parrafos[0], "ALQUILA DEPARTAMENTO DOS DORMITORIOS");
  assert.equal(parrafos[1], "Ubicación: {direccion} - Piso 3");
  assert.ok(parrafos[2].startsWith("Superficie cubierta: 55 m²"));
  assert.ok(parrafos[3].startsWith("Características:\n- 2 dormitorios\n- 1 baño\n"));
  assert.ok(parrafos[3].includes("- Edificio con ascensor"));
  assert.ok(txt.includes("Valor: {precio} + Servicios\nExpensas: {expensas}"));
  // Mascotas sin cargar: se pide, no se afirma que no.
  assert.ok(txt.includes("Mascotas: [completar: se aceptan / no se aceptan]\nDepósito: 1 mes"));
  assert.ok(!txt.includes("No se aceptan mascotas"));
  assert.ok(txt.includes("Inquilino: [completar"));
});
// Solo se afirma lo cargado; un concepto, una línea.
const caracteristicas = (d: Partial<PL.DatosPlantilla>) =>
  PL.armarDescripcion({ ...depto, buildingMainElevators: null, installations: [], ...d }).split("\n\n")[3];
t("plantilla: sin dato de ascensor no dice escalera", () => {
  const c = caracteristicas({});
  assert.ok(!c.includes("escalera") && !c.includes("ascensor"));
});
t("plantilla: 0 ascensores en un piso alto es escalera", () => {
  assert.ok(caracteristicas({ buildingMainElevators: 0 }).includes("- Acceso por escalera"));
  assert.ok(!caracteristicas({ buildingMainElevators: 0, addressFloor: "PB" }).includes("escalera"));
});
t("plantilla: ascensor por amenity, una sola vez y sin escalera", () => {
  const c = caracteristicas({ buildingAmenities: ["Ascensor"] });
  assert.equal(c.match(/ascensor/gi)?.length, 1);
  assert.ok(c.includes("- Edificio con ascensor") && !c.includes("escalera"));
  const c2 = caracteristicas({ buildingMainElevators: 2, buildingAmenities: ["Ascensor", "Pileta", "SUM"] });
  assert.ok(c2.includes("- Edificio con: ascensor, pileta, sum"));
  assert.equal(c2.match(/ascensor/gi)?.length, 1);
});
t("plantilla: mascotas sí / no / sin cargar", () => {
  assert.ok(PL.armarDescripcion({ ...depto, aceptaMascotas: true }).includes("Se aceptan mascotas"));
  assert.ok(PL.armarDescripcion({ ...depto, aceptaMascotas: false }).includes("No se aceptan mascotas"));
  assert.ok(PL.armarDescripcion({ ...depto, aceptaMascotas: null }).includes("Mascotas: [completar"));
});
t("plantilla: expensas sin cargar se piden", () => {
  const txt = PL.armarDescripcion({ ...depto, expenses: null });
  assert.ok(txt.includes('Expensas: [completar: monto, o "No tiene expensas"]'));
  assert.ok(!txt.includes("No tiene expensas\n"));
});
t("plantilla: calefacción del desplegable y de instalaciones en una línea", () => {
  const c = caracteristicas({ heating: "Tiro balanceado", installations: ["Calefacción tiro balanceado", "Calefacción", "Radiadores", "Balcón"] });
  assert.ok(c.includes("- Calefacción: tiro balanceado, radiadores\n"));
  assert.equal(c.match(/calefacci/gi)?.length, 1);
  assert.ok(c.includes("- Balcón"));
  const aire = caracteristicas({ heating: "Acondicionador de aire", installations: ["Aire acondicionado"] });
  assert.equal(aire.match(/aire/gi)?.length, 1);
  assert.ok(caracteristicas({ installations: ["Calefacción"] }).includes("- Calefacción\n"));
  assert.ok(!caracteristicas({ heating: "Sin calefacción" }).includes("alefacci"));
});
t("plantilla: agua caliente en una línea", () => {
  const c = caracteristicas({ hotWater: "Termotanque", installations: ["Termotanque"] });
  assert.ok(c.includes("- Agua caliente: termotanque\n"));
  assert.equal(c.match(/termotanque/gi)?.length, 1);
});
t("plantilla: lavadero en instalaciones y amenities, una vez", () => {
  const c = PL.armarDescripcion({ operationType: "For Sale", propertyType: "Casa", installations: ["Lavadero"], buildingAmenities: ["Lavadero", "Parrilla"] });
  assert.equal(c.match(/lavadero/gi)?.length, 1);
  assert.ok(c.includes("- Parrilla"));
});
t("plantilla: a estrenar por la categoría del edificio", () => {
  assert.ok(PL.armarDescripcion({ operationType: "For Sale", propertyType: "Departamento", buildingCategory: "A estrenar" }).includes("\n\nA estrenar\n\n"));
});
t("plantilla: venta de casa", () => {
  const txt = PL.armarDescripcion({ operationType: "For Sale", propertyType: "Casa", rooms: 4, bathrooms: 3, plotArea: 325, floorArea: 180, coveredGarages: 3, openGarages: 1, buildingAmenities: ["Parrilla"], aptoCredito: true, condition: "Excelente" });
  assert.ok(txt.startsWith("VENDE CASA CUATRO DORMITORIOS\n\nUbicación: {direccion}\n\nMedidas terreno: 325 m²\nSuperficie construida: 180 m²"));
  assert.ok(txt.includes("- 4 cocheras (3 cubiertas y 1 descubierta)"));
  assert.ok(txt.includes("- Parrilla"));
  assert.ok(txt.includes("Valor: {precio}\nApto crédito"));
  assert.ok(txt.includes("Permuta: [completar"));
  assert.ok(!txt.includes("Inquilino"));
});
t("plantilla: terreno sin dormitorios ni baños", () => {
  const txt = PL.armarDescripcion({ operationType: "For Sale", propertyType: "Terreno", rooms: 2, plotArea: 260, services: ["Agua Corriente", "Electricidad"] });
  assert.ok(txt.startsWith("VENDE TERRENO\n"));
  assert.ok(txt.includes("Superficie total: 260 m²\nMedidas: [completar: frente x fondo]"));
  assert.ok(txt.includes("- Servicios: agua corriente, electricidad"));
  assert.ok(!txt.includes("dormitorio"));
});
t("plantilla: monoambiente y subtipo", () => {
  const txt = PL.armarDescripcion({ operationType: "For Rent", propertyType: "Departamento", propertySubtype: "Monoambiente", rooms: 1 });
  assert.ok(txt.startsWith("ALQUILA MONOAMBIENTE\n"));
  assert.ok(txt.includes("- Monoambiente"));
});
t("plantilla: líneas por completar", () => {
  assert.equal(PL.lineasPorCompletar("Valor: {precio}\nPermuta: [completar: sí / no]").length, 1);
  assert.equal(PL.lineasPorCompletar("Valor: {precio}\nPermuta: no").length, 0);
});

// Control de coherencia entre la descripción y la ficha.
const rc = (texto: string, d: Partial<PL.DatosPlantilla> = {}) =>
  revisarCoherencia(texto, { operationType: "For Rent", propertyType: "Departamento", ...d });
const tipos = (av: ReturnType<typeof rc>) => av.map((a) => a.tipo);
t("coherencia: texto que coincide no avisa", () => {
  assert.deepEqual(rc("ALQUILA DEPARTAMENTO DOS DORMITORIOS\n- 1 baño\n- Edificio con ascensor", { rooms: 2, bathrooms: 1, buildingMainElevators: 1 }), []);
});
t("coherencia: operación del título", () => {
  assert.deepEqual(tipos(rc("VENDE CASA", {})), ["contradice"]);
  assert.deepEqual(rc("VENDE / ALQUILA CASA", {}), []);
  assert.deepEqual(tipos(rc("ALQUILA DEPTO", { operationType: "For Sale" })), ["contradice"]);
});
t("coherencia: dormitorios y baños", () => {
  assert.equal(rc("ALQUILA DEPTO 3 DORMITORIOS", { rooms: 2 })[0].tipo, "contradice");
  assert.equal(rc("ALQUILA DEPTO\n- 2 baños", { bathrooms: 1 })[0].tipo, "contradice");
  assert.equal(rc("ALQUILA DEPTO\n- 2 baños", {})[0].tipo, "falta");
  // Listas por ambiente o renglones que suman: no se cuentan.
  assert.deepEqual(rc("VENDE Casa en barrio privado\nUn dormitorio\n3 Dormitorios (uno en suite)", { operationType: "For Sale", rooms: 4 }), []);
  assert.deepEqual(rc("ALQUILA DEPTO\n- Un baño completo y uno de servicio", { bathrooms: 2 }), []);
});
t("coherencia: ascensor y escalera", () => {
  assert.equal(rc("Piso 3 por escalera", { addressFloor: "3", buildingAmenities: ["Ascensor"] })[0].tipo, "contradice");
  assert.equal(rc("Edificio con ascensor", { buildingMainElevators: 0 })[0].tipo, "contradice");
  assert.equal(rc("Edificio con ascensor", {})[0].tipo, "falta");
  assert.equal(rc("Piso 3 por escalera", { addressFloor: "3" })[0].tipo, "falta");
  assert.deepEqual(rc("Cocheras con acceso independiente por escalera", { buildingMainElevators: 2, coveredGarages: 2 }), []);
});
t("coherencia: mascotas, expensas, crédito", () => {
  assert.equal(rc("No se aceptan chicos ni mascotas", { aceptaMascotas: true })[0].tipo, "contradice");
  assert.equal(rc("Se aceptan mascotas", {})[0].tipo, "falta");
  assert.equal(rc("Se aceptan mascotas", { aceptaMascotas: false })[0].tipo, "contradice");
  assert.deepEqual(rc("No se aceptan mascotas", {}), []);
  assert.equal(rc("No tiene expensas", { expenses: 30000 })[0].tipo, "contradice");
  assert.equal(rc("Apto crédito", { aptoCredito: false })[0].tipo, "contradice");
  assert.equal(rc("Apto crédito", { aptoCredito: null })[0].tipo, "falta");
});
t("coherencia: cochera, aire, pileta, piso", () => {
  assert.equal(rc("Sin cochera", { coveredGarages: 1 })[0].tipo, "contradice");
  assert.equal(rc("- Garage amplio", {})[0].tipo, "falta");
  assert.deepEqual(rc("- Cochera opcional con costo aparte", {}), []);
  assert.equal(rc("Living con aire split", {})[0].tipo, "falta");
  assert.deepEqual(rc("Living con aire split", { heating: "Acondicionador de aire" }), []);
  assert.deepEqual(rc("Piso radiante", { heating: "Losa radiante" }), []);
  assert.equal(rc("SUM + Piscina", {})[0].tipo, "falta");
  assert.equal(rc("Piso 2 por escalera", { addressFloor: "1", buildingMainElevators: 0 })[0].mensaje, "La descripción dice piso 2 y la ficha dice piso 1.");
});

// Rendición de cuentas al propietario.
const liq = (d: Partial<LiquidacionParaRendir> = {}): LiquidacionParaRendir => ({
  contractId: 1, paymentId: 10, unidad: "A1", direccion: "Córdoba 1050", inquilino: "Inq", titular: "Tit",
  feePercent: 5, currency: "ARS", status: "PAGADO", saldadaPreSistema: false,
  items: [{ concepto: "Alquiler", monto: 600000, esAlquiler: true }, { concepto: "Expensas", monto: 50000, esAlquiler: false }],
  cobros: [{ monto: 650000, recibio: "PROPIETARIO" }], comisionCobrada: false, giradoAlPropietario: false, ...d,
});
t("rendición: cobró el propietario, nos debe la comisión (solo sobre el alquiler)", () => {
  const f = filaDeRendicion(liq());
  assert.equal(f.comision, 30000);
  assert.equal(f.comisionACobrar, 30000);
  assert.equal(f.aGirar, 0);
  assert.equal(filaDeRendicion(liq({ comisionCobrada: true })).comisionACobrar, 0);
});
t("rendición: cobró la inmobiliaria, se gira el neto", () => {
  const f = filaDeRendicion(liq({ cobros: [{ monto: 650000, recibio: "INMOBILIARIA" }], comisionCobrada: true }));
  assert.equal(f.aGirar, 620000);
  assert.equal(f.comisionACobrar, 0);
  assert.equal(filaDeRendicion(liq({ cobros: [{ monto: 650000, recibio: "INMOBILIARIA" }], giradoAlPropietario: true })).aGirar, 0);
});
t("rendición: parcial e impago no generan comisión", () => {
  const p = filaDeRendicion(liq({ status: "PARCIAL", cobros: [{ monto: 300000, recibio: "PROPIETARIO" }] }));
  assert.equal(p.estado, "parcial");
  assert.equal(p.comision, 0);
  assert.equal(p.saldoImpago, 350000);
  const i = filaDeRendicion(liq({ status: "ATRASADO", cobros: [] }));
  assert.equal(i.estado, "impago");
  assert.equal(i.saldoImpago, 650000);
});
t("rendición: descuentos y casos sin plata por el sistema", () => {
  const d = filaDeRendicion(liq({ items: [{ concepto: "Alquiler", monto: 600000, esAlquiler: true }, { concepto: "Arreglo", monto: -40000, esAlquiler: false }], cobros: [{ monto: 560000, recibio: "PROPIETARIO" }] }));
  assert.deepEqual(d.descuentos, [{ concepto: "Arreglo", monto: -40000 }]);
  assert.equal(d.comision, 30000);
  assert.equal(filaDeRendicion(liq({ saldadaPreSistema: true })).estado, "pre-sistema");
  assert.equal(filaDeRendicion(liq({ paymentId: null, status: null, items: [], cobros: [] })).estado, "sin-liquidacion");
});
t("rendición: totales y resultado por titular", () => {
  const r = armarRendicion([
    liq({ contractId: 1, titular: "B" }),
    liq({ contractId: 2, titular: "A", cobros: [{ monto: 650000, recibio: "INMOBILIARIA" }], comisionCobrada: true }),
    liq({ contractId: 3, titular: "A", status: "ATRASADO", cobros: [] }),
  ]);
  assert.deepEqual(r.porTitular.map((g) => g.titular), ["A", "B"]);
  assert.equal(r.totales.aGirar, 620000);
  assert.equal(r.totales.comisionACobrar, 30000);
  assert.equal(r.totales.resultado, 590000);
  assert.equal(r.totales.impago, 650000);
  assert.equal(r.totales.cobrado, 1300000);
});

// --- Imputación de pagos: primero la deuda más vieja ---
const liqI = (id: number, mes: number, status: IM.LiquidacionDeContrato["status"], total: number, cobrado = 0, pre = false): IM.LiquidacionDeContrato =>
  ({ id, periodYear: 2026, periodMonth: mes, status, saldadaPreSistema: pre, total, cobrado });
const dic = { id: 12, periodYear: 2026, periodMonth: 12 };
t("imputación: sin deuda anterior va todo al mes", () => {
  const deudas = IM.deudasAnteriores([liqI(10, 10, "PAGADO", 100, 100), liqI(11, 11, "PAGADO", 100, 100)], dic);
  assert.deepEqual(deudas, []);
  assert.deepEqual(IM.imputarCobro(deudas, dic, 100), [{ paymentId: 12, monto: 100 }]);
  assert.equal(IM.motivoNoEnviar(deudas, dic), null);
});
t("imputación: el pago cubre primero el saldo de noviembre", () => {
  const deudas = IM.deudasAnteriores([liqI(11, 11, "PARCIAL", 100, 60)], dic);
  assert.equal(deudas[0].saldo, 40);
  assert.deepEqual(IM.imputarCobro(deudas, dic, 100), [{ paymentId: 11, monto: 40 }, { paymentId: 12, monto: 60 }]);
  // Si no alcanza, todo queda en la deuda y diciembre no recibe nada.
  assert.deepEqual(IM.imputarCobro(deudas, dic, 30), [{ paymentId: 11, monto: 30 }]);
  assert.match(IM.motivoNoEnviar(deudas, dic)!, /No se puede liquidar Diciembre 2026.*Noviembre 2026 \(debe 40\)/);
});
t("imputación: varias deudas, de la más vieja a la más nueva", () => {
  const deudas = IM.deudasAnteriores([liqI(11, 11, "ENVIADA", 100), liqI(10, 10, "PARCIAL", 100, 50)], dic);
  assert.deepEqual(deudas.map((d) => d.id), [10, 11]);
  assert.deepEqual(IM.imputarCobro(deudas, dic, 120), [{ paymentId: 10, monto: 50 }, { paymentId: 11, monto: 70 }]);
});
t("imputación: mes sin enviar bloquea; saldada antes del sistema y meses posteriores no cuentan", () => {
  const sinEnviar = IM.deudasAnteriores([liqI(11, 11, "PENDIENTE", 100)], dic);
  assert.throws(() => IM.imputarCobro(sinEnviar, dic, 100), /Noviembre 2026, que todavía no se le envió/);
  assert.match(IM.motivoNoEnviar(sinEnviar, dic)!, /sin enviar al inquilino/);
  assert.deepEqual(IM.deudasAnteriores([liqI(10, 10, "PENDIENTE", 100, 0, true), liqI(13, 12, "ENVIADA", 100)], { ...dic, periodMonth: 11 }), []);
});

// Período de Egresos: mismos cortes UTC que el Consolidado.
const hoyDic = new Date("2026-12-28T15:00:00Z");
t("período: sin parámetros es el mes actual", () => {
  const p = PC.resolverPeriodo({}, hoyDic);
  assert.equal(p.vista, "mensual");
  assert.equal(p.desde.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(p.hasta.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(p.etiqueta, "Diciembre 2026");
});
t("período: semestral y anual", () => {
  const s2 = PC.resolverPeriodo({ vista: "semestral", anio: "2026", semestre: "2" }, hoyDic);
  assert.equal(s2.desde.toISOString(), "2026-07-01T00:00:00.000Z");
  assert.equal(s2.hasta.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.deepEqual(s2.meses.map((m) => m.mes), [7, 8, 9, 10, 11, 12]);
  const a = PC.resolverPeriodo({ vista: "anual", anio: "2025" }, hoyDic);
  assert.equal(a.meses.length, 12);
  assert.equal(a.hasta.toISOString(), "2026-01-01T00:00:00.000Z");
  assert.equal(a.etiqueta, "Año 2025");
});
t("período: parámetros inválidos caen al actual", () => {
  const p = PC.resolverPeriodo({ vista: "x", mes: "13", anio: "abc" }, hoyDic);
  assert.equal(p.vista, "mensual");
  assert.equal(p.mes, 12);
  assert.equal(p.anio, 2026);
});
t("período: links conservan categoría", () => {
  const p = PC.resolverPeriodo({ vista: "mensual", mes: "3", anio: "2026" }, hoyDic);
  assert.equal(PC.paramsDePeriodo(p, { categoria: 4 }), "vista=mensual&anio=2026&mes=3&categoria=4");
  assert.equal(PC.paramsDePeriodo({ ...p, vista: "semestral", semestre: 1 }), "vista=semestral&anio=2026&semestre=1");
});
t("período: suma por mes y moneda", () => {
  const items = [
    { d: new Date("2026-10-31T00:00:00Z"), c: "ARS", m: 100 },
    { d: new Date("2026-10-01T00:00:00Z"), c: "ARS", m: 50 },
    { d: new Date("2026-11-01T00:00:00Z"), c: "USD", m: 7 },
  ];
  const r = PC.sumarPor(items, (i) => PC.claveMes(i.d), (i) => i.c, (i) => i.m);
  assert.equal(r.get("2026-10")?.get("ARS"), 150);
  assert.equal(r.get("2026-11")?.get("USD"), 7);
});

t("ajuste de pagos: el caso de Bonaire (800.000 → 398.400)", () => {
  const pagos = [
    { id: 54, role: "AGENTE_FIJO", centavos: aCentavos("60000") },
    { id: 53, role: "CAPTADOR", centavos: aCentavos("180000") },
  ];
  const plan = planAjustePagos(pagos, { VENDEDOR: 0, CAPTADOR: aCentavos("89640"), AGENTE_FIJO: aCentavos("29880") });
  assert.deepEqual(plan.borrar, []);
  assert.deepEqual(plan.actualizar, [
    { id: 53, centavos: 8964000 },
    { id: 54, centavos: 2988000 },
  ]);
});
t("ajuste de pagos: borra el más nuevo y recorta el anterior", () => {
  // Del más nuevo al más viejo: 30 + 50 = 80 pagado, tope 40.
  const pagos = [
    { id: 2, role: "VENDEDOR", centavos: 3000 },
    { id: 1, role: "VENDEDOR", centavos: 5000 },
  ];
  const plan = planAjustePagos(pagos, { VENDEDOR: 4000 });
  assert.deepEqual(plan.borrar, [2]);
  assert.deepEqual(plan.actualizar, [{ id: 1, centavos: 4000 }]);
});
t("ajuste de pagos: si no hay de más, no toca nada", () => {
  const plan = planAjustePagos([{ id: 1, role: "CAPTADOR", centavos: 1000 }], { CAPTADOR: 1000, VENDEDOR: 0 });
  assert.deepEqual(plan, { borrar: [], actualizar: [] });
});
t("ajuste de pagos: centavos sin error de redondeo", () => {
  assert.equal(aCentavos("0.29"), 29);
  assert.equal(aCentavos(1234.56), 123456);
});

console.log(`\n${n} pruebas OK`);
