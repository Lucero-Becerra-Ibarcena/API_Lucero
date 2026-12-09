import {
  api,
  apiBlob,
  clearSession,
  getCachedUser,
  hasToken,
  saveSession,
} from "./api.js";
import {
  animalReportCard,
  emptyState,
  esc,
  petCard,
  photoUrl,
  sectionHeader,
  statusLabel,
} from "./ui.js";
import { icon } from "./icons.js";
import { togglePassword } from "./password-fields.js";
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_TYPES,
  selectedPhotos,
  showSelectedPhotos,
} from "./pet-photos.js";
import { disposeControls, enhanceControls } from "./controls.js";
import {
  disposeServiceMaps,
  mountServiceLocationPicker,
  mountServicesDirectoryMap,
  setMapFeedback,
  updateServiceMapPlaceSaved,
} from "./services-map.js";

// Estado compartido de navegación, sesión y datos de las pantallas.
const content = document.querySelector("#content");
const modal = document.querySelector("#modal");
const modalContent = document.querySelector("#modal-content");
const notice = document.querySelector("#notice");
const FAVORITES_KEY = "huellas.favoritos";
const SAVED_PLACES_KEY = "huellas.lugares-guardados";

// Favoritos locales de visitantes; las cuentas los guardan en el servidor.
function readFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    return new Set(
      Array.isArray(value) ? value.filter((id) => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}

function saveGuestFavorites() {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favorites]));
  } catch {
    showNotice("No se pudieron guardar los favoritos en este navegador.", true);
  }
}

function clearGuestFavorites() {
  try {
    localStorage.removeItem(FAVORITES_KEY);
  } catch {
    // La cuenta ya queda sincronizada aunque el navegador bloquee su caché.
  }
}

function readGuestSavedPlaces() {
  try {
    const value = JSON.parse(localStorage.getItem(SAVED_PLACES_KEY) || "[]");
    return new Set(
      Array.isArray(value)
        ? value.map(String).filter((id) => /^\d+$/.test(id))
        : [],
    );
  } catch {
    return new Set();
  }
}

function saveGuestSavedPlaces() {
  try {
    localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify([...state.savedPlaceIds]));
  } catch {
    showNotice("No se pudieron guardar los lugares en este navegador.", true);
  }
}

function clearGuestSavedPlaces() {
  try {
    localStorage.removeItem(SAVED_PLACES_KEY);
  } catch {
    // La cuenta ya queda sincronizada aunque el navegador bloquee su caché.
  }
}

// Datos temporales compartidos entre las vistas de la aplicación.
const state = {
  view: "inicio",
  user: getCachedUser(),
  pets: [],
  lost: [],
  animalReports: [],
  myReports: [],
  reportRequests: [],
  adoptions: [],
  places: [],
  ownPets: [],
  requests: [],
  invitations: [],
  searchResults: null,
  searchFilters: {},
  serviceFilters: {},
  serviceFiltersOpen: false,
  serviceMapView: {},
  serviceListOpen: false,
  showSavedPlacesOnly: false,
  favorites: readFavorites(),
  savedPlaceIds: readGuestSavedPlaces(),
  selectedPetId: null,
  petTab: "informacion",
  previousView: "inicio",
  publishType: "perdida",
  publishDraft: {},
  pendingAction: "",
  routePet: null,
  publishPhotoSelection: [],
  publishPhotosUploaded: [],
};

// Quita acciones de gestión de servicios cuando la sesión deja de ser válida.
function limpiarPropiedadServicios() {
  state.places = state.places.map((place) => ({ ...place, propio: false }));
}

// Mapa de rutas visibles y filtros admitidos en la URL.
const routeByView = {
  inicio: "/app/inicio",
  buscar: "/app/buscar",
  guardados: "/app/guardados",
  perdidas: "/app/avisos",
  adopcion: "/app/adopcion",
  servicios: "/app/servicios",
  publicar: "/app/publicar",
  sobre: "/app/sobre",
  ficha: "/app/mascotas",
  mias: "/app/mascotas",
  cuenta: "/app/cuenta",
};
const searchFields = [
  "q",
  "nombre",
  "especie",
  "raza",
  "color",
  "tamano",
  "sexo",
  "edad",
  "vacunado",
  "responsable",
  "estado",
  "localidad",
  "pais",
];
const serviceFilterFields = ["categoria", "localidad", "pais"];

// Navegación: convierte el estado actual en URL y restaura vistas desde ella.
function routePathForState() {
  if (state.view === "inicio" && location.pathname === "/") return "/";
  let path = routeByView[state.view] || routeByView.inicio;
  if (state.view === "ficha" && state.selectedPetId)
    path += `/${encodeURIComponent(state.selectedPetId)}`;
  const params = new URLSearchParams();
  if (["buscar", "perdidas", "adopcion"].includes(state.view)) {
    const kind = state.view === "buscar" ? "buscar" : state.view;
    for (const field of searchFields) {
      const value = state.searchFilters[kind]?.[field];
      if (value !== undefined && String(value).trim())
        params.set(field, String(value).trim());
    }
  }
  if (state.view === "servicios") {
    for (const field of serviceFilterFields) {
      const value = state.serviceFilters[field];
      if (value !== undefined && String(value).trim())
        params.set(field, String(value).trim());
    }
  }
  if (state.view === "publicar") params.set("tipo", state.publishType);
  if (state.view === "ficha" && state.petTab !== "informacion")
    params.set("tab", state.petTab);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function syncLocation(mode = "auto") {
  const next = routePathForState();
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (next === current) return;
  const method = mode === "auto" ? "pushState" : "replaceState";
  history[method]({}, "", next);
}

function readRoute() {
  const parts = location.pathname.split("/").filter(Boolean);
  const appParts = parts[0] === "app" ? parts.slice(1) : [];
  let view = "inicio";
  if (appParts[0] === "buscar") view = "buscar";
  else if (["avisos", "perdidas"].includes(appParts[0])) view = "perdidas";
  else if (appParts[0] === "adopcion") view = "adopcion";
  else if (appParts[0] === "servicios") view = "servicios";
  else if (appParts[0] === "sobre") view = "sobre";
  else if (appParts[0] === "guardados") view = "guardados";
  else if (appParts[0] === "cuenta" || appParts[0] === "comunidad")
    view = "cuenta";
  else if (appParts[0] === "publicar") view = "publicar";
  else if (appParts[0] === "mascotas" && appParts[1]) view = "ficha";
  else if (appParts[0] === "mascotas") view = "mias";

  const priorView = state.view;
  state.view = view;
  if (view === "ficha") {
    try {
      state.selectedPetId = decodeURIComponent(appParts[1]);
    } catch {
      state.selectedPetId = appParts[1];
    }
    state.previousView = priorView === "ficha" ? "buscar" : priorView;
    state.petTab = ["informacion", "salud", "contacto"].includes(
      new URLSearchParams(location.search).get("tab"),
    )
      ? new URLSearchParams(location.search).get("tab")
      : "informacion";
  }
  if (view === "publicar") {
    const type = new URLSearchParams(location.search).get("tipo");
    state.publishType = ["perdida", "encontrada", "en_peligro", "en_adopcion"].includes(type)
      ? type
      : "perdida";
    state.previousView = priorView === "publicar" ? "inicio" : priorView;
  }
  if (["buscar", "perdidas", "adopcion"].includes(view)) {
    const params = new URLSearchParams(location.search);
    const filters = {};
    for (const field of searchFields)
      if (params.has(field)) filters[field] = params.get(field);
    state.searchFilters[view === "buscar" ? "buscar" : view] = filters;
  }
  if (view === "servicios") {
    const params = new URLSearchParams(location.search);
    state.serviceFilters = Object.fromEntries(
      serviceFilterFields
        .filter((field) => params.has(field))
        .map((field) => [field, params.get(field)]),
    );
  }
}

// Carga los datos que necesita la pantalla indicada por la ruta.
async function loadRouteData() {
  if (["buscar", "perdidas", "adopcion"].includes(state.view)) {
    const kind = state.view === "buscar" ? "buscar" : state.view;
    const params = new URLSearchParams();
    if (kind === "perdidas") params.set("estado", "perdida");
    if (kind === "adopcion") params.set("estado", "en_adopcion");
    for (const field of searchFields) {
      const value = state.searchFilters[kind]?.[field];
      if (value !== undefined && String(value).trim())
        params.set(field, String(value).trim());
    }
    if (kind === "perdidas") {
      const reportParams = new URLSearchParams();
      for (const field of ["especie", "localidad", "pais"]) {
        const value = state.searchFilters[kind]?.[field];
        if (value !== undefined && String(value).trim())
          reportParams.set(field, String(value).trim());
      }
      const [pets, reports] = await Promise.all([
        api(`/mascotas${params.size ? `?${params}` : ""}`),
        api(`/reportes${reportParams.size ? `?${reportParams}` : ""}`),
      ]);
      state.lost = pets;
      state.animalReports = reports.filter((report) => report.tipo !== "perdida");
    } else {
      const pets = await api(`/mascotas${params.size ? `?${params}` : ""}`);
      if (kind === "buscar") state.searchResults = pets;
      else state.adoptions = pets.filter((pet) => !pet.reportePerdida);
    }
  } else if (state.view === "ficha" && state.selectedPetId) {
    const cached = [
      ...state.ownPets,
      ...state.pets,
      ...state.lost,
      ...state.adoptions,
      ...(state.searchResults || []),
    ].find((pet) => pet.id === state.selectedPetId);
    state.routePet =
      cached ||
      (await api(`/mascotas/${encodeURIComponent(state.selectedPetId)}`));
  }
}
// Ejemplos públicos para mostrar la portada antes de iniciar sesión.
const previewPets = [
  {
    id: "demo-luna",
    nombre: "Luna",
    especie: "Perro",
    raza: "Cruza",
    edad: 2,
    estado: "perdida",
    publicar: true,
    reportePerdida: { localidad: "Palermo" },
  },
  {
    id: "demo-milo",
    nombre: "Milo",
    especie: "Gato",
    raza: "Gato",
    edad: 1,
    estado: "en_adopcion",
    publicar: true,
    ubicacion: { localidad: "Caballito" },
  },
  {
    id: "demo-toby",
    nombre: "Toby",
    especie: "Perro",
    raza: "Mestizo",
    edad: 3,
    estado: "encontrada",
    publicar: true,
    ubicacion: { localidad: "Recoleta" },
  },
  {
    id: "demo-nala",
    nombre: "Nala",
    especie: "Gato",
    raza: "Gata",
    edad: 2,
    estado: "en_adopcion",
    publicar: true,
    ubicacion: { localidad: "Belgrano" },
  },
];

// Controles de presentación compartidos entre las distintas pantallas.
function avatar(name = "") {
  return esc(
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase() || "H",
  );
}

function showNotice(message, error = false) {
  notice.textContent = message;
  notice.hidden = false;
  notice.classList.toggle("is-error", error);
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => {
    notice.hidden = true;
  }, 4200);
}

function closeNav() {
  const nav = document.querySelector("#site-nav");
  nav?.classList.remove("is-open");
  document.querySelector(".app-shell")?.classList.remove("nav-open");
  document.body.classList.remove("nav-open");
  const toggle = document.querySelector(".menu-toggle");
  toggle?.setAttribute("aria-expanded", "false");
  toggle?.setAttribute("aria-label", "Abrir navegación");
  if (toggle)
    toggle.innerHTML = `${icon("paw", "menu-paw")}<span class="menu-label">Menú</span><span class="visually-hidden">Abrir navegación</span>`;
}

function openModal(markup) {
  closeNav();
  disposeServiceMaps(modalContent);
  disposeControls(modalContent);
  liberarFotos(modalContent);
  modalContent.innerHTML = markup;
  enhanceControls(modalContent);
  cargarFotos(modalContent);
  if (!modal.open) modal.showModal();
  modalContent
    .querySelector(
      '[data-custom-select-trigger], [data-custom-date-trigger], input:not([type="hidden"]):not(.custom-control-native), select:not(.custom-control-native), textarea',
    )
    ?.focus({ preventScroll: true });
}

function closeModal() {
  disposeServiceMaps(modalContent);
  disposeControls(modalContent);
  liberarFotos(modalContent);
  modal.close();
  modalContent.replaceChildren();
}

/** Libera las URL temporales creadas para mostrar imágenes descargadas. */
function liberarFotos(root) {
  root.querySelectorAll("img[data-photo-blob]").forEach((image) => {
    URL.revokeObjectURL(image.dataset.photoBlob);
    delete image.dataset.photoBlob;
  });
}

/** Carga fotos privadas con el token y deja las URL externas sin credenciales. */
function cargarFotos(root) {
  root.querySelectorAll("img[data-photo-url]").forEach(async (image) => {
    image.addEventListener(
      "error",
      () => {
        if (image.dataset.photoBlob)
          URL.revokeObjectURL(image.dataset.photoBlob);
        image.remove();
      },
      { once: true },
    );
    let destino;
    try {
      destino = new URL(image.dataset.photoUrl, location.origin);
    } catch {
      image.remove();
      return;
    }

    if (destino.origin !== location.origin) {
      image.src = destino.href;
      return;
    }
    try {
      const blob = await apiBlob(`${destino.pathname}${destino.search}`);
      if (!image.isConnected) return;
      const fotoTemporal = URL.createObjectURL(blob);
      image.dataset.photoBlob = fotoTemporal;
      image.src = fotoTemporal;
    } catch {
      image.remove();
    }
  });
}

function authPanel() {
  return `<div class="auth-panel"><div class="auth-icon">${icon("paw")}</div><h2>Tu espacio empieza acá</h2><p>Inicia sesión para ver tus mascotas, compartir cuidados y contactar de forma segura.</p><button class="button button-primary" data-action="open-login">Ingresar a mi cuenta</button><button class="button button-cream" data-action="open-signup">Crear una cuenta</button></div>`;
}

function emptyPets(icon, title, text, actionLabel = "", action = "") {
  const button = actionLabel
    ? `<button class="button button-primary" data-action="${esc(action)}">${esc(actionLabel)}</button>`
    : "";
  return emptyState({ icon, title, text, action: button });
}

