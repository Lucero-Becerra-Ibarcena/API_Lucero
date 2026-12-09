import { db } from "../../infrastructure/database.js";

export const CATEGORIAS = new Set([
  "veterinaria",
  "guardia",
  "tienda",
  "peluqueria",
  "refugio",
  "guarderia",
  "escuela",
  "perrera",
  "parque",
  "pet_friendly",
  "otro",
]);

// Arma el JSON del servicio y agrupa latitud y longitud dentro de ubicacion.
export function vistaLugar(lugar, usuarioId = null) {
  const lat = lugar.latitud;
  const lng = lugar.longitud;
  const tieneCoords = Number.isFinite(lat) && Number.isFinite(lng);
  const resenas = db
    .prepare(
      `SELECT COUNT(*) AS cantidad, COALESCE(AVG(puntuacion), 0) AS promedio
       FROM resenas_lugares WHERE lugar_id = ?`,
    )
    .get(lugar.id);
  const miResena = usuarioId
    ? db
        .prepare(
          `SELECT id, puntuacion, comentario, creado_en, actualizado_en
           FROM resenas_lugares WHERE lugar_id = ? AND usuario_id = ?`,
        )
        .get(lugar.id, usuarioId)
    : null;

  return {
    id: lugar.id,
    nombre: lugar.nombre,
    categoria: lugar.categoria,
    descripcion: lugar.descripcion,
    direccion: lugar.direccion,
    localidad: lugar.localidad,
    provincia: lugar.provincia,
    pais: lugar.pais,
    telefono: lugar.telefono || null,
    email: lugar.email || null,
    ubicacion: { latitud: lat, longitud: lng },
    guardia: Boolean(lugar.guardia),
    verificado: Boolean(lugar.verificado),
    propio: usuarioId !== null && lugar.creador_id === usuarioId,
    resenas: {
      cantidad: resenas.cantidad,
      promedio: Number(Number(resenas.promedio).toFixed(1)),
      miResena: miResena
        ? {
            id: miResena.id,
            puntuacion: miResena.puntuacion,
            comentario: miResena.comentario,
            creadoEn: miResena.creado_en,
            actualizadoEn: miResena.actualizado_en,
          }
        : null,
    },
    // Abre la navegación peatonal en Google Maps, donde puede seguirse el GPS.
    comoLlegarUrl: tieneCoords
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking&dir_action=navigate`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([lugar.direccion, lugar.localidad, lugar.pais].filter(Boolean).join(", "))}`,
  };
}

// Convierte un valor recibido del formulario y valida la reseña comunitaria.
export function datosResena(cuerpo) {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo))
    return { error: "Envía la puntuación y el comentario como un objeto." };
  const puntuacion = Number(cuerpo.puntuacion);
  const comentario = typeof cuerpo.comentario === "string" ? cuerpo.comentario.trim() : "";
  if (!Number.isInteger(puntuacion) || puntuacion < 1 || puntuacion > 5)
    return { error: "La puntuación debe estar entre 1 y 5 estrellas." };
  if (cuerpo.comentario !== undefined && typeof cuerpo.comentario !== "string")
    return { error: "El comentario debe ser texto." };
  if (comentario.length > 1200)
    return { error: "El comentario no puede superar los 1200 caracteres." };
  return { puntuacion, comentario };
}

// Devuelve reseñas públicas, ocultando el nombre cuando la cuenta no lo comparte.
export function listarResenas(lugarId) {
  return db
    .prepare(
      `SELECT r.id, r.puntuacion, r.comentario, r.creado_en, r.actualizado_en,
         CASE WHEN u.mostrar_nombre_publico = 1
           THEN COALESCE(NULLIF(u.nombre_publico, ''), u.nombre)
           ELSE 'Usuario de Huellas' END AS autor
       FROM resenas_lugares r JOIN usuarios u ON u.id = r.usuario_id
       WHERE r.lugar_id = ? ORDER BY r.creado_en DESC, r.id DESC LIMIT 50`,
    )
    .all(lugarId)
    .map((resena) => ({
      id: resena.id,
      puntuacion: resena.puntuacion,
      comentario: resena.comentario,
      autor: resena.autor,
      creadoEn: resena.creado_en,
      actualizadoEn: resena.actualizado_en,
    }));
}

// Calcula la distancia entre dos coordenadas en kilómetros (fórmula de Haversine).
export function distanciaKm(lat1, lon1, lat2, lon2) {
  const rad = (grados) => (grados * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
