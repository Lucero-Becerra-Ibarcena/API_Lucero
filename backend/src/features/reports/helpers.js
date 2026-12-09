import { puedeAdministrarMascota } from "../../infrastructure/database.js";
import { ESTADOS_REPORTE, TIPOS_REPORTE, vistaReporte } from "./service.js";

export const TIPOS_CREADOS_POR_API = new Set(["encontrada", "en_peligro"]);
export const CAMPOS_REPORTE = new Set([
  "tipo",
  "mascotaId",
  "especie",
  "descripcion",
  "localidad",
  "provincia",
  "pais",
  "referenciaUbicacion",
  "fechaHecho",
  "latitud",
  "longitud",
]);

export function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** Convierte coordenadas opcionales sin aceptar valores vacíos como cero. */
export function leerCoordenada(cuerpo, campo) {
  const valor = cuerpo[campo];
  if (valor === undefined) return null;
  if (
    (typeof valor !== "number" && typeof valor !== "string") ||
    (typeof valor === "string" && !valor.trim())
  ) {
    return Number.NaN;
  }
  return Number(valor);
}

// Solo el autor o un responsable de la mascota vinculada puede gestionar el aviso.
export function puedeGestionar(reporte, usuarioId) {
  return (
    reporte.reportante_id === usuarioId ||
    (reporte.mascota_id &&
      puedeAdministrarMascota(reporte.mascota_id, usuarioId))
  );
}

export function resultadoPrivado(reporte, usuarioId) {
  return vistaReporte(reporte, {
    privado: puedeGestionar(reporte, usuarioId),
  });
}
