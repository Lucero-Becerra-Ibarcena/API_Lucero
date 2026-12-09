import nodemailer from "nodemailer";

const MINUTOS_ENLACE = 30;
const LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

function configurarCorreo() {
  const prueba = process.env.NODE_ENV !== "production";
  const appUrl = process.env.HUELLAS_APP_URL;
  if (!appUrl) return null;

  try {
    const sitio = new URL(appUrl);
    const local = LOCALES.has(sitio.hostname);
    if (sitio.username || sitio.password ||
        (sitio.protocol !== "https:" && !(prueba && local && sitio.protocol === "http:"))) {
      throw new Error("Origen inválido");
    }
    if (prueba && local && process.env.HUELLAS_MAIL_PREVIEW === "1") {
      return { origen: sitio.origin, enviar: async (mensaje) => console.info(mensaje.text) };
    }

    const smtpUrl = process.env.HUELLAS_SMTP_URL;
    const from = process.env.HUELLAS_MAIL_FROM;
    if (!smtpUrl || !from) return null;
    const smtp = new URL(smtpUrl);
    if (!["smtp:", "smtps:"].includes(smtp.protocol) || !smtp.hostname) {
      throw new Error("Servidor SMTP inválido");
    }
    const secure = smtp.protocol === "smtps:";
    const transporte = nodemailer.createTransport({
      host: smtp.hostname,
      port: Number(smtp.port || (secure ? 465 : 587)),
      secure,
      requireTLS: !secure,
      auth: smtp.username ? {
        user: decodeURIComponent(smtp.username),
        pass: decodeURIComponent(smtp.password),
      } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    return { origen: sitio.origin, enviar: (mensaje) => transporte.sendMail({ from, ...mensaje }) };
  } catch {
    console.error("Revisa HUELLAS_APP_URL y la configuración del correo de recuperación.");
    return null;
  }
}

const correo = configurarCorreo();
export const recuperacionDisponible = Boolean(correo);
export const vigenciaRecuperacionMs = MINUTOS_ENLACE * 60_000;

// Envía por correo el enlace para restablecer la contraseña.
export async function enviarRecuperacion(email, token) {
  const enlace = new URL("/app/restablecer-contrasena", correo.origen);
  enlace.hash = new URLSearchParams({ token }).toString();
  await correo.enviar({
    to: { address: email, name: "" },
    subject: "Restablece tu contraseña de Huellas",
    text: `Abre este enlace para crear una contraseña nueva de Huellas. Vence en ${MINUTOS_ENLACE} minutos.

${enlace.href}

Si no pediste el cambio, puedes ignorar este mensaje.`,
  });
}
