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

export default router;
