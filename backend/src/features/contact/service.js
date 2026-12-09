/** Adapta una solicitud al punto de vista de quien la consulta. */
export function vistaSolicitud(fila, usuarioId) {
  const recibida = fila.destinatario_id === usuarioId;
  const nombreRemitente = fila.mostrar_nombre_publico
    ? fila.nombre_publico || fila.nombre_solicitante
    : "Usuario registrado";
  const nombreDestinatario = fila.mostrar_nombre_destinatario
    ? fila.nombre_publico_destinatario || fila.nombre_destinatario
    : null;
  return {
    id: fila.id,
    mascotaId: fila.mascota_id,
    tipo: fila.tipo,
    mensaje: fila.mensaje,
    estado: fila.estado,
    compartirContacto: Boolean(fila.compartir_contacto),
    creadaEn: fila.creado_en,
    respondidaEn: fila.respondido_en,
    remitente: recibida ? { nombre: nombreRemitente } : null,
    destinatario: recibida ? null : { nombre: nombreDestinatario },
  };
}

/** Adapta una solicitud de ayuda ligada a un reporte para quien la consulta. */
export function vistaSolicitudReporte(fila, usuarioId) {
  const recibida = fila.destinatario_id === usuarioId;
  const nombreRemitente = fila.mostrar_nombre_remitente
    ? fila.nombre_publico_remitente || fila.nombre_remitente
    : "Usuario registrado";
  const nombreDestinatario = fila.mostrar_nombre_destinatario
    ? fila.nombre_publico_destinatario || fila.nombre_destinatario
    : null;
  return {
    id: fila.id,
    reporteId: fila.reporte_id,
    tipoReporte: fila.tipo_reporte,
    mensaje: fila.mensaje,
    estado: fila.estado,
    compartirContacto: Boolean(fila.compartir_contacto),
    creadaEn: fila.creado_en,
    respondidaEn: fila.respondido_en,
    remitente: recibida ? { nombre: nombreRemitente } : null,
    destinatario: recibida ? null : { nombre: nombreDestinatario },
  };
}
