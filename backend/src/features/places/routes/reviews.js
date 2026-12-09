import { Router } from "express";
import { ahora, db } from "../../../infrastructure/database.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";
import { datosResena } from "../service.js";

const router = Router();

// Publica una única reseña por cuenta y servicio.
router.post("/:id/resenas", autenticacionRequerida, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1)
    return res.status(404).json({ mensaje: "Lugar no encontrado." });
  if (!db.prepare("SELECT id FROM lugares WHERE id = ?").get(id))
    return res.status(404).json({ mensaje: "Lugar no encontrado." });
  const datos = datosResena(req.body);
  if (datos.error) return res.status(400).json({ mensaje: datos.error });
  if (
    db
      .prepare("SELECT id FROM resenas_lugares WHERE lugar_id = ? AND usuario_id = ?")
      .get(id, req.usuario.id)
  )
    return res.status(409).json({ mensaje: "Ya publicaste una reseña para este lugar. Puedes editarla." });
  const fecha = ahora();
  let resultado;
  try {
    resultado = db
      .prepare(
        `INSERT INTO resenas_lugares
          (lugar_id, usuario_id, puntuacion, comentario, creado_en, actualizado_en)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, req.usuario.id, datos.puntuacion, datos.comentario, fecha, fecha);
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed"))
      return res.status(409).json({ mensaje: "Ya publicaste una reseña para este lugar. Puedes editarla." });
    throw error;
  }
  res.status(201).json({
    id: Number(resultado.lastInsertRowid),
    puntuacion: datos.puntuacion,
    comentario: datos.comentario,
    creadoEn: fecha,
    actualizadoEn: fecha,
  });
});

// Permite actualizar solo la reseña perteneciente a la cuenta autenticada.
router.put("/:id/resenas/:resenaId", autenticacionRequerida, (req, res) => {
  const id = Number(req.params.id);
  const resenaId = Number(req.params.resenaId);
  if (!Number.isInteger(id) || id < 1 || !Number.isInteger(resenaId) || resenaId < 1)
    return res.status(404).json({ mensaje: "Reseña no encontrada." });
  const resena = db
    .prepare("SELECT * FROM resenas_lugares WHERE id = ? AND lugar_id = ?")
    .get(resenaId, id);
  if (!resena) return res.status(404).json({ mensaje: "Reseña no encontrada." });
  if (resena.usuario_id !== req.usuario.id)
    return res.status(403).json({ mensaje: "Solo puedes editar tu propia reseña." });
  const datos = datosResena(req.body);
  if (datos.error) return res.status(400).json({ mensaje: datos.error });
  const actualizadoEn = ahora();
  db.prepare(
    "UPDATE resenas_lugares SET puntuacion = ?, comentario = ?, actualizado_en = ? WHERE id = ?",
  ).run(datos.puntuacion, datos.comentario, actualizadoEn, resenaId);
  res.json({
    id: resenaId,
    puntuacion: datos.puntuacion,
    comentario: datos.comentario,
    creadoEn: resena.creado_en,
    actualizadoEn,
  });
});

// Elimina únicamente la reseña propia para mantener el control de cada aporte.
router.delete("/:id/resenas/:resenaId", autenticacionRequerida, (req, res) => {
  const id = Number(req.params.id);
  const resenaId = Number(req.params.resenaId);
  const resena = db
    .prepare("SELECT * FROM resenas_lugares WHERE id = ? AND lugar_id = ?")
    .get(resenaId, id);
  if (!resena) return res.status(404).json({ mensaje: "Reseña no encontrada." });
  if (resena.usuario_id !== req.usuario.id)
    return res.status(403).json({ mensaje: "Solo puedes eliminar tu propia reseña." });
  db.prepare("DELETE FROM resenas_lugares WHERE id = ?").run(resenaId);
  res.json({ mensaje: "Tu reseña fue eliminada." });
});

export default router;
