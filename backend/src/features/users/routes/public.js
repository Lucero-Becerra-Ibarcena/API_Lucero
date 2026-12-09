import { Router } from "express";
import { db } from "../../../infrastructure/database.js";

const router = Router();

// La consulta pública de un usuario solo devuelve su nombre si decidió mostrarlo.
router.get("/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1)
    return res.status(404).json({ mensaje: "Usuario no encontrado." });
  const usuario = db
    .prepare(
      "SELECT id, nombre, nombre_publico, mostrar_nombre_publico FROM usuarios WHERE id = ?",
    )
    .get(id);
  if (!usuario)
    return res.status(404).json({ mensaje: "Usuario no encontrado." });
  res.json({
    usuario: usuario.mostrar_nombre_publico
      ? { id: usuario.id, nombre: usuario.nombre_publico || usuario.nombre }
      : { id: usuario.id },
  });
});

export default router;
