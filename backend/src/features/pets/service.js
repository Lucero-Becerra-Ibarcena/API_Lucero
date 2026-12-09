import {
  agregarResponsable,
  ahora,
  db,
  esResponsablePrincipal,
  puedeAdministrarMascota,
  responsablePrincipal,
  responsablesPublicos,
  usuarioPublico,
} from "../../infrastructure/database.js";
import {
  contenidoFotoValido,
  eliminarFotosMascota,
  extensionesFoto,
  guardarFotoMascota,
  maximoBytesFoto,
  maximoFotosMascota,
  rutaArchivoFoto,
} from "../../infrastructure/fotos.js";
import {
  eliminarDocumento,
  guardarDocumento,
  listarDocumentos,
  obtenerDocumento,
} from "../../infrastructure/documentos.js";
import {
  autenticacionOpcional,
  autenticacionRequerida,
} from "../../infrastructure/auth.js";
import {
  crearReporte,
  eliminarReporte,
  reportePerdidaAbierto,
} from "../reports/service.js";

// Endpoints de perfiles de mascotas, búsqueda pública y gestión de responsables.

/** Valida el MIME antes de procesar el archivo binario. */
export function tipoFotoPermitido(req, res, next) {
  const tipo = (req.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!extensionesFoto.has(tipo)) {
    return res
      .status(415)
      .json({ mensaje: "La foto debe ser JPG, PNG o WebP." });
  }
  req.tipoFoto = tipo;
  next();
}

export const CAMPOS_PERFIL = [
  "nombre",
  "especie",
  "raza",
  "edad",
  "fechaNacimiento",
  "sexo",
  "tamano",
  "color",
  "colores",
  "senasParticulares",
  "descripcion",
  "fotos",
  "ubicacion",
  "salud",
  "identificacion",
  "comportamiento",
];
export const ESTADOS = new Set([
  "registrada",
  "en_adopcion",
  "en_refugio",
  "en_transito",
  "adoptada",
]);
export const ESTADOS_INICIALES = new Set([
  "registrada",
  "en_adopcion",
  "en_refugio",
  "en_transito",
]);
export const CAMPOS_REPORTE_PERDIDA = new Set([
  "fecha",
  "localidad",
  "provincia",
  "pais",
  "descripcion",
  "latitud",
  "longitud",
]);
export const ALIAS = {
  nombremascota: "nombre",
  animal: "especie",
  tamano: "tamano",
  color: "colores",
  vacunado: "vacunado",
  localidad: "localidad",
  ciudad: "localidad",
  provincia: "provincia",
  pais: "pais",
  edad: "edad",
  sexo: "sexo",
  raza: "raza",
  especie: "especie",
  estado: "estado",
  status: "estado",
  q: "busqueda",
  dueno: "responsable",
  responsable: "responsable",
  cuidador: "responsable",
};

/** Normaliza texto para comparar filtros sin distinguir acentos o mayúsculas. */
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

/** Comprueba que el cuerpo recibido sea un objeto JSON editable. */
export function encontrarPerfil(cuerpo) {
  return cuerpo && typeof cuerpo === "object" && !Array.isArray(cuerpo);
}

/** Copia solo los campos del perfil que admite la API. */
export function tomarCampos(cuerpo) {
  const perfil = {};
  for (const campo of CAMPOS_PERFIL) {
    if (Object.hasOwn(cuerpo, campo)) perfil[campo] = cuerpo[campo];
  }
  if (Object.hasOwn(cuerpo, "publicar")) perfil.publicar = cuerpo.publicar;
  return perfil;
}

