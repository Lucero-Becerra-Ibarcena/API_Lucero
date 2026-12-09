import { Router } from "express";
import { ahora, db, responsablePrincipal } from "../../../infrastructure/database.js";
import { obtenerDocumento } from "../../../infrastructure/documentos.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";
import { reportePerdidaAbierto } from "../../reports/service.js";
import { vistaSolicitudReporte } from "../service.js";

const router = Router();
router.use(autenticacionRequerida);

// Envía una solicitud de ayuda a quien publicó un aviso abierto de encuentro o riesgo.
router.post("/reportes/solicitudes", (req, res) => {
  const reporteId = Number(req.body?.reporteId);
  const mensaje = req.body?.mensaje;
  if (
    !Number.isInteger(reporteId) ||
    reporteId < 1 ||
    typeof mensaje !== "string" ||
    mensaje.trim().length < 10 ||
    mensaje.trim().length > 1000
  ) {
    return res.status(400).json({
      mensaje: "Envía reporteId y un mensaje de entre 10 y 1000 caracteres.",
    });
  }
  const reporte = db
    .prepare("SELECT id, tipo, estado, reportante_id FROM reportes_animales WHERE id = ?")
    .get(reporteId);
  if (!reporte) return res.status(404).json({ mensaje: "Reporte no encontrado." });
  if (reporte.tipo === "perdida") {
    return res.status(400).json({
      mensaje: "Para una mascota perdida, envía el mensaje a su perfil con mascotaId.",
    });
  }
  if (reporte.estado !== "abierto") {
    return res.status(409).json({ mensaje: "Este reporte ya está cerrado." });
  }
  if (reporte.reportante_id === req.usuario.id) {
    return res.status(400).json({ mensaje: "No puedes enviarte una solicitud a tu propia cuenta." });
  }
  const pendiente = db
    .prepare(
      `SELECT 1 FROM solicitudes_reportes
       WHERE reporte_id = ? AND solicitante_id = ? AND destinatario_id = ? AND estado = 'pendiente'`,
    )
    .get(reporteId, req.usuario.id, reporte.reportante_id);
  if (pendiente) {
    return res.status(409).json({ mensaje: "Ya tienes una solicitud pendiente para este reporte." });
  }
  const resultado = db
    .prepare(
      `INSERT INTO solicitudes_reportes
         (reporte_id, solicitante_id, destinatario_id, mensaje, creado_en)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(reporteId, req.usuario.id, reporte.reportante_id, mensaje.trim(), ahora());
  res.status(201).json({
    id: Number(resultado.lastInsertRowid),
    reporteId,
    estado: "pendiente",
    mensaje: "Solicitud de ayuda enviada dentro de Huellas.",
  });
});

// Lista solicitudes de ayuda enviadas y recibidas por la cuenta.
router.get("/reportes/solicitudes", (req, res) => {
  const filas = db
    .prepare(
      `SELECT c.*, r.tipo AS tipo_reporte,
              u.nombre AS nombre_remitente,
              u.nombre_publico AS nombre_publico_remitente,
              u.mostrar_nombre_publico AS mostrar_nombre_remitente,
              d.nombre AS nombre_destinatario,
              d.nombre_publico AS nombre_publico_destinatario,
              d.mostrar_nombre_publico AS mostrar_nombre_destinatario
       FROM solicitudes_reportes c
       JOIN reportes_animales r ON r.id = c.reporte_id
       JOIN usuarios u ON u.id = c.solicitante_id
       JOIN usuarios d ON d.id = c.destinatario_id
       WHERE c.solicitante_id = ? OR c.destinatario_id = ?
       ORDER BY c.id DESC`,
    )
    .all(req.usuario.id, req.usuario.id);
  res.json(filas.map((fila) => vistaSolicitudReporte(fila, req.usuario.id)));
});

// Quien publicó el aviso acepta o rechaza el contacto y autoriza compartir datos.
router.patch("/reportes/solicitudes/:id", (req, res) => {
  const id = Number(req.params.id);
  const solicitud = db
    .prepare("SELECT * FROM solicitudes_reportes WHERE id = ?")
    .get(id);
  if (!solicitud) return res.status(404).json({ mensaje: "Solicitud no encontrada." });
  if (solicitud.destinatario_id !== req.usuario.id) {
    return res.status(403).json({ mensaje: "Solo quien publicó el reporte puede responder." });
  }
  if (solicitud.estado !== "pendiente") {
    return res.status(409).json({ mensaje: "La solicitud ya fue respondida." });
  }
  const decision = req.body?.decision;
  const compartir = req.body?.compartirContacto ?? false;
  if (!["aceptar", "rechazar"].includes(decision) || typeof compartir !== "boolean") {
    return res.status(400).json({
      mensaje: "Envía decision como aceptar o rechazar y compartirContacto como verdadero o falso.",
    });
  }
  if (decision === "rechazar" && compartir) {
    return res.status(400).json({ mensaje: "No se puede compartir contacto al rechazar." });
  }
  const estado = decision === "aceptar" ? "aceptada" : "rechazada";
  db.prepare(
    "UPDATE solicitudes_reportes SET estado = ?, compartir_contacto = ?, respondido_en = ? WHERE id = ?",
  ).run(estado, compartir ? 1 : 0, ahora(), id);
  res.json({ id, estado, compartirContacto: compartir });
});

// Permite cancelar una solicitud de ayuda que aún no recibió respuesta.
router.delete("/reportes/solicitudes/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(404).json({ mensaje: "Solicitud no encontrada." });
  }
  const solicitud = db
    .prepare("SELECT solicitante_id, estado FROM solicitudes_reportes WHERE id = ?")
    .get(id);
  if (!solicitud) return res.status(404).json({ mensaje: "Solicitud no encontrada." });
  if (solicitud.solicitante_id !== req.usuario.id) {
    return res.status(403).json({ mensaje: "Solo quien envió la solicitud puede cancelarla." });
  }
  if (solicitud.estado !== "pendiente") {
    return res.status(409).json({ mensaje: "Solo se pueden cancelar solicitudes pendientes." });
  }
  db.prepare("DELETE FROM solicitudes_reportes WHERE id = ?").run(id);
  res.json({ mensaje: "Solicitud de ayuda cancelada." });
});

// Devuelve email y teléfono del reportante tras su autorización expresa.
router.get("/reportes/solicitudes/:id/contacto", (req, res) => {
  const id = Number(req.params.id);
  const solicitud = db
    .prepare("SELECT * FROM solicitudes_reportes WHERE id = ?")
    .get(id);
  if (!solicitud) return res.status(404).json({ mensaje: "Solicitud no encontrada." });
  if (
    solicitud.solicitante_id !== req.usuario.id &&
    solicitud.destinatario_id !== req.usuario.id
  ) {
    return res.status(403).json({ mensaje: "No tienes acceso a esta solicitud." });
  }
  if (solicitud.estado !== "aceptada" || !solicitud.compartir_contacto) {
    return res.status(403).json({ mensaje: "El reportante todavía no autorizó compartir sus datos." });
  }
  const contacto = db
    .prepare("SELECT email, telefono FROM usuarios WHERE id = ?")
    .get(solicitud.destinatario_id);
  res.json({ email: contacto.email, telefono: contacto.telefono || null });
});

// El reportante puede revocar el acceso a sus datos luego de aceptarlo.
router.delete("/reportes/solicitudes/:id/contacto", (req, res) => {
  const id = Number(req.params.id);
  const solicitud = db
    .prepare("SELECT destinatario_id, compartir_contacto FROM solicitudes_reportes WHERE id = ?")
    .get(id);
  if (!solicitud) return res.status(404).json({ mensaje: "Solicitud no encontrada." });
  if (solicitud.destinatario_id !== req.usuario.id) {
    return res.status(403).json({ mensaje: "Solo quien compartió sus datos puede revocar el acceso." });
  }
  if (!solicitud.compartir_contacto) {
    return res.status(409).json({ mensaje: "No hay datos de contacto compartidos." });
  }
  db.prepare("UPDATE solicitudes_reportes SET compartir_contacto = 0 WHERE id = ?").run(id);
  res.json({ mensaje: "Acceso al contacto revocado." });
});

export default router;
