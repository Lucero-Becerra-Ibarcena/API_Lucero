import { Router } from "express";
import { db } from "../../../infrastructure/database.js";
import { autenticacionOpcional } from "../../../infrastructure/auth.js";
import { distanciaKm, listarResenas, vistaLugar } from "../service.js";

const router = Router();

// GET /lugares consulta en SQLite los servicios que usa el mapa.
router.get("/", autenticacionOpcional, (req, res) => {
  const condiciones = [];
  const valores = [];
  // Los filtros de la URL, como ?localidad=CABA, limitan la consulta en SQLite.
  for (const campo of ["categoria", "localidad", "provincia", "pais"]) {
    if (req.query[campo] !== undefined) {
      if (typeof req.query[campo] !== "string")
        return res
          .status(400)
          .json({ mensaje: `El filtro ${campo} debe ser texto.` });
      condiciones.push(`${campo} LIKE ? COLLATE NOCASE`);
      valores.push(`%${req.query[campo]}%`);
    }
  }
  if (req.query.guardia !== undefined) {
    if (!["true", "false"].includes(req.query.guardia))
      return res
        .status(400)
        .json({ mensaje: "guardia debe ser true o false." });
    condiciones.push("guardia = ?");
    valores.push(req.query.guardia === "true" ? 1 : 0);
  }
  let lugares = db
    .prepare(
      `SELECT * FROM lugares${condiciones.length ? ` WHERE ${condiciones.join(" AND ")}` : ""} ORDER BY verificado DESC, nombre COLLATE NOCASE`,
    )
    .all(...valores);
  if (
    req.query.latitud !== undefined ||
    req.query.longitud !== undefined ||
    req.query.radioKm !== undefined
  ) {
    const lat = Number(req.query.latitud);
    const lng = Number(req.query.longitud);
    const radio = Number(req.query.radioKm ?? 25);
    if (
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180 ||
      !Number.isFinite(radio) ||
      radio <= 0 ||
      radio > 500
    ) {
      return res
        .status(400)
        .json({
          mensaje:
            "Para buscar por distancia indica latitud, longitud y radioKm válidos (máximo 500).",
        });
    }
    // Conserva los lugares dentro del radio pedido a partir de las coordenadas recibidas.
    lugares = lugares.filter(
      (lugar) => distanciaKm(lat, lng, lugar.latitud, lugar.longitud) <= radio,
    );
  }
  res.json(lugares.map((lugar) => vistaLugar(lugar, req.usuario?.id ?? null)));
});

// GET /lugares/:id devuelve los datos y las coordenadas de un servicio.
router.get("/:id", autenticacionOpcional, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1)
    return res.status(404).json({ mensaje: "Lugar no encontrado." });
  const lugar = db.prepare("SELECT * FROM lugares WHERE id = ?").get(id);
  if (!lugar) return res.status(404).json({ mensaje: "Lugar no encontrado." });
  res.json(vistaLugar(lugar, req.usuario?.id ?? null));
});

// Lee opiniones de la comunidad sin exponer datos privados de las cuentas.
router.get("/:id/resenas", autenticacionOpcional, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1)
    return res.status(404).json({ mensaje: "Lugar no encontrado." });
  const lugar = db.prepare("SELECT id FROM lugares WHERE id = ?").get(id);
  if (!lugar) return res.status(404).json({ mensaje: "Lugar no encontrado." });
  const resumen = db
    .prepare(
      `SELECT COUNT(*) AS cantidad, COALESCE(AVG(puntuacion), 0) AS promedio
       FROM resenas_lugares WHERE lugar_id = ?`,
    )
    .get(id);
  const miResena = req.usuario
    ? db
        .prepare(
          `SELECT id, puntuacion, comentario, creado_en, actualizado_en
           FROM resenas_lugares WHERE lugar_id = ? AND usuario_id = ?`,
        )
        .get(id, req.usuario.id)
    : null;
  res.json({
    cantidad: resumen.cantidad,
    promedio: Number(Number(resumen.promedio).toFixed(1)),
    resenas: listarResenas(id),
    miResena: miResena
      ? {
          id: miResena.id,
          puntuacion: miResena.puntuacion,
          comentario: miResena.comentario,
          creadoEn: miResena.creado_en,
          actualizadoEn: miResena.actualizado_en,
        }
      : null,
  });
});

export default router;
