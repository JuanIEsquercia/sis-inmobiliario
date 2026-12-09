// Respaldo semanal de producción (los viernes, ver docs/respaldos.md).
// Solo LEE producción: no modifica nada allá.
//
// Docker es el motor: pg_dump y pg_restore corren en la imagen oficial
// postgres:17, y cada respaldo queda restaurado como una base consultable
// en el contenedor propio "inmogp-respaldos" (separado del entorno de
// desarrollo, así un reseteo de ese entorno no borra los respaldos).
//
// Pasos:
//   1. Copia de la base (esquema public) con pg_dump → <semana>/base.dump
//   2. Restaura esa copia en Docker como respaldo_AAAA_MM_DD y compara la
//      cantidad de filas de cada tabla con producción. Si no coinciden,
//      el respaldo se marca como fallido.
//   3. Copia incremental de los archivos de Supabase Storage (fotos,
//      documentos de contratos, fotos del equipo) → respaldos/storage/
//   4. Si hay un disco externo con el archivo INMOGP-RESPALDO.txt en la
//      raíz, copia todo también ahí (INMOGP-respaldos/).
//   5. Rotación: Docker guarda las últimas 4 semanas; la PC, 8; el disco
//      externo, 52.
//
// Uso: npm run respaldo:semanal
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const CONTENEDOR = "inmogp-respaldos";
const IMAGEN = "postgres:17";
const VOLUMEN = "inmogp_respaldos_data";
const PUERTO = "54330"; // solo en 127.0.0.1
const CLAVE_LOCAL = "respaldos-local"; // base local, no expuesta a la red
const MARCA_DISCO = "INMOGP-RESPALDO.txt";
const SEMANAS = { docker: 4, pc: 8, disco: 52 };

const RAIZ = path.resolve("respaldos");
const DIR_SEMANAL = path.join(RAIZ, "semanal");
const DIR_STORAGE = path.join(RAIZ, "storage");

const p2 = (n: number) => String(n).padStart(2, "0");
const hoy = new Date();
const fecha = `${hoy.getFullYear()}-${p2(hoy.getMonth() + 1)}-${p2(hoy.getDate())}`;
const nombreBase = `respaldo_${fecha.replaceAll("-", "_")}`;
const carpeta = path.join(DIR_SEMANAL, fecha);

function log(msg: string) {
  console.log(msg);
}

