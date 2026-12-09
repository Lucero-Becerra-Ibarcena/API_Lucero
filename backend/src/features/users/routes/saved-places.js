import { Router } from "express";
import { ahora, db } from "../../../infrastructure/database.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";

const router = Router();

function lugarIdsGuardados(usuarioId) {
  return db
    .prepare(
      "SELECT lugar_id FROM favoritos_lugar_usuario WHERE usuario_id = ? ORDER BY creado_en DESC, lugar_id DESC",
    )
    .all(usuarioId)
    .map((fila) => fila.lugar_id);
}

// Devuelve los lugares que la cuenta marcó en el mapa.
router.get("/me/lugares-guardados", autenticacionRequerida, (req, res) => {
  res.json({ lugarIds: lugarIdsGuardados(req.usuario.id) });
});

// Importa marcas locales del navegador al iniciar sesión sin quitar las existentes.
router.post("/me/lugares-guardados", autenticacionRequerida, (req, res) => {
  const values = req.body?.lugarIds;
  if (
    !Array.isArray(values) ||
    values.length > 500 ||
    values.some(
      (value) =>
        !["number", "string"].includes(typeof value) ||
        !Number.isInteger(Number(value)) ||
        Number(value) < 1,
    )
  ) {
    return res.status(400).json({ mensaje: "La lista de lugares guardados no es válida." });
  }

  const insert = db.prepare(
    "INSERT OR IGNORE INTO favoritos_lugar_usuario (usuario_id, lugar_id, creado_en) SELECT ?, id, ? FROM lugares WHERE id = ?",
  );
  for (const lugarId of new Set(values.map(Number)))
    insert.run(req.usuario.id, ahora(), lugarId);
  res.json({ lugarIds: lugarIdsGuardados(req.usuario.id) });
});

router.put("/me/lugares-guardados/:lugarId", autenticacionRequerida, (req, res) => {
  const lugarId = Number(req.params.lugarId);
  if (!Number.isInteger(lugarId) || lugarId < 1)
    return res.status(400).json({ mensaje: "El identificador del lugar no es válido." });
  const exists = db.prepare("SELECT id FROM lugares WHERE id = ?").get(lugarId);
  if (!exists) return res.status(404).json({ mensaje: "Lugar no encontrado." });

  db.prepare(
    "INSERT OR IGNORE INTO favoritos_lugar_usuario (usuario_id, lugar_id, creado_en) VALUES (?, ?, ?)",
  ).run(req.usuario.id, lugarId, ahora());
  res.status(204).end();
});

router.delete(
  "/me/lugares-guardados/:lugarId",
  autenticacionRequerida,
  (req, res) => {
    const lugarId = Number(req.params.lugarId);
    if (!Number.isInteger(lugarId) || lugarId < 1)
      return res.status(400).json({ mensaje: "El identificador del lugar no es válido." });
    db.prepare(
      "DELETE FROM favoritos_lugar_usuario WHERE usuario_id = ? AND lugar_id = ?",
    ).run(req.usuario.id, lugarId);
    res.status(204).end();
  },
);

export default router;
