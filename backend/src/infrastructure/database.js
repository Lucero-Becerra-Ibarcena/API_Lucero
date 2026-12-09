import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

// SQLite guarda cuentas, permisos, avisos y servicios en red-mascotas.sqlite por defecto.
const dataDirectory = resolve(
  process.env.DATA_DIR || fileURLToPath(new URL("../../../data/", import.meta.url)),
);
const archivo =
  process.env.SQLITE_PATH || resolve(dataDirectory, "red-mascotas.sqlite");
mkdirSync(dirname(archivo), { recursive: true });

export const db = new DatabaseSync(archivo);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  -- Cuentas de usuario y datos de perfil.
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    nombre_publico TEXT NOT NULL DEFAULT '',
    mostrar_nombre_publico INTEGER NOT NULL DEFAULT 0,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    hash_contrasena TEXT NOT NULL,
    sal_contrasena TEXT NOT NULL,
    telefono TEXT NOT NULL DEFAULT '',
    pais TEXT NOT NULL DEFAULT '',
    localidad TEXT NOT NULL DEFAULT '',
    creado_en TEXT NOT NULL,
    editado_en TEXT
  );

  -- Sesiones con token en hash y fecha de vencimiento.
  CREATE TABLE IF NOT EXISTS sesiones (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    vence_en TEXT NOT NULL,
    creado_en TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sesiones_usuario_idx ON sesiones(usuario_id);

  CREATE TABLE IF NOT EXISTS recuperaciones_contrasena (
    usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    solicitado_en INTEGER NOT NULL,
    vence_en INTEGER NOT NULL
  );

  -- Favoritos asociados a la cuenta para que aparezcan en todos sus dispositivos.
  CREATE TABLE IF NOT EXISTS favoritos_usuario (
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    mascota_id TEXT NOT NULL,
    creado_en TEXT NOT NULL,
    PRIMARY KEY (usuario_id, mascota_id)
  );

  -- Responsables principales y compartidos por mascota.
  CREATE TABLE IF NOT EXISTS responsables_mascota (
    mascota_id TEXT NOT NULL,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    rol TEXT NOT NULL CHECK (rol IN ('principal', 'cuidador', 'refugio', 'transito')),
    estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('pendiente', 'activo')),
    creado_en TEXT NOT NULL,
    PRIMARY KEY (mascota_id, usuario_id)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS responsable_principal_unico
    ON responsables_mascota(mascota_id) WHERE rol = 'principal' AND estado = 'activo';
  CREATE INDEX IF NOT EXISTS responsables_usuario_idx ON responsables_mascota(usuario_id, estado);

  -- Solicitudes de contacto y autorización para compartir datos.
  CREATE TABLE IF NOT EXISTS solicitudes_contacto (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mascota_id TEXT NOT NULL,
    solicitante_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    destinatario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    mensaje TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'consulta' CHECK (tipo IN ('consulta', 'adopcion', 'avistamiento')),
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aceptada', 'rechazada')),
    compartir_contacto INTEGER NOT NULL DEFAULT 0,
    creado_en TEXT NOT NULL,
    respondido_en TEXT
  );
  CREATE INDEX IF NOT EXISTS solicitudes_destinatario_idx ON solicitudes_contacto(destinatario_id, estado);
  CREATE INDEX IF NOT EXISTS solicitudes_solicitante_idx ON solicitudes_contacto(solicitante_id, estado);

  -- Avisos temporales: mascotas perdidas, animales encontrados o en peligro.
  CREATE TABLE IF NOT EXISTS reportes_animales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tipo TEXT NOT NULL CHECK (tipo IN ('perdida', 'encontrada', 'en_peligro')),
    mascota_id TEXT,
    reportante_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    especie TEXT NOT NULL,
    descripcion TEXT NOT NULL,
    localidad TEXT NOT NULL,
    provincia TEXT NOT NULL DEFAULT '',
    pais TEXT NOT NULL DEFAULT '',
    referencia_ubicacion TEXT NOT NULL DEFAULT '',
    latitud_privada REAL,
    longitud_privada REAL,
    publicar_antes INTEGER NOT NULL DEFAULT 1 CHECK (publicar_antes IN (0, 1)),
    fecha_hecho TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto', 'resuelto', 'cancelado')),
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    resuelto_en TEXT,
    CHECK ((latitud_privada IS NULL) = (longitud_privada IS NULL)),
    CHECK (latitud_privada IS NULL OR latitud_privada BETWEEN -90 AND 90),
    CHECK (longitud_privada IS NULL OR longitud_privada BETWEEN -180 AND 180)
  );
  CREATE INDEX IF NOT EXISTS reportes_animales_estado_tipo_idx
    ON reportes_animales(estado, tipo, creado_en DESC);
  CREATE INDEX IF NOT EXISTS reportes_animales_localidad_idx
    ON reportes_animales(localidad, provincia, pais, estado);
  CREATE INDEX IF NOT EXISTS reportes_animales_mascota_idx
    ON reportes_animales(mascota_id, estado, tipo);
  CREATE UNIQUE INDEX IF NOT EXISTS reporte_perdida_abierta_unico
    ON reportes_animales(mascota_id)
    WHERE tipo = 'perdida' AND estado = 'abierto' AND mascota_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS reportes_animales_reportante_idx
    ON reportes_animales(reportante_id, creado_en DESC);

  -- Contacto con quien publicó un aviso de animal encontrado o en peligro.
  CREATE TABLE IF NOT EXISTS solicitudes_reportes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporte_id INTEGER NOT NULL REFERENCES reportes_animales(id) ON DELETE CASCADE,
    solicitante_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    destinatario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    mensaje TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aceptada', 'rechazada')),
    compartir_contacto INTEGER NOT NULL DEFAULT 0,
    creado_en TEXT NOT NULL,
    respondido_en TEXT
  );
  CREATE INDEX IF NOT EXISTS solicitudes_reportes_destinatario_idx
    ON solicitudes_reportes(destinatario_id, estado);
  CREATE INDEX IF NOT EXISTS solicitudes_reportes_solicitante_idx
    ON solicitudes_reportes(solicitante_id, estado);
  CREATE INDEX IF NOT EXISTS solicitudes_reportes_reporte_idx
    ON solicitudes_reportes(reporte_id, estado);

  -- Servicios del mapa con latitud y longitud para ubicar los pines.
  CREATE TABLE IF NOT EXISTS lugares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    creador_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    nombre TEXT NOT NULL,
    categoria TEXT NOT NULL,
    descripcion TEXT NOT NULL DEFAULT '',
    direccion TEXT NOT NULL DEFAULT '',
    localidad TEXT NOT NULL,
    provincia TEXT NOT NULL DEFAULT '',
    pais TEXT NOT NULL,
    telefono TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    latitud REAL NOT NULL CHECK (latitud BETWEEN -90 AND 90),
    longitud REAL NOT NULL CHECK (longitud BETWEEN -180 AND 180),
    guardia INTEGER NOT NULL DEFAULT 0,
    verificado INTEGER NOT NULL DEFAULT 0,
    creado_en TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS lugares_categoria_idx ON lugares(categoria, pais, localidad);

  -- Lugares guardados por usuario; se quitan automáticamente al borrar el lugar.
  CREATE TABLE IF NOT EXISTS favoritos_lugar_usuario (
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    lugar_id INTEGER NOT NULL REFERENCES lugares(id) ON DELETE CASCADE,
    creado_en TEXT NOT NULL,
    PRIMARY KEY (usuario_id, lugar_id)
  );
  CREATE INDEX IF NOT EXISTS favoritos_lugar_usuario_idx
    ON favoritos_lugar_usuario(usuario_id, creado_en DESC);

  -- Opiniones escritas en Huellas; no mezcla contenido importado de Google.
  CREATE TABLE IF NOT EXISTS resenas_lugares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lugar_id INTEGER NOT NULL REFERENCES lugares(id) ON DELETE CASCADE,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    puntuacion INTEGER NOT NULL CHECK (puntuacion BETWEEN 1 AND 5),
    comentario TEXT NOT NULL DEFAULT '' CHECK (length(comentario) <= 1200),
    creado_en TEXT NOT NULL,
    actualizado_en TEXT NOT NULL,
    UNIQUE (lugar_id, usuario_id)
  );
  CREATE INDEX IF NOT EXISTS resenas_lugar_idx
    ON resenas_lugares(lugar_id, creado_en DESC);

  -- Registra las cargas de datos iniciales para que no se repitan al reiniciar.
  CREATE TABLE IF NOT EXISTS semillas_aplicadas (
    clave TEXT PRIMARY KEY,
    aplicada_en TEXT NOT NULL
  );
