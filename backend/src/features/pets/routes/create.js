import { randomUUID } from "node:crypto";
import express, { Router } from "express";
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

// POST /mascotas crea la ficha y vincula la cuenta como responsable principal.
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
  // Toma del JSON los campos permitidos y comprueba datos como nombre y especie.
  const perfil = tomarCampos(req.body);
  const error = validarCampos(perfil);
  if (error) return res.status(400).json({ mensaje: error });
  // Estos estados requieren que la ficha se pueda encontrar públicamente.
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
  // Guarda la ficha en JSON y registra por separado al responsable en SQLite.
  await guardarDocumento(mascota);
  agregarResponsable(mascota.id, req.usuario.id, "principal");
  // Devuelve 201 y la ficha con el ID que se usará para consultarla o editarla.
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

export default router;