function topActions() {
  const actions = document.querySelector("#session-actions");
  const nav = document.querySelector("#site-nav");
  const brand = document.querySelector(".brand");
  // Cada cambio de sesión reconstruye la barra: nunca heredar el menú abierto.
  closeNav();
  if (brand) brand.href = state.user ? routeByView.inicio : "/";
  const links = state.user
    ? [
        ["inicio", "Inicio", "home"],
        ["mias", "Mis mascotas", "paw"],
        ["buscar", "Buscar", "search"],
        ["perdidas", "Avisos", "megaphone"],
        ["servicios", "Servicios", "mapPin"],
        ["cuenta", "Comunidad", "users"],
        ["sobre", "Sobre Huellas", "help"],
      ]
    : [
        ["inicio", "Inicio", "home"],
        ["buscar", "Buscar", "search"],
        ["perdidas", "Avisos", "megaphone"],
        ["servicios", "Servicios", "mapPin"],
        ["cuenta", "Comunidad", "users"],
        ["sobre", "Sobre Huellas", "help"],
      ];
  nav.innerHTML =
    `<div class="nav-drawer-heading"><strong>Huellas</strong><button class="drawer-close" type="button" aria-label="Cerrar navegación" data-action="toggle-nav">${icon("close")}</button></div>` +
    links
      .map(
        ([view, label, symbol]) =>
          `<a class="nav-link ${view === "cuenta" ? "nav-community" : ""}" href="${routeByView[view]}" data-view="${view}">${icon(symbol)}<span>${label}</span></a>`,
      )
      .join("") +
    (state.user
      ? `<a class="nav-link nav-drawer-only" href="${routeByView.mias}" data-view="mias">${icon("heart")}<span>Cuidado compartido</span></a><a class="nav-link nav-drawer-only" href="${routeByView.cuenta}" data-view="cuenta">${icon("mail")}<span>Contactos</span></a><a class="nav-link nav-drawer-only" href="${routeByView.cuenta}" data-view="cuenta">${icon("user")}<span>Mi cuenta</span></a>`
      : "") +
    (state.user
      ? ""
      : '<button class="nav-link nav-signup" type="button" data-action="open-signup">Crear cuenta</button>');
  if (state.user) {
    actions.innerHTML = `<button class="button button-primary button-small header-publish" data-action="report-public">Publicar aviso</button><button class="icon-button" title="Mensajes y notificaciones" aria-label="Mensajes y notificaciones" data-action="go-account">${icon("bell")}</button><button class="user-chip" aria-label="Abrir mi cuenta" data-action="go-account"><span class="profile-avatar">${avatar(state.user.nombre)}</span></button>`;
  } else {
    actions.innerHTML = `<button class="button button-cream button-small" data-action="open-login">Iniciar sesión</button><button class="button button-primary button-small" data-action="open-signup">Crear cuenta</button>`;
  }
  document
    .querySelectorAll("#site-nav [data-view], .mobile-nav [data-view]")
    .forEach((button) => {
      const active = button.dataset.view === state.view;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
}

// Vistas principales: inicio, búsqueda, favoritos, servicios y cuenta.
function homeView() {
  const featured = state.pets.length ? state.pets.slice(0, 4) : previewPets;
  const hasPreview = state.pets.length === 0;
  const recentReports = state.animalReports.slice(0, 2);
  return `<section class="hero">
    <div class="hero-copy"><div class="eyebrow">HUELLAS · RED DE CUIDADO ANIMAL</div><h1>Una red para <em>cuidarlos</em></h1>
      <p>Registrá, buscá y ayudá. Porque cada mascota merece volver a casa.</p>
      <form class="hero-search" data-form="search-pets" data-kind="buscar"><span aria-hidden="true">${icon("search")}</span><input name="q" type="search" placeholder="Buscar por nombre, especie, raza…" aria-label="Buscar por nombre, especie o raza"><button type="submit">Buscar</button></form>
      <div class="hero-actions"><button class="button button-primary" data-view="buscar">${icon("search")} Buscar mascotas ${icon("arrowRight")}</button><button class="button button-outline" data-action="report-public">${icon("plus")} Publicar un aviso</button></div>
    </div><div class="hero-image-slot" aria-hidden="true"></div>
  </section>
  <section class="quick-grid" aria-label="Accesos rápidos">
    <button class="quick-tile" data-action="report-public">${icon("paw", "quick-icon")}<strong>Publicar aviso</strong><small>Pérdida, encuentro o riesgo</small></button>
    <button class="quick-tile" data-view="adopcion">${icon("house", "quick-icon")}<strong>Buscar en adopción</strong><small>Un hogar para cada uno</small></button>
    <button class="quick-tile" data-view="servicios">${icon("medical", "quick-icon")}<strong>Servicios</strong><small>Veterinarias y refugios</small></button>
    <button class="quick-tile" data-view="mias">${icon("heart", "quick-icon")}<strong>Cuidado compartido</strong><small>Compartí responsabilidades</small></button>
  </section>
  <section>
    <div class="section-row"><div><div class="eyebrow">DE LA COMUNIDAD</div><h2>Avisos recientes</h2>${hasPreview ? '<p class="preview-note">Ejemplos para mostrar el diseño. Los avisos publicados aparecerán aquí.</p>' : ""}</div><button class="text-link" data-view="perdidas">Ver todos ${icon("arrowRight")}</button></div>
    <div class="cards-grid landing-cards">${featured.map((pet) => petCard(pet, { demo: hasPreview, compact: true, favorite: state.favorites.has(pet.id) })).join("")}</div>
  </section>
  ${recentReports.length ? `<section class="community-reports"><div class="section-row"><div><div class="eyebrow">ENCONTRADOS O EN PELIGRO</div><h2>Otros animales que necesitan ayuda</h2></div><button class="text-link" data-view="perdidas">Ver avisos ${icon("arrowRight")}</button></div><div class="inbox-list">${recentReports.map((report) => animalReportCard(report, { mine: state.myReports.some((mine) => String(mine.id) === String(report.id)) })).join("")}</div></section>` : ""}
  <section class="community-banner"><div><div class="eyebrow">JUNTOS ES MEJOR</div><h2>¿Necesitás ayuda?</h2><p>Consultá nuestros servicios o sumate a la comunidad. Siempre hay una mano cerca.</p><button class="button button-primary" data-view="servicios">Explorar servicios ${icon("arrowRight")}</button></div></section>`;
}

function dashboardView() {
  const pendingRequests = [...state.requests, ...state.reportRequests].filter(
    (request) => request.estado === "pendiente",
  ).length;
  const activeNotices =
    state.ownPets.filter(
      (pet) => pet.reportePerdida || pet.estado === "en_adopcion",
    ).length +
    state.myReports.filter((report) => report.estado === "abierto").length;
  const latest = state.pets.length
    ? state.pets.slice(0, 4)
    : previewPets.slice(0, 4);
  const hasPreview = state.pets.length === 0;
  const recentReports = state.animalReports.slice(0, 2);
  return `<section class="dashboard-hero">
      <div class="dashboard-hero-copy"><div class="eyebrow">TU ESPACIO EN HUELLAS</div><h1>¡Hola, ${esc(state.user.nombre.split(" ")[0])}!</h1><p>Una red para cuidarlos. Registrá, buscá y ayudá, porque cada mascota merece volver a casa.</p><p class="dashboard-mobile-prompt">¿Qué querés hacer hoy?</p>
      <form class="dashboard-search" data-form="search-pets" data-kind="buscar"><span class="dashboard-search-icon">${icon("search")}</span><input name="q" type="search" aria-label="Buscar mascotas" placeholder="Nombre, especie, raza o barrio"><button type="submit"><span>Buscar</span></button></form>
      </div>
      <div class="dashboard-image-slot" aria-hidden="true"></div>
    </section>
    <section class="stats-grid" aria-label="Resumen de tu actividad">
      <button class="stat-card" data-view="mias">${icon("paw", "stat-icon")}<span>Mis mascotas</span><strong>${state.ownPets.length}</strong></button>
      <button class="stat-card" data-view="perdidas">${icon("megaphone", "stat-icon")}<span>Avisos activos</span><strong>${activeNotices}</strong></button>
      <button class="stat-card" data-view="guardados">${icon("heart", "stat-icon")}<span>Guardados</span><strong>${state.favorites.size}</strong></button>
      <button class="stat-card" data-view="cuenta">${icon("users", "stat-icon")}<span>Solicitudes pendientes</span><strong>${pendingRequests}</strong></button>
    </section>
    <section class="quick-grid dashboard-quick-grid" aria-label="Accesos rápidos">
      <button class="quick-tile" data-action="report-public">${icon("megaphone", "quick-icon")}<strong>Publicar aviso</strong></button>
      <button class="quick-tile" data-view="adopcion">${icon("house", "quick-icon")}<strong>Buscar en adopción</strong></button>
      <button class="quick-tile" data-view="servicios">${icon("mapPin", "quick-icon")}<strong>Servicios</strong></button>
      <button class="quick-tile" data-view="mias">${icon("heart", "quick-icon")}<strong>Cuidado compartido</strong></button>
    </section>
    <section class="dashboard-recent"><div class="section-row"><div><div class="eyebrow">CERCA DE TU COMUNIDAD</div><h2>Avisos recientes</h2>${hasPreview ? '<p class="preview-note">Ejemplos para mostrar el diseño. Los avisos publicados aparecerán aquí.</p>' : ""}</div><button class="text-link" data-view="perdidas">Ver todos ${icon("arrowRight")}</button></div>
      <div class="cards-grid dashboard-cards">${latest.map((pet) => petCard(pet, { demo: hasPreview, compact: true, favorite: state.favorites.has(pet.id) })).join("")}</div>
    </section>
    ${recentReports.length ? `<section class="community-reports"><div class="section-row"><div><div class="eyebrow">ENCONTRADOS O EN PELIGRO</div><h2>Otros animales que necesitan ayuda</h2></div><button class="text-link" data-view="perdidas">Ver avisos ${icon("arrowRight")}</button></div><div class="inbox-list">${recentReports.map((report) => animalReportCard(report, { mine: state.myReports.some((mine) => String(mine.id) === String(report.id)) })).join("")}</div></section>` : ""}`;
}

function searchForm(kind) {
  const queryField = "q";
  const queryLabel =
    kind === "buscar" ? "Nombre, especie o raza" : "Nombre de la mascota";
  const values = state.searchFilters[kind] || {};
  const value = (field) => esc(values[field] ?? "");
  const selected = (field, option) =>
    values[field] === option ? "selected" : "";
  const advancedOpen = [
    "raza",
    "color",
    "tamano",
    "sexo",
    "edad",
    "vacunado",
    "responsable",
    "estado",
  ].some((field) => Boolean(values[field]));
  return `<form class="search-panel" data-form="search-pets" data-kind="${kind}">
    <div class="search-control"><label for="search-pet-query">${queryLabel}</label><input id="search-pet-query" name="${queryField}" type="search" placeholder="${kind === "buscar" ? "Golden, gato, Luna…" : "Nombre o raza"}" autocomplete="off" value="${value("q")}"></div>
    <div class="search-control"><label for="search-pet-species">Especie</label><input id="search-pet-species" name="especie" placeholder="Perro, gato, ave…" value="${value("especie")}"></div>
    <div class="search-control"><label for="search-pet-city">Localidad</label><input id="search-pet-city" name="localidad" placeholder="Ciudad o barrio" value="${value("localidad")}"></div>
    <div class="search-control"><label for="search-pet-country">País</label><input id="search-pet-country" name="pais" placeholder="País" value="${value("pais")}"></div>
    <details class="advanced-search" ${advancedOpen ? "open" : ""}><summary>Más filtros</summary><div class="advanced-search-grid">
      <div class="search-control"><label for="search-pet-breed">Raza</label><input id="search-pet-breed" name="raza" placeholder="Raza" value="${value("raza")}"></div>
      <div class="search-control"><label for="search-pet-color">Color</label><input id="search-pet-color" name="color" placeholder="Color o señas" value="${value("color")}"></div>
      <div class="search-control"><label for="search-pet-size">Tamaño</label><select id="search-pet-size" name="tamano"><option value="" ${selected("tamano", "")}>Todos</option><option ${selected("tamano", "Pequeño")}>Pequeño</option><option ${selected("tamano", "Mediano")}>Mediano</option><option ${selected("tamano", "Grande")}>Grande</option></select></div>
      <div class="search-control"><label for="search-pet-sex">Sexo</label><select id="search-pet-sex" name="sexo"><option value="" ${selected("sexo", "")}>Todos</option><option ${selected("sexo", "Hembra")}>Hembra</option><option ${selected("sexo", "Macho")}>Macho</option></select></div>
      <div class="search-control"><label for="search-pet-age">Edad exacta</label><input id="search-pet-age" name="edad" type="number" min="0" step="1" placeholder="Años" value="${value("edad")}"></div>
      <div class="search-control"><label for="search-pet-vaccinated">Vacunación</label><select id="search-pet-vaccinated" name="vacunado"><option value="" ${selected("vacunado", "")}>Cualquiera</option><option value="true" ${selected("vacunado", "true")}>Al día</option><option value="false" ${selected("vacunado", "false")}>Pendiente</option></select></div>
      <div class="search-control"><label for="search-pet-caregiver">Responsable o cuidador</label><input id="search-pet-caregiver" name="responsable" placeholder="Nombre" value="${value("responsable")}"></div>
      ${kind === "buscar" ? `<div class="search-control"><label for="search-pet-status">Situación del perfil</label><select id="search-pet-status" name="estado"><option value="" ${selected("estado", "")}>Cualquiera</option><option value="perdida" ${selected("estado", "perdida")}>Aviso de pérdida abierto</option><option value="en_adopcion" ${selected("estado", "en_adopcion")}>En adopción</option><option value="en_refugio" ${selected("estado", "en_refugio")}>En refugio</option><option value="en_transito" ${selected("estado", "en_transito")}>En tránsito</option></select></div>` : ""}
    </div></details>
    <button class="button button-primary search-submit">Buscar ${icon("search")}</button>
  </form>`;
}

function searchView() {
  const pets = state.searchResults ?? state.pets;
  return `${sectionHeader("BUSCA Y ENCUENTRA", "Buscar mascotas", "Busca por nombre, especie o localidad. Los perfiles privados solo los pueden ver sus responsables.")}
    ${searchForm("buscar")}
    <div class="results-bar"><span><strong>${pets.length}</strong> ${pets.length === 1 ? "perfil público" : "perfiles públicos"}</span><span>La comunidad de Huellas</span></div>
    ${pets.length ? `<div class="cards-grid">${pets.map((pet) => petCard(pet, { favorite: state.favorites.has(pet.id) })).join("")}</div>` : emptyState({ icon: "search", title: "No hay perfiles públicos todavía", text: "Prueba con otros filtros o vuelve más tarde." })}`;
}

function favoritesView() {
  const pets = [
    ...(state.pets.length ? state.pets : previewPets),
    ...state.ownPets,
  ].filter(
    (pet, index, all) =>
      state.favorites.has(pet.id) &&
      all.findIndex((candidate) => candidate.id === pet.id) === index,
  );
  return `${sectionHeader("TU COLECCIÓN", "Guardados", "Perfiles que marcaste para volver a consultar.")}
    ${pets.length ? `<div class="cards-grid">${pets.map((pet) => petCard(pet, { mine: state.ownPets.some((ownPet) => ownPet.id === pet.id), demo: pet.id.startsWith("demo-"), favorite: true })).join("")}</div>` : emptyState({ icon: "heart", title: "Todavía no guardaste perfiles", text: "Pulsa el corazón de una mascota para tenerla a mano." })}`;
}

function petListView(kind) {
  const isLost = kind === "perdidas";
  const title = isLost ? "Avisos de animales" : "Mascotas en adopción";
  const description = isLost
    ? "Revisa avisos de mascotas perdidas y reportes de animales encontrados o en peligro. Cada caso tiene una acción distinta."
    : "Conoce a las mascotas que buscan una familia responsable. El primer contacto se hace dentro de Huellas.";
  const pets = isLost ? state.lost : state.adoptions;
  const sectionAction = isLost
    ? `<div class="section-actions"><button class="button button-outline" data-view="adopcion">Ver adopciones</button><button class="button button-danger-soft" data-action="report-public">${icon("plus")} Publicar aviso</button></div>`
    : `<button class="button button-outline" data-view="perdidas">Avisos de pérdida</button>`;
  return `${sectionHeader(isLost ? "AVISOS DE LA COMUNIDAD" : "ADOPCIÓN RESPONSABLE", title, description, sectionAction)}
    ${searchForm(kind)}
    <div class="results-bar"><span><strong>${pets.length}</strong> ${pets.length === 1 ? (isLost ? "aviso de pérdida" : "perfil en adopción") : (isLost ? "avisos de pérdida" : "perfiles en adopción")}</span><span>Resultados de la comunidad</span></div>
    ${pets.length ? `<div class="cards-grid">${pets.map((pet) => petCard(pet, { favorite: state.favorites.has(pet.id) })).join("")}</div>` : emptyState({ icon: isLost ? "search" : "house", title: isLost ? "No hay avisos de pérdida con esos filtros" : "Aún no hay perfiles en adopción", text: isLost ? "Prueba otra localidad o publica un aviso si buscas a una mascota." : "Cuando un responsable publique un perfil en adopción, aparecerá acá." })}
    ${isLost ? `<section class="community-reports"><div class="section-row"><div><div class="eyebrow">ENCONTRADOS O EN PELIGRO</div><h2>Otros avisos de la comunidad</h2><p>Contacta a quien publicó el aviso si puedes acercarte o ayudar.</p></div></div>${state.animalReports.length ? `<div class="inbox-list">${state.animalReports.map((report) => animalReportCard(report, { mine: state.myReports.some((mine) => String(mine.id) === String(report.id)) })).join("")}</div>` : emptyState({ icon: "paw", title: "No hay otros avisos abiertos", text: "Los reportes de animales encontrados o en peligro aparecerán acá." })}</section>` : ""}`;
}

function serviceIcon(category = "") {
  return icon(
    {
      veterinaria: "medical",
      guardia: "medical",
      tienda: "shop",
      peluqueria: "scissors",
      refugio: "house",
      guarderia: "house",
      escuela: "school",
      perrera: "house",
      parque: "location",
      pet_friendly: "heart",
      otro: "mapPin",
    }[category] || "mapPin",
  );
}

function normalizeServiceFilter(value) {
  return String(value ?? "").trim().toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");
}

function filteredServicePlaces() {
  const filters = serviceFilterFields.map(field => [field, normalizeServiceFilter(state.serviceFilters[field])])
    .filter(([, value]) => value);
  return state.places.filter(place =>
    (!state.showSavedPlacesOnly || state.savedPlaceIds.has(String(place.id))) &&
    filters.every(([field, value]) => normalizeServiceFilter(place[field]).includes(value))
  );
}

function servicesView() {
  const filters = state.serviceFilters;
  const visiblePlaces = filteredServicePlaces();
  const categories = [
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
  ];
  const categoryLabels = {
    veterinaria: "Veterinaria",
    guardia: "Guardia",
    tienda: "Tienda / pet shop",
    peluqueria: "Peluquería",
    refugio: "Refugio",
    guarderia: "Guardería",
    escuela: "Escuela / adiestramiento",
    perrera: "Perrera",
    parque: "Parque / plaza",
    pet_friendly: "Lugar pet friendly",
    otro: "Otro",
  };
  const cards = visiblePlaces
    .map((place) => {
      const rawLatitude = place.ubicacion?.latitud;
      const rawLongitude = place.ubicacion?.longitud;
      const latitude = Number(rawLatitude);
      const longitude = Number(rawLongitude);
      const hasCoordinates =
        rawLatitude !== undefined &&
        rawLatitude !== null &&
        rawLatitude !== "" &&
        rawLongitude !== undefined &&
        rawLongitude !== null &&
        rawLongitude !== "" &&
        Number.isFinite(latitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        Number.isFinite(longitude) &&
        longitude >= -180 &&
        longitude <= 180;
      const mapUrl = hasCoordinates
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
        : "";
      const phone = typeof place.telefono === "string" ? place.telefono : "";
      const phoneHref = phone.replace(/[^\d+]/g, "");
      const email = typeof place.email === "string" ? place.email.trim() : "";
      const links = [
        mapUrl
          ? `<a href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer">Ver en Google Maps ${icon("arrowUpRight")}</a>`
          : "",
        place.comoLlegarUrl
          ? `<a href="${esc(place.comoLlegarUrl)}" target="_blank" rel="noopener noreferrer">Cómo llegar ${icon("arrowUpRight")}</a>`
          : "",
        phoneHref
          ? `<a href="tel:${esc(phoneHref)}">Llamar ${esc(phone)}</a>`
          : "",
        email
          ? `<a href="mailto:${encodeURIComponent(email)}">Enviar email</a>`
          : "",
      ]
        .filter(Boolean)
        .join("");
      const focusAction = hasCoordinates
        ? `<button class="button button-outline button-small" type="button" data-map-place-id="${esc(place.id)}">Ver en mapa</button>`
        : "";
      const address = [
        place.direccion,
        place.localidad,
        place.provincia,
        place.pais,
      ]
        .filter(Boolean)
        .join(", ");
      const ownerActions = place.propio
        ? `<button class="button button-cream button-small" data-action="edit-service" data-id="${esc(place.id)}">Editar</button><button class="button button-danger-soft button-delete button-small" data-action="delete-service" data-id="${esc(place.id)}">Eliminar</button>`
        : "";
      const isSaved = state.savedPlaceIds.has(String(place.id));
      const saveAction = `<button class="button button-outline button-small place-save-toggle" type="button" data-action="toggle-place-save" data-id="${esc(place.id)}" aria-pressed="${isSaved}">${isSaved ? "Quitar marca" : "Guardar lugar"}</button>`;
      return `<article class="service-card">
        <span class="service-icon">${serviceIcon(place.categoria)}</span>
        <div class="service-copy">
          <h3>${esc(place.nombre)}</h3>
          <p>${esc(categoryLabels[place.categoria] || "Otro")} · ${esc(address)}</p>
          ${place.descripcion ? `<p>${esc(place.descripcion)}</p>` : ""}
          <div class="service-meta">
            ${place.guardia ? '<span class="tiny-pill">Guardia 24 h</span>' : ""}
            <span class="tiny-pill ${place.verificado ? "is-verified" : ""}">
              ${place.verificado ? "Verificado" : "Sin verificar por Huellas"}
            </span>
          </div>
          <div class="service-review-card-row"><span class="service-review-rating" aria-label="${place.resenas?.cantidad ? `${place.resenas.promedio} de 5 estrellas` : "Sin reseñas todavía"}">${place.resenas?.cantidad ? `★ ${esc(place.resenas.promedio)} <small>(${esc(place.resenas.cantidad)})</small>` : "Sin reseñas todavía"}</span><button class="button button-outline button-small" type="button" data-action="open-service-reviews" data-id="${esc(place.id)}">Ver reseñas y opinar</button></div>
          <div class="service-actions">${links}${focusAction}${saveAction}</div>
          ${ownerActions ? `<div class="service-owner-actions">${ownerActions}</div>` : ""}
        </div>
      </article>`;
    })
    .join("");
  const legend = categories
    .map(
      (category) =>
        `<span class="service-map-legend-item"><span class="service-map-legend-icon service-map-legend-icon--${category.replace(/_/g, "-")}">${serviceIcon(category)}</span>${esc(categoryLabels[category])}</span>`,
    )
    .join("");
  const extraFilterCount = Number(Boolean(filters.localidad?.trim())) +
    Number(Boolean(filters.pais?.trim())) + Number(state.showSavedPlacesOnly);
  const hasFilters = Boolean(filters.categoria || extraFilterCount);
  const hasCustomCategory = filters.categoria && !categories.includes(filters.categoria);
  return `${sectionHeader("", "Servicios para ellos", "Encontrá veterinarias, plazas y otros lugares para tu mascota.", `<button class="button button-primary" data-action="${state.user ? "add-service" : "open-signup"}">${icon("plus")} Agregar lugar</button>`)}
    <section class="services-explorer services-map-explorer" aria-labelledby="services-map-title">
      <h2 class="visually-hidden" id="services-map-title">Mapa y lugares de la comunidad</h2>
      <div class="services-map-controls">
        <div class="services-map-toolbar">
          <form class="services-map-search" data-service-map-search role="search"><label class="visually-hidden" for="services-map-search-input">Buscar una zona</label><input id="services-map-search-input" name="ubicacion" type="search" autocomplete="off" placeholder="Dirección, barrio o ciudad" value="${esc(state.serviceMapView.query || "")}"><button class="button button-primary" type="submit">Buscar zona</button></form>
          <div class="search-control services-type-control"><label for="service-category">Tipo de lugar</label><select id="service-category" data-service-category><option value="" ${!filters.categoria ? "selected" : ""}>Todos los lugares</option>${hasCustomCategory ? `<option value="${esc(filters.categoria)}" selected>${esc(filters.categoria)}</option>` : ""}${categories.map((item) => `<option value="${item}" ${filters.categoria === item ? "selected" : ""}>${esc(categoryLabels[item])}</option>`).join("")}</select></div>
        </div>
        <div class="services-map-actions">
          <button class="button button-cream button-small" type="button" data-services-map-location>${icon("location")} Mi ubicación</button>
          <button class="button button-outline button-small" type="button" data-services-map-fit>Centrar mapa</button>
          <button class="button button-outline button-small" type="button" data-action="toggle-services-list" aria-controls="services-results-panel" aria-expanded="${state.serviceListOpen}">${state.serviceListOpen ? "Ocultar lista" : "Ver lista"} · ${visiblePlaces.length}</button>
          ${hasFilters ? '<button class="button button-quiet button-small" type="button" data-action="clear-service-filters">Limpiar filtros</button>' : ""}
        </div>
        <details class="services-filter-details" ${state.serviceFiltersOpen ? "open" : ""}>
          <summary>Más filtros${extraFilterCount ? ` · ${extraFilterCount} ${extraFilterCount === 1 ? "activo" : "activos"}` : ""}</summary>
          <form class="services-extra-filters" data-form="search-services">
            <div class="search-control"><label for="service-city">Localidad</label><input id="service-city" name="localidad" value="${esc(filters.localidad || "")}" placeholder="Ciudad o barrio"></div>
            <div class="search-control"><label for="service-country">País</label><input id="service-country" name="pais" value="${esc(filters.pais || "")}"></div>
            <label class="check-row"><input name="guardados" type="checkbox" ${state.showSavedPlacesOnly ? "checked" : ""}> Solo guardados</label>
            <button class="button button-primary button-small" type="submit">Aplicar filtros</button>
          </form>
        </details>
      </div>
      <div class="services-map-stage">
        <div id="services-directory-map" class="services-map-canvas" role="application" aria-label="Mapa interactivo de servicios registrados"></div>
        <p class="services-map-feedback" data-service-map-feedback aria-live="polite">Explora el mapa, busca una zona o usa tu ubicación actual.</p>
        <section id="services-results-panel" class="services-results" aria-labelledby="services-results-title" ${state.serviceListOpen ? "" : "hidden"}>
          <div class="services-results-heading"><h2 id="services-results-title">${state.showSavedPlacesOnly ? "Lugares guardados" : "Lugares"}</h2><span class="service-results-count">${visiblePlaces.length}</span></div>
          <div class="service-list">${cards || emptyState({ icon: "mapPin", title: "No hay lugares con estos filtros", text: "Prueba otro tipo de lugar o limpia los filtros para ampliar la búsqueda." })}</div>
        </section>
      </div>
      <details class="services-map-key"><summary>Leyenda del mapa</summary><div class="services-map-legend" aria-label="Categorías del mapa">${legend}</div></details>
    </section>`;
}

function ownView() {
  if (!state.user)
    return `${sectionHeader("TU PERFIL", "Mis mascotas", "Registra y cuida todos sus datos en un solo lugar.")}${authPanel()}`;
  const pets = state.ownPets.length
    ? `<div class="cards-grid">${state.ownPets.map((pet) => petCard(pet, { mine: true, favorite: state.favorites.has(pet.id) })).join("")}</div>`
    : emptyPets(
        "paw",
        "Aún no agregaste mascotas",
        "Crea el primer perfil e indica si vive en casa, está en tránsito, en un refugio o busca adopción.",
        "Registrar mascota",
        "open-pet",
      );
  const invites = state.invitations
    .map(
      (invite) =>
        `<article class="inbox-card"><div class="inbox-top"><strong>Invitación para cuidar a ${esc(invite.mascota?.nombre || "una mascota")}</strong><span>${esc(invite.rol)}</span></div><p>${esc(invite.mascota?.especie || "")} · El perfil se suma a tus mascotas cuando aceptes.</p><div class="inbox-actions"><button class="button button-primary button-small" data-action="accept-invite" data-id="${esc(invite.mascotaId)}">Aceptar invitación</button></div></article>`,
    )
    .join("");
  const openReports = state.myReports.filter(
    (report) => report.estado === "abierto" && report.tipo !== "perdida",
  );
  const reports = openReports.length
    ? `<section class="soft-panel invite-panel"><div class="section-row"><div><h2>Avisos que publicaste</h2><p>Actualiza cada caso cuando el animal ya esté a salvo o haya vuelto con su familia.</p></div></div><div class="inbox-list">${openReports.map((report) => animalReportCard(report, { mine: true })).join("")}</div></section>`
    : "";
  return `${sectionHeader("TU PERFIL", "Mis mascotas", "Sus datos y cuidados, siempre a mano.", `<button class="button button-primary" data-action="open-pet">${icon("plus")} Registrar mascota</button>`)}
    ${invites ? `<section class="soft-panel invite-panel"><div class="section-row"><div><h2>Invitaciones de cuidado</h2><p>Primero aceptas, luego tendrás acceso al perfil.</p></div></div><div class="inbox-list">${invites}</div></section>` : ""}
    ${reports}
    <div class="results-bar"><span><strong>${state.ownPets.length}</strong> ${state.ownPets.length === 1 ? "mascota en tu perfil" : "mascotas en tu perfil"}</span><span>Los perfiles nuevos son privados hasta que los publiques.</span></div>${pets}`;
}

function accountView() {
  if (!state.user)
    return `${sectionHeader("TU CUENTA", "Ingresar a Huellas", "Guarda tus datos de manera privada y participa de la comunidad.")}${authPanel()}`;
  const allRequests = [
    ...state.requests.map((request) => ({ ...request, kind: "pet" })),
    ...state.reportRequests.map((request) => ({
      ...request,
      tipo: request.tipoReporte,
      kind: "report",
    })),
  ];
  const requests = allRequests.length
    ? allRequests
        .map((request) => {
          const received = request.remitente !== null;
          const person = received
            ? request.remitente?.nombre || "Usuario registrado"
            : request.destinatario?.nombre ||
              (request.kind === "report" ? "Quien publicó el aviso" : "Responsable de la mascota");
          const date = request.creadaEn
            ? new Date(request.creadaEn).toLocaleDateString("es-AR")
            : "";
          const stateLabel =
            request.estado === "pendiente"
              ? "Pendiente"
              : request.estado === "aceptada"
                ? "Aceptada"
                : "Rechazada";
          const requestLabel =
            request.kind === "report"
              ? request.tipo === "en_peligro"
                ? "Ayuda para un animal en peligro"
                : "Ayuda para un animal encontrado"
              : {
                  adopcion: "Solicitud de adopción",
                  avistamiento: "Aviso de avistamiento",
                  consulta: "Consulta sobre una mascota",
                }[request.tipo] || "Mensaje sobre una mascota";
          const requestKey = `${request.kind}:${request.id}`;
          const actions =
            received && request.estado === "pendiente"
              ? `<div class="inbox-actions"><label><input type="checkbox" data-share-contact="${esc(requestKey)}"> Compartir email y teléfono al aceptar</label><button class="button button-primary button-small" data-action="respond-contact" data-kind="${request.kind}" data-id="${esc(request.id)}" data-decision="aceptar">Aceptar</button><button class="button button-danger-soft button-small" data-action="respond-contact" data-kind="${request.kind}" data-id="${esc(request.id)}" data-decision="rechazar">Rechazar</button></div>`
              : !received && request.estado === "pendiente"
                ? `<div class="inbox-actions"><button class="button button-danger-soft button-small" data-action="cancel-request" data-kind="${request.kind}" data-id="${esc(request.id)}">Cancelar solicitud</button></div>`
                : request.estado === "aceptada" && request.compartirContacto
                  ? `<div class="inbox-actions"><button class="button button-outline button-small" data-action="contact-channels" data-kind="${request.kind}" data-id="${esc(request.id)}">Ver canales autorizados</button></div>`
                  : "";
          return `<article class="inbox-card"><div class="inbox-top"><strong>${received ? "Mensaje de" : "Solicitud enviada a"} ${esc(person)}</strong><span>${esc(stateLabel)}${date ? ` · ${esc(date)}` : ""}</span></div><p class="eyebrow">${esc(requestLabel)}</p><p>${esc(request.mensaje)}</p>${actions}</article>`;
        })
        .join("")
    : emptyState({
        icon: "mail",
        title: "Tu bandeja está tranquila",
        text: "Los mensajes de contacto y sus permisos aparecerán acá.",
      });
  const profile = state.user;
  return `${sectionHeader(
    "TU CUENTA",
    `Hola, ${esc(profile.nombre.split(" ")[0])}`,
    "Revisa tu perfil y las solicitudes que enviaste o recibiste.",
  )}
    <div class="profile-grid">
      <section class="profile-panel">
        <h2>Tu perfil privado</h2>
        <div class="profile-details">
          <div class="profile-detail"><span>Nombre</span><strong>${esc(profile.nombre)}</strong></div>
          <div class="profile-detail"><span>Email de la cuenta</span><strong>${esc(profile.email)}</strong></div>
          <div class="profile-detail"><span>Teléfono</span><strong>${esc(profile.telefono || "No agregaste uno")}</strong></div>
          <div class="profile-detail"><span>Ubicación</span><strong>${esc([profile.localidad, profile.pais].filter(Boolean).join(", ") || "No informada")}</strong></div>
        </div>
        <div class="profile-actions">
          <button class="button button-cream button-small" data-action="edit-profile">Editar perfil</button>
          <button class="button button-cream button-small" data-action="change-password">Cambiar contraseña</button>
          <button class="button button-quiet button-small" data-action="logout">Cerrar sesión</button>
          <button class="button button-danger-soft button-delete button-small" data-action="delete-account">Eliminar cuenta</button>
        </div>
      </section>
      <section class="profile-panel">
        <div class="section-row"><div><h2>Mensajes y permisos</h2><p>Solo tú puedes revisar estas solicitudes.</p></div></div>
        <div class="inbox-list">${requests}</div>
      </section>
    </div>`;
}

// Explica el propósito de Huellas y responde dudas frecuentes sin salir de la app.
function aboutView() {
  return `${sectionHeader(
    "SOBRE HUELLAS",
    "Una red para que ninguna mascota quede sola",
    "Conectamos a quienes buscan, cuidan y ayudan para que la información útil esté más cerca.",
  )}
    <div class="about-page">
      <section class="about-intro">
        <div class="about-intro-mark">${icon("paw")}</div>
        <div>
          <div class="eyebrow">POR QUÉ EXISTE</div>
          <h2>El cuidado también se construye en comunidad.</h2>
          <p>Huellas nació para reunir en un mismo lugar a familias, refugios y personas dispuestas a ayudar. La idea es facilitar la búsqueda de mascotas, ordenar sus cuidados y acercar a quienes pueden colaborar.</p>
          <p>Queremos que pedir ayuda y ofrecerla sea claro, útil y respetuoso con la privacidad de cada persona.</p>
        </div>
      </section>

      <section class="about-section" aria-labelledby="about-how-title">
        <div class="about-section-heading">
          <div class="eyebrow">AYUDA RÁPIDA</div>
          <h2 id="about-how-title">¿Cómo funciona Huellas?</h2>
          <p>Podés empezar mirando avisos. Para publicar, escribir o compartir cuidados, creá una cuenta.</p>
        </div>
        <ol class="about-steps">
          <li class="about-step">
            <span class="about-step-number">01</span>
            <h3>Buscá o registrá</h3>
            <p>Explorá perfiles públicos o registrá una mascota para reunir sus datos y cuidados.</p>
          </li>
          <li class="about-step">
            <span class="about-step-number">02</span>
            <h3>Compartí lo necesario</h3>
            <p>Publicá un aviso o invitá a otra cuenta a colaborar en el cuidado de una mascota.</p>
          </li>
          <li class="about-step">
            <span class="about-step-number">03</span>
            <h3>Contactá con cuidado</h3>
            <p>Los mensajes empiezan dentro de Huellas. El email y el teléfono solo se comparten con autorización.</p>
          </li>
        </ol>
      </section>

      <section class="about-section" aria-labelledby="about-faq-title">
        <div class="about-section-heading">
          <div class="eyebrow">RESOLVÉ TUS DUDAS</div>
          <h2 id="about-faq-title">Ayuda y preguntas frecuentes</h2>
        </div>
        <div class="about-faq-list">
          <details class="about-faq-item">
            <summary>¿Necesito una cuenta para buscar?</summary>
            <p>No. Podés consultar avisos, perfiles públicos y servicios sin iniciar sesión. Necesitás una cuenta para publicar, enviar mensajes o administrar una mascota.</p>
          </details>
          <details class="about-faq-item">
            <summary>¿Qué información ve el resto de la comunidad?</summary>
            <p>Solo se muestran los datos elegidos para el perfil público y una ubicación general. La dirección exacta, los datos de contacto y la información privada quedan protegidos.</p>
          </details>
          <details class="about-faq-item">
            <summary>¿Cómo comparto el cuidado de una mascota?</summary>
            <p>Desde “Mis mascotas”, invitá a una cuenta existente. La otra persona debe aceptar antes de acceder al perfil compartido.</p>
          </details>
          <details class="about-faq-item">
            <summary>¿Qué diferencia hay entre tránsito, refugio y adopción?</summary>
            <p>Al registrar una mascota, elegí “En tránsito” si alguien la cuida temporalmente, “En refugio” si vive en una organización y “Busca adopción” si necesita una familia. Tránsito y refugio describen dónde está; adopción publica que busca un hogar.</p>
          </details>
          <details class="about-faq-item">
            <summary>¿Cómo aviso que encontré un animal o que está en peligro?</summary>
            <p>Toca “Publicar aviso” y elige “Encontrada” o “En peligro”. No necesitas crear un perfil: indica la especie, localidad, un punto público de referencia y qué ayuda necesita.</p>
          </details>
          <details class="about-faq-item">
            <summary>¿Cómo cierro un aviso?</summary>
            <p>En “Mis mascotas”, abre “Gestionar” y pulsa “Ya volvió” para una mascota perdida. En “Avisos que publicaste”, marca como resuelto un caso encontrado o de peligro cuando el animal ya esté a salvo.</p>
          </details>
          <details class="about-faq-item">
            <summary>¿Dónde encuentro la documentación de la API?</summary>
            <p>La <a href="/ayuda">guía técnica de la API</a> incluye las rutas disponibles y ejemplos para probarlas.</p>
          </details>
        </div>
      </section>

      <section class="about-cta">
        <div>
          <div class="eyebrow">SUMATE A LA RED</div>
          <h2>Una búsqueda compartida puede llegar más lejos.</h2>
        </div>
        <button class="button button-primary" data-view="buscar">Explorar mascotas ${icon("arrowRight")}</button>
      </section>
    </div>`;
}

// Actualiza la pantalla y la entrada correspondiente del historial del navegador.
function render(historyMode = "auto") {
  syncLocation(historyMode);
  closeNav();
  topActions();
  const shell = document.querySelector(".app-shell");
  shell.classList.toggle("has-session", Boolean(state.user));
  shell.classList.toggle("is-publishing", state.view === "publicar");
  shell.classList.toggle("is-pet-detail", state.view === "ficha");
  document.body.classList.toggle("is-publishing", state.view === "publicar");
  document.body.classList.toggle("is-pet-detail", state.view === "ficha");
  const serviceFilterPanel = content.querySelector(".services-filter-details");
  if (serviceFilterPanel) state.serviceFiltersOpen = serviceFilterPanel.open;
  const views = {
    inicio: () => (state.user ? dashboardView() : homeView()),
    buscar: searchView,
    guardados: favoritesView,
    perdidas: () => petListView("perdidas"),
    adopcion: () => petListView("adopcion"),
    servicios: servicesView,
    publicar: publishView,
    ficha: petDetailView,
    mias: ownView,
    cuenta: accountView,
    sobre: aboutView,
  };
  const page = (views[state.view] || homeView)();
  disposeServiceMaps(content);
  disposeControls(content);
  liberarFotos(content);
  content.innerHTML = page;
  enhanceControls(content);
  cargarFotos(content);
  // El mapa recibe los lugares que coinciden con los filtros activos.
  if (state.view === "servicios")
    mountServicesDirectoryMap(
      content,
      filteredServicePlaces(),
      state.savedPlaceIds,
      state.serviceMapView,
    );
  const publishPhotoInput = content.querySelector(
    'form[data-form="publish-notice"] input[name="fotosArchivos"]',
  );
  if (publishPhotoInput) {
    showSelectedPhotos(publishPhotoInput, state.publishPhotoSelection);
    if (state.publishPhotosUploaded.length > 0) {
      publishPhotoInput.form.dataset.fotosSubidas = JSON.stringify(
        state.publishPhotosUploaded,
      );
    }
  }
}

// Recarga de resultados públicos y privados después de cambios o acciones.
async function reloadPublic() {
  const [pets, places, reports] = await Promise.all([
    api("/mascotas"),
    // Pide a GET /lugares los datos y las coordenadas de los servicios del mapa.
    api("/lugares"),
    api("/reportes"),
  ]);
  state.pets = pets;
  state.lost = pets.filter(
    (pet) => pet.reportePerdida || pet.estado === "perdida",
  );
  state.adoptions = pets.filter(
    (pet) => pet.estado === "en_adopcion" && !pet.reportePerdida,
  );
  state.animalReports = reports.filter((report) => report.tipo !== "perdida");
  state.places = places;
}

async function reloadPrivate() {
  if (!hasToken()) {
    state.user = null;
    state.favorites = readFavorites();
    state.savedPlaceIds = readGuestSavedPlaces();
    state.ownPets = [];
    state.requests = [];
    state.invitations = [];
    state.myReports = [];
    state.reportRequests = [];
    return;
  }
  const [
    profile,
    pets,
    requests,
    invitations,
    myReports,
    reportRequests,
    savedFavorites,
    savedPlaces,
  ] = await Promise.all([
    api("/usuarios/me"),
    api("/mascotas/propias"),
    api("/contacto/solicitudes"),
    api("/mascotas/invitaciones"),
    api("/reportes/mios"),
    api("/contacto/reportes/solicitudes"),
    api("/usuarios/me/favoritos"),
    api("/usuarios/me/lugares-guardados"),
  ]);
  let favoriteIds = savedFavorites.mascotaIds;
  const previousBrowserFavorites = [...readFavorites()];
  if (previousBrowserFavorites.length > 0) {
    const mergedFavorites = [
      ...new Set([...favoriteIds, ...previousBrowserFavorites]),
    ];
    for (let offset = 0; offset < mergedFavorites.length; offset += 250) {
      const imported = await api("/usuarios/me/favoritos", {
        method: "POST",
        body: JSON.stringify({
          mascotaIds: mergedFavorites.slice(offset, offset + 250),
        }),
      });
      favoriteIds = imported.mascotaIds;
    }
  }
  clearGuestFavorites();
  state.favorites = new Set(favoriteIds);
  let savedPlaceIds = savedPlaces.lugarIds.map(String);
  const guestSavedPlaces = [...readGuestSavedPlaces()];
  if (guestSavedPlaces.length > 0) {
    const mergedPlaces = [...new Set([...savedPlaceIds, ...guestSavedPlaces])];
    const importedPlaces = await api("/usuarios/me/lugares-guardados", {
      method: "POST",
      body: JSON.stringify({ lugarIds: mergedPlaces }),
    });
    savedPlaceIds = importedPlaces.lugarIds.map(String);
  }
  clearGuestSavedPlaces();
  state.savedPlaceIds = new Set(savedPlaceIds);
  state.user = profile.usuario;
  state.ownPets = pets;
  state.requests = requests;
  state.invitations = invitations;
  state.myReports = myReports;
  state.reportRequests = reportRequests;
}

async function refreshAll() {
  try {
    await reloadPublic();
    await reloadPrivate();
    render();
    return true;
  } catch (error) {
    if (error.status === 401) {
      clearSession();
      state.user = null;
      state.favorites = readFavorites();
      state.savedPlaceIds = readGuestSavedPlaces();
      limpiarPropiedadServicios();
      state.ownPets = [];
      state.requests = [];
      state.invitations = [];
      state.myReports = [];
      state.reportRequests = [];
      render();
    }
    showNotice(error.message, true);
    return false;
  }
}

// Diálogos de cuenta, edición de mascotas, avisos y servicios.
function authDialog(mode = "login", email = "", message = "") {
  const signup = mode === "signup";
  const continuingContact = state.pendingAction.startsWith("contact|") || state.pendingAction.startsWith("report-contact|");
  const intro = continuingContact
    ? "Inicia sesión para continuar con tu mensaje. Tus datos de contacto no se comparten sin tu autorización."
    : signup
      ? "Con una cuenta puedes cuidar tus perfiles, publicar avisos y compartir responsabilidades."
      : "Ingresa con el correo y la contraseña de tu cuenta de Huellas.";
  openModal(`<div class="modal-inner"><h2>${signup ? "Crea tu cuenta" : "Iniciar sesión"}</h2><p class="modal-intro">${intro}</p>
    ${message ? `<p class="auth-status" role="status">${esc(message)}</p>` : ""}
    <form data-form="${signup ? "signup" : "login"}"><div class="form-grid">
      ${signup ? '<div class="field full"><label for="auth-name">Tu nombre</label><input id="auth-name" name="nombre" required autocomplete="name" placeholder="Nombre y apellido"></div>' : ""}
      <div class="field full"><label for="auth-email">Correo electrónico</label><input id="auth-email" name="email" type="email" value="${esc(email)}" required autocomplete="${signup ? "email" : "username"}" inputmode="email" autocapitalize="none" placeholder="vos@ejemplo.com"></div>
      <div class="field full"><label for="auth-password">Contraseña</label><div class="password-control"><input id="auth-password" name="contrasena" type="password" required minlength="${signup ? 15 : 1}" maxlength="128" autocomplete="${signup ? "new-password" : "current-password"}" placeholder="${signup ? "Al menos 15 caracteres" : "Tu contraseña"}"><button type="button" class="password-toggle" data-action="toggle-password" aria-controls="auth-password" aria-label="Mostrar contraseña">Mostrar</button></div>${signup ? '<span class="help-text">Usa una frase larga y única, de al menos 15 caracteres.</span>' : ""}</div>
      ${signup ? '<div class="field"><label for="auth-country">País (opcional)</label><input id="auth-country" name="pais" autocomplete="country-name" placeholder="Argentina"></div><div class="field"><label for="auth-city">Localidad (opcional)</label><input id="auth-city" name="localidad" autocomplete="address-level2" placeholder="Buenos Aires"></div>' : ""}
    </div>${signup ? "" : '<button type="button" class="auth-link" data-action="forgot-password">¿Olvidaste tu contraseña?</button>'}<p class="modal-error" data-error role="alert" hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">${signup ? "Crear cuenta" : "Ingresar"} ${icon("arrowRight")}</button></div></form>
    <div class="form-switch">${signup ? "¿Ya tienes cuenta?" : "¿Primera vez acá?"} <button type="button" data-action="${signup ? "open-login" : "open-signup"}">${signup ? "Ingresar" : "Crear una cuenta"}</button></div></div>`);
}

function forgotPasswordDialog(email = "") {
  openModal(`<div class="modal-inner"><h2>Recuperar contraseña</h2>
    <p class="modal-intro">Escribe el correo de tu cuenta para recibir un enlace de recuperación.</p>
    <form data-form="forgot-password">
      <div class="field"><label for="recovery-email">Correo electrónico</label><input id="recovery-email" name="email" type="email" value="${esc(email)}" required maxlength="254" autocomplete="email" inputmode="email" autocapitalize="none"></div>
      <p class="modal-error" data-error role="alert" hidden></p>
      <div class="form-footer"><button type="button" class="button button-cream" data-action="back-to-login">Volver</button><button class="button button-primary" type="submit">Enviar enlace</button></div>
    </form></div>`);
}

function petDialog(pet = null) {
  const editing = Boolean(pet);
  const value = (key) => esc(pet?.[key] ?? "");
  const isSelected = (key, option) =>
    (pet?.[key] || "") === option ? "selected" : "";
  const speciesOptions = ["Perro", "Gato", "Ave", "Conejo", "Tortuga", "Otra"];
  if (pet?.especie && !speciesOptions.includes(pet.especie))
    speciesOptions.push(pet.especie);
  const colors = pet?.colores?.join(", ") || pet?.color || "";
  const existingPhotos = Array.isArray(pet?.fotos)
    ? pet.fotos
        .map((foto) => photoUrl({ fotos: [foto] }))
        .filter(Boolean)
    : [];
  const vaccinated = pet?.salud?.vacunado;
  const sterilized = pet?.salud?.esterilizada;
  const additionalData = Boolean(
    pet &&
    (pet.fechaNacimiento ||
      pet.identificacion?.microchip ||
      sterilized !== undefined ||
      pet.salud?.alergias ||
      pet.salud?.medicamentos ||
      pet.salud?.observaciones ||
      pet.senasParticulares ||
      pet.comportamiento?.temperamento ||
      pet.comportamiento?.convivencia),
  );
  openModal(`<div class="modal-inner"><p class="modal-kicker">${editing ? "ACTUALIZAR EL PERFIL" : "UN NUEVO PERFIL"}</p><h2>${editing ? `Editar a ${esc(pet.nombre)}` : "Cuéntanos sobre tu mascota"}</h2><p class="modal-intro">${editing ? "Actualiza los datos del perfil. Para cambiar su situación, usa Gestionar en la ficha." : "Elige la situación actual. Puedes cambiarla después desde Gestionar en la ficha."}</p>
    <form data-form="${editing ? "update-pet" : "create-pet"}" ${editing ? `data-id="${esc(pet.id)}"` : ""}><div class="form-grid">
      <div class="field"><label for="pet-name">Nombre *</label><input id="pet-name" name="nombre" required placeholder="Luna" value="${value("nombre")}"></div>
      <div class="field"><label for="pet-species">Especie *</label><select id="pet-species" name="especie" required><option value="">Elige una</option>${speciesOptions.map((option) => `<option ${isSelected("especie", option)}>${esc(option)}</option>`).join("")}</select></div>
      ${!editing ? `<div class="field full"><label for="pet-status">Situación actual *</label><select id="pet-status" name="estado" required><option value="registrada">Vive en casa</option><option value="en_transito">Está en tránsito (cuidado temporal)</option><option value="en_refugio">Está en un refugio</option><option value="en_adopcion">Busca adopción</option></select><span class="help-text">Tránsito y refugio describen dónde está; adopción significa que buscas una familia.</span></div>` : ""}
      <div class="field"><label for="pet-breed">Raza</label><input id="pet-breed" name="raza" placeholder="Caniche, mestizo…" value="${value("raza")}"></div>
      <div class="field"><label for="pet-age">Edad aproximada (años)</label><input id="pet-age" name="edad" type="number" min="0" step="1" placeholder="3" value="${value("edad")}"></div>
      <div class="field"><label for="pet-sex">Sexo</label><select id="pet-sex" name="sexo"><option value="">Sin especificar</option><option ${isSelected("sexo", "Hembra")}>Hembra</option><option ${isSelected("sexo", "Macho")}>Macho</option></select></div>
      <div class="field"><label for="pet-size">Tamaño</label><select id="pet-size" name="tamano"><option value="">Sin especificar</option><option ${isSelected("tamano", "Pequeño")}>Pequeño</option><option ${isSelected("tamano", "Mediano")}>Mediano</option><option ${isSelected("tamano", "Grande")}>Grande</option></select></div>
      <div class="field"><label for="pet-colors">Colores</label><input id="pet-colors" name="colores" placeholder="blanco, marrón" value="${esc(colors)}"></div>
      <div class="field"><label for="pet-city">Localidad</label><input id="pet-city" name="localidad" placeholder="Buenos Aires" value="${esc(pet?.ubicacion?.localidad || "")}"></div>
      <div class="field"><label for="pet-country">País</label><input id="pet-country" name="pais" placeholder="Argentina" value="${esc(pet?.ubicacion?.pais || "")}"></div>
      <div class="field"><label for="pet-vaccinated">Vacunación</label><select id="pet-vaccinated" name="vacunado"><option value="" ${vaccinated === undefined ? "selected" : ""}>Sin informar</option><option value="true" ${vaccinated === true ? "selected" : ""}>Al día</option><option value="false" ${vaccinated === false ? "selected" : ""}>Pendiente</option></select></div>
      <details class="advanced-search pet-extra-fields" ${additionalData ? "open" : ""}><summary>Más datos del registro${additionalData ? " · ya completados" : ""}</summary><div class="advanced-search-grid">
        <div class="field"><label for="pet-birth">Fecha de nacimiento</label><input id="pet-birth" name="fechaNacimiento" type="date" value="${value("fechaNacimiento")}"></div>
        <div class="field"><label for="pet-microchip">Microchip o identificación</label><input id="pet-microchip" name="microchip" value="${esc(pet?.identificacion?.microchip || "")}" placeholder="Número de identificación"></div>
        <div class="field"><label for="pet-sterilized">Castración / esterilización</label><select id="pet-sterilized" name="esterilizada"><option value="" ${sterilized === undefined ? "selected" : ""}>Sin informar</option><option value="true" ${sterilized === true ? "selected" : ""}>Sí</option><option value="false" ${sterilized === false ? "selected" : ""}>No</option></select></div>
        <div class="field"><label for="pet-allergies">Alergias</label><input id="pet-allergies" name="alergias" value="${esc(pet?.salud?.alergias || "")}" placeholder="Si tiene"></div>
        <div class="field"><label for="pet-medications">Medicación</label><input id="pet-medications" name="medicamentos" value="${esc(pet?.salud?.medicamentos || "")}" placeholder="Si toma alguna"></div>
        <div class="field"><label for="pet-marks">Señas particulares</label><input id="pet-marks" name="senasParticulares" value="${value("senasParticulares")}" placeholder="Manchas, collar, cicatrices"></div>
        <div class="field"><label for="pet-temperament">Temperamento</label><input id="pet-temperament" name="temperamento" value="${esc(pet?.comportamiento?.temperamento || "")}" placeholder="Tranquila, sociable"></div>
        <div class="field"><label for="pet-cohabitation">Convivencia</label><input id="pet-cohabitation" name="convivencia" value="${esc(pet?.comportamiento?.convivencia || "")}" placeholder="Niños, otros animales"></div>
        <div class="field full"><label for="pet-health-notes">Notas de salud</label><textarea id="pet-health-notes" name="observacionesSalud" placeholder="Cuidados o antecedentes que quieras recordar">${esc(pet?.salud?.observaciones || "")}</textarea></div>
      </div></details>
      <div class="field full"><label for="pet-description">Descripción</label><textarea id="pet-description" name="descripcion" placeholder="Cuéntanos algo más sobre tu mascota">${value("descripcion")}</textarea></div>
      <div class="field full pet-photo-field"><label for="pet-photos">Fotos de la mascota (opcional)</label><input id="pet-photos" name="fotosArchivos" type="file" accept="image/jpeg,image/png,image/webp" multiple><span class="help-text">JPG, PNG o WebP · hasta 5 fotos de 5 MB cada una.</span><div class="photo-selection" data-photo-selection hidden></div>${existingPhotos.length ? `<div class="pet-photo-preview" aria-label="Fotos guardadas">${existingPhotos.map((url, index) => `<img data-photo-url="${esc(url)}" alt="Foto ${index + 1} de ${esc(pet.nombre)}" loading="lazy">`).join("")}</div>` : ""}</div>
      <div class="field full"><label class="check-row"><input type="checkbox" name="publicar" ${pet?.publicar ? "checked" : ""}><span>Publicar el perfil para que aparezca en búsquedas. Los datos personales y de contacto siguen privados. Refugio, tránsito y adopción se publican para que la comunidad los encuentre.</span></label></div>
    </div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">${editing ? "Guardar cambios" : "Guardar perfil"} ${icon("arrowRight")}</button></div></form></div>`);
}

function lossDialog(petId = "") {
  openModal(`<div class="modal-inner"><p class="modal-kicker">ACTIVEMOS LA BÚSQUEDA</p><h2>Publicar aviso de pérdida</h2><p class="modal-intro">Publicaremos la zona general. La ubicación exacta no aparece en el perfil público.</p>
    <form data-form="report-loss" data-id="${esc(petId)}"><div class="form-grid">
      ${petId ? "" : `<div class="field full"><label for="lost-pet">Mascota de tu perfil</label><select id="lost-pet" name="mascotaId" required>${state.ownPets.map((pet) => `<option value="${esc(pet.id)}">${esc(pet.nombre)} · ${esc(pet.especie)}</option>`).join("")}</select></div>`}
      <div class="field"><label for="lost-city">Localidad o zona *</label><input id="lost-city" name="localidad" required placeholder="Palermo, Buenos Aires"></div>
      <div class="field"><label for="lost-province">Provincia</label><input id="lost-province" name="provincia" placeholder="Buenos Aires"></div>
      <div class="field"><label for="lost-country">País</label><input id="lost-country" name="pais" placeholder="Argentina"></div>
      <div class="field"><label for="lost-date">¿Cuándo se perdió?</label><input id="lost-date" name="fecha" type="date"></div>
      <div class="field full"><label for="lost-description">¿Qué pasó? ¿Cómo ayudar? *</label><textarea id="lost-description" name="descripcion" required minlength="10" maxlength="1500" placeholder="Última vez que la vieron, señas, recomendaciones…"></textarea><span class="help-text">Incluye al menos 10 caracteres para que la comunidad pueda reconocerla.</span></div>
    </div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">Publicar aviso ${icon("arrowRight")}</button></div></form></div>`);
}

function publicPetDialog(petId) {
  const pet = [
    ...state.pets,
    ...state.ownPets,
    ...state.lost,
    ...state.adoptions,
    ...(state.searchResults || []),
  ].find((item) => item.id === petId);
  if (!pet)
    return showNotice(
      "No pudimos abrir este perfil. Actualiza la búsqueda e inténtalo de nuevo.",
      true,
    );
  state.previousView = state.view;
  state.selectedPetId = petId;
  state.petTab = "informacion";
  state.view = "ficha";
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function petDetailView() {
  const pet = buscarMascotaEnEstado(state.selectedPetId);
  if (!pet)
    return `${sectionHeader("FICHA", "No encontramos esta mascota", "Vuelve a la búsqueda e inténtalo otra vez.", '<button class="button button-cream" data-action="back-from-pet">Volver</button>')}`;
  const isMine = state.ownPets.some((item) => item.id === pet.id);
  const photos = Array.isArray(pet.fotos)
    ? pet.fotos.map((foto) => photoUrl({ fotos: [foto] })).filter(Boolean)
    : [];
  const photoButton = (url, index) => `<button type="button" class="${index === 0 ? "pet-detail-photo" : "pet-detail-thumbnail"}" data-action="enlarge-pet-photo" aria-label="Ampliar foto ${index + 1} de ${esc(pet.nombre)}"><img data-photo-url="${esc(url)}" alt="Foto ${index + 1} de ${esc(pet.nombre)}" loading="lazy"></button>`;
  const coverPhoto = photos[0] ? photoButton(photos[0], 0)
    : `<div class="pet-detail-photo photo-empty">${icon("paw")}<span>Aún no hay fotos</span></div>`;
  const locationText =
    [
      pet.reportePerdida?.localidad,
      pet.reportePerdida?.provincia,
      pet.reportePerdida?.pais,
    ]
      .filter(Boolean)
      .join(", ") ||
    [pet.ubicacion?.localidad, pet.ubicacion?.provincia, pet.ubicacion?.pais]
      .filter(Boolean)
      .join(", ");
  const age = pet.edad == null
    ? ""
    : `${pet.edad} ${Number(pet.edad) === 1 ? "año" : "años"}`;
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(pet.fechaNacimiento)
    ? pet.fechaNacimiento.split("-").reverse().join("/")
    : "";
  const facts = [
    ["Especie", pet.especie],
    ["Raza", pet.raza],
    ["Edad", age],
    ["Nacimiento", birthDate],
    ["Sexo", pet.sexo],
    ["Tamaño", pet.tamano],
    [
      "Colores",
      Array.isArray(pet.colores) ? pet.colores.join(", ") : pet.color,
    ],
    ["Ubicación aproximada", locationText],
    ...(isMine ? [
      ["Temperamento", pet.comportamiento?.temperamento],
      ["Convivencia", pet.comportamiento?.convivencia],
    ] : []),
  ].filter(([, value]) => Boolean(value));
  const infoContent = `<dl class="public-pet-details">${facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>
    ${pet.reportePerdida?.descripcion ? `<section class="public-pet-notes"><h3>Información del aviso</h3><p>${esc(pet.reportePerdida.descripcion)}</p></section>` : ""}
    ${pet.senasParticulares ? `<section class="public-pet-notes"><h3>Señas particulares</h3><p>${esc(pet.senasParticulares)}</p></section>` : ""}
    ${pet.descripcion ? `<section class="public-pet-notes"><h3>Sobre ${esc(pet.nombre)}</h3><p>${esc(pet.descripcion)}</p></section>` : ""}`;
  const healthFacts = [
    [
      "Vacunación",
      pet.salud?.vacunado === true
        ? "Al día"
        : pet.salud?.vacunado === false
          ? "Pendiente"
          : "Sin informar",
    ],
    [
      "Esterilización",
      pet.salud?.esterilizada === true
        ? "Sí"
        : pet.salud?.esterilizada === false
          ? "No"
          : "Sin informar",
    ],
    ...(isMine
      ? [
          ["Microchip", pet.identificacion?.microchip],
          ["Alergias", pet.salud?.alergias],
          ["Medicación", pet.salud?.medicamentos],
          ["Notas de salud", pet.salud?.observaciones],
        ]
      : []),
  ];
  const healthContent = `<dl class="public-pet-details">${healthFacts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value || "Sin informar")}</dd></div>`).join("")}</dl>
    ${!isMine ? '<p class="pet-detail-private-note">La persona responsable decide qué información médica comparte en su perfil público.</p>' : ""}`;
  const contactContent = isMine
    ? `<section class="public-pet-notes"><h3>Compartí el cuidado</h3><p>Invita a una persona de confianza. Solo verá la ficha después de aceptar.</p><button class="button button-primary" data-action="share-pet" data-id="${esc(pet.id)}">Compartir cuidado</button></section>`
    : `<section class="public-pet-notes"><h3>Contacta a quien la cuida</h3><p>El primer mensaje queda dentro de Huellas. Email y teléfono siguen privados hasta que la otra persona lo autorice.</p></section>`;
  const tabs = [
    ["informacion", "Información"],
    ["salud", "Salud"],
    ["contacto", "Contacto"],
  ];
  const tabContent =
    state.petTab === "salud"
      ? healthContent
      : state.petTab === "contacto"
        ? contactContent
        : infoContent;
  return `<section class="pet-detail-page">
    <div class="pet-detail-topbar"><button class="icon-button" data-action="back-from-pet" aria-label="Volver">${icon("arrowRight")}</button><strong>Ficha de mascota</strong><button class="favorite-toggle ${state.favorites.has(pet.id) ? "is-saved" : ""}" data-action="toggle-favorite" data-id="${esc(pet.id)}" aria-label="${state.favorites.has(pet.id) ? "Quitar de guardados" : "Guardar mascota"}" aria-pressed="${state.favorites.has(pet.id)}">${icon("heart")}</button></div>
    <div class="pet-detail-layout">
      <div class="pet-detail-media">${coverPhoto}
        ${photos.length > 1 ? `<div class="pet-detail-gallery" aria-label="Más fotos de ${esc(pet.nombre)}">${photos.slice(1).map((url, index) => photoButton(url, index + 1)).join("")}</div>` : ""}
      </div>
      <div class="pet-detail-heading"><h1>${esc(pet.nombre)}</h1><p>${[pet.especie, pet.raza, age].filter(Boolean).map(esc).join(" · ")}</p><span class="pet-status-label">${esc(statusLabel(pet.reportePerdida ? "perdida" : pet.estado))}</span></div>
      <div class="pet-detail-main">
        <nav class="pet-detail-tabs" aria-label="Ficha de mascota">${tabs.map(([id, label]) => `<button data-action="select-pet-tab" data-state="${id}" class="${state.petTab === id ? "is-active" : ""}" aria-current="${state.petTab === id ? "page" : "false"}">${label}</button>`).join("")}</nav>
        <section class="pet-detail-content">${tabContent}</section>
      </div>
    </div>
    ${!isMine ? `<div class="pet-detail-bottom"><button class="button button-primary" data-action="contact" data-contact-type="${pet.reportePerdida ? "avistamiento" : pet.estado === "en_adopcion" ? "adopcion" : "consulta"}" data-id="${esc(pet.id)}">${pet.reportePerdida ? "Informar avistamiento" : pet.estado === "en_adopcion" ? "Solicitar adopción" : "Enviar consulta"}</button></div>` : ""}
  </section>`;
}

function publishView() {
  const draft = state.publishDraft || {};
  const independentReport = ["encontrada", "en_peligro"].includes(
    state.publishType,
  );
  const allowedPets = state.ownPets.filter((pet) => {
    if (pet.reportePerdida) return false;
    if (state.publishType === "perdida" && pet.estado === "adoptada")
      return false;
    return true;
  });
  const blockedPetHelp = state.ownPets.some((pet) =>
    pet.reportePerdida ||
    (state.publishType === "perdida" && pet.estado === "adoptada"),
  )
    ? state.publishType === "perdida"
      ? "Las mascotas con un aviso abierto o marcadas como adoptadas no se pueden seleccionar. Cambia una adoptada a mascota de casa desde Gestionar primero."
      : "Las mascotas con un aviso de pérdida abierto no se pueden seleccionar hasta cerrar ese caso."
    : "";
  const requestedPetId = draft.mascotaId || allowedPets[0]?.id || "__new__";
  const selectedPetId = allowedPets.some((pet) => pet.id === requestedPetId)
    ? requestedPetId
    : "__new__";
  const isNew = selectedPetId === "__new__";
  const selectedPet = allowedPets.find((pet) => pet.id === selectedPetId);
  const existingPhoto = photoUrl(selectedPet || {});
  const types = [
    ["perdida", "Perdida"],
    ["en_adopcion", "En adopción"],
    ["encontrada", "Encontrada"],
    ["en_peligro", "En peligro"],
  ];
  const heading =
    state.publishType === "perdida"
      ? "Publicar aviso de pérdida"
      : state.publishType === "en_adopcion"
        ? "Ofrecer una mascota en adopción"
        : state.publishType === "en_peligro"
          ? "Avisar que un animal está en peligro"
          : "Avisar que encontraste un animal";
  const intro = independentReport
    ? "No hace falta tener un perfil previo. Describe la situación y una zona general para que la comunidad pueda ayudar."
    : state.publishType === "perdida"
      ? "Elige una mascota de tu perfil o regístrala ahora. La ubicación exacta no se mostrará públicamente."
      : "Elige una mascota de tu perfil o regístrala ahora. El perfil aparecerá en la sección de adopción.";
  const publishButton = {
    perdida: "Publicar aviso de pérdida",
    en_adopcion: "Publicar en adopción",
    encontrada: "Publicar aviso de encontrada",
    en_peligro: "Publicar aviso de riesgo",
  }[state.publishType];
  return `<section class="publish-page">
    <div class="publish-heading"><div><h1>${heading}</h1><p>${intro}</p></div><button class="button button-cream publish-back" data-action="back-from-publish">Volver</button></div>
    <form class="publish-form" data-form="publish-notice" data-created-pet-id="${esc(draft.createdPetId || "")}">
      <nav class="publish-tabs" aria-label="Tipo de aviso">${types.map(([value, label]) => `<button type="button" data-action="select-publish-type" data-state="${value}" class="${state.publishType === value ? "is-active" : ""}" aria-pressed="${state.publishType === value}">${label}</button>`).join("")}</nav>
      ${independentReport ? `<div class="publish-fields report-publish-fields" data-report-only>
        <div class="field"><label for="publish-species">Especie *</label><select id="publish-species" name="especie" required><option value="">Elige una</option>${["Perro", "Gato", "Ave", "Conejo", "Tortuga", "Otra"].map((species) => `<option ${draft.especie === species ? "selected" : ""}>${species}</option>`).join("")}</select></div>
        <div class="field"><label for="publish-city">Localidad o zona *</label><input id="publish-city" name="localidad" required maxlength="120" value="${esc(draft.localidad || "")}" placeholder="Barrio o ciudad"></div>
        <div class="field"><label for="publish-province">Provincia</label><input id="publish-province" name="provincia" maxlength="120" value="${esc(draft.provincia || "")}" placeholder="Provincia"></div>
        <div class="field"><label for="publish-country">País</label><input id="publish-country" name="pais" maxlength="120" value="${esc(draft.pais || "")}" placeholder="País"></div>
        <div class="field full"><label for="publish-reference">Punto de referencia</label><input id="publish-reference" name="referenciaUbicacion" maxlength="240" value="${esc(draft.referenciaUbicacion || "")}" placeholder="Cerca de una plaza, una esquina…"><span class="help-text">No pongas una dirección privada. Usa un lugar público cercano.</span></div>
        <div class="field"><label for="publish-date">¿Cuándo lo viste?</label><input id="publish-date" name="fechaHecho" type="date" value="${esc(draft.fechaHecho || "")}"></div>
        <div class="field full"><label for="publish-description">¿Qué sucede y cómo pueden ayudar? *</label><textarea id="publish-description" name="descripcion" required minlength="10" maxlength="1500" placeholder="Describe su aspecto, comportamiento y qué ayuda necesita">${esc(draft.descripcion || "")}</textarea><span class="help-text">Mínimo 10 caracteres. No publiques información personal.</span></div>
      </div>` : `<div class="publish-form-layout">
          <div class="publish-photo-slot">
            ${existingPhoto ? `<img data-photo-url="${esc(existingPhoto)}" alt="Foto de ${esc(selectedPet.nombre)}" loading="lazy">` : `<div class="photo-slot-mark">${icon("plus")}</div>`}
            <label for="publish-photos">Agregar fotos de la mascota</label>
            <input id="publish-photos" name="fotosArchivos" type="file" accept="image/jpeg,image/png,image/webp" multiple>
            <span>Opcional · JPG, PNG o WebP · hasta 5 fotos de 5 MB cada una.</span>
            <div class="photo-selection" data-photo-selection hidden></div>
          </div>
        <div class="publish-fields">
          <div class="field full"><label for="publish-pet">Mascota</label><select id="publish-pet" name="mascotaId">${allowedPets.map((pet) => `<option value="${esc(pet.id)}" ${selectedPetId === pet.id ? "selected" : ""}>${esc(pet.nombre)} · ${esc(pet.especie)}</option>`).join("")}<option value="__new__" ${isNew ? "selected" : ""}>Registrar una mascota nueva</option></select>${blockedPetHelp ? `<span class="help-text">${blockedPetHelp}</span>` : ""}</div>
          <div class="publish-new-pet-fields" data-new-pet-fields ${isNew ? "" : "hidden"}>
            <div class="field"><label for="publish-name">Nombre</label><input id="publish-name" name="nombre" value="${esc(draft.nombre || "")}" placeholder="Si no tiene, puedes dejarlo vacío"></div>
            <div class="field"><label for="publish-species">Especie *</label><select id="publish-species" name="especie" ${isNew ? "required" : ""}><option value="">Elige una</option>${["Perro", "Gato", "Ave", "Conejo", "Tortuga", "Otra"].map((species) => `<option ${draft.especie === species ? "selected" : ""}>${species}</option>`).join("")}</select></div>
            <div class="field"><label for="publish-breed">Raza</label><input id="publish-breed" name="raza" value="${esc(draft.raza || "")}" placeholder="Opcional"></div>
            <div class="field"><label for="publish-age">Edad aproximada</label><input id="publish-age" name="edad" type="number" min="0" step="1" value="${esc(draft.edad || "")}" placeholder="Años"></div>
          </div>
          <div class="field"><label for="publish-city">${state.publishType === "perdida" ? "¿Dónde se perdió? *" : "Localidad"}</label><input id="publish-city" name="localidad" required maxlength="120" value="${esc(draft.localidad || "")}" placeholder="Barrio o ciudad"></div>
          <div class="field"><label for="publish-province">Provincia</label><input id="publish-province" name="provincia" maxlength="120" value="${esc(draft.provincia || "")}" placeholder="Provincia"></div>
          <div class="field"><label for="publish-country">País</label><input id="publish-country" name="pais" maxlength="120" value="${esc(draft.pais || "")}" placeholder="País"></div>
          ${state.publishType === "perdida" ? `<div class="field"><label for="publish-date">Fecha en que se perdió</label><input id="publish-date" name="fecha" type="date" value="${esc(draft.fecha || "")}"></div>` : ""}
          <div class="field full"><label for="publish-description">${state.publishType === "perdida" ? "Descripción y señas particulares *" : "Descripción para la familia que la adopte *"}</label><textarea id="publish-description" name="descripcion" required minlength="10" maxlength="1500" placeholder="${state.publishType === "perdida" ? "Color, collar, última vez que la vieron y cómo ayudar" : "Carácter, cuidados y hogar que necesita"}">${esc(draft.descripcion || "")}</textarea></div>
        </div>
      </div>`}
      <p class="modal-error publish-error" data-error hidden></p>
      <div class="publish-submit-row"><button class="button button-primary" type="submit">${publishButton}</button></div>
    </form>
  </section>`;
}

function contactDialog(petId, contactType = "consulta") {
  const pet =
    state.pets.find((item) => item.id === petId) ||
    state.lost.find((item) => item.id === petId) ||
    state.adoptions.find((item) => item.id === petId);
  if (!state.user) {
    state.pendingAction = `contact|${contactType}|${petId}`;
    return authDialog("login");
  }
  const title =
    contactType === "adopcion"
      ? `Solicitar la adopción de ${pet?.nombre || "esta mascota"}`
      : contactType === "avistamiento"
        ? `Informar un avistamiento de ${pet?.nombre || "esta mascota"}`
        : `Escríbele a ${pet?.responsable?.nombre || "la persona responsable"}`;
  const helpText =
    contactType === "adopcion"
      ? "Cuéntale por qué te interesa adoptarla y qué hogar puedes ofrecerle."
      : contactType === "avistamiento"
        ? "Describe dónde y cuándo la viste. No compartas una dirección privada."
        : "Tu primer mensaje llega dentro de Huellas. Email y teléfono no se comparten sin permiso.";
  openModal(`<div class="modal-inner"><p class="modal-kicker">MENSAJE PRIVADO</p><h2>${esc(title)}</h2><p class="modal-intro">${esc(helpText)}</p>
    <form data-form="contact" data-id="${esc(petId)}" data-contact-type="${contactType}"><div class="field"><label for="contact-message">Tu mensaje</label><textarea id="contact-message" name="mensaje" required minlength="10" maxlength="1000" placeholder="Escribe aquí tu mensaje…"></textarea><span class="help-text">Entre 10 y 1000 caracteres.</span></div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">Enviar ${contactType === "adopcion" ? "solicitud" : contactType === "avistamiento" ? "avistamiento" : "mensaje"} ${icon("arrowRight")}</button></div></form></div>`);
}

function reportContactDialog(reportId) {
  const report = [...state.animalReports, ...state.myReports].find(
    (item) => String(item.id) === String(reportId),
  );
  if (!state.user) {
    state.pendingAction = `report-contact|${reportId}`;
    return authDialog("login");
  }
  if (!report) return showNotice("No encontré ese aviso. Actualiza la página e inténtalo otra vez.", true);
  const title = report.tipo === "en_peligro" ? "Ofrecer ayuda para un animal en peligro" : "Ofrecer ayuda para un animal encontrado";
  openModal(`<div class="modal-inner"><p class="modal-kicker">AYUDA A LA COMUNIDAD</p><h2>${title}</h2><p class="modal-intro">El mensaje llegará a quien publicó el aviso. Su email y teléfono seguirán privados hasta que autorice compartirlos.</p><form data-form="report-contact" data-id="${esc(report.id)}"><div class="field"><label for="report-contact-message">¿Cómo puedes ayudar? *</label><textarea id="report-contact-message" name="mensaje" required minlength="10" maxlength="1000" placeholder="Cuéntale qué ayuda puedes ofrecer…"></textarea><span class="help-text">Entre 10 y 1000 caracteres.</span></div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">Enviar oferta de ayuda ${icon("arrowRight")}</button></div></form></div>`);
}

function serviceDialog(place = null) {
  const editing = Boolean(place);
  const location = place?.ubicacion || {};
  const categories = [
    ["veterinaria", "Veterinaria"],
    ["guardia", "Guardia"],
    ["tienda", "Tienda / pet shop"],
    ["peluqueria", "Peluquería"],
    ["refugio", "Refugio"],
    ["guarderia", "Guardería"],
    ["escuela", "Escuela / adiestramiento"],
    ["perrera", "Perrera"],
    ["parque", "Parque / plaza"],
    ["pet_friendly", "Lugar pet friendly"],
    ["otro", "Otro"],
  ];
  const value = (field) => esc(place?.[field] || "");
  openModal(`<div class="modal-inner"><p class="modal-kicker">UN PUNTO QUE PUEDE AYUDAR</p><h2>${editing ? "Editar servicio" : "Agregar servicio al mapa"}</h2><p class="modal-intro">${editing ? "Actualiza la información pública de este lugar." : "Los nuevos aportes se muestran como comunitarios hasta que puedan verificarse."}</p>
    <form data-form="${editing ? "update-service" : "create-service"}" ${editing ? `data-id="${esc(place.id)}"` : ""}><div class="form-grid">
      <div class="field full"><label for="place-name">Nombre del lugar *</label><input id="place-name" name="nombre" required value="${value("nombre")}" placeholder="Veterinaria del Parque"></div>
      <div class="field"><label for="place-category">Tipo *</label><select id="place-category" name="categoria">${categories.map(([category, label]) => `<option value="${category}" ${place?.categoria === category ? "selected" : ""}>${label}</option>`).join("")}</select></div>
      <div class="field"><label for="place-phone">Teléfono público</label><input id="place-phone" name="telefono" type="tel" value="${value("telefono")}" placeholder="Solo del negocio"></div>
      <div class="field full"><label for="place-description">Descripción</label><textarea id="place-description" name="descripcion" rows="2">${value("descripcion")}</textarea></div>
      <div class="field full"><label for="place-address">Dirección</label><input id="place-address" name="direccion" value="${value("direccion")}" placeholder="Calle y número"></div>
      <div class="field"><label for="place-city">Localidad *</label><input id="place-city" name="localidad" required value="${value("localidad")}" placeholder="Buenos Aires"></div>
      <div class="field"><label for="place-province">Provincia</label><input id="place-province" name="provincia" value="${value("provincia")}"></div>
      <div class="field"><label for="place-country">País *</label><input id="place-country" name="pais" required value="${value("pais")}" placeholder="Argentina"></div>
      <div class="field"><label for="place-email">Email público</label><input id="place-email" name="email" type="email" value="${value("email")}"></div>
      <div class="field full place-location-picker">
        <div class="place-picker-heading"><div><strong>Ubicación en el mapa *</strong><span>Busca la calle y el número, o toca el mapa para colocar el pin.</span></div><button class="button button-cream button-small" type="button" data-place-locate>Ubicar dirección</button></div>
        <p class="services-map-feedback" data-service-map-feedback aria-live="polite">${editing ? "Ubicación guardada. Toca o arrastra el pin para ajustarla." : "Completa la dirección y el mapa te ayuda a encontrar el lugar."}</p>
        <div id="place-location-map" class="place-picker-map" role="application" aria-label="Elige la ubicación del servicio en el mapa"></div>
        <details class="place-picker-coordinates">
          <summary>Pegar coordenadas</summary>
          <div class="field">
            <label for="place-coordinates">Latitud, longitud</label>
            <div class="place-coordinate-entry"><input id="place-coordinates" type="text" autocomplete="off" placeholder="-34.60, -58.38" data-place-coordinates><button type="button" class="button button-cream button-small" data-place-use-coordinates>Usar coordenadas</button></div>
          </div>
        </details>
        <input type="hidden" name="latitud" value="${esc(location.latitud ?? "")}">
        <input type="hidden" name="longitud" value="${esc(location.longitud ?? "")}">
      </div>
      <div class="field full"><label class="check-row"><input type="checkbox" name="guardia" ${place?.guardia ? "checked" : ""}><span>Este lugar tiene servicio de guardia</span></label></div>
    </div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">${editing ? "Guardar cambios" : "Agregar punto"} ${icon("arrowRight")}</button></div></form></div>`);
  mountServiceLocationPicker(modalContent);
}

// Abre la ficha comunitaria con calificaciones y opiniones del servicio.
async function serviceReviewsDialog(placeId) {
  const id = String(placeId);
  const place = state.places.find((item) => String(item.id) === id);
  if (!place) {
    showNotice("No encontré ese servicio en la lista actual.", true);
    return;
  }
  const categoryNames = {
    veterinaria: "Veterinaria",
    guardia: "Guardia",
    tienda: "Tienda / pet shop",
    peluqueria: "Peluquería",
    refugio: "Refugio",
    guarderia: "Guardería",
    escuela: "Escuela / adiestramiento",
    perrera: "Perrera",
    parque: "Parque / plaza",
    pet_friendly: "Lugar pet friendly",
    otro: "Otro",
  };
  const reviewDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ""
      : new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(date);
  };

  openModal(`<div class="modal-inner service-reviews-dialog"><p class="modal-kicker">EXPERIENCIAS DE LA COMUNIDAD</p><h2>${esc(place.nombre)}</h2><p class="modal-intro">${esc(categoryNames[place.categoria] || "Servicio")} · ${esc([place.localidad, place.provincia, place.pais].filter(Boolean).join(", "))}</p><p class="service-reviews-loading" aria-live="polite">Cargando reseñas…</p></div>`);
  try {
    const result = await api(`/lugares/${encodeURIComponent(id)}/resenas`);
    const ownReview = result.miResena;
    const reviews = result.resenas
      .map((review) => `<article class="service-review"><div class="service-review-heading"><strong>${esc(review.autor)}</strong><span class="service-review-stars" aria-label="${esc(review.puntuacion)} de 5 estrellas">${"★".repeat(review.puntuacion)}${"☆".repeat(5 - review.puntuacion)}</span></div><time datetime="${esc(review.creadoEn)}">${esc(reviewDate(review.creadoEn))}</time>${review.comentario ? `<p>${esc(review.comentario)}</p>` : "<p class=\"service-review-empty-comment\">Solo dejó su puntuación.</p>"}</article>`)
      .join("");
    const formMarkup = state.user
      ? `<section class="service-review-form-section"><h3>${ownReview ? "Editar tu reseña" : "¿Cómo fue tu experiencia?"}</h3><p>Comparte qué servicio recibiste para ayudar a otras personas a decidir.</p><form data-form="${ownReview ? "update-service-review" : "create-service-review"}" data-id="${esc(id)}" ${ownReview ? `data-review-id="${esc(ownReview.id)}"` : ""}><div class="form-grid"><div class="field full"><label for="service-review-rating">Tu calificación</label><select id="service-review-rating" name="puntuacion" required><option value="" disabled ${ownReview ? "" : "selected"}>Elige de 1 a 5 estrellas</option>${[5, 4, 3, 2, 1].map((rating) => `<option value="${rating}" ${ownReview?.puntuacion === rating ? "selected" : ""}>${"★".repeat(rating)}${"☆".repeat(5 - rating)} · ${rating} ${rating === 1 ? "estrella" : "estrellas"}</option>`).join("")}</select></div><div class="field full"><label for="service-review-comment">Tu experiencia (opcional)</label><textarea id="service-review-comment" name="comentario" rows="3" maxlength="1200" placeholder="Cuéntanos cómo te atendieron, qué servicio recibiste o qué conviene saber…">${esc(ownReview?.comentario || "")}</textarea><span class="help-text">Máximo 1200 caracteres. Evita incluir datos personales.</span></div></div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cerrar</button><button class="button button-primary" type="submit">${ownReview ? "Guardar cambios" : "Publicar reseña"} ${icon("arrowRight")}</button></div></form></section>`
      : `<section class="service-review-login"><p>Inicia sesión para contar tu experiencia con este lugar.</p><button class="button button-primary" type="button" data-action="open-login">Ingresar y opinar</button></section>`;
    openModal(`<div class="modal-inner service-reviews-dialog"><p class="modal-kicker">EXPERIENCIAS DE LA COMUNIDAD</p><h2>${esc(place.nombre)}</h2><p class="modal-intro">${esc(categoryNames[place.categoria] || "Servicio")} · ${esc([place.localidad, place.provincia, place.pais].filter(Boolean).join(", "))}</p><div class="service-reviews-summary"><strong>${result.cantidad ? esc(result.promedio) : "—"}</strong><span class="service-review-stars" aria-label="${result.cantidad ? `${esc(result.promedio)} de 5 estrellas` : "Aún sin calificaciones"}">${result.cantidad ? `${"★".repeat(Math.round(result.promedio))}${"☆".repeat(5 - Math.round(result.promedio))}` : "☆☆☆☆☆"}</span><span>${result.cantidad} ${result.cantidad === 1 ? "reseña" : "reseñas"}</span></div><div class="service-reviews-list">${reviews || `<p class="service-reviews-empty">Todavía no hay reseñas. Puedes ser la primera persona en compartir su experiencia.</p>`}</div>${formMarkup}</div>`);
  } catch (error) {
    openModal(`<div class="modal-inner service-reviews-dialog"><p class="modal-kicker">EXPERIENCIAS DE LA COMUNIDAD</p><h2>${esc(place.nombre)}</h2><p class="modal-intro">No se pudieron cargar las reseñas: ${esc(error.message)}</p><div class="form-footer"><button type="button" class="button button-primary" data-action="close-modal">Cerrar</button></div></div>`);
  }
}

function shareDialog(petId) {
  const pet = state.ownPets.find((item) => item.id === petId);
  openModal(`<div class="modal-inner"><p class="modal-kicker">CUIDAR EN EQUIPO</p><h2>Compartir el perfil de ${esc(pet?.nombre || "tu mascota")}</h2><p class="modal-intro">La otra persona recibirá una invitación y deberá aceptarla antes de ver o editar el perfil.</p>
    <form data-form="invite" data-id="${esc(petId)}"><div class="form-grid"><div class="field full"><label for="invite-email">Email de una cuenta Huellas</label><input id="invite-email" type="email" name="email" required placeholder="cuidador@ejemplo.com"></div><div class="field full"><label for="invite-role">Rol</label><select id="invite-role" name="rol"><option value="cuidador">Cuidador/a</option><option value="transito">Familia de tránsito</option><option value="refugio">Refugio</option></select></div></div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">Enviar invitación ${icon("arrowRight")}</button></div></form></div>`);
}

function editProfileDialog() {
  openModal(`<div class="modal-inner"><p class="modal-kicker">TU PERFIL PRIVADO</p><h2>Editar mis datos</h2><p class="modal-intro">Estos datos no aparecen en los perfiles públicos.</p>
    <form data-form="edit-profile"><div class="form-grid"><div class="field full"><label>Nombre</label><input name="nombre" required value="${esc(state.user.nombre)}"></div><div class="field full"><label>Teléfono</label><input name="telefono" type="tel" value="${esc(state.user.telefono || "")}"></div><div class="field"><label>País</label><input name="pais" value="${esc(state.user.pais || "")}"></div><div class="field"><label>Localidad</label><input name="localidad" value="${esc(state.user.localidad || "")}"></div><div class="field full"><label>Nombre para mostrar en búsquedas (opcional)</label><input name="nombrePublico" value="${esc(state.user.nombrePublico || "")}"></div><div class="field full"><label class="check-row"><input type="checkbox" name="mostrarNombrePublico" ${state.user.mostrarNombrePublico ? "checked" : ""}><span>Permitir que este nombre aparezca junto a perfiles públicos.</span></label></div></div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">Guardar cambios</button></div></form></div>`);
}

// Solicita la contraseña actual antes de guardar una nueva credencial.
function changePasswordDialog() {
  openModal(`<div class="modal-inner"><p class="modal-kicker">SEGURIDAD DE LA CUENTA</p><h2>Cambiar contraseña</h2><p class="modal-intro">Usa al menos 15 caracteres. Al guardarla, las demás sesiones se cerrarán.</p>
    <form data-form="change-password"><div class="form-grid">
      <div class="field full"><label for="current-password">Contraseña actual</label><input id="current-password" name="contrasenaActual" type="password" autocomplete="current-password" required maxlength="128"></div>
      <div class="field full"><label for="new-password">Nueva contraseña</label><input id="new-password" name="nuevaContrasena" type="password" autocomplete="new-password" required minlength="15" maxlength="128"></div>
      <div class="field full"><label for="confirm-password">Repetir nueva contraseña</label><input id="confirm-password" name="confirmacion" type="password" autocomplete="new-password" required minlength="15" maxlength="128"></div>
    </div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-primary" type="submit">Actualizar contraseña</button></div></form></div>`);
}

// Confirma la baja con contraseña y una frase escrita por la persona titular.
function deleteAccountDialog() {
  openModal(`<div class="modal-inner"><p class="modal-kicker">ACCIÓN PERMANENTE</p><h2>Eliminar mi cuenta</h2><p class="modal-intro">Tus datos de cuenta y solicitudes se eliminarán. Las mascotas compartidas pasarán a otro responsable activo; si alguna no tiene otro responsable, también se eliminará su perfil y sus avisos. Los servicios comunitarios que agregaste seguirán en el mapa, desvinculados de tu cuenta.</p>
    <form data-form="delete-account"><div class="form-grid">
      <div class="field full"><label for="delete-password">Confirma tu contraseña</label><input id="delete-password" name="contrasena" type="password" autocomplete="current-password" required maxlength="128"></div>
      <div class="field full"><label for="delete-confirmation">Escribe ELIMINAR para confirmar</label><input id="delete-confirmation" name="confirmacion" required autocomplete="off"></div>
    </div><p class="modal-error" data-error hidden></p><div class="form-footer"><button type="button" class="button button-cream" data-action="close-modal">Cancelar</button><button class="button button-danger-soft button-delete" type="submit">Eliminar cuenta</button></div></form></div>`);
}

function modalError(form, message) {
  const target = form.querySelector("[data-error]");
  if (!target) return;
  target.textContent = message;
  target.hidden = false;
}

function formJson(form) {
  return Object.fromEntries(new FormData(form).entries());
}

/** Valida formato, tamaño y cantidad antes de iniciar una carga de fotos. */
function validarCargaFotos(form, mascotaId = null) {
  const input = form.querySelector('input[name="fotosArchivos"]');
  const archivos = selectedPhotos(input).map(entry => entry.file);

  if (archivos.length > MAX_PHOTOS)
    throw new Error(`Puedes seleccionar hasta ${MAX_PHOTOS} fotos por vez.`);
  for (const archivo of archivos) {
    if (!PHOTO_TYPES.has(archivo.type))
      throw new Error("Las fotos deben estar en formato JPG, PNG o WebP.");
    if (archivo.size > MAX_PHOTO_BYTES)
      throw new Error("Cada foto debe pesar 5 MB o menos.");
  }

  let subidas = [];
  try {
    subidas = JSON.parse(form.dataset.fotosSubidas || "[]");
  } catch {
    subidas = [];
  }
  const subidasSet = new Set(Array.isArray(subidas) ? subidas : []);
  const pendientes = mascotaId
    ? archivos.filter(
        (archivo) => !subidasSet.has(claveArchivoFoto(mascotaId, archivo)),
      )
    : archivos;
  if (mascotaId) {
    const mascota = buscarMascotaEnEstado(mascotaId);
    const fotosExistentes = Array.isArray(mascota?.fotos)
      ? mascota.fotos.length
      : 0;
    if (fotosExistentes + pendientes.length > MAX_PHOTOS) {
      throw new Error(
        `Esta mascota ya tiene ${fotosExistentes} fotos. El máximo es ${MAX_PHOTOS}.`,
      );
    }
  }

  return { input, pendientes, subidasSet };
}

/** Devuelve una firma local para no repetir una carga que quedó a medias. */
function claveArchivoFoto(mascotaId, archivo) {
  return `${mascotaId}:${archivo.name}:${archivo.size}:${archivo.lastModified}:${archivo.type}`;
}

function mascotasCargadas() {
  return [
    ...state.ownPets,
    ...state.pets,
    ...state.lost,
    ...state.adoptions,
    ...(state.searchResults || []),
    ...(state.routePet ? [state.routePet] : []),
  ];
}

/** Busca un perfil en las listas ya cargadas en la interfaz. */
function buscarMascotaEnEstado(mascotaId) {
  return mascotasCargadas().find((mascota) => mascota.id === mascotaId);
}

/** Actualiza en memoria las fotos nuevas devueltas por el backend. */
function actualizarFotosEnEstado(mascotaId, fotos) {
  for (const mascota of mascotasCargadas()) {
    if (mascota.id === mascotaId) mascota.fotos = fotos;
  }
}

/** Envía cada archivo al endpoint protegido de fotos de la mascota. */
async function subirFotosMascota(mascotaId, form) {
  const { input, pendientes, subidasSet } = validarCargaFotos(form, mascotaId);
  if (pendientes.length === 0) return;

  for (const archivo of pendientes) {
    const respuesta = await api(
      `/mascotas/${encodeURIComponent(mascotaId)}/fotos`,
      {
        method: "POST",
        headers: { "Content-Type": archivo.type },
        body: archivo,
      },
    );
    subidasSet.add(claveArchivoFoto(mascotaId, archivo));
    form.dataset.fotosSubidas = JSON.stringify([...subidasSet]);
    const pendientesEnFormulario = selectedPhotos(input).filter(entry => entry.file !== archivo);
    if (input.isConnected) showSelectedPhotos(input, pendientesEnFormulario);
    if (input.isConnected && form.dataset.form === "publish-notice") {
      state.publishPhotoSelection = pendientesEnFormulario;
      state.publishPhotosUploaded = [...subidasSet];
    }
    actualizarFotosEnEstado(mascotaId, respuesta.fotos);
  }

  if (input) input.value = "";
  delete form.dataset.fotosSubidas;
  if (form.dataset.form === "publish-notice") {
    state.publishPhotoSelection = [];
    state.publishPhotosUploaded = [];
  }
}

// Convierte los formularios en solicitudes de API y comunica el resultado.
async function handleSubmit(form) {
  const type = form.dataset.form;
  const submitButton = form.querySelector('button[type="submit"]');
  const photoInput = form.elements.fotosArchivos;
  if (submitButton) submitButton.disabled = true;
  if (photoInput) photoInput.disabled = true;
  try {
    if (type === "login" || type === "signup") {
      const pendingAction = state.pendingAction;
      const body = formJson(form);
      const result = await api(
        type === "signup" ? "/usuarios" : "/usuarios/login",
        { method: "POST", body: JSON.stringify(body) },
      );
      saveSession(result);
      state.user = result.usuario;
      if (pendingAction === "publish") {
        state.pendingAction = "";
        state.previousView = "inicio";
        state.publishDraft = {};
        state.view = "publicar";
      }
      closeModal();
      render();
      if (await refreshAll()) {
        showNotice(
          type === "signup"
            ? "¡Tu cuenta está lista! Ahora puedes registrar mascotas."
            : "Sesión iniciada. ¡Qué bueno tenerte de vuelta!",
        );
      }
      if (!state.user) return;
      if (pendingAction.startsWith("contact|")) {
        const [, contactType, petId] = pendingAction.split("|");
        contactDialog(petId, contactType);
      } else if (pendingAction.startsWith("report-contact|")) {
        reportContactDialog(pendingAction.split("|")[1]);
      }
      return;
    }
    if (type === "forgot-password") {
      const { email } = formJson(form);
      const { mensaje } = await api("/usuarios/recuperar-contrasena", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      if (form.isConnected) authDialog("login", email, mensaje);
      return;
    }
    if (type === "publish-notice") {
      const body = formJson(form);
      delete body.fotosArchivos;
      const publishType = state.publishType;
      if (["encontrada", "en_peligro"].includes(publishType)) {
        const report = {
          tipo: publishType,
          especie: body.especie,
          descripcion: body.descripcion,
          localidad: body.localidad,
          provincia: body.provincia || "",
          pais: body.pais || "",
          referenciaUbicacion: body.referenciaUbicacion || "",
        };
        if (body.fechaHecho) {
          report.fechaHecho = new Date(
            `${body.fechaHecho}T12:00:00`,
          ).toISOString();
        }
        await api("/reportes", {
          method: "POST",
          body: JSON.stringify(report),
        });
        if (!(await refreshAll())) return;
        state.view = "perdidas";
        state.publishDraft = {};
        state.publishPhotoSelection = [];
        state.publishPhotosUploaded = [];
        render();
        showNotice(
          publishType === "en_peligro"
            ? "El aviso de animal en peligro ya está publicado."
            : "El aviso de animal encontrado ya está publicado.",
        );
        return;
      }
      let id =
        body.mascotaId === "__new__"
          ? form.dataset.createdPetId
          : body.mascotaId;
      validarCargaFotos(form, id || null);
      let createdProfile = false;
      if (!id || id === "__new__") {
        const profile = {
          nombre: body.nombre?.trim() || "Sin nombre",
          especie: body.especie,
          publicar: true,
          estado: publishType === "en_adopcion" ? "en_adopcion" : "registrada",
          ubicacion: { localidad: body.localidad || "", pais: body.pais || "" },
        };
        if (body.provincia?.trim()) profile.ubicacion.provincia = body.provincia.trim();
        if (body.raza?.trim()) profile.raza = body.raza.trim();
        if (body.edad !== "") profile.edad = Number(body.edad);
        const created = await api("/mascotas", {
          method: "POST",
          body: JSON.stringify(profile),
        });
        id = created.id;
        createdProfile = true;
        state.ownPets.unshift(created);
        form.dataset.createdPetId = id;
        state.publishDraft = { ...body, mascotaId: id, createdPetId: id };
      }
      await subirFotosMascota(id, form);
      if (publishType === "perdida") {
        const report = {
          localidad: body.localidad,
          provincia: body.provincia || "",
          pais: body.pais,
          descripcion: body.descripcion,
        };
        if (body.fecha)
          report.fecha = new Date(`${body.fecha}T12:00:00`).toISOString();
        await api(`/mascotas/${encodeURIComponent(id)}/reportes/perdida`, {
          method: "POST",
          body: JSON.stringify(report),
        });
      } else if (!createdProfile) {
        await api(`/mascotas/${encodeURIComponent(id)}/estado`, {
          method: "PATCH",
          body: JSON.stringify({ estado: "en_adopcion" }),
        });
      }
      if (!(await refreshAll())) return;
      state.view = publishType === "perdida" ? "perdidas" : "adopcion";
      state.publishDraft = {};
      state.publishPhotoSelection = [];
      state.publishPhotosUploaded = [];
      render();
      showNotice(
        publishType === "perdida"
          ? "El aviso de pérdida ya está publicado."
          : "El perfil ya aparece en adopción.",
      );
      return;
    }
    // Prepara los datos del formulario para guardarlos como JSON.
    if (type === "create-pet" || type === "update-pet") {
      validarCargaFotos(
        form,
        type === "update-pet" ? form.dataset.id : null,
      );
      const body = formJson(form);
      const existingPet =
        type === "update-pet"
          ? state.ownPets.find((pet) => pet.id === form.dataset.id)
          : null;
      const savedHealth = { ...(existingPet?.salud || {}) };
      for (const [field, formField] of [
        ["vacunado", "vacunado"],
        ["esterilizada", "esterilizada"],
      ]) {
        if (body[formField] === "") delete savedHealth[field];
        else savedHealth[field] = body[formField] === "true";
      }
      for (const [field, formField] of [
        ["alergias", "alergias"],
        ["medicamentos", "medicamentos"],
        ["observaciones", "observacionesSalud"],
      ]) {
        if (body[formField]?.trim())
          savedHealth[field] = body[formField].trim();
        else delete savedHealth[field];
      }
      const identificacion = { ...(existingPet?.identificacion || {}) };
      if (body.microchip?.trim())
        identificacion.microchip = body.microchip.trim();
      else delete identificacion.microchip;
      const comportamiento = { ...(existingPet?.comportamiento || {}) };
      if (body.temperamento?.trim())
        comportamiento.temperamento = body.temperamento.trim();
      else delete comportamiento.temperamento;
      if (body.convivencia?.trim())
        comportamiento.convivencia = body.convivencia.trim();
      else delete comportamiento.convivencia;
      const result = {
        nombre: body.nombre,
        especie: body.especie,
        raza: body.raza,
        edad: body.edad === "" ? undefined : Number(body.edad),
        fechaNacimiento: body.fechaNacimiento || undefined,
        sexo: body.sexo,
        tamano: body.tamano,
        colores: body.colores
          ? body.colores
              .split(",")
              .map((color) => color.trim())
              .filter(Boolean)
          : [],
        ubicacion: {
          ...(existingPet?.ubicacion || {}),
          localidad: body.localidad,
          pais: body.pais,
        },
        salud: savedHealth,
        identificacion,
        comportamiento,
        senasParticulares: body.senasParticulares,
        descripcion: body.descripcion,
        estado: type === "create-pet" ? body.estado || "registrada" : undefined,
        publicar:
          form.elements.publicar.checked ||
          ["en_adopcion", "en_refugio", "en_transito"].includes(body.estado),
      };
      Object.keys(result).forEach((key) => {
        if (result[key] === undefined) delete result[key];
      });
      if (!Object.keys(result.salud).length) delete result.salud;
      if (!Object.keys(result.identificacion).length)
        delete result.identificacion;
      if (!Object.keys(result.comportamiento).length)
        delete result.comportamiento;
      // Usa POST para una ficha nueva o PUT con el ID de una existente.
      const mascotaGuardada = await api(
        type === "create-pet"
          ? "/mascotas"
          : `/mascotas/${encodeURIComponent(form.dataset.id)}`,
        {
          method: type === "create-pet" ? "POST" : "PUT",
          body: JSON.stringify(result),
        },
      );
      if (type === "create-pet") {
        form.dataset.form = "update-pet";
        form.dataset.id = mascotaGuardada.id;
        state.ownPets.unshift(mascotaGuardada);
        const submitLabel = form.querySelector('button[type="submit"]');
        if (submitLabel)
          submitLabel.innerHTML = `Guardar cambios ${icon("arrowRight")}`;
      }
      // La ficha ya tiene ID y las fotos se pueden asociar a ella.
      await subirFotosMascota(mascotaGuardada.id, form);
      closeModal();
      if (!(await refreshAll())) return;
      state.view = "mias";
      render();
      showNotice(
        type === "create-pet"
          ? mascotaGuardada.publicar
            ? `Perfil registrado como ${statusLabel(mascotaGuardada.estado)} y visible para la comunidad.`
            : "Perfil guardado de forma privada. Puedes publicarlo cuando quieras."
          : "Perfil actualizado.",
      );
      return;
    }
    if (type === "report-loss") {
      const body = formJson(form);
      const id = form.dataset.id || body.mascotaId;
      delete body.mascotaId;
      if (body.fecha)
        body.fecha = new Date(`${body.fecha}T12:00:00`).toISOString();
      else delete body.fecha;
      await api(`/mascotas/${encodeURIComponent(id)}/reportes/perdida`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      closeModal();
      if (!(await refreshAll())) return;
      state.view = "perdidas";
      render();
      showNotice(
        "El aviso ya está publicado con la zona general. ¡Ojalá vuelva pronto!",
      );
      return;
    }
    if (type === "contact") {
      await api("/contacto/solicitudes", {
        method: "POST",
        body: JSON.stringify({
          mascotaId: form.dataset.id,
          tipo: form.dataset.contactType || "consulta",
          mensaje: formJson(form).mensaje,
        }),
      });
      closeModal();
      await reloadPrivate();
      state.view = "cuenta";
      render();
      showNotice(
        "Mensaje enviado. El responsable lo recibirá en su bandeja privada.",
      );
      return;
    }
    if (type === "report-contact") {
      await api("/contacto/reportes/solicitudes", {
        method: "POST",
        body: JSON.stringify({
          reporteId: form.dataset.id,
          mensaje: formJson(form).mensaje,
        }),
      });
      closeModal();
      await reloadPrivate();
      state.view = "cuenta";
      render();
      showNotice("Tu oferta de ayuda se envió a la persona que publicó el aviso.");
      return;
    }
    // Envía los datos del servicio y las coordenadas elegidas en el mapa.
    if (type === "create-service" || type === "update-service") {
      const body = formJson(form);
      const latitude = Number(form.elements.latitud.value);
      const longitude = Number(form.elements.longitud.value);
      if (
        form.elements.latitud.value === "" ||
        form.elements.longitud.value === "" ||
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90 ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        setMapFeedback(
          form,
          "Elige la ubicación del lugar. Busca la dirección, toca el mapa o pega las coordenadas.",
          true,
        );
        if (submitButton) submitButton.disabled = false;
        form.querySelector(".place-location-picker")?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
        return;
      }
      body.latitud = latitude;
      body.longitud = longitude;
      body.guardia = form.elements.guardia.checked;
      const editing = type === "update-service";
      await api(
        editing ? `/lugares/${encodeURIComponent(form.dataset.id)}` : "/lugares",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify(body),
        },
      );
      closeModal();
      if (!(await refreshAll())) return;
      state.view = "servicios";
      render();
      showNotice(
        editing
          ? "Los datos del servicio fueron actualizados."
          : "Punto agregado al mapa como aporte comunitario.",
      );
      return;
    }
    if (
      type === "create-service-review" ||
      type === "update-service-review"
    ) {
      const body = formJson(form);
      const id = encodeURIComponent(form.dataset.id);
      const editing = type === "update-service-review";
      const reviewId = encodeURIComponent(form.dataset.reviewId || "");
      await api(
        editing
          ? `/lugares/${id}/resenas/${reviewId}`
          : `/lugares/${id}/resenas`,
        { method: editing ? "PUT" : "POST", body: JSON.stringify(body) },
      );
      const updatedPlace = await api(`/lugares/${id}`);
      const placeIndex = state.places.findIndex(
        (place) => String(place.id) === String(form.dataset.id),
      );
      if (placeIndex >= 0) state.places[placeIndex] = updatedPlace;
      render();
      await serviceReviewsDialog(form.dataset.id);
      showNotice(editing ? "Tu reseña fue actualizada." : "Gracias por compartir tu experiencia.");
      return;
    }
    if (type === "invite") {
      await api(
        `/mascotas/${encodeURIComponent(form.dataset.id)}/responsables`,
        { method: "POST", body: JSON.stringify(formJson(form)) },
      );
      closeModal();
      showNotice(
        "Invitación enviada. El acceso se activa cuando la otra persona acepte.",
      );
      return;
    }
    if (type === "search-pets") {
      const body = formJson(form);
      const kind = form.dataset.kind;
      const params = new URLSearchParams();
      if (kind === "perdidas") params.set("estado", "perdida");
      if (kind === "adopcion") params.set("estado", "en_adopcion");
      [
        "q",
        "nombre",
        "especie",
        "raza",
        "color",
        "tamano",
        "sexo",
        "edad",
        "vacunado",
        "responsable",
        "localidad",
        "pais",
        ...(kind === "buscar" ? ["estado"] : []),
      ].forEach((field) => {
        const value = body[field];
        if (value !== undefined && String(value).trim() !== "")
          params.set(field, String(value).trim());
      });
      if (kind === "perdidas") {
        const reportParams = new URLSearchParams();
        ["especie", "localidad", "pais"].forEach((field) => {
          if (body[field]?.trim()) reportParams.set(field, body[field].trim());
        });
        const [pets, reports] = await Promise.all([
          api(`/mascotas${params.size ? `?${params}` : ""}`),
          api(`/reportes${reportParams.size ? `?${reportParams}` : ""}`),
        ]);
        state.lost = pets;
        state.animalReports = reports.filter((report) => report.tipo !== "perdida");
      } else {
        const pets = await api(`/mascotas${params.size ? `?${params}` : ""}`);
        if (kind === "adopcion") {
          state.adoptions = pets.filter((pet) => !pet.reportePerdida);
        } else {
          state.searchResults = pets;
          state.view = "buscar";
        }
      }
      state.searchFilters[kind] = body;
      render();
      return;
    }
    if (type === "search-services") {
      const body = formJson(form);
      state.serviceFilters = {
        ...state.serviceFilters,
        localidad: body.localidad.trim(),
        pais: body.pais.trim(),
      };
      state.showSavedPlacesOnly = form.elements.guardados.checked;
      render();
      content.querySelector('form[data-form="search-services"] button[type="submit"]')?.focus({ preventScroll: true });
      return;
    }
    if (type === "edit-profile") {
      const body = formJson(form);
      body.mostrarNombrePublico = form.elements.mostrarNombrePublico.checked;
      await api("/usuarios/me", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      closeModal();
      await reloadPrivate();
      render();
      showNotice("Perfil actualizado.");
      return;
    }
    if (type === "change-password") {
      const body = formJson(form);
      if (body.nuevaContrasena !== body.confirmacion) {
        modalError(form, "Las contraseñas nuevas no coinciden.");
        return;
      }
      delete body.confirmacion;
      const result = await api("/usuarios/me/contrasena", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      saveSession(result);
      state.user = result.usuario;
      closeModal();
      render();
      showNotice("Contraseña actualizada. La sesión actual sigue activa.");
      return;
    }
    if (type === "delete-account") {
      const body = formJson(form);
      if (body.confirmacion !== "ELIMINAR") {
        modalError(form, "Escribe ELIMINAR para confirmar la baja.");
        return;
      }
      await api("/usuarios/me", {
        method: "DELETE",
        body: JSON.stringify({ contrasena: body.contrasena }),
      });
      clearSession();
      state.user = null;
      state.favorites = readFavorites();
      state.savedPlaceIds = readGuestSavedPlaces();
      limpiarPropiedadServicios();
      state.ownPets = [];
      state.requests = [];
      state.invitations = [];
      state.myReports = [];
      state.reportRequests = [];
      state.view = "inicio";
      closeModal();
      render();
      showNotice("Tu cuenta y los datos asociados fueron eliminados.");
      return;
    }
  } catch (error) {
    if (submitButton) submitButton.disabled = false;
    if (form.querySelector("[data-error]")) modalError(form, error.message);
    else showNotice(error.message, true);
  } finally {
    if (photoInput) photoInput.disabled = false;
  }
}

// Acciones delegadas para los botones y controles de cada pantalla.
async function handleAction(action, element) {
  const id = element.dataset.id;
  if (action === "close-modal") {
    state.pendingAction = "";
    return closeModal();
  }
  if (action === "toggle-nav") {
    const nav = document.querySelector("#site-nav");
    const isOpen = nav.classList.toggle("is-open");
    document.querySelector(".app-shell")?.classList.toggle("nav-open", isOpen);
    document.body.classList.toggle("nav-open", isOpen);
    document
      .querySelector(".menu-toggle")
      ?.setAttribute("aria-expanded", String(isOpen));
    document
      .querySelector(".menu-toggle")
      ?.setAttribute(
        "aria-label",
        isOpen ? "Cerrar navegación" : "Abrir navegación",
      );
    document.querySelector(".menu-toggle").innerHTML =
      `${icon("paw", "menu-paw")}<span class="menu-label">Menú</span><span class="visually-hidden">${isOpen ? "Cerrar navegación" : "Abrir navegación"}</span>`;
    return;
  }
  if (action === "open-login") return authDialog("login");
  if (action === "open-signup") return authDialog("signup");
  if (action === "toggle-password") return togglePassword(element);
  if (action === "forgot-password") return forgotPasswordDialog(element.form.elements.email.value);
  if (action === "back-to-login") return authDialog("login", element.form.elements.email.value);
  if (action === "open-pet") {
    if (!state.user) return authDialog("signup");
    return petDialog();
  }
  if (action === "edit-pet") {
    const pet = state.ownPets.find((item) => item.id === id);
    if (pet) return petDialog(pet);
  }
  if (action === "view-pet") return publicPetDialog(id);
  if (action === "enlarge-pet-photo") {
    const image = element.querySelector("img[data-photo-url]");
    if (image) {
      openModal(`<div class="modal-inner pet-photo-modal"><h2>${esc(image.alt)}</h2><img data-photo-url="${esc(image.dataset.photoUrl)}" alt="${esc(image.alt)}"></div>`);
    }
    return;
  }
  if (action === "back-from-pet") {
    state.view = state.previousView || "inicio";
    render("replace");
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (action === "select-pet-tab") {
    state.petTab = element.dataset.state;
    render("replace");
    return;
  }
  if (action === "toggle-favorite") {
    const removing = state.favorites.has(id);
    if (hasToken()) {
      try {
        await api(`/usuarios/me/favoritos/${encodeURIComponent(id)}`, {
          method: removing ? "DELETE" : "PUT",
        });
      } catch (error) {
        showNotice(error.message, true);
        return;
      }
    }
    if (removing) state.favorites.delete(id);
    else state.favorites.add(id);
    if (!hasToken()) saveGuestFavorites();
    render();
    return;
  }
  if (action === "toggle-place-save") {
    const removing = state.savedPlaceIds.has(id);
    if (hasToken()) {
      try {
        await api(`/usuarios/me/lugares-guardados/${encodeURIComponent(id)}`, {
          method: removing ? "DELETE" : "PUT",
        });
      } catch (error) {
        showNotice(error.message, true);
        return;
      }
    }
    if (removing) state.savedPlaceIds.delete(id);
    else state.savedPlaceIds.add(id);
    if (!hasToken()) saveGuestSavedPlaces();
    if (state.view !== "servicios") return;

    if (state.showSavedPlacesOnly) {
      const listSelector = "#services-results-panel:not([hidden]) .service-list";
      const scrollTop = content.querySelector(listSelector)?.scrollTop;
      const restoreFocus = document.activeElement === element;
      const card = element.closest(".service-card");
      const nextCard = card?.nextElementSibling ?? card?.previousElementSibling;
      const nextId = nextCard?.querySelector(".place-save-toggle")?.dataset.id;
      render("replace");
      const list = content.querySelector(listSelector);
      if (list && scrollTop !== undefined) list.scrollTop = scrollTop;
      if (restoreFocus) {
        const nextButton = nextId && list?.querySelector(`.place-save-toggle[data-id="${CSS.escape(nextId)}"]`);
        (nextButton || content.querySelector('[data-action="toggle-services-list"]'))?.focus({ preventScroll: true });
      }
      return;
    }

    const cardButton = content.querySelector(`.place-save-toggle[data-id="${CSS.escape(id)}"]`);
    if (cardButton) {
      cardButton.setAttribute("aria-pressed", String(!removing));
      cardButton.textContent = removing ? "Guardar lugar" : "Quitar marca";
    }
    updateServiceMapPlaceSaved(content, id, !removing);
    return;
  }
  if (action === "toggle-services-list") {
    state.serviceListOpen = !state.serviceListOpen;
    render("replace");
    content.querySelector('[data-action="toggle-services-list"]')?.focus({ preventScroll: true });
    return;
  }
  if (action === "clear-service-filters") {
    state.serviceFilters = {};
    state.showSavedPlacesOnly = false;
    render();
    content.querySelector(".services-type-control [data-custom-select-trigger]")?.focus({ preventScroll: true });
    return;
  }
  if (action === "delete-pet") {
    const pet = state.ownPets.find((item) => item.id === id);
    if (
      !pet ||
      !window.confirm(
        `¿Eliminar el perfil de ${pet.nombre}? Esta acción también elimina sus avisos y solicitudes asociados.`,
      )
    )
      return;
    try {
      await api(`/mascotas/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!(await refreshAll())) return;
      state.view = "mias";
      render();
      showNotice("El perfil de la mascota fue eliminado.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "edit-service") {
    const place = state.places.find((item) => String(item.id) === id);
    if (place?.propio) serviceDialog(place);
    return;
  }
  if (action === "open-service-reviews") {
    await serviceReviewsDialog(id);
    return;
  }
  if (action === "delete-service") {
    const place = state.places.find((item) => String(item.id) === id);
    if (
      !place?.propio ||
      !window.confirm(`¿Eliminar el punto de servicio "${place.nombre}"?`)
    )
      return;
    try {
      await api(`/lugares/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!(await refreshAll())) return;
      state.view = "servicios";
      render();
      showNotice("El punto de servicio fue eliminado.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "report-public") {
    if (!state.user) {
      state.pendingAction = "publish";
      return authDialog("login");
    }
    state.previousView = state.view;
    state.publishDraft = {};
    state.publishPhotoSelection = [];
    state.publishPhotosUploaded = [];
    state.publishType = "perdida";
    state.view = "publicar";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (action === "back-from-publish") {
    state.publishPhotoSelection = [];
    state.publishPhotosUploaded = [];
    state.view = state.previousView || "inicio";
    render("replace");
    return;
  }
  if (action === "select-publish-type") {
    const form = document.querySelector('form[data-form="publish-notice"]');
    if (form) {
      const draft = formJson(form);
      delete draft.fotosArchivos;
      state.publishDraft = {
        ...state.publishDraft,
        ...draft,
        createdPetId:
          form.dataset.createdPetId || state.publishDraft.createdPetId || "",
      };
    }
    state.publishType = element.dataset.state;
    render("replace");
    return;
  }
  if (action === "report-loss") return lossDialog(id);
  if (action === "contact") {
    if (modal.open) closeModal();
    return contactDialog(id, element.dataset.contactType || "consulta");
  }
  if (action === "contact-report") {
    if (modal.open) closeModal();
    return reportContactDialog(id);
  }
  if (action === "add-service") {
    if (!state.user) return authDialog("login");
    return serviceDialog();
  }
  if (action === "change-password") return changePasswordDialog();
  if (action === "delete-account") return deleteAccountDialog();
  if (action === "share-pet") return shareDialog(id);
  if (action === "edit-profile") return editProfileDialog();
  if (action === "go-account") {
    state.view = "cuenta";
    render();
    return;
  }
  if (action === "logout") {
    try {
      if (hasToken()) await api("/usuarios/logout", { method: "POST" });
    } catch {
      /* El token puede haber vencido; limpiar igualmente la sesión local. */
    }
    clearSession();
    state.user = null;
    state.favorites = readFavorites();
    state.savedPlaceIds = readGuestSavedPlaces();
    limpiarPropiedadServicios();
    state.ownPets = [];
    state.requests = [];
    state.invitations = [];
    state.myReports = [];
    state.reportRequests = [];
    state.view = "inicio";
    render();
    showNotice("Sesión cerrada. Tus perfiles siguen guardados.");
    return;
  }
  if (action === "set-adoption") {
    try {
      await api(`/mascotas/${encodeURIComponent(id)}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado: "en_adopcion" }),
      });
      if (!(await refreshAll())) return;
      state.view = "mias";
      render();
      showNotice("Perfil publicado en la sección de adopción.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "resolve-lost") {
    const pet = state.ownPets.find((item) => item.id === id);
    const reportId = pet?.reportePerdida?.reporteId;
    if (!reportId) {
      showNotice("No encontré el identificador del aviso. Recarga la página y vuelve a intentarlo.", true);
      return;
    }
    try {
      await api(`/reportes/${encodeURIComponent(reportId)}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado: "resuelto" }),
      });
      if (!(await refreshAll())) return;
      state.view = "mias";
      render();
      showNotice("El aviso se marcó como resuelto. Gracias por actualizar el caso.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "resolve-report" || action === "cancel-report") {
    const reportId = Number(id);
    const finalState = action === "resolve-report" ? "resuelto" : "cancelado";
    if (
      finalState === "cancelado" &&
      !window.confirm("¿Cerrar este aviso sin marcarlo como resuelto?")
    ) return;
    try {
      await api(`/reportes/${encodeURIComponent(reportId)}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado: finalState }),
      });
      if (!(await refreshAll())) return;
      state.view = "mias";
      render();
      showNotice(finalState === "resuelto" ? "El aviso se marcó como resuelto." : "El aviso se cerró.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "set-status") {
    const pet = state.ownPets.find((item) => item.id === id);
    if (
      element.dataset.state === "adoptada" &&
      pet &&
      !window.confirm(
        `¿Marcar a ${pet.nombre} como adoptada? Su perfil dejará de aparecer en búsquedas públicas.`,
      )
    )
      return;
    try {
      await api(`/mascotas/${encodeURIComponent(id)}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado: element.dataset.state }),
      });
      if (!(await refreshAll())) return;
      state.view = "mias";
      render();
      showNotice(
        element.dataset.state === "adoptada"
          ? "Mascota marcada como adoptada; su perfil dejó de aparecer públicamente."
          : `Situación actualizada: ${statusLabel(element.dataset.state)}.`,
      );
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "accept-invite") {
    try {
      await api(`/mascotas/${encodeURIComponent(id)}/responsables/aceptar`, {
        method: "POST",
        body: "{}",
      });
      await reloadPrivate();
      render();
      showNotice("Invitación aceptada. La mascota ya está en tu lista.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "respond-contact") {
    const kind = element.dataset.kind === "report" ? "report" : "pet";
    const requestBase = kind === "report" ? "/contacto/reportes/solicitudes" : "/contacto/solicitudes";
    const checkbox = document.querySelector(
      `[data-share-contact="${CSS.escape(`${kind}:${id}`)}"]`,
    );
    const compartirContacto =
      element.dataset.decision === "aceptar" && Boolean(checkbox?.checked);
    try {
      await api(`${requestBase}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision: element.dataset.decision,
          compartirContacto,
        }),
      });
      await reloadPrivate();
      render();
      showNotice(
        element.dataset.decision === "aceptar"
          ? "Solicitud aceptada."
          : "Solicitud rechazada.",
      );
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "cancel-request") {
    const kind = element.dataset.kind === "report" ? "report" : "pet";
    const request = (kind === "report" ? state.reportRequests : state.requests).find((item) => String(item.id) === id);
    const requestBase = kind === "report" ? "/contacto/reportes/solicitudes" : "/contacto/solicitudes";
    if (
      !request ||
      request.remitente !== null ||
      request.estado !== "pendiente" ||
      !window.confirm("¿Cancelar esta solicitud de contacto pendiente?")
    )
      return;
    try {
      await api(`${requestBase}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await reloadPrivate();
      render();
      showNotice("La solicitud fue cancelada.");
    } catch (error) {
      showNotice(error.message, true);
    }
    return;
  }
  if (action === "contact-channels") {
    const requestBase = element.dataset.kind === "report" ? "/contacto/reportes/solicitudes" : "/contacto/solicitudes";
    try {
      const channels = await api(
        `${requestBase}/${encodeURIComponent(id)}/contacto`,
      );
      openModal(
        `<div class="modal-inner"><p class="modal-kicker">CANALES AUTORIZADOS</p><h2>Contacto compartido</h2><p class="modal-intro">La persona responsable permitió compartir estos datos para esta solicitud.</p><div class="profile-details"><div class="profile-detail"><span>Email</span><strong>${esc(channels.email)}</strong></div><div class="profile-detail"><span>Teléfono</span><strong>${esc(channels.telefono || "No informado")}</strong></div></div><div class="form-footer"><button class="button button-primary" data-action="close-modal">Listo</button></div></div>`,
      );
    } catch (error) {
      showNotice(error.message, true);
    }
  }
}

document.addEventListener("click", async (event) => {
  const petCardLink = event.target.closest("[data-card-pet-id]");
  if (petCardLink) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    publicPetDialog(petCardLink.dataset.cardPetId);
    return;
  }
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    if (viewButton instanceof HTMLAnchorElement) event.preventDefault();
    state.view = viewButton.dataset.view;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    if (actionButton.dataset.action !== "toggle-nav") closeNav();
    await handleAction(actionButton.dataset.action, actionButton);
    return;
  }
  if (!event.target.closest("#site-nav")) closeNav();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modal.open) closeNav();
});

document.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  await handleSubmit(form);
});

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-service-category]")) {
    state.serviceFilters = { ...state.serviceFilters, categoria: event.target.value };
    render();
    content.querySelector(".services-type-control [data-custom-select-trigger]")?.focus({ preventScroll: true });
    return;
  }
  if (event.target.matches('input[name="fotosArchivos"]')) {
    const selection = showSelectedPhotos(event.target);
    if (event.target.form.dataset.form === "publish-notice") {
      state.publishPhotoSelection = selection;
    }
    return;
  }
  const petForm = event.target.closest('form[data-form="create-pet"]');
  if (petForm && event.target.name === "estado") {
    const publicState = ["en_adopcion", "en_refugio", "en_transito"].includes(
      event.target.value,
    );
    petForm.elements.publicar.disabled = publicState;
    if (publicState) petForm.elements.publicar.checked = true;
  }
  const form = event.target.closest('form[data-form="publish-notice"]');
  if (!form || event.target.name !== "mascotaId") return;
  const isNew = event.target.value === "__new__";
  const fields = form.querySelector("[data-new-pet-fields]");
  const species = form.elements.especie;
  if (fields) fields.hidden = !isNew;
  if (species) species.required = isNew;
});

modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal();
});
modal.addEventListener("close", () => {
  state.pendingAction = "";
});

// Inicializa eventos, restaura la sesión y carga la primera pantalla.
async function start() {
  const access = location.pathname === "/" || location.pathname === "/app/inicio"
    ? new URLSearchParams(location.search).get("acceso")
    : null;
  readRoute();
  try {
    if (hasToken()) {
      try {
        await reloadPrivate();
      } catch (error) {
        if (error.status === 401) {
          clearSession();
          state.user = null;
          state.favorites = readFavorites();
          state.savedPlaceIds = readGuestSavedPlaces();
          limpiarPropiedadServicios();
          state.ownPets = [];
          state.requests = [];
          state.invitations = [];
          state.myReports = [];
          state.reportRequests = [];
        } else showNotice(error.message, true);
      }
    }
    if (state.view === "publicar" && !state.user) {
      state.pendingAction = "publish";
      state.view = "inicio";
    }
    await reloadPublic();
    try {
      await loadRouteData();
    } catch (error) {
      showNotice(error.message, true);
    }
    render("replace");
  } catch (error) {
    render("replace");
    showNotice(error.message, true);
  }
  if (access === "recuperar") forgotPasswordDialog();
  else if (access === "restablecido") {
    authDialog("login", "", "Contraseña actualizada. Ingresa con tu nueva contraseña.");
  } else if (state.pendingAction === "publish" && !state.user) authDialog("login");
}

window.addEventListener("popstate", async () => {
  readRoute();
  try {
    await loadRouteData();
  } catch (error) {
    showNotice(error.message, true);
  }
  render("replace");
  window.scrollTo({ top: 0, behavior: "smooth" });
});

start();
