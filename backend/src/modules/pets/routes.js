import { randomUUID } from "node:crypto";
import express, { Router } from "express";
import {
  agregarResponsable,
  ahora,
  db,
  esResponsablePrincipal,
  puedeAdministrarMascota,
  responsablePrincipal,
  responsablesPublicos,
  usuarioPublico,
} from "../../config/database.js";
import {
  contenidoFotoValido,
  eliminarFotosMascota,
  extensionesFoto,
  guardarFotoMascota,
  maximoBytesFoto,
  maximoFotosMascota,
  rutaArchivoFoto,
} from "../../config/fotos.js";
import {
  eliminarDocumento,
  guardarDocumento,
  listarDocumentos,
  obtenerDocumento,
} from "../../config/documentos.js";
import {
  autenticacionOpcional,
  autenticacionRequerida,
} from "../../middleware/auth.js";
import {
  crearReporte,
  eliminarReporte,
  reportePerdidaAbierto,
} from "../reports/service.js";

// Endpoints de perfiles de mascotas, búsqueda pública y gestión de responsables.
const router = Router();

/** Valida el MIME antes de procesar el archivo binario. */
function tipoFotoPermitido(req, res, next) {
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

const CAMPOS_PERFIL = [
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
const ESTADOS = new Set([
  "registrada",
  "en_adopcion",
  "en_refugio",
  "en_transito",
  "adoptada",
]);
const ESTADOS_INICIALES = new Set([
  "registrada",
  "en_adopcion",
  "en_refugio",
  "en_transito",
]);
const CAMPOS_REPORTE_PERDIDA = new Set([
  "fecha",
  "localidad",
  "provincia",
  "pais",
  "descripcion",
  "latitud",
  "longitud",
]);
const ALIAS = {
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
function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** Convierte coordenadas opcionales sin aceptar valores vacíos como cero. */
function leerCoordenada(cuerpo, campo) {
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
function encontrarPerfil(cuerpo) {
  return cuerpo && typeof cuerpo === "object" && !Array.isArray(cuerpo);
}

/** Copia solo los campos del perfil que admite la API. */
function tomarCampos(cuerpo) {
  const perfil = {};
  for (const campo of CAMPOS_PERFIL) {
    if (Object.hasOwn(cuerpo, campo)) perfil[campo] = cuerpo[campo];
  }
  if (Object.hasOwn(cuerpo, "publicar")) perfil.publicar = cuerpo.publicar;
  return perfil;
}

/** Valida los campos permitidos antes de guardar o editar un perfil. */
function validarCampos(perfil, parcial = false) {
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
function proyeccionPublica(mascota) {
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
function aPropietario(mascota) {
  return structuredClone(mascota);
}

/** Resuelve el valor de un campo, incluidos filtros calculados. */
function valorCampo(mascota, campo) {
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
function coincide(mascota, campo, filtro) {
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
function responsableAutorizado(req, res, mascota, soloPrincipal = false) {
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
function retirarPermisosDeContacto(mascotaId) {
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

// Lista privada de mascotas vinculadas a la cuenta autenticada.
router.get("/propias", autenticacionRequerida, (req, res) => {
  const ids = db
    .prepare(
      `SELECT mascota_id FROM responsables_mascota WHERE usuario_id = ? AND estado = 'activo'`,
    )
    .all(req.usuario.id)
    .map((fila) => fila.mascota_id);
  res.json(
    ids
      .map((id) => obtenerDocumento(id))
      .filter(Boolean)
      .map(aPropietario),
  );
});

// Lista las invitaciones pendientes de cuidado recibidas por la cuenta.
router.get("/invitaciones", autenticacionRequerida, (req, res) => {
  const invitaciones = db
    .prepare(
      `
    SELECT r.mascota_id, r.rol, r.creado_en
    FROM responsables_mascota r
    WHERE r.usuario_id = ? AND r.estado = 'pendiente'
  `,
    )
    .all(req.usuario.id);
  res.json(
    invitaciones.map((invitacion) => {
      const mascota = obtenerDocumento(invitacion.mascota_id);
      return {
        mascotaId: invitacion.mascota_id,
        rol: invitacion.rol,
        creadaEn: invitacion.creado_en,
        mascota: mascota
          ? { nombre: mascota.nombre, especie: mascota.especie }
          : null,
      };
    }),
  );
});

// GET /mascotas: búsqueda pública por varias categorías. Solo devuelve perfiles publicados.
router.get("/", (req, res) => {
  const filtros = [];
  for (const [campoOriginal, valor] of Object.entries(req.query)) {
    const campo = ALIAS[normalizar(campoOriginal)];
    if (!campo || Array.isArray(valor))
      return res
        .status(400)
        .json({ mensaje: `Filtro no válido: ${campoOriginal}.` });
    filtros.push([campo, valor]);
  }
  const resultados = listarDocumentos()
    .filter((mascota) => mascota.publicar === true)
    .filter((mascota) =>
      filtros.every(([campo, valor]) => coincide(mascota, campo, valor)),
    )
    .map(proyeccionPublica);
  res.json(resultados);
});

// POST /mascotas: añade una mascota al perfil del usuario autenticado.
router.post("/", autenticacionRequerida, async (req, res) => {
  if (!encontrarPerfil(req.body))
    return res
      .status(400)
      .json({ mensaje: "Envía los datos como un objeto JSON." });
  for (const campo of Object.keys(req.body)) {
    if (![...CAMPOS_PERFIL, "publicar", "estado"].includes(campo))
      return res
        .status(400)
        .json({ mensaje: `Campo no reconocido: ${campo}.` });
  }
  const estado = req.body.estado ?? "registrada";
  if (!ESTADOS_INICIALES.has(estado)) {
    return res.status(400).json({
      mensaje:
        "Al registrar usa registrada, en_adopcion, en_refugio o en_transito. Adoptada es un resultado posterior.",
    });
  }
  const perfil = tomarCampos(req.body);
  const error = validarCampos(perfil);
  if (error) return res.status(400).json({ mensaje: error });
  const estadoVisible = ["en_adopcion", "en_refugio", "en_transito"].includes(
    estado,
  );
  if (estadoVisible && perfil.publicar === false) {
    return res.status(400).json({
      mensaje: `El estado ${estado} requiere que el perfil sea público.`,
    });
  }
  const mascota = {
    id: randomUUID(),
    ...perfil,
    nombre: perfil.nombre.trim(),
    especie: perfil.especie.trim(),
    ...(perfil.edad !== undefined ? { edad: Number(perfil.edad) } : {}),
    publicar: estadoVisible || perfil.publicar === true,
    estado,
    creadoEn: new Date().toISOString(),
    actualizadoEn: new Date().toISOString(),
  };
  await guardarDocumento(mascota);
  agregarResponsable(mascota.id, req.usuario.id, "principal");
  res.status(201).json(aPropietario(mascota));
});

// Sube una foto del perfil sin guardarla dentro del documento JSON.
router.post(
  "/:id/fotos",
  autenticacionRequerida,
  tipoFotoPermitido,
  express.raw({ type: "image/*", limit: maximoBytesFoto }),
  async (req, res) => {
    const mascota = obtenerDocumento(req.params.id);
    if (!mascota)
      return res.status(404).json({ mensaje: "Mascota no encontrada." });
    if (!responsableAutorizado(req, res, mascota)) return;
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res
        .status(400)
        .json({ mensaje: "Selecciona una foto para subir." });
    }
    if (!contenidoFotoValido(req.body, req.tipoFoto)) {
      return res
        .status(415)
        .json({
          mensaje: "El contenido del archivo no coincide con una foto válida.",
        });
    }

    const fotos = Array.isArray(mascota.fotos) ? mascota.fotos : [];
    if (fotos.length >= maximoFotosMascota) {
      return res
        .status(409)
        .json({
          mensaje: `Cada mascota puede tener hasta ${maximoFotosMascota} fotos.`,
        });
    }

    const ruta = await guardarFotoMascota(mascota.id, req.body, req.tipoFoto);
    const actualizadoAntes = mascota.actualizadoEn;
    mascota.fotos = [...fotos, ruta];
    mascota.actualizadoEn = new Date().toISOString();
    try {
      await guardarDocumento(mascota);
    } catch (error) {
      if (fotos.length > 0) mascota.fotos = fotos;
      else delete mascota.fotos;
      if (actualizadoAntes === undefined) delete mascota.actualizadoEn;
      else mascota.actualizadoEn = actualizadoAntes;
      await eliminarFotosMascota({ fotos: [ruta] });
      throw error;
    }
    res.status(201).json({ fotos: mascota.fotos });
  },
);

// Sirve fotos públicas o privadas según la visibilidad y el permiso del perfil.
router.get(
  "/:id/fotos/:nombre",
  autenticacionOpcional,
  (req, res, next) => {
    const mascota = obtenerDocumento(req.params.id);
    if (!mascota)
      return res.status(404).json({ mensaje: "Foto no encontrada." });
    const ruta = `/mascotas/${encodeURIComponent(mascota.id)}/fotos/${req.params.nombre}`;
    if (!Array.isArray(mascota.fotos) || !mascota.fotos.includes(ruta)) {
      return res.status(404).json({ mensaje: "Foto no encontrada." });
    }
    if (
      mascota.publicar !== true &&
      (!req.usuario || !puedeAdministrarMascota(mascota.id, req.usuario.id))
    ) {
      return res.status(404).json({ mensaje: "Foto no encontrada." });
    }
    const archivo = rutaArchivoFoto(req.params.nombre);
    if (!archivo)
      return res.status(404).json({ mensaje: "Foto no encontrada." });
    res.set(
      "Cache-Control",
      mascota.publicar
        ? "public, max-age=0, must-revalidate"
        : "private, no-store",
    );
    res.set("X-Content-Type-Options", "nosniff");
    res.sendFile(archivo, (error) => {
      if (!error || res.headersSent) return;
      if (error.status === 404)
        return res.status(404).json({ mensaje: "Foto no encontrada." });
      next(error);
    });
  },
);

// Reportar como perdida publica la zona general y conserva las coordenadas exactas en privado.
router.post(
  "/:id/reportes/perdida",
  autenticacionRequerida,
  async (req, res) => {
    const mascota = obtenerDocumento(req.params.id);
    if (!mascota)
      return res.status(404).json({ mensaje: "Mascota no encontrada." });
    if (!responsableAutorizado(req, res, mascota)) return;
    if (mascota.estado === "adoptada") {
      return res.status(409).json({
        mensaje:
          "El perfil está marcado como adoptado. Reábrelo como registrada antes de publicar un aviso de pérdida.",
      });
    }
    const cuerpo = req.body;
    if (
      !encontrarPerfil(cuerpo) ||
      typeof cuerpo.localidad !== "string" ||
      !cuerpo.localidad.trim() ||
      cuerpo.localidad.trim().length > 120
    ) {
      return res
        .status(400)
        .json({ mensaje: "El reporte requiere una localidad aproximada de hasta 120 caracteres." });
    }
    for (const campo of Object.keys(cuerpo)) {
      if (!CAMPOS_REPORTE_PERDIDA.has(campo)) {
        return res.status(400).json({ mensaje: `Campo no reconocido: ${campo}.` });
      }
    }
    for (const campo of ["provincia", "pais"]) {
      if (
        cuerpo[campo] !== undefined &&
        (typeof cuerpo[campo] !== "string" || cuerpo[campo].trim().length > 120)
      ) {
        return res.status(400).json({ mensaje: `${campo} debe ser texto de hasta 120 caracteres.` });
      }
    }
    const descripcion =
      typeof cuerpo.descripcion === "string" ? cuerpo.descripcion.trim() : "";
    if (descripcion.length < 10 || descripcion.length > 1500) {
      return res
        .status(400)
        .json({ mensaje: "La descripción debe tener entre 10 y 1500 caracteres." });
    }
    if (reportePerdidaAbierto(mascota.id)) {
      return res
        .status(409)
        .json({ mensaje: "Esta mascota ya tiene un aviso de pérdida abierto." });
    }
    const latitud = leerCoordenada(cuerpo, "latitud");
    const longitud = leerCoordenada(cuerpo, "longitud");
    if (
      (latitud === null) !== (longitud === null) ||
      (latitud !== null &&
        (!Number.isFinite(latitud) ||
          latitud < -90 ||
          latitud > 90 ||
          !Number.isFinite(longitud) ||
          longitud < -180 ||
          longitud > 180))
    ) {
      return res
        .status(400)
        .json({
          mensaje: "Las coordenadas deben incluir latitud y longitud válidas.",
        });
    }
    let fechaHecho = ahora();
    if (cuerpo.fecha !== undefined) {
      if (typeof cuerpo.fecha !== "string" || !Number.isFinite(Date.parse(cuerpo.fecha))) {
        return res.status(400).json({ mensaje: "fecha debe ser una fecha válida." });
      }
      fechaHecho = new Date(cuerpo.fecha).toISOString();
    }
    const publicarAntes = mascota.publicar === true;
    const reporte = crearReporte({
      tipo: "perdida",
      mascotaId: mascota.id,
      reportanteId: req.usuario.id,
      especie: mascota.especie,
      descripcion,
      localidad: cuerpo.localidad.trim(),
      provincia: String(cuerpo.provincia ?? "").trim(),
      pais: String(cuerpo.pais ?? "").trim(),
      referenciaUbicacion: "",
      latitud,
      longitud,
      publicarAntes,
      fechaHecho,
    });
    const anterior = {
      estado: mascota.estado,
      publicar: mascota.publicar,
      reportePerdida: mascota.reportePerdida
        ? structuredClone(mascota.reportePerdida)
        : undefined,
      actualizadoEn: mascota.actualizadoEn,
    };
    mascota.publicar = true;
    mascota.reportePerdida = {
      reporteId: reporte.id,
      publicarAntes,
      fecha: fechaHecho,
      localidad: cuerpo.localidad.trim(),
      provincia: String(cuerpo.provincia ?? "").trim(),
      pais: String(cuerpo.pais ?? "").trim(),
      descripcion,
      ...(latitud !== null ? { ubicacionExacta: { latitud, longitud } } : {}),
    };
    mascota.actualizadoEn = ahora();
    try {
      await guardarDocumento(mascota);
    } catch (error) {
      mascota.estado = anterior.estado;
      mascota.publicar = anterior.publicar;
      mascota.actualizadoEn = anterior.actualizadoEn;
      if (anterior.reportePerdida) mascota.reportePerdida = anterior.reportePerdida;
      else delete mascota.reportePerdida;
      eliminarReporte(reporte.id);
      throw error;
    }
    res.json(aPropietario(mascota));
  },
);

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

// Cambia el estado público del perfil y actualiza sus permisos asociados.
router.patch("/:id/estado", autenticacionRequerida, async (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  if (!responsableAutorizado(req, res, mascota)) return;
  if (
    !encontrarPerfil(req.body) ||
    Object.keys(req.body).some((campo) => campo !== "estado")
  ) {
    return res
      .status(400)
      .json({ mensaje: "Envía únicamente el estado nuevo de la mascota." });
  }
  const { estado } = req.body ?? {};
  if (!ESTADOS.has(estado)) {
    return res
      .status(400)
      .json({
        mensaje:
          "Estado no válido. Usa registrada, en_adopcion, en_refugio, en_transito o adoptada. Para una pérdida, crea un aviso.",
      });
  }
  if (estado === "adoptada" && reportePerdidaAbierto(mascota.id)) {
    return res.status(409).json({
      mensaje:
        "Primero resuelve o cancela el aviso de pérdida; no se puede marcar como adoptada mientras siga abierta.",
    });
  }
  const anterior = {
    estado: mascota.estado,
    publicar: mascota.publicar,
    reportePerdida: mascota.reportePerdida
      ? structuredClone(mascota.reportePerdida)
      : undefined,
    actualizadoEn: mascota.actualizadoEn,
  };
  mascota.estado = estado;
  if (["en_adopcion", "en_refugio", "en_transito"].includes(estado))
    mascota.publicar = true;
  if (estado === "adoptada") {
    mascota.publicar = false;
    delete mascota.reportePerdida;
  }
  mascota.actualizadoEn = ahora();
  try {
    await guardarDocumento(mascota);
  } catch (error) {
    mascota.estado = anterior.estado;
    mascota.publicar = anterior.publicar;
    mascota.actualizadoEn = anterior.actualizadoEn;
    if (anterior.reportePerdida) mascota.reportePerdida = anterior.reportePerdida;
    else delete mascota.reportePerdida;
    throw error;
  }
  if (estado === "adoptada") {
    retirarPermisosDeContacto(mascota.id);
  }
  res.json(aPropietario(mascota));
});

// Actualiza los campos editables del perfil que administra la cuenta.
router.put("/:id", autenticacionRequerida, async (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  if (!responsableAutorizado(req, res, mascota)) return;
  if (!encontrarPerfil(req.body))
    return res
      .status(400)
      .json({ mensaje: "Envía los cambios como un objeto JSON." });
  for (const campo of Object.keys(req.body)) {
    if (![...CAMPOS_PERFIL, "publicar"].includes(campo))
      return res
        .status(400)
        .json({ mensaje: `No se puede actualizar el campo "${campo}".` });
  }
  const cambios = tomarCampos(req.body);
  const error = validarCampos(cambios, true);
  if (error) return res.status(400).json({ mensaje: error });
  if (cambios.publicar === false && reportePerdidaAbierto(mascota.id)) {
    return res.status(409).json({
      mensaje:
        "Primero resuelve o cancela el aviso de pérdida; el perfil debe seguir visible mientras el aviso esté abierto.",
    });
  }
  Object.assign(mascota, cambios);
  if (cambios.nombre) mascota.nombre = cambios.nombre.trim();
  if (cambios.especie) mascota.especie = cambios.especie.trim();
  if (cambios.edad !== undefined) mascota.edad = Number(cambios.edad);
  mascota.actualizadoEn = new Date().toISOString();
  await guardarDocumento(mascota);
  if (mascota.publicar === false) retirarPermisosDeContacto(mascota.id);
  res.json(aPropietario(mascota));
});

// Elimina el perfil y sus vínculos de responsabilidad.
router.delete("/:id", autenticacionRequerida, async (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  if (!responsableAutorizado(req, res, mascota, true)) return;
  db.prepare("DELETE FROM responsables_mascota WHERE mascota_id = ?").run(
    mascota.id,
  );
  db.prepare("DELETE FROM solicitudes_contacto WHERE mascota_id = ?").run(
    mascota.id,
  );
  db.prepare("DELETE FROM favoritos_usuario WHERE mascota_id = ?").run(
    mascota.id,
  );
  const fecha = ahora();
  db.prepare(
    `UPDATE reportes_animales
     SET mascota_id = NULL,
         estado = CASE WHEN tipo = 'perdida' AND estado = 'abierto' THEN 'cancelado' ELSE estado END,
         actualizado_en = CASE WHEN tipo = 'perdida' AND estado = 'abierto' THEN ? ELSE actualizado_en END,
         resuelto_en = CASE WHEN tipo = 'perdida' AND estado = 'abierto' THEN NULL ELSE resuelto_en END
     WHERE mascota_id = ?`,
  ).run(fecha, mascota.id);
  await eliminarFotosMascota(mascota);
  await eliminarDocumento(mascota.id);
  res.json({ mensaje: "Mascota eliminada." });
});

// Devuelve una ficha pública o completa según la relación de la cuenta con ella.
router.get("/:id", autenticacionOpcional, (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  if (req.usuario && puedeAdministrarMascota(mascota.id, req.usuario.id))
    return res.json(aPropietario(mascota));
  if (!mascota.publicar)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  res.json(proyeccionPublica(mascota));
});

// Compatibilidad con búsqueda por ruta, por ejemplo /mascotas/especie/perro.
router.get("/:campo/:valor", (req, res) => {
  const campo = ALIAS[normalizar(req.params.campo)];
  if (!campo)
    return res
      .status(404)
      .json({ mensaje: "Categoría de búsqueda desconocida." });
  res.json(
    listarDocumentos()
      .filter(
        (mascota) =>
          mascota.publicar === true &&
          coincide(mascota, campo, req.params.valor),
      )
      .map(proyeccionPublica),
  );
});

export default router;
