import { Router } from "express";
import { db } from "../../../infrastructure/database.js";
import { autenticacionOpcional, autenticacionRequerida } from "../../../infrastructure/auth.js";
import { ESTADOS_REPORTE, TIPOS_REPORTE, vistaReporte } from "../service.js";
import { normalizar, resultadoPrivado } from "../helpers.js";

const router = Router();

// Lista avisos públicos. Por defecto muestra solo los casos que siguen abiertos.
router.get("/", (req, res) => {
  const filtrosPermitidos = new Set([
    "tipo",
    "estado",
    "especie",
    "localidad",
    "provincia",
    "pais",
    "mascotaId",
  ]);
  for (const [campo, valor] of Object.entries(req.query)) {
    if (!filtrosPermitidos.has(campo) || Array.isArray(valor)) {
      return res.status(400).json({ mensaje: `Filtro no válido: ${campo}.` });
    }
  }
  const tipo = req.query.tipo;
  const estado = req.query.estado ?? "abierto";
  if (tipo !== undefined && !TIPOS_REPORTE.has(tipo)) {
    return res.status(400).json({ mensaje: "El tipo de reporte no es válido." });
  }
  if (!ESTADOS_REPORTE.has(estado)) {
    return res.status(400).json({ mensaje: "El estado del reporte no es válido." });
  }

  const filas = db
    .prepare(
      `SELECT * FROM reportes_animales
       WHERE estado = ?
       ORDER BY creado_en DESC, id DESC`,
    )
    .all(estado)
    .filter((fila) => {
      if (tipo && fila.tipo !== tipo) return false;
      for (const campo of ["especie", "localidad", "provincia", "pais"]) {
        if (
          req.query[campo] !== undefined &&
          !normalizar(fila[campo]).includes(normalizar(req.query[campo]))
        ) {
          return false;
        }
      }
      return (
        req.query.mascotaId === undefined ||
        fila.mascota_id === req.query.mascotaId
      );
    });
  res.json(filas.map((fila) => vistaReporte(fila)));
});

// Devuelve todos los avisos creados por la cuenta autenticada, incluida su ubicación exacta.
router.get("/mios", autenticacionRequerida, (req, res) => {
  const filas = db
    .prepare(
      `SELECT * FROM reportes_animales
       WHERE reportante_id = ? ORDER BY creado_en DESC, id DESC`,
    )
    .all(req.usuario.id);
  res.json(filas.map((fila) => vistaReporte(fila, { privado: true })));
});
// Devuelve el aviso público o agrega los campos privados a quien puede gestionarlo.
router.get("/:id", autenticacionOpcional, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(404).json({ mensaje: "Reporte no encontrado." });
  }
  const reporte = db
    .prepare("SELECT * FROM reportes_animales WHERE id = ?")
    .get(id);
  if (!reporte) return res.status(404).json({ mensaje: "Reporte no encontrado." });
  res.json(
    req.usuario
      ? resultadoPrivado(reporte, req.usuario.id)
      : vistaReporte(reporte),
  );
});

export default router;
