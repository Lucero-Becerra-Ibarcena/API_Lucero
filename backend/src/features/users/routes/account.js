import { Router } from "express";
import { db, ahora } from "../../../infrastructure/database.js";
import { eliminarFotosMascota } from "../../../infrastructure/fotos.js";
import { eliminarDocumento, obtenerDocumento } from "../../../infrastructure/documentos.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";
import { verificarContrasena } from "../service.js";

const router = Router();

// Elimina la cuenta y resuelve los perfiles de mascotas que dependían de ella.
router.delete("/me", autenticacionRequerida, async (req, res) => {
  const contrasena = req.body?.contrasena;
  const usuario = db
    .prepare("SELECT * FROM usuarios WHERE id = ?")
    .get(req.usuario.id);
  if (!verificarContrasena(usuario, contrasena)) {
    return res.status(401).json({ mensaje: "La contraseña no es correcta." });
  }

  const vinculos = db
    .prepare(
      "SELECT mascota_id, rol FROM responsables_mascota WHERE usuario_id = ? AND estado = 'activo'",
    )
    .all(usuario.id);
  const mascotasSinResponsable = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    const avisosPerdida = db
      .prepare(
        `SELECT id, mascota_id FROM reportes_animales
         WHERE reportante_id = ? AND tipo = 'perdida' AND estado = 'abierto'`,
      )
      .all(usuario.id);
    for (const aviso of avisosPerdida) {
      const nuevoResponsable = db
        .prepare(
          `SELECT usuario_id FROM responsables_mascota
           WHERE mascota_id = ? AND usuario_id <> ? AND estado = 'activo'
           ORDER BY CASE rol WHEN 'principal' THEN 0 ELSE 1 END, usuario_id
           LIMIT 1`,
        )
        .get(aviso.mascota_id, usuario.id);
      if (nuevoResponsable) {
        db.prepare(
          "UPDATE reportes_animales SET reportante_id = ?, actualizado_en = ? WHERE id = ?",
        ).run(nuevoResponsable.usuario_id, ahora(), aviso.id);
        db.prepare(
          `UPDATE solicitudes_reportes SET destinatario_id = ?
           WHERE reporte_id = ? AND destinatario_id = ? AND estado = 'pendiente'`,
        ).run(nuevoResponsable.usuario_id, aviso.id, usuario.id);
      }
    }

    for (const vinculo of vinculos) {
      if (vinculo.rol !== "principal") continue;
      const otrosResponsables = db
        .prepare(
          `SELECT usuario_id FROM responsables_mascota
           WHERE mascota_id = ? AND usuario_id <> ? AND estado = 'activo'
           ORDER BY usuario_id`,
        )
        .all(vinculo.mascota_id, usuario.id);

      if (otrosResponsables.length > 0) {
        // El perfil queda a cargo de otro responsable activo.
        db.prepare(
          "UPDATE responsables_mascota SET rol = 'cuidador' WHERE mascota_id = ? AND usuario_id = ?",
        ).run(vinculo.mascota_id, usuario.id);
        db.prepare(
          "UPDATE responsables_mascota SET rol = 'principal' WHERE mascota_id = ? AND usuario_id = ?",
        ).run(vinculo.mascota_id, otrosResponsables[0].usuario_id);
      } else {
        // Sin otra persona responsable, también se retira el perfil y sus solicitudes.
        db.prepare("DELETE FROM favoritos_usuario WHERE mascota_id = ?").run(
          vinculo.mascota_id,
        );
        db.prepare(
          "DELETE FROM solicitudes_contacto WHERE mascota_id = ?",
        ).run(vinculo.mascota_id);
        db.prepare(
          "DELETE FROM responsables_mascota WHERE mascota_id = ?",
        ).run(vinculo.mascota_id);
        const mascota = obtenerDocumento(vinculo.mascota_id);
        if (mascota) mascotasSinResponsable.push(mascota);
      }
    }

    db.prepare("DELETE FROM usuarios WHERE id = ?").run(usuario.id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  await Promise.all(
    mascotasSinResponsable.map(async (mascota) => {
      await eliminarFotosMascota(mascota);
      await eliminarDocumento(mascota.id);
    }),
  );
  res.json({ mensaje: "La cuenta y sus datos asociados fueron eliminados." });
});

export default router;
