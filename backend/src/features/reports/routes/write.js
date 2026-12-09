import { Router } from "express";
import { ahora, db } from "../../../infrastructure/database.js";
import { guardarDocumento, obtenerDocumento } from "../../../infrastructure/documentos.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";
import { ESTADOS_REPORTE, TIPOS_REPORTE, vistaReporte } from "../service.js";
import { CAMPOS_REPORTE, TIPOS_CREADOS_POR_API, leerCoordenada, puedeGestionar, resultadoPrivado } from "../helpers.js";

const router = Router();

// Crea un aviso de animal encontrado o en peligro, incluso sin perfil previo.
router.post("/", autenticacionRequerida, (req, res) => {
  const cuerpo = req.body;
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    return res.status(400).json({ mensaje: "Envía los datos como un objeto JSON." });
  }
  for (const campo of Object.keys(cuerpo)) {
    if (!CAMPOS_REPORTE.has(campo)) {
      return res.status(400).json({ mensaje: `Campo no reconocido: ${campo}.` });
    }
  }
  if (!TIPOS_CREADOS_POR_API.has(cuerpo.tipo)) {
    return res.status(400).json({
      mensaje:
        "Para una mascota perdida, usa POST /mascotas/:id/reportes/perdida. Los otros tipos son encontrada y en_peligro.",
    });
  }

  const especie = typeof cuerpo.especie === "string" ? cuerpo.especie.trim() : "";
  const descripcion =
    typeof cuerpo.descripcion === "string" ? cuerpo.descripcion.trim() : "";
  const localidad =
    typeof cuerpo.localidad === "string" ? cuerpo.localidad.trim() : "";
  if (!especie || especie.length > 80) {
    return res.status(400).json({ mensaje: "Indica la especie (hasta 80 caracteres)." });
  }
  if (descripcion.length < 10 || descripcion.length > 1500) {
    return res.status(400).json({ mensaje: "La descripción debe tener entre 10 y 1500 caracteres." });
  }
  if (!localidad || localidad.length > 120) {
    return res.status(400).json({ mensaje: "Indica la localidad (hasta 120 caracteres)." });
  }
  for (const campo of ["provincia", "pais", "referenciaUbicacion"]) {
    const maximo = campo === "referenciaUbicacion" ? 240 : 120;
    if (
      cuerpo[campo] !== undefined &&
      (typeof cuerpo[campo] !== "string" || cuerpo[campo].trim().length > maximo)
    ) {
      return res.status(400).json({ mensaje: `${campo} debe ser texto de hasta ${maximo} caracteres.` });
    }
  }
  let mascotaId = null;
  if (cuerpo.mascotaId !== undefined) {
    if (typeof cuerpo.mascotaId !== "string" || !cuerpo.mascotaId.trim()) {
      return res.status(400).json({ mensaje: "mascotaId debe ser el identificador de una mascota." });
    }
    mascotaId = cuerpo.mascotaId.trim();
    if (!obtenerDocumento(mascotaId)) {
      return res.status(404).json({ mensaje: "La mascota indicada no existe." });
    }
  }

  const latitud = leerCoordenada(cuerpo, "latitud");
  const longitud = leerCoordenada(cuerpo, "longitud");
  if (
    (latitud === null) !== (longitud === null) ||
    (latitud !== null &&
      (!Number.isFinite(latitud) ||
        latitud < -90 ||
        latitud > 90 ||
        !Number.isFinite(longitud) ||
        longitud < -180 ||
        longitud > 180))
  ) {
    return res.status(400).json({
      mensaje: "Las coordenadas deben incluir latitud y longitud válidas.",
    });
  }
  let fechaHecho = ahora();
  if (cuerpo.fechaHecho !== undefined) {
    if (typeof cuerpo.fechaHecho !== "string" || !Number.isFinite(Date.parse(cuerpo.fechaHecho))) {
      return res.status(400).json({ mensaje: "fechaHecho debe ser una fecha válida." });
    }
    fechaHecho = new Date(cuerpo.fechaHecho).toISOString();
  }

  // Guarda el aviso en SQLite y conserva las coordenadas exactas como datos privados.
  const fila = db
    .prepare(
      `INSERT INTO reportes_animales
        (tipo, mascota_id, reportante_id, especie, descripcion, localidad,
         provincia, pais, referencia_ubicacion, latitud_privada,
         longitud_privada, fecha_hecho, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      cuerpo.tipo,
      mascotaId,
      req.usuario.id,
      especie,
      descripcion,
      localidad,
      String(cuerpo.provincia ?? "").trim(),
      String(cuerpo.pais ?? "").trim(),
      String(cuerpo.referenciaUbicacion ?? "").trim(),
      latitud,
      longitud,
      fechaHecho,
      ahora(),
      ahora(),
    );
  const reporte = db
    .prepare("SELECT * FROM reportes_animales WHERE id = ?")
    .get(Number(fila.lastInsertRowid));
  res.status(201).json({ reporte: resultadoPrivado(reporte, req.usuario.id) });
});
// El creador o responsable de la mascota cierra el aviso cuando deja de estar activo.
router.patch("/:id/estado", autenticacionRequerida, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(404).json({ mensaje: "Reporte no encontrado." });
  }
  const reporte = db
    .prepare("SELECT * FROM reportes_animales WHERE id = ?")
    .get(id);
  if (!reporte) return res.status(404).json({ mensaje: "Reporte no encontrado." });
  if (!puedeGestionar(reporte, req.usuario.id)) {
    return res.status(403).json({ mensaje: "Solo quien creó el aviso o administra la mascota puede cerrarlo." });
  }
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).some((campo) => campo !== "estado")
  ) {
    return res.status(400).json({ mensaje: "Envía únicamente el nuevo estado del reporte." });
  }
  const { estado } = req.body ?? {};
  if (!new Set(["resuelto", "cancelado"]).has(estado)) {
    return res.status(400).json({ mensaje: "El estado final debe ser resuelto o cancelado." });
  }
  if (reporte.estado !== "abierto") {
    return res.status(409).json({ mensaje: "El reporte ya está cerrado." });
  }

  const mascota = reporte.tipo === "perdida" ? obtenerDocumento(reporte.mascota_id) : null;
  const anterior = mascota
    ? {
        estado: mascota.estado,
        publicar: mascota.publicar,
        reportePerdida: mascota.reportePerdida
          ? structuredClone(mascota.reportePerdida)
          : undefined,
        actualizadoEn: mascota.actualizadoEn,
      }
    : null;
  if (
    mascota &&
    (!mascota.reportePerdida?.reporteId || mascota.reportePerdida.reporteId === id)
  ) {
    if (mascota.reportePerdida?.reporteId === id) {
      mascota.publicar = Boolean(reporte.publicar_antes);
    }
    delete mascota.reportePerdida;
    if (mascota.estado === "perdida") mascota.estado = "registrada";
    mascota.actualizadoEn = ahora();
    try {
      await guardarDocumento(mascota);
    } catch (error) {
      mascota.estado = anterior.estado;
      mascota.publicar = anterior.publicar;
      mascota.actualizadoEn = anterior.actualizadoEn;
      if (anterior.reportePerdida) mascota.reportePerdida = anterior.reportePerdida;
      throw error;
    }
  }

  const fecha = ahora();
  try {
    db.prepare(
      "UPDATE reportes_animales SET estado = ?, actualizado_en = ?, resuelto_en = ? WHERE id = ? AND estado = 'abierto'",
    ).run(estado, fecha, estado === "resuelto" ? fecha : null, id);
  } catch (error) {
    if (mascota && anterior) {
      mascota.estado = anterior.estado;
      mascota.publicar = anterior.publicar;
      mascota.actualizadoEn = anterior.actualizadoEn;
      if (anterior.reportePerdida) mascota.reportePerdida = anterior.reportePerdida;
      else delete mascota.reportePerdida;
      await guardarDocumento(mascota);
    }
    throw error;
  }
  db.prepare(
    `UPDATE solicitudes_reportes
     SET estado = CASE WHEN estado = 'pendiente' THEN 'rechazada' ELSE estado END,
         compartir_contacto = 0,
         respondido_en = CASE WHEN estado = 'pendiente' THEN ? ELSE respondido_en END
     WHERE reporte_id = ?`,
  ).run(fecha, id);
  const actualizado = db
    .prepare("SELECT * FROM reportes_animales WHERE id = ?")
    .get(id);
  res.json({ reporte: resultadoPrivado(actualizado, req.usuario.id) });
});

export default router;
