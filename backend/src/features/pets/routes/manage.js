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

// PUT /mascotas/:id aplica los cambios recibidos al perfil existente.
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
  // Cambia solo los campos enviados y guarda la ficha con el mismo ID.
  Object.assign(mascota, cambios);
  if (cambios.nombre) mascota.nombre = cambios.nombre.trim();
  if (cambios.especie) mascota.especie = cambios.especie.trim();
  if (cambios.edad !== undefined) mascota.edad = Number(cambios.edad);
  mascota.actualizadoEn = new Date().toISOString();
  await guardarDocumento(mascota);
  if (mascota.publicar === false) retirarPermisosDeContacto(mascota.id);
  res.json(aPropietario(mascota));
});

// DELETE /mascotas/:id elimina la ficha y limpia sus vínculos.
router.delete("/:id", autenticacionRequerida, async (req, res) => {
  const mascota = obtenerDocumento(req.params.id);
  if (!mascota)
    return res.status(404).json({ mensaje: "Mascota no encontrada." });
  // El borrado se reserva al responsable principal.
  if (!responsableAutorizado(req, res, mascota, true)) return;
  // Limpia en SQLite los permisos, las solicitudes de contacto y los favoritos de la ficha.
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
  // Borra las fotos locales y la ficha del archivo JSON.
  await eliminarFotosMascota(mascota);
  await eliminarDocumento(mascota.id);
  res.json({ mensaje: "Mascota eliminada." });
});

export default router;
