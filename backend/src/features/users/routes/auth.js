import { randomBytes, scryptSync } from "node:crypto";
import { Router } from "express";
import { ahora, db, vistaUsuario } from "../../../infrastructure/database.js";
import { autenticacionRequerida, tokenHash } from "../../../infrastructure/auth.js";
import { crearSesion, validarContrasena, verificarContrasena } from "../service.js";

const router = Router();

// POST /usuarios: crea la cuenta y devuelve una sesión de siete días.
router.post("/", (req, res) => {
  const cuerpo = req.body;
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    return res
      .status(400)
      .json({ mensaje: "Envía los datos como un objeto JSON." });
  }
  const nombre = typeof cuerpo.nombre === "string" ? cuerpo.nombre.trim() : "";
  const email =
    typeof cuerpo.email === "string" ? cuerpo.email.trim().toLowerCase() : "";
  if (!nombre)
    return res.status(400).json({ mensaje: "El nombre es obligatorio." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ mensaje: "Ingresa un email válido." });
  }
  if (!validarContrasena(cuerpo.contrasena)) {
    return res
      .status(400)
      .json({ mensaje: "La contraseña debe tener entre 15 y 128 caracteres." });
  }
  if (
    cuerpo.mostrarNombrePublico !== undefined &&
    typeof cuerpo.mostrarNombrePublico !== "boolean"
  ) {
    return res
      .status(400)
      .json({ mensaje: "mostrarNombrePublico debe ser verdadero o falso." });
  }
  for (const campo of ["nombrePublico", "telefono", "pais", "localidad"]) {
    if (cuerpo[campo] !== undefined && typeof cuerpo[campo] !== "string") {
      return res.status(400).json({ mensaje: `${campo} debe ser texto.` });
    }
  }

  // SQLite guarda un hash derivado de la contraseña con una sal aleatoria.
  const sal = randomBytes(16);
  const hash = scryptSync(cuerpo.contrasena, sal, 64).toString("hex");
  try {
    const resultado = db
      .prepare(
        `
      INSERT INTO usuarios
        (nombre, nombre_publico, mostrar_nombre_publico, email, hash_contrasena, sal_contrasena,
         telefono, pais, localidad, creado_en)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        nombre,
        String(cuerpo.nombrePublico ?? "").trim(),
        cuerpo.mostrarNombrePublico ? 1 : 0,
        email,
        hash,
        sal.toString("hex"),
        String(cuerpo.telefono ?? "").trim(),
        String(cuerpo.pais ?? "").trim(),
        String(cuerpo.localidad ?? "").trim(),
        ahora(),
      );
    const usuario = db
      .prepare("SELECT * FROM usuarios WHERE id = ?")
      .get(Number(resultado.lastInsertRowid));
    return res
      .status(201)
      .json({
        usuario: vistaUsuario(usuario),
        sesion: crearSesion(usuario.id),
      });
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(error.message)) {
      return res
        .status(409)
        .json({ mensaje: "Ya existe una cuenta con ese email." });
    }
    throw error;
  }
});

// POST /usuarios/login: inicia sesión con email y contraseña.
router.post("/login", (req, res) => {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const contrasena = req.body?.contrasena;
  if (!email || typeof contrasena !== "string" || contrasena.length > 128) {
    return res.status(400).json({ mensaje: "Envía email y contraseña." });
  }
  const usuario = db
    .prepare("SELECT * FROM usuarios WHERE email = ?")
    .get(email);
  if (!usuario)
    return res.status(401).json({ mensaje: "Email o contraseña incorrectos." });
  if (!verificarContrasena(usuario, contrasena)) {
    return res.status(401).json({ mensaje: "Email o contraseña incorrectos." });
  }
  return res.json({
    usuario: vistaUsuario(usuario),
    sesion: crearSesion(usuario.id),
  });
});
// Invalida el token de sesión actual.
router.post("/logout", autenticacionRequerida, (req, res) => {
  const hash = tokenHash(req.get("authorization").replace(/^Bearer\s+/i, ""));
  db.prepare("DELETE FROM sesiones WHERE token_hash = ?").run(hash);
  res.json({ mensaje: "Sesión cerrada." });
});

export default router;
