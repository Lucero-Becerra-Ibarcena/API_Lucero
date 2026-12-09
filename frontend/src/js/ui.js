import { icon } from "./icons.js";

// Componentes HTML reutilizables para tarjetas, estados y encabezados.
/** Escapa texto antes de insertarlo en el HTML generado por la interfaz. */
export const esc = (value = "") =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );

const statusLabels = {
  perdida: "Perdido",
  en_adopcion: "En adopción",
  en_refugio: "En refugio",
  en_transito: "En tránsito",
  encontrada: "Encontrado",
  registrada: "Vive en casa",
  adoptada: "Adoptada",
};

/** Traduce el código interno de estado a una etiqueta para la interfaz. */
export function statusLabel(status = "registrada") {
  return statusLabels[status] || status.replaceAll("_", " ");
}

/** Acepta fotos HTTPS o del mismo origen para evitar enlaces inseguros. */
export function photoUrl(pet) {
  const candidate = Array.isArray(pet.fotos)
    ? pet.fotos.find((item) => typeof item === "string")
    : null;
  if (!candidate) return "";
  try {
    const parsed = new URL(candidate, location.origin);
    return parsed.protocol === "https:" || parsed.origin === location.origin
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

/** Renderiza la tarjeta de una mascota con acciones según el contexto. */
export function petCard(
  pet,
  { mine = false, demo = false, compact = false, favorite = false } = {},
) {
  const isLost = Boolean(pet.reportePerdida) || pet.estado === "perdida";
  const visibleState = isLost ? "perdida" : pet.estado;
  const locationText =
    pet.reportePerdida?.localidad ||
    pet.ubicacion?.localidad ||
    "Ubicación no informada";
  const image = photoUrl(pet);
  const initial = String(pet.nombre || "Huellas").trim().charAt(0).toUpperCase();
  const fallback = `<div class="pet-photo-fallback" aria-hidden="true">
    <span class="pet-photo-paw">${icon("paw")}</span>
    <span class="pet-photo-initial">${esc(initial)}</span>
    <span class="pet-photo-species">${icon("paw")} ${esc(pet.especie || "Mascota")}</span>
  </div>`;
  const imageContent = image
    ? `<img data-photo-url="${esc(image)}" alt="Foto de ${esc(pet.nombre)}" loading="lazy">`
    : fallback;
  const colors = Array.isArray(pet.colores)
    ? pet.colores.join(" · ")
    : pet.color || "";
  const age =
    pet.edad === undefined
      ? ""
      : `${esc(pet.edad)} ${Number(pet.edad) === 1 ? "año" : "años"}`;
  const vaccine =
    pet.salud?.vacunado === true
      ? "Vacunas al día"
      : pet.salud?.vacunado === false
        ? "Vacunas pendientes"
        : "";
  const description = pet.reportePerdida?.descripcion || pet.descripcion;
  const meta = [
    pet.especie,
    pet.raza,
    pet.sexo,
    age,
  ]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
  const favoriteAction = `<button class="favorite-toggle ${favorite ? "is-saved" : ""}" type="button" data-action="toggle-favorite" data-id="${esc(pet.id)}" aria-label="${favorite ? "Quitar de guardados" : "Guardar mascota"}" aria-pressed="${favorite}" title="${favorite ? "Quitar de guardados" : "Guardar mascota"}">${icon("heart")}</button>`;
  const contactType =
    visibleState === "en_adopcion"
      ? "adopcion"
      : isLost
        ? "avistamiento"
        : "consulta";
  const contactLabel =
    contactType === "adopcion"
      ? "Solicitar adopción"
      : contactType === "avistamiento"
        ? "Informar avistamiento"
        : "Enviar consulta";
  const publicActions = `<div class="pet-actions"><button class="button button-primary button-small" data-action="view-pet" data-id="${esc(pet.id)}">Ver ficha ${icon("arrowRight")}</button><button class="button button-outline button-small" data-action="contact" data-contact-type="${contactType}" data-id="${esc(pet.id)}">${contactLabel}</button></div>`;
  const statusActions = isLost
    ? ""
    : [
        ["registrada", "Marcar como mascota de casa"],
        ["en_adopcion", "Publicar en adopción"],
        ["en_refugio", "Marcar como en refugio"],
        ["en_transito", "Marcar como en tránsito"],
      ]
        .filter(([status]) => pet.estado !== status)
        .map(
          ([status, label]) =>
            `<button class="button button-light button-small" data-action="set-status" data-state="${status}" data-id="${esc(pet.id)}">${label}</button>`,
        )
        .join("");
  const management = `<details class="pet-manage">
    <summary class="pet-manage-toggle">Gestionar ${icon("chevronDown")}</summary>
    <div class="pet-manage-menu">
      ${isLost ? `<button class="button button-primary button-small" data-action="resolve-lost" data-id="${esc(pet.id)}">${icon("check")} Ya volvió</button>` : ""}
      ${!isLost && pet.estado !== "adoptada" ? `<button class="button button-danger-soft button-small" data-action="report-loss" data-id="${esc(pet.id)}">${icon("megaphone")} Avisar que se perdió</button>` : ""}
      ${statusActions}
      ${pet.estado === "en_adopcion" && !isLost ? `<button class="button button-light button-small" data-action="set-status" data-state="adoptada" data-id="${esc(pet.id)}">${icon("heart")} Marcar adoptada</button>` : ""}
      <button class="button button-light button-small" data-action="share-pet" data-id="${esc(pet.id)}">${icon("users")} Compartir cuidado</button>
      <button class="button button-danger-soft button-delete button-small" data-action="delete-pet" data-id="${esc(pet.id)}">Eliminar perfil</button>
    </div>
  </details>`;
  const demoTargetView = visibleState === "en_adopcion" ? "adopcion" : "perdidas";
  const demoTargetPath = demoTargetView === "adopcion" ? "/app/adopcion" : "/app/avisos";
  const demoTargetLabel = demoTargetView === "adopcion" ? "Ver adopciones" : "Ver avisos";
  const action = demo
    ? compact
      ? `<a class="compact-pet-open" href="${demoTargetPath}" data-view="${demoTargetView}">${demoTargetLabel} ${icon("arrowRight")}</a>`
      : ""
    : compact
      ? `<button class="compact-pet-open" data-action="view-pet" data-id="${esc(pet.id)}">Ver ficha ${icon("arrowRight")}</button>`
      : mine
        ? `<div class="pet-actions">
        <button class="button button-primary button-small" data-action="view-pet" data-id="${esc(pet.id)}">Ver ficha</button>
        <button class="button button-light button-small" data-action="edit-pet" data-id="${esc(pet.id)}">Editar</button>
        ${management}
      </div>`
        : publicActions;
  const cardLink = compact
    ? demo
      ? `<a class="pet-card-link" href="${demoTargetPath}" data-view="${demoTargetView}" aria-label="${demoTargetLabel} para ${esc(pet.nombre)}"></a>`
      : `<a class="pet-card-link" href="/app/mascotas/${encodeURIComponent(pet.id)}" data-card-pet-id="${esc(pet.id)}" aria-label="Ver la ficha de ${esc(pet.nombre)}"></a>`
    : "";

  return `<article class="pet-card ${mine ? "pet-card-mine" : ""} ${demo ? "pet-card-demo" : ""} ${compact ? "pet-card-compact" : ""}">
    ${cardLink}
    <div class="pet-card-media ${visibleState === "perdida" ? "media-lost" : visibleState === "en_adopcion" ? "media-adoption" : "media-general"}">
      ${imageContent}
      ${favoriteAction}
      <span class="pet-status ${visibleState === "perdida" ? "status-lost" : visibleState === "en_adopcion" ? "status-adoption" : ""}">${esc(statusLabel(visibleState))}</span>
      ${mine && !pet.publicar ? '<span class="private-badge">Solo tú la ves</span>' : ""}
    </div>
    <div class="pet-card-body">
      <div class="pet-title-row"><h3>${esc(pet.nombre)}</h3></div>
      ${meta ? `<p class="pet-title-sub">${meta}</p>` : ""}
      <div class="pet-meta"><span>${icon("mapPin")}${esc(locationText)}</span>${colors ? `<span>${icon("location")}${esc(colors)}</span>` : ""}${vaccine ? `<span>${icon("shield")}${vaccine}</span>` : ""}</div>
      ${description ? `<p class="pet-description">${esc(description)}</p>` : ""}
      ${action}
    </div>
  </article>`;
}

/** Renderiza un reporte independiente, con su acción para ofrecer ayuda. */
export function animalReportCard(report, { mine = false } = {}) {
  const title =
    report.tipo === "en_peligro" ? "Animal en peligro" : "Animal encontrado";
  const place = [report.referenciaUbicacion, report.localidad, report.provincia]
    .filter(Boolean)
    .join(" · ");
  const action = mine
    ? `<div class="inbox-actions"><button class="button button-primary button-small" data-action="resolve-report" data-id="${esc(report.id)}">Marcar resuelto</button><button class="button button-danger-soft button-small" data-action="cancel-report" data-id="${esc(report.id)}">Cerrar aviso</button></div>`
    : `<div class="inbox-actions"><button class="button button-primary button-small" data-action="contact-report" data-id="${esc(report.id)}">Ofrecer ayuda</button></div>`;
  return `<article class="inbox-card animal-report-card"><div class="inbox-top"><strong>${esc(title)} · ${esc(report.especie)}</strong><span>${esc(report.estado === "abierto" ? "Abierto" : report.estado)}</span></div><p>${esc(place || "Ubicación no informada")}</p><p>${esc(report.descripcion)}</p>${action}</article>`;
}

/** Renderiza un mensaje cuando una sección no tiene resultados. */
export function emptyState({
  icon: iconName = "paw",
  title,
  text,
  action = "",
}) {
  return `<div class="empty-state"><div class="empty-icon">${icon(iconName)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}

/** Renderiza el título y la descripción de una sección de pantalla. */
export function sectionHeader(kicker, title, subtitle, action = "") {
  return `<div class="section-header"><div>${kicker ? `<div class="eyebrow">${esc(kicker)}</div>` : ""}<h1>${title}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
}
