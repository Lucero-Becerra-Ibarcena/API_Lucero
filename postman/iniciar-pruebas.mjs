import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = Number(process.argv[2] ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("Indica un puerto válido. Ejemplo: node postman/iniciar-pruebas.mjs 3001");
  process.exit(1);
}

// Postman usa la misma API con una base, fichas y fotos temporales.
const directorio = await mkdtemp(join(tmpdir(), "huellas-postman-"));
process.env.DATA_DIR = directorio;
process.env.SQLITE_PATH = join(directorio, "huellas.sqlite");
process.env.DOCUMENTS_PATH = join(directorio, "mascotas.json");
process.env.PHOTOS_DIR = join(directorio, "fotos");

try {
  // Importa Express después de indicar dónde guardar la base, las fichas y las fotos de prueba.
  const { default: app } = await import("../backend/src/app.js");
  const { db } = await import("../backend/src/infrastructure/database.js");
  try {
    const servidor = app.listen(port, "127.0.0.1");
    await once(servidor, "listening");
    console.log(`API de prueba disponible en http://127.0.0.1:${port}`);
    console.log("Presiona Ctrl+C para detenerla y limpiar los datos temporales.");
    const detener = () => servidor.close();
    process.once("SIGINT", detener);
    process.once("SIGTERM", detener);
    try {
      await once(servidor, "close");
    } finally {
      process.off("SIGINT", detener);
      process.off("SIGTERM", detener);
    }
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error.code === "EADDRINUSE"
    ? `El puerto ${port} está en uso. Indica otro puerto y actualiza baseUrl en Postman.`
    : error.message);
  process.exitCode = 1;
} finally {
  await rm(directorio, { recursive: true, force: true });
}
