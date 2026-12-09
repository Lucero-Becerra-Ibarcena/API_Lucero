import { ahora, db } from "../../infrastructure/database.js";

export const TIPOS_REPORTE = new Set(["perdida", "encontrada", "en_peligro"]);
export const ESTADOS_REPORTE = new Set(["abierto", "resuelto", "cancelado"]);

/** Guarda un aviso temporal y devuelve su fila persistida. */
export function crearReporte({
  tipo,
  mascotaId = null,
  reportanteId,
  especie,
  descripcion,
  localidad,
  provincia = "",
  pais = "",
  referenciaUbicacion = "",
  latitud = null,
  longitud = null,
  publicarAntes = true,
  fechaHecho = ahora(),
}) {
  const fecha = ahora();
  const resultado = db
    .prepare(
      `
      INSERT INTO reportes_animales
        (tipo, mascota_id, reportante_id, especie, descripcion, localidad,
         provincia, pais, referencia_ubicacion, latitud_privada,
         longitud_privada, publicar_antes, fecha_hecho, creado_en, actualizado_en)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    )
    .run(
      tipo,
      mascotaId,
      reportanteId,
      especie,
      descripcion,
      localidad,
      provincia,
      pais,
      referenciaUbicacion,
      latitud,
      longitud,
      publicarAntes ? 1 : 0,
      fechaHecho,
      fecha,
      fecha,
    );
  return db
    .prepare("SELECT * FROM reportes_animales WHERE id = ?")
    .get(Number(resultado.lastInsertRowid));
}

/** Busca el aviso abierto de pérdida asociado a una mascota. */
export function reportePerdidaAbierto(mascotaId) {
  const fila = db
    .prepare(
      `SELECT * FROM reportes_animales
       WHERE mascota_id = ? AND tipo = 'perdida' AND estado = 'abierto'
       ORDER BY id DESC LIMIT 1`,
    )
    .get(mascotaId);
  return fila ? vistaReporte(fila) : null;
}

/** Convierte nombres SQLite al formato JSON de la API. */
export function vistaReporte(fila, { privado = false } = {}) {
  if (!fila) return null;
  const reporte = {
    id: fila.id,
    tipo: fila.tipo,
    mascotaId: fila.mascota_id,
    especie: fila.especie,
    descripcion: fila.descripcion,
    localidad: fila.localidad,
    provincia: fila.provincia,
    pais: fila.pais,
    referenciaUbicacion: fila.referencia_ubicacion,
    fechaHecho: fila.fecha_hecho,
    estado: fila.estado,
    creadoEn: fila.creado_en,
    actualizadoEn: fila.actualizado_en,
    resueltoEn: fila.resuelto_en,
  };
  if (privado) {
    reporte.reportanteId = fila.reportante_id;
    if (fila.latitud_privada !== null && fila.longitud_privada !== null) {
      reporte.ubicacionExacta = {
        latitud: fila.latitud_privada,
        longitud: fila.longitud_privada,
      };
    }
  }
  return reporte;
}

/** Elimina un aviso recién creado si no se pudo guardar su perfil asociado. */
export function eliminarReporte(id) {
  db.prepare("DELETE FROM reportes_animales WHERE id = ?").run(id);
}
