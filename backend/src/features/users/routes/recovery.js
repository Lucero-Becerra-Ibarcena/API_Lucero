import { randomBytes } from "node:crypto";
import { Router } from "express";
import { db } from "../../../infrastructure/database.js";
import { tokenHash } from "../../../infrastructure/auth.js";
import {
  enviarRecuperacion,
  recuperacionDisponible,
  vigenciaRecuperacionMs,
} from "../../../infrastructure/correo.js";
import { actualizarContrasena, validarContrasena } from "../service.js";

const router = Router();
const ESPERA_CORREO_MS = 60_000;
const LIMITE_POR_IP = 30;
let finVentana = 0;
const solicitudesPorIp = new Map();

function admitirSolicitud(ip) {
  const momento = Date.now();
  if (momento >= finVentana) {
    solicitudesPorIp.clear();
    finVentana = momento + ESPERA_CORREO_MS;
  }
  const cantidad = solicitudesPorIp.get(ip) ?? 0;
  if (cantidad >= LIMITE_POR_IP) return false;
  solicitudesPorIp.set(ip, cantidad + 1);
  return true;
}

async function emitirEnlace(email) {
  const usuario = db.prepare("SELECT id, email FROM usuarios WHERE email = ?").get(email);
  if (!usuario) return;

  const token = randomBytes(32).toString("base64url");
  const hash = tokenHash(token);
  const momento = Date.now();
  const resultado = db.prepare(`
    INSERT INTO recuperaciones_contrasena (usuario_id, token_hash, solicitado_en, vence_en)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(usuario_id) DO UPDATE SET
      token_hash = excluded.token_hash, solicitado_en = excluded.solicitado_en, vence_en = excluded.vence_en
    WHERE recuperaciones_contrasena.solicitado_en <= ?
  `).run(usuario.id, hash, momento, momento + vigenciaRecuperacionMs, momento - ESPERA_CORREO_MS);
  if (!resultado.changes) return;

  try {
    await enviarRecuperacion(usuario.email, token);
  } catch (error) {
    db.prepare("DELETE FROM recuperaciones_contrasena WHERE token_hash = ?").run(hash);
    throw error;
  }
}

// Solicita un enlace temporal para recuperar la cuenta.
router.post("/recuperar-contrasena", (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ mensaje: "Ingresa un email válido." });
  }
  if (!recuperacionDisponible) {
    return res.status(503).json({ mensaje: "La recuperación por correo todavía no está disponible. Inténtalo más tarde." });
  }
  if (!admitirSolicitud(req.ip)) {
    return res.status(429).set("Retry-After", "60").json({ mensaje: "Espera un minuto antes de pedir otro enlace." });
  }

  res.status(202).json({ mensaje: "Si el email está registrado en Huellas, recibirás un enlace para cambiar tu contraseña." });
  setImmediate(() => {
    emitirEnlace(email).catch(() => console.error("No se pudo enviar un correo de recuperación de Huellas."));
  });
});

// Verifica el enlace antes de guardar una contraseña nueva.
router.post("/restablecer-contrasena", (req, res) => {
  const { token, nuevaContrasena } = req.body ?? {};
  const enlaceInvalido = () => res.status(400).json({
    mensaje: "El enlace venció, ya se usó o no es válido. Pide un enlace nuevo.",
  });
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return enlaceInvalido();
  }
  if (!validarContrasena(nuevaContrasena)) {
    return res.status(400).json({ mensaje: "La contraseña debe tener entre 15 y 128 caracteres." });
  }

  const recuperacion = db.prepare(
    "SELECT usuario_id FROM recuperaciones_contrasena WHERE token_hash = ? AND vence_en > ?",
  );
  const hash = tokenHash(token);
  if (!recuperacion.get(hash, Date.now())) return enlaceInvalido();

  db.exec("BEGIN IMMEDIATE");
  try {
    const cuenta = recuperacion.get(hash, Date.now());
    if (!cuenta) {
      db.exec("ROLLBACK");
      return enlaceInvalido();
    }
    actualizarContrasena(cuenta.usuario_id, nuevaContrasena);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  res.json({ mensaje: "Contraseña actualizada. Ya puedes iniciar sesión." });
});

export default router;
