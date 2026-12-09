import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ahora, db } from "../../infrastructure/database.js";
import { tokenHash } from "../../infrastructure/auth.js";

const DIAS_SESION = 7;

/** Crea un token aleatorio y guarda únicamente su hash con vencimiento. */
export function crearSesion(usuarioId) {
  const token = randomBytes(32).toString("base64url");
  const creadoEn = ahora();
  const venceEn = new Date(
    Date.parse(creadoEn) + DIAS_SESION * 24 * 60 * 60 * 1000,
  ).toISOString();
  db.prepare(
    "INSERT INTO sesiones (token_hash, usuario_id, vence_en, creado_en) VALUES (?, ?, ?, ?)",
  ).run(tokenHash(token), usuarioId, venceEn, creadoEn);
  return { token, creadoEn, venceEn };
}

/** Aplica los límites aceptados para una contraseña nueva. */
export function validarContrasena(valor) {
  return typeof valor === "string" && valor.length >= 15 && valor.length <= 128;
}

/** Cambia la credencial y revoca sesiones y enlaces en la transacción del solicitante. */
export function actualizarContrasena(usuarioId, contrasena) {
  const sal = randomBytes(16);
  const hash = scryptSync(contrasena, sal, 64).toString("hex");
  const usuario = db.prepare(
    "UPDATE usuarios SET hash_contrasena = ?, sal_contrasena = ?, editado_en = ? WHERE id = ? RETURNING *",
  ).get(hash, sal.toString("hex"), ahora(), usuarioId);
  db.prepare("DELETE FROM sesiones WHERE usuario_id = ?").run(usuarioId);
  db.prepare("DELETE FROM recuperaciones_contrasena WHERE usuario_id = ?").run(usuarioId);
  return usuario;
}

/** Compara la contraseña ingresada con el hash guardado para la cuenta. */
export function verificarContrasena(usuario, contrasena) {
  if (
    !usuario ||
    typeof contrasena !== "string" ||
    contrasena.length > 128
  ) {
    return false;
  }
  const esperado = Buffer.from(usuario.hash_contrasena, "hex");
  const recibido = scryptSync(
    contrasena,
    Buffer.from(usuario.sal_contrasena, "hex"),
    esperado.length,
  );
  return (
    esperado.length === recibido.length && timingSafeEqual(esperado, recibido)
  );
}
