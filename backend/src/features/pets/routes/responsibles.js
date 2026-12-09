import { Router } from "express";
import * as service from "../service.js";

const {
  agregarResponsable, ahora, db, esResponsablePrincipal, puedeAdministrarMascota,
  responsablePrincipal, responsablesPublicos, usuarioPublico,
  contenidoFotoValido, eliminarFotosMascota, extensionesFoto, guardarFotoMascota,
  maximoBytesFoto, maximoFotosMascota, rutaArchivoFoto,
  eliminarDocumento, guardarDocumento, listarDocumentos, obtenerDocumento,
  autenticacionOpcional, autenticacionRequerida,
  crearReporte, eliminarReporte, reportePerdidaAbierto,
  tipoFotoPermitido, CAMPOS_PERFIL, ESTADOS, ESTADOS_INICIALES,
  CAMPOS_REPORTE_PERDIDA, ALIAS, normalizar, leerCoordenada, encontrarPerfil,
  tomarCampos, validarCampos, proyeccionPublica, aPropietario, valorCampo,
  coincide, responsableAutorizado, retirarPermisosDeContacto,
} = service;


const router = Router();

// Invita a una cuenta existente y requiere que esa persona acepte la responsabilidad.
router.post("/:id/responsables", autenticacionRequerida, (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  if (!responsableAutorizado(req, res, mascota, true)) return;
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const rol = req.body?.rol;
  if (!email || !["cuidador", "refugio", "transito"].includes(rol)) {
    return res
      .status(400)
      .json({
        mensaje:
          "Envía el email de una cuenta y un rol: cuidador, refugio o transito.",
      });
  }
  const invitado = db
    .prepare("SELECT id FROM usuarios WHERE email = ?")
    .get(email);
  if (!invitado)
    return res
      .status(404)
      .json({ mensaje: "No existe una cuenta con ese email." });
  if (invitado.id === req.usuario.id)
    return res
      .status(400)
      .json({ mensaje: "Ya eres el responsable principal." });
  const existente = db
    .prepare(
      "SELECT estado FROM responsables_mascota WHERE mascota_id = ? AND usuario_id = ?",
    )
    .get(mascota.id, invitado.id);
  if (existente?.estado === "activo")
    return res
      .status(409)
      .json({ mensaje: "Esa cuenta ya tiene acceso al perfil." });
  if (existente?.estado === "pendiente")
    return res
      .status(409)
      .json({ mensaje: "Ya hay una invitación pendiente para esa cuenta." });
  agregarResponsable(mascota.id, invitado.id, rol, "pendiente");
  res
    .status(202)
    .json({
      mensaje: "Invitación enviada. La otra persona debe aceptarla.",
      estado: "pendiente",
    });
});

// Consulta los responsables de un perfil que la cuenta puede administrar.
router.get("/:id/responsables", autenticacionRequerida, (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  if (!puedeAdministrarMascota(mascota.id, req.usuario.id))
    return res
      .status(403)
      .json({ mensaje: "No tienes permiso para ver este perfil." });
  const filas = db
    .prepare(
      `
    SELECT r.usuario_id, r.rol, r.estado, u.nombre, u.nombre_publico, u.mostrar_nombre_publico
    FROM responsables_mascota r JOIN usuarios u ON u.id = r.usuario_id
    WHERE r.mascota_id = ? ORDER BY CASE r.rol WHEN 'principal' THEN 0 ELSE 1 END, u.nombre
  `,
    )
    .all(mascota.id);
  res.json(
    filas.map((fila) => ({
      usuarioId: fila.usuario_id,
      nombre: fila.mostrar_nombre_publico
        ? fila.nombre_publico || fila.nombre
        : undefined,
      rol: fila.rol,
      estado: fila.estado,
    })),
  );
});

// Acepta una invitación pendiente para compartir el cuidado de una mascota.
router.post("/:id/responsables/aceptar", autenticacionRequerida, (req, res) => {
  const invitacion = db
    .prepare(
      `
    SELECT rol FROM responsables_mascota WHERE mascota_id = ? AND usuario_id = ? AND estado = 'pendiente'
  `,
    )
    .get(req.params.id, req.usuario.id);
  if (!invitacion)
    return res
      .status(404)
      .json({
        mensaje: "No tienes una invitación pendiente para esta mascota.",
      });
  db.prepare(
    `UPDATE responsables_mascota SET estado = 'activo' WHERE mascota_id = ? AND usuario_id = ?`,
  ).run(req.params.id, req.usuario.id);
  res.json({
    mensaje: "Invitación aceptada.",
    mascotaId: req.params.id,
    rol: invitacion.rol,
  });
});

router.delete(
  "/:id/responsables/:usuarioId",
  autenticacionRequerida,
  (req, res) => {
    const mascota = obtenerDocumento(req.params.id);
    if (!mascota)
      return res.status(404).json({ mensaje: "Mascota no encontrada." });
    if (!responsableAutorizado(req, res, mascota, true)) return;
    const usuarioId = Number(req.params.usuarioId);
    const resultado = db
      .prepare(
        `DELETE FROM responsables_mascota WHERE mascota_id = ? AND usuario_id = ? AND rol <> 'principal'`,
      )
      .run(mascota.id, usuarioId);
    if (!resultado.changes)
      return res
        .status(404)
        .json({ mensaje: "Responsable secundario no encontrado." });
    res.json({ mensaje: "Responsabilidad compartida revocada." });
  },
);

export default router;
