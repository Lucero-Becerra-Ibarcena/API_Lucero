import { Router } from "express";
import { ahora, db } from "../../../infrastructure/database.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";
import { CATEGORIAS, vistaLugar } from "../service.js";

const router = Router();

// POST /lugares guarda un servicio con sus coordenadas y su creador.
router.post("/", autenticacionRequerida, (req, res) => {
  const cuerpo = req.body ?? {};
  const nombre = typeof cuerpo.nombre === "string" ? cuerpo.nombre.trim() : "";
  const categoria =
    typeof cuerpo.categoria === "string"
      ? cuerpo.categoria.trim().toLowerCase()
      : "";
  const localidad =
    typeof cuerpo.localidad === "string" ? cuerpo.localidad.trim() : "";
  const pais = typeof cuerpo.pais === "string" ? cuerpo.pais.trim() : "";
  const latitud = Number(cuerpo.latitud);
  const longitud = Number(cuerpo.longitud);
  if (!nombre || !CATEGORIAS.has(categoria) || !localidad || !pais) {
    return res
      .status(400)
      .json({
        mensaje: "Se requieren nombre, categoría válida, localidad y país.",
      });
  }
  for (const campo of [
    "descripcion",
    "direccion",
    "provincia",
    "telefono",
    "email",
  ]) {
    if (cuerpo[campo] !== undefined && typeof cuerpo[campo] !== "string")
      return res.status(400).json({ mensaje: `${campo} debe ser texto.` });
  }
  if (
    !Number.isFinite(latitud) ||
    latitud < -90 ||
    latitud > 90 ||
    !Number.isFinite(longitud) ||
    longitud < -180 ||
    longitud > 180
  ) {
    return res
      .status(400)
      .json({
        mensaje: "Las coordenadas deben incluir latitud y longitud válidas.",
      });
  }
  if (cuerpo.guardia !== undefined && typeof cuerpo.guardia !== "boolean")
    return res
      .status(400)
      .json({ mensaje: "guardia debe ser verdadero o falso." });
  // Guarda las coordenadas del formulario y el ID de quien agregó el servicio.
  const resultado = db
    .prepare(
      `
    INSERT INTO lugares
      (creador_id, nombre, categoria, descripcion, direccion, localidad, provincia, pais, telefono, email, latitud, longitud, guardia, creado_en)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      req.usuario.id,
      nombre,
      categoria,
      String(cuerpo.descripcion ?? "").trim(),
      String(cuerpo.direccion ?? "").trim(),
      localidad,
      String(cuerpo.provincia ?? "").trim(),
      pais,
      String(cuerpo.telefono ?? "").trim(),
      String(cuerpo.email ?? "").trim(),
      latitud,
      longitud,
      cuerpo.guardia ? 1 : 0,
      ahora(),
    );
  // Usa el ID que generó SQLite para devolver el servicio recién creado.
  const lugar = db
    .prepare("SELECT * FROM lugares WHERE id = ?")
    .get(Number(resultado.lastInsertRowid));
  res.status(201).json(vistaLugar(lugar, req.usuario.id));
});

// PUT /lugares/:id permite al creador editar los datos y mover el pin.
router.put("/:id", autenticacionRequerida, (req, res) => {
  const id = Number(req.params.id);
  const lugar = db.prepare("SELECT * FROM lugares WHERE id = ?").get(id);
  if (!lugar) return res.status(404).json({ mensaje: "Lugar no encontrado." });
  if (lugar.creador_id !== req.usuario.id)
    return res
      .status(403)
      .json({ mensaje: "Solo quien agregó el punto puede editarlo." });
  const cuerpo = req.body;
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo))
    return res
      .status(400)
      .json({ mensaje: "Envía cambios como un objeto JSON." });
  const campos = [
    "nombre",
    "categoria",
    "descripcion",
    "direccion",
    "localidad",
    "provincia",
    "pais",
    "telefono",
    "email",
    "latitud",
    "longitud",
    "guardia",
  ];
  for (const campo of Object.keys(cuerpo)) {
    if (!campos.includes(campo))
      return res
        .status(400)
        .json({ mensaje: `No se puede actualizar el campo "${campo}".` });
  }
  const actualizados = { ...lugar };
  for (const campo of campos) {
    if (cuerpo[campo] === undefined) continue;
    if (["latitud", "longitud"].includes(campo))
      actualizados[campo] = Number(cuerpo[campo]);
    else if (campo === "guardia") {
      if (typeof cuerpo.guardia !== "boolean")
        return res
          .status(400)
          .json({ mensaje: "guardia debe ser verdadero o falso." });
      actualizados.guardia = cuerpo.guardia ? 1 : 0;
    } else {
      if (typeof cuerpo[campo] !== "string")
        return res.status(400).json({ mensaje: `${campo} debe ser texto.` });
      actualizados[campo] =
        campo === "categoria"
          ? cuerpo[campo].trim().toLowerCase()
          : cuerpo[campo].trim();
    }
  }
  if (
    !actualizados.nombre ||
    !actualizados.localidad ||
    !actualizados.pais ||
    !CATEGORIAS.has(actualizados.categoria)
  ) {
    return res
      .status(400)
      .json({
        mensaje:
          "El nombre, localidad, país y categoría deben seguir siendo válidos.",
      });
  }
  if (
    !Number.isFinite(actualizados.latitud) ||
    actualizados.latitud < -90 ||
    actualizados.latitud > 90 ||
    !Number.isFinite(actualizados.longitud) ||
    actualizados.longitud < -180 ||
    actualizados.longitud > 180
  ) {
    return res
      .status(400)
      .json({
        mensaje: "Las coordenadas deben incluir latitud y longitud válidas.",
      });
  }
  // Guarda en la misma fila los campos recibidos y conserva el resto.
  db.prepare(
    `
    UPDATE lugares SET nombre = ?, categoria = ?, descripcion = ?, direccion = ?, localidad = ?, provincia = ?, pais = ?,
      telefono = ?, email = ?, latitud = ?, longitud = ?, guardia = ? WHERE id = ?
  `,
  ).run(
    actualizados.nombre,
    actualizados.categoria,
    actualizados.descripcion,
    actualizados.direccion,
    actualizados.localidad,
    actualizados.provincia,
    actualizados.pais,
    actualizados.telefono,
    actualizados.email,
    actualizados.latitud,
    actualizados.longitud,
    actualizados.guardia,
    id,
  );
  res.json(
    vistaLugar(
      db.prepare("SELECT * FROM lugares WHERE id = ?").get(id),
      req.usuario.id,
    ),
  );
});

// DELETE /lugares/:id permite al creador borrar el servicio del directorio.
router.delete("/:id", autenticacionRequerida, (req, res) => {
  const id = Number(req.params.id);
  const lugar = db.prepare("SELECT * FROM lugares WHERE id = ?").get(id);
  if (!lugar) return res.status(404).json({ mensaje: "Lugar no encontrado." });
  if (lugar.creador_id !== req.usuario.id)
    return res
      .status(403)
      .json({ mensaje: "Solo quien agregó el punto puede eliminarlo." });
  db.prepare("DELETE FROM lugares WHERE id = ?").run(id);
  res.json({ mensaje: "Punto del mapa eliminado." });
});

export default router;