function docker(args: string[], opciones: { env?: Record<string, string>; input?: string } = {}): string {
  return execFileSync("docker", args, {
    encoding: "utf8",
    env: { ...process.env, ...opciones.env },
    input: opciones.input,
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
}

function dockerOk(args: string[]): boolean {
  try {
    docker(args);
    return true;
  } catch {
    return false;
  }
}

// --- Docker -------------------------------------------------------------

function asegurarContenedor() {
  if (!dockerOk(["info"])) throw new Error("Docker no está corriendo: abrí Docker Desktop y volvé a intentar.");
  const existe = dockerOk(["container", "inspect", CONTENEDOR]);
  if (!existe) {
    log(`Creando el contenedor ${CONTENEDOR} (PostgreSQL 17)...`);
    docker([
      "run", "-d", "--name", CONTENEDOR,
      "-e", `POSTGRES_PASSWORD=${CLAVE_LOCAL}`,
      "-p", `127.0.0.1:${PUERTO}:5432`,
      "-v", `${VOLUMEN}:/var/lib/postgresql/data`,
      "--restart", "unless-stopped",
      IMAGEN,
    ]);
  } else if (docker(["inspect", "-f", "{{.State.Running}}", CONTENEDOR]).trim() !== "true") {
    docker(["start", CONTENEDOR]);
  }
  for (let i = 0; i < 60; i++) {
    if (dockerOk(["exec", CONTENEDOR, "pg_isready", "-U", "postgres"])) break;
    execFileSync(process.execPath, ["-e", "setTimeout(()=>{},1000)"]);
  }
  // Los roles de Supabase que nombran las políticas de RLS: sin ellos la
  // restauración da errores en esas políticas.
  psqlLocal(
    "postgres",
    `DO $$ BEGIN
       IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
       IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
       IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
     END $$;`
  );
}

function psqlLocal(db: string, sql: string): string {
  return docker(["exec", "-i", CONTENEDOR, "psql", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-At", "-F", "|"], { input: sql });
}

// psql contra producción, corriendo en la imagen de Docker. La URL viaja
// por variable de entorno, no en la línea de comandos.
function psqlProduccion(url: string, sql: string): string {
  return docker(["run", "--rm", "-i", "-e", "DBURL", IMAGEN, "sh", "-c", 'psql "$DBURL" -v ON_ERROR_STOP=1 -At -F "|"'], {
    env: { DBURL: url },
    input: sql,
  });
}

function conteos(ejecutar: (sql: string) => string): Map<string, number> {
  const tablas = ejecutar(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1;"
  )
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean);
  const sql = tablas.map((t) => `SELECT '${t}', count(*) FROM public."${t}"`).join(" UNION ALL ") + ";";
  const mapa = new Map<string, number>();
  for (const linea of ejecutar(sql).split("\n").filter(Boolean)) {
    const [t, n] = linea.split("|");
    mapa.set(t, Number(n));
  }
  return mapa;
}

// --- Storage --------------------------------------------------------------

async function copiarStorage(): Promise<{ buckets: number; archivos: number; nuevos: number; mb: number; fallidos: string[] }> {
  const { createAdminClient } = await import("../src/lib/supabase/admin");
  const admin = createAdminClient();
  const { data: buckets, error } = await admin.storage.listBuckets();
  if (error) throw new Error(`Storage: ${error.message}`);

  let archivos = 0;
  let nuevos = 0;
  let bytes = 0;
  const fallidos: string[] = [];
  for (const b of buckets ?? []) {
    const pendientes = [""];
    while (pendientes.length > 0) {
      const prefijo = pendientes.pop()!;
      for (let offset = 0; ; offset += 1000) {
        const { data, error: e } = await admin.storage.from(b.name).list(prefijo, { limit: 1000, offset });
        if (e) throw new Error(`Storage ${b.name}/${prefijo}: ${e.message}`);
        for (const item of data ?? []) {
          const ruta = prefijo ? `${prefijo}/${item.name}` : item.name;
          if (item.id === null) {
            pendientes.push(ruta); // carpeta
            continue;
          }
          archivos++;
          const tamano = Number((item.metadata as { size?: number } | null)?.size ?? -1);
          bytes += Math.max(tamano, 0);
          const destino = path.join(DIR_STORAGE, b.name, ...ruta.split("/"));
          if (existsSync(destino) && statSync(destino).size === tamano) continue;
          // Un corte de red puntual no frena el respaldo: se reintenta y, si
          // igual falla, se anota y se sigue (la semana siguiente lo vuelve a intentar).
          let ultimoError = "";
          let bajado = false;
          for (let intento = 1; intento <= 4 && !bajado; intento++) {
            try {
              const { data: blob, error: eDescarga } = await admin.storage.from(b.name).download(ruta);
              if (eDescarga || !blob) throw new Error(eDescarga?.message ?? "sin datos");
              mkdirSync(path.dirname(destino), { recursive: true });
              writeFileSync(destino, Buffer.from(await blob.arrayBuffer()));
              bajado = true;
            } catch (err) {
              ultimoError = err instanceof Error ? err.message : String(err);
              if (intento < 4) await new Promise((r) => setTimeout(r, intento * 3000));
            }
          }
          if (bajado) nuevos++;
          else fallidos.push(`${b.name}/${ruta} (${ultimoError})`);
        }
        if ((data ?? []).length < 1000) break;
      }
    }
  }
  return { buckets: buckets?.length ?? 0, archivos, nuevos, mb: bytes / 1024 / 1024, fallidos };
}

// --- Disco externo ------------------------------------------------------

function buscarDiscoExterno(): string | null {
  for (const letra of "DEFGHIJKLMNOPQRSTUVWXYZ") {
    const raiz = `${letra}:\\`;
    try {
      if (existsSync(path.join(raiz, MARCA_DISCO))) return raiz;
    } catch {
      // unidad no disponible
    }
  }
  return null;
}

// Copia los archivos que falten o cambien de tamaño (no borra nada).
function espejar(origen: string, destino: string): number {
  let copiados = 0;
  if (!existsSync(origen)) return 0;
  for (const entrada of readdirSync(origen, { withFileTypes: true })) {
    const o = path.join(origen, entrada.name);
    const d = path.join(destino, entrada.name);
    if (entrada.isDirectory()) {
      copiados += espejar(o, d);
    } else if (!existsSync(d) || statSync(d).size !== statSync(o).size) {
      mkdirSync(destino, { recursive: true });
      copyFileSync(o, d);
      copiados++;
    }
  }
  return copiados;
}

function rotarCarpetas(dir: string, conservar: number): string[] {
  if (!existsSync(dir)) return [];
  const semanas = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(e.name))
    .map((e) => e.name)
    .sort()
    .reverse();
  const borrar = semanas.slice(conservar);
  for (const s of borrar) rmSync(path.join(dir, s), { recursive: true, force: true });
  return borrar;
}

// --- Principal ----------------------------------------------------------

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DIRECT_URL en .env");
  const inicio = Date.now();
  mkdirSync(carpeta, { recursive: true });
  log(`Respaldo semanal ${fecha}`);

  // 1. Docker y copia de la base.
  asegurarContenedor();
  // Conteo antes y después de la copia: si alguien trabaja en el sistema
  // mientras tanto, el respaldo tiene que caer entre los dos.
  const antes = conteos((sql) => psqlProduccion(url, sql));
  log("Copiando la base de producción (pg_dump en Docker)...");
  docker(
    ["run", "--rm", "-e", "DBURL", "-v", `${carpeta}:/out`, IMAGEN, "sh", "-c",
      'pg_dump --format=custom --no-owner --no-privileges --schema=public --file=/out/base.dump "$DBURL"'],
    { env: { DBURL: url } }
  );
  const dump = path.join(carpeta, "base.dump");
  const mbDump = statSync(dump).size / 1024 / 1024;
  log(`  base.dump: ${mbDump.toFixed(1)} MB`);

  // 2. Restauración en Docker y verificación.
  log(`Restaurando en Docker como ${nombreBase}...`);
  const despues = conteos((sql) => psqlProduccion(url, sql));
  psqlLocal("postgres", `DROP DATABASE IF EXISTS ${nombreBase} WITH (FORCE); CREATE DATABASE ${nombreBase};`);
  psqlLocal(nombreBase, "DROP SCHEMA public CASCADE;");
  docker(["cp", dump, `${CONTENEDOR}:/tmp/${nombreBase}.dump`]);
  try {
    docker(["exec", CONTENEDOR, "pg_restore", "-U", "postgres", "--no-owner", "--no-privileges", "--exit-on-error", "-d", nombreBase, `/tmp/${nombreBase}.dump`]);
  } finally {
    dockerOk(["exec", CONTENEDOR, "rm", "-f", `/tmp/${nombreBase}.dump`]);
  }
  const restaurado = conteos((sql) => psqlLocal(nombreBase, sql));
  const diferencias = [...despues].flatMap(([t, n]) => {
    const r = restaurado.get(t);
    const a = antes.get(t) ?? n;
    if (r !== undefined && r >= Math.min(a, n) && r <= Math.max(a, n)) return [];
    return [`${t}: producción ${a === n ? n : `${a}→${n}`}, respaldo ${r ?? "falta"}`];
  });
  if (diferencias.length > 0) throw new Error(`El respaldo no coincide con producción:\n  ${diferencias.join("\n  ")}`);
  const filas = [...restaurado.values()].reduce((a, b) => a + b, 0);
  log(`  ${restaurado.size} tablas y ${filas} filas, coinciden con producción.`);

  // 3. Archivos de Storage.
  log("Copiando archivos de Storage (solo lo nuevo)...");
  const storage = await copiarStorage();
  log(`  ${storage.archivos} archivos en ${storage.buckets} buckets (${storage.mb.toFixed(0)} MB); nuevos esta semana: ${storage.nuevos}`);
  if (storage.fallidos.length > 0) {
    log(`  No se pudieron bajar ${storage.fallidos.length} archivos (se reintentan la próxima semana):`);
    for (const f of storage.fallidos.slice(0, 20)) log(`    ${f}`);
  }

  // 4. Rotación en Docker y en la PC.
  const bases = psqlLocal("postgres", "SELECT datname FROM pg_database WHERE datname ~ '^respaldo_\\d{4}_\\d{2}_\\d{2}$' ORDER BY 1 DESC;")
    .split("\n")
    .filter(Boolean);
  for (const vieja of bases.slice(SEMANAS.docker)) psqlLocal("postgres", `DROP DATABASE IF EXISTS ${vieja} WITH (FORCE);`);
  const borradasPc = rotarCarpetas(DIR_SEMANAL, SEMANAS.pc);

  const resumen = {
    fecha,
    terminado: new Date().toISOString(),
    segundos: Math.round((Date.now() - inicio) / 1000),
    base: { archivo: dump, mb: Number(mbDump.toFixed(2)), tablas: restaurado.size, filas, docker: nombreBase },
    storage,
    discoExterno: null as string | null,
  };
  writeFileSync(path.join(carpeta, "resumen.json"), JSON.stringify({ ...resumen, conteos: Object.fromEntries(restaurado) }, null, 2));

  // 5. Disco externo.
  const disco = buscarDiscoExterno();
  let avisoDisco = "";
  if (disco) {
    log(`Copiando al disco externo ${disco}...`);
    const raizDisco = path.join(disco, "INMOGP-respaldos");
    espejar(carpeta, path.join(raizDisco, "semanal", fecha));
    const copiados = espejar(DIR_STORAGE, path.join(raizDisco, "storage"));
    rotarCarpetas(path.join(raizDisco, "semanal"), SEMANAS.disco);
    resumen.discoExterno = disco;
    log(`  listo (${copiados} archivos de Storage nuevos en el disco).`);
  } else {
    avisoDisco = " Disco externo no conectado: el respaldo quedó solo en la PC.";
    log(`Disco externo: no encontré ninguno con ${MARCA_DISCO} en la raíz.`);
  }

  const faltan = storage.fallidos.length;
  const avisoFaltan = faltan ? ` Faltaron ${faltan} archivos de Storage.` : "";
  const linea = `${new Date().toISOString()} ${faltan ? "AVISO" : "OK"} ${fecha} base ${mbDump.toFixed(1)} MB, ${filas} filas, Docker ${nombreBase}, storage ${storage.archivos} archivos (+${storage.nuevos})${disco ? `, disco ${disco}` : ", sin disco externo"}${borradasPc.length ? `, rotadas ${borradasPc.join(" ")}` : ""}`;
  appendFileSync(path.join(DIR_SEMANAL, "registro.log"), linea + "\n");
  writeFileSync(path.join(DIR_SEMANAL, "ULTIMO.txt"), `Último respaldo: ${fecha}.${avisoFaltan}${avisoDisco}\n`);
  log(`\nListo en ${resumen.segundos} s.${avisoFaltan}${avisoDisco}`);
  // Con archivos faltantes, la notificación de Windows lo muestra como problema.
  if (faltan) process.exitCode = 2;
}

main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e);
  try {
    mkdirSync(DIR_SEMANAL, { recursive: true });
    appendFileSync(path.join(DIR_SEMANAL, "registro.log"), `${new Date().toISOString()} ERROR ${fecha} ${msg.replaceAll("\n", " / ")}\n`);
  } catch {
    // sin lugar para el registro
  }
  console.error(`ERROR: ${msg}`);
  process.exit(1);
});
