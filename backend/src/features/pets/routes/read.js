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
// GET /mascotas busca entre las fichas publicadas.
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
// GET /mascotas/:id toma el ID de req.params y busca la ficha guardada.
router.get("/:id", autenticacionOpcional, (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  // Un responsable recibe la ficha completa. Los visitantes solo ven los datos públicos.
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