/** Valida los campos permitidos antes de guardar o editar un perfil. */
export function validarCampos(perfil, parcial = false) {
  if (!parcial && (typeof perfil.nombre !== "string" || !perfil.nombre.trim()))
    return "El nombre de la mascota es obligatorio.";
  if (
    !parcial &&
    (typeof perfil.especie !== "string" || !perfil.especie.trim())
  )
    return "La especie es obligatoria.";
  for (const campo of ["nombre", "especie"]) {
    if (
      perfil[campo] !== undefined &&
      (typeof perfil[campo] !== "string" || !perfil[campo].trim())
    )
      return `El campo ${campo} debe ser texto no vacío.`;
  }
  for (const campo of [
    "raza",
    "fechaNacimiento",
    "sexo",
    "tamano",
    "senasParticulares",
    "descripcion",
  ]) {
    if (perfil[campo] !== undefined && typeof perfil[campo] !== "string")
      return `${campo} debe ser texto.`;
  }
  if (
    perfil.edad !== undefined &&
    (!Number.isFinite(Number(perfil.edad)) || Number(perfil.edad) < 0)
  )
    return "La edad debe ser un número igual o mayor que cero.";
  if (perfil.color !== undefined && typeof perfil.color !== "string")
    return "color debe ser texto.";
  if (perfil.publicar !== undefined && typeof perfil.publicar !== "boolean")
    return "publicar debe ser verdadero o falso.";
  for (const campo of ["colores", "fotos"]) {
    if (perfil[campo] !== undefined && !Array.isArray(perfil[campo]))
      return `${campo} debe ser una lista.`;
    if (
      Array.isArray(perfil[campo]) &&
      perfil[campo].some((item) => typeof item !== "string")
    )
      return `${campo} solo puede contener texto.`;
  }
  for (const campo of [
    "ubicacion",
    "salud",
    "identificacion",
    "comportamiento",
  ]) {
    if (
      perfil[campo] !== undefined &&
      (!perfil[campo] ||
        typeof perfil[campo] !== "object" ||
        Array.isArray(perfil[campo]))
    )
      return `${campo} debe ser un objeto.`;
  }
  return null;
}

/** Filtra los datos privados y devuelve solo los campos visibles públicamente. */
export function proyeccionPublica(mascota) {
  const camposPublicos = [
    "id",
    "nombre",
    "especie",
    "raza",
    "edad",
    "fechaNacimiento",
    "sexo",
    "tamano",
    "color",
    "colores",
    "senasParticulares",
    "descripcion",
    "fotos",
    "estado",
    "creadoEn",
    "actualizadoEn",
  ];
  const salida = Object.fromEntries(
    camposPublicos
      .filter((campo) => mascota[campo] !== undefined)
      .map((campo) => [campo, structuredClone(mascota[campo])]),
  );
  if (["perdida", "encontrada"].includes(salida.estado)) {
    salida.estado = "registrada";
  }
  if (mascota.ubicacion) {
    salida.ubicacion = Object.fromEntries(
      ["localidad", "provincia", "pais"]
        .filter((campo) => typeof mascota.ubicacion[campo] === "string")
        .map((campo) => [campo, mascota.ubicacion[campo]]),
    );
  }
  if (mascota.salud) {
    salida.salud = Object.fromEntries(
      ["vacunado", "esterilizada"]
        .filter((campo) => typeof mascota.salud[campo] === "boolean")
        .map((campo) => [campo, mascota.salud[campo]]),
    );
  }
  const reporteActivo = reportePerdidaAbierto(mascota.id);
  const reporteLegado = reporteActivo ? null : mascota.reportePerdida;
  if (reporteActivo || reporteLegado) {
    const reporte = reporteActivo ?? reporteLegado;
    salida.reportePerdida = Object.fromEntries(
      ["fecha", "localidad", "provincia", "pais", "descripcion"]
        .filter((campo) => typeof reporte[campo] === "string")
        .map((campo) => [campo, reporte[campo]]),
    );
    if (reporteActivo) {
      salida.reportePerdida.reporteId = reporteActivo.id;
      salida.reportePerdida.fecha = reporteActivo.fechaHecho;
    }
  }
  salida.responsable = usuarioPublico(responsablePrincipal(mascota.id));
  salida.responsablesPublicos = responsablesPublicos(mascota.id);
  return salida;
}

/** Clona el documento completo para devolverlo a sus responsables. */
export function aPropietario(mascota) {
  return structuredClone(mascota);
}

