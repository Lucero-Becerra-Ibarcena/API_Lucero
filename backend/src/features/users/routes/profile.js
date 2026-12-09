import { Router } from "express";
import { ahora, db, vistaUsuario } from "../../../infrastructure/database.js";
import { autenticacionRequerida } from "../../../infrastructure/auth.js";
import { actualizarContrasena, crearSesion, validarContrasena, verificarContrasena } from "../service.js";

const router = Router();

// Devuelve los datos privados de la cuenta autenticada.
router.get("/me", autenticacionRequerida, (req, res) => {
  res.json({
    usuario: vistaUsuario(req.usuario),
    sesion: {
      creadoEn: req.usuario.sesion_creada_en,
      venceEn: req.usuario.vence_en,
    },
  });
});
// Actualiza únicamente los campos editables del perfil propio.
router.patch("/me", autenticacionRequerida, (req, res) => {
  const cuerpo = req.body;
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    return res
      .status(400)
      .json({ mensaje: "Envía los cambios como un objeto JSON." });
  }
  const campos = {
    nombre: (valor) =>
      typeof valor === "string" && valor.trim() ? valor.trim() : null,
    nombrePublico: (valor) => (typeof valor === "string" ? valor.trim() : null),
    mostrarNombrePublico: (valor) =>
      typeof valor === "boolean" ? Number(valor) : null,
    telefono: (valor) => (typeof valor === "string" ? valor.trim() : null),
    pais: (valor) => (typeof valor === "string" ? valor.trim() : null),
    localidad: (valor) => (typeof valor === "string" ? valor.trim() : null),
  };
  const columnas = {
    nombre: "nombre",
    nombrePublico: "nombre_publico",
    mostrarNombrePublico: "mostrar_nombre_publico",
    telefono: "telefono",
    pais: "pais",
    localidad: "localidad",
  };
  const cambios = [];
  const valores = [];
  for (const [campo, valor] of Object.entries(cuerpo)) {
    if (!campos[campo])
      return res
        .status(400)
        .json({ mensaje: `No se puede modificar el campo "${campo}".` });
    const convertido = campos[campo](valor);
    if (convertido === null)
      return res
        .status(400)
        .json({ mensaje: `El valor de "${campo}" no es válido.` });
    cambios.push(`${columnas[campo]} = ?`);
    valores.push(convertido);
  }
  if (cambios.length === 0)
    return res
      .status(400)
      .json({ mensaje: "Envía al menos un campo para actualizar." });
  const usuario = db
    .prepare(`UPDATE usuarios SET ${cambios.join(", ")}, editado_en = ? WHERE id = ? RETURNING *`)
    .get(...valores, ahora(), req.usuario.id);
  res.json({ usuario: vistaUsuario(usuario) });
});

// Cambia la contraseña y renueva la sesión después de invalidar las anteriores.
router.patch("/me/contrasena", autenticacionRequerida, (req, res) => {
  const { contrasenaActual, nuevaContrasena } = req.body ?? {};
  if (!validarContrasena(nuevaContrasena)) {
    return res
      .status(400)
      .json({
        mensaje: "La nueva contraseña debe tener entre 15 y 128 caracteres.",
      });
  }
  const usuario = db
    .prepare("SELECT * FROM usuarios WHERE id = ?")
    .get(req.usuario.id);
  if (!verificarContrasena(usuario, contrasenaActual)) {
    return res
      .status(401)
      .json({ mensaje: "La contraseña actual no es correcta." });
  }

  let resultado;
  db.exec("BEGIN IMMEDIATE");
  try {
    resultado = {
      usuario: vistaUsuario(actualizarContrasena(usuario.id, nuevaContrasena)),
      sesion: crearSesion(usuario.id),
    };
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  res.json(resultado);
});

export default router;