`);

// Conserva las fechas conocidas y deja sin fecha las ediciones anteriores a la migración.
const columnasUsuario = db.prepare("PRAGMA table_info(usuarios)").all();
if (!columnasUsuario.some((columna) => columna.name === "editado_en")) {
  db.exec("ALTER TABLE usuarios ADD COLUMN editado_en TEXT");
}

// Añade campos nuevos a instalaciones existentes sin borrar los reportes guardados.
const columnasReporte = db
  .prepare("PRAGMA table_info(reportes_animales)")
  .all()
  .map((columna) => columna.name);
if (!columnasReporte.includes("publicar_antes")) {
  db.exec(
    "ALTER TABLE reportes_animales ADD COLUMN publicar_antes INTEGER NOT NULL DEFAULT 1 CHECK (publicar_antes IN (0, 1))",
  );
}
const columnasSolicitud = db
  .prepare("PRAGMA table_info(solicitudes_contacto)")
  .all()
  .map((columna) => columna.name);
if (!columnasSolicitud.includes("tipo")) {
  db.exec(
    "ALTER TABLE solicitudes_contacto ADD COLUMN tipo TEXT NOT NULL DEFAULT 'consulta' CHECK (tipo IN ('consulta', 'adopcion', 'avistamiento'))",
  );
}

/** Devuelve la fecha actual en formato ISO para persistirla en SQLite. */
export function ahora() {
  return new Date().toISOString();
}

/** Reduce el registro de usuario a los campos que puede recibir su titular. */
export function vistaUsuario(usuario) {
  if (!usuario) return null;
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    nombrePublico: usuario.nombre_publico || null,
    mostrarNombrePublico: Boolean(usuario.mostrar_nombre_publico),
    email: usuario.email,
    telefono: usuario.telefono,
    pais: usuario.pais,
    localidad: usuario.localidad,
    creadoEn: usuario.creado_en,
    editadoEn: usuario.editado_en,
  };
}

/** Devuelve el nombre de un usuario solo si habilitó su publicación. */
export function usuarioPublico(usuario) {
  if (!usuario || !usuario.mostrar_nombre_publico) return null;
  return { nombre: usuario.nombre_publico || usuario.nombre };
}

/** Lista los responsables activos que aceptaron mostrar su nombre. */
export function responsablesPublicos(mascotaId) {
  return db
    .prepare(
      `
    SELECT u.nombre, u.nombre_publico, r.rol FROM responsables_mascota r
    JOIN usuarios u ON u.id = r.usuario_id
    WHERE r.mascota_id = ? AND r.estado = 'activo' AND u.mostrar_nombre_publico = 1
    ORDER BY CASE r.rol WHEN 'principal' THEN 0 ELSE 1 END, u.nombre_publico
  `,
    )
    .all(mascotaId)
    .map((usuario) => ({
      nombre: usuario.nombre_publico || usuario.nombre,
      rol: usuario.rol,
    }));
}

/** Crea o actualiza el vínculo entre una mascota y una cuenta. */
export function agregarResponsable(
  mascotaId,
  usuarioId,
  rol = "principal",
  estado = "activo",
) {
  db.prepare(
    `
    INSERT INTO responsables_mascota (mascota_id, usuario_id, rol, estado, creado_en)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(mascota_id, usuario_id) DO UPDATE SET rol = excluded.rol, estado = excluded.estado
  `,
  ).run(mascotaId, usuarioId, rol, estado, ahora());
}

/** Busca el responsable principal activo de una mascota. */
export function responsablePrincipal(mascotaId) {
  return db
    .prepare(
      `
    SELECT u.* FROM responsables_mascota r JOIN usuarios u ON u.id = r.usuario_id
    WHERE r.mascota_id = ? AND r.rol = 'principal' AND r.estado = 'activo'
  `,
    )
    .get(mascotaId);
}

/** Comprueba si una cuenta tiene permiso activo para administrar una mascota. */
export function puedeAdministrarMascota(mascotaId, usuarioId) {
  return Boolean(
    db
      .prepare(
        `
    SELECT 1 FROM responsables_mascota
    WHERE mascota_id = ? AND usuario_id = ? AND estado = 'activo'
  `,
      )
      .get(mascotaId, usuarioId),
  );
}

/** Comprueba si la cuenta es el responsable principal activo. */
export function esResponsablePrincipal(mascotaId, usuarioId) {
  return Boolean(
    db
      .prepare(
        `
    SELECT 1 FROM responsables_mascota
    WHERE mascota_id = ? AND usuario_id = ? AND rol = 'principal' AND estado = 'activo'
  `,
      )
      .get(mascotaId, usuarioId),
  );
}