/** Resuelve el valor de un campo, incluidos filtros calculados. */
export function valorCampo(mascota, campo) {
  switch (campo) {
    case "busqueda":
      return [mascota.nombre, mascota.especie, mascota.raza].filter(Boolean);
    case "colores":
      return mascota.colores ?? (mascota.color ? [mascota.color] : []);
    case "localidad":
      return (
        reportePerdidaAbierto(mascota.id)?.localidad ??
        (mascota.estado === "perdida"
          ? mascota.reportePerdida?.localidad
          : null) ??
        mascota.ubicacion?.localidad ??
        ""
      );
    case "provincia":
      return (
        reportePerdidaAbierto(mascota.id)?.provincia ??
        (mascota.estado === "perdida"
          ? mascota.reportePerdida?.provincia
          : null) ??
        mascota.ubicacion?.provincia ??
        ""
      );
    case "pais":
      return (
        reportePerdidaAbierto(mascota.id)?.pais ??
        (mascota.estado === "perdida" ? mascota.reportePerdida?.pais : null) ??
        mascota.ubicacion?.pais ??
        ""
      );
    case "estado":
      return mascota.estado;
    case "vacunado":
      return mascota.salud?.vacunado ?? mascota.vacunado ?? false;
    case "responsable": {
      return responsablesPublicos(mascota.id).map((usuario) => usuario.nombre);
    }
    default:
      return mascota[campo];
  }
}

/** Indica si un perfil coincide con un filtro de búsqueda. */
export function coincide(mascota, campo, filtro) {
  const valor = valorCampo(mascota, campo);
  if (campo === "estado" && normalizar(filtro) === "perdida") {
    return Boolean(
      reportePerdidaAbierto(mascota.id) ||
        (mascota.estado === "perdida" && mascota.reportePerdida),
    );
  }
  if (campo === "busqueda")
    return valor.some((elemento) =>
      normalizar(elemento).includes(normalizar(filtro)),
    );
  if (campo === "edad") return Number(valor) === Number(filtro);
  if (campo === "vacunado")
    return (
      String(Boolean(valor)) === normalizar(filtro) ||
      String(valor) === normalizar(filtro)
    );
  const lista = Array.isArray(valor) ? valor : [valor];
  return lista.some((elemento) =>
    normalizar(elemento).includes(normalizar(filtro)),
  );
}

/** Verifica permisos de edición e informa al cliente si fueron denegados. */
export function responsableAutorizado(req, res, mascota, soloPrincipal = false) {
  const valido = soloPrincipal
    ? esResponsablePrincipal(mascota.id, req.usuario.id)
    : puedeAdministrarMascota(mascota.id, req.usuario.id);
  if (!valido) {
    res
      .status(403)
      .json({ mensaje: "No tienes permisos para modificar esta mascota." });
    return false;
  }
  return true;
}

/** Cierra solicitudes y revoca permisos cuando cambia el estado del perfil. */
export function retirarPermisosDeContacto(mascotaId) {
  db.prepare(
    `
    UPDATE solicitudes_contacto
    SET estado = CASE WHEN estado = 'pendiente' THEN 'rechazada' ELSE estado END,
        compartir_contacto = 0,
        respondido_en = CASE WHEN estado = 'pendiente' THEN ? ELSE respondido_en END
    WHERE mascota_id = ?
  `,
  ).run(ahora(), mascotaId);
}

export {
  agregarResponsable, ahora, db, esResponsablePrincipal, puedeAdministrarMascota,
  responsablePrincipal, responsablesPublicos, usuarioPublico,
  contenidoFotoValido, eliminarFotosMascota, extensionesFoto, guardarFotoMascota,
  maximoBytesFoto, maximoFotosMascota, rutaArchivoFoto,
  eliminarDocumento, guardarDocumento, listarDocumentos, obtenerDocumento,
  autenticacionOpcional, autenticacionRequerida,
  crearReporte, eliminarReporte, reportePerdidaAbierto,
};
