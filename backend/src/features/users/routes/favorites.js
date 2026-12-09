import { Router } from "express";
import { ahora, db } from "../../../infrastructure/database.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";

const router = Router();

// Lista y persiste los favoritos de la cuenta, compartidos por todos sus equipos.
router.get("/me/favoritos", autenticacionRequerida, (req, res) => {
  const favoritos = db
    .prepare(
      "SELECT mascota_id FROM favoritos_usuario WHERE usuario_id = ? ORDER BY creado_en DESC",
    )
    .all(req.usuario.id)
    .map((fila) => fila.mascota_id);
  res.json({ mascotaIds: favoritos });
});

// Importa favoritos antiguos del navegador sin pisar cambios hechos en otro equipo.
router.post("/me/favoritos", autenticacionRequerida, (req, res) => {
  const mascotaIds = req.body?.mascotaIds;
  if (
    !Array.isArray(mascotaIds) ||
    mascotaIds.length > 500 ||
    mascotaIds.some(
      (id) => typeof id !== "string" || !id.trim() || id.length > 128,
    )
  ) {
    return res.status(400).json({ mensaje: "La lista de favoritos no es válida." });
  }
  const unicos = [...new Set(mascotaIds.map((id) => id.trim()))];
  const insertar = db.prepare(
    "INSERT OR IGNORE INTO favoritos_usuario (usuario_id, mascota_id, creado_en) VALUES (?, ?, ?)",
  );
  for (const mascotaId of unicos)
    insertar.run(req.usuario.id, mascotaId, ahora());
  const favoritos = db
    .prepare(
      "SELECT mascota_id FROM favoritos_usuario WHERE usuario_id = ? ORDER BY creado_en DESC",
    )
    .all(req.usuario.id)
    .map((fila) => fila.mascota_id);
  res.json({ mascotaIds: favoritos });
});

router.put("/me/favoritos/:mascotaId", autenticacionRequerida, (req, res) => {
  const mascotaId = req.params.mascotaId.trim();
  if (!mascotaId || mascotaId.length > 128)
    return res.status(400).json({ mensaje: "El identificador no es válido." });
  db.prepare(
    "INSERT OR IGNORE INTO favoritos_usuario (usuario_id, mascota_id, creado_en) VALUES (?, ?, ?)",
  ).run(req.usuario.id, mascotaId, ahora());
  res.status(204).end();
});

router.delete(
  "/me/favoritos/:mascotaId",
  autenticacionRequerida,
  (req, res) => {
    db.prepare(
      "DELETE FROM favoritos_usuario WHERE usuario_id = ? AND mascota_id = ?",
    ).run(req.usuario.id, req.params.mascotaId);
    res.status(204).end();
  },
);

export default router;
