import { icon } from "./icons.js";

// Mapa interactivo del directorio y selector de ubicación de servicios.
const tileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const tileAttribution =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';
const defaultCenter = [-34.6037, -58.3816];
const mapRecords = new Map();
const geocodeCache = new Map();
const pendingGeocodes = new Map();
let geocodeQueue = Promise.resolve();
let lastGeocodeAt = 0;

const categories = {
  veterinaria: { label: "Veterinaria", icon: "medical" },
  guardia: { label: "Guardia", icon: "medical" },
  tienda: { label: "Tienda / pet shop", icon: "shop" },
  peluqueria: { label: "Peluquería", icon: "scissors" },
  refugio: { label: "Refugio", icon: "house" },
  guarderia: { label: "Guardería", icon: "house" },
  escuela: { label: "Escuela / adiestramiento", icon: "school" },
  perrera: { label: "Perrera", icon: "house" },
  parque: { label: "Parque / plaza", icon: "location" },
  pet_friendly: { label: "Lugar pet friendly", icon: "heart" },
  otro: { label: "Otro", icon: "mapPin" },
};

const iconByCategory = {
  veterinaria: "veterinaria",
  guardia: "guardia",
  tienda: "tienda",
  peluqueria: "peluqueria",
  refugio: "refugio",
  guarderia: "guarderia",
  escuela: "escuela",
  perrera: "perrera",
  parque: "parque",
  pet_friendly: "pet-friendly",
  otro: "otro",
};

function leaflet() {
  return window.L || null;
}

function locationOf(place) {
  const rawLatitude = place?.ubicacion?.latitud;
  const rawLongitude = place?.ubicacion?.longitud;
  if (
    rawLatitude === undefined ||
    rawLatitude === null ||
    rawLatitude === "" ||
    rawLongitude === undefined ||
    rawLongitude === null ||
    rawLongitude === ""
  ) {
    return null;
  }

  const lat = Number(rawLatitude);
  const lng = Number(rawLongitude);
  return validPoint(lat, lng) ? [lat, lng] : null;
}

function createMap(container) {
  const L = leaflet();
  if (!L || !container) return null;

  const map = L.map(container, {
    zoomControl: false,
    scrollWheelZoom: false,
    maxZoom: 19,
  }).setView(defaultCenter, 12);

  // Leaflet carga las imágenes de OpenStreetMap según la zona y el zoom.
  L.tileLayer(tileUrl, {
    attribution: tileAttribution,
    maxZoom: 19,
  }).addTo(map);

  L.control
    .zoom({
      position: "bottomright",
      zoomInText: "+",
      zoomInTitle: "Acercar mapa",
      zoomOutText: "−",
      zoomOutTitle: "Alejar mapa",
    })
    .addTo(map);
  return map;
}

function saveMapRecord(container, record) {
  record.active = true;
  mapRecords.set(container, record);
  requestAnimationFrame(() => {
    if (record.active && container.isConnected) record.map.invalidateSize();
  });
}

function removeMap(container, record) {
  record.active = false;
  record.map.remove();
  mapRecords.delete(container);
}

export function disposeServiceMaps(root) {
  if (!root) return;

  for (const [container, record] of mapRecords) {
    if (root === container || root.contains(container))
      removeMap(container, record);
  }
}

function markerIcon(category, temporary = false) {
  const L = leaflet();
  const categoryKey = categories[category] ? category : "otro";
  const meta = categories[categoryKey];
  const html = temporary
    ? '<span class="service-map-pin service-map-pin--search"><span class="service-map-pin-icon">⌖</span></span>'
    : `<span class="service-map-pin service-map-pin--${iconByCategory[categoryKey]}"><span class="service-map-pin-icon">${icon(meta.icon)}</span></span>`;

  return L.divIcon({
    className: "service-map-marker",
    html,
    iconSize: temporary ? [42, 48] : [42, 50],
    iconAnchor: temporary ? [21, 44] : [21, 46],
    popupAnchor: [0, -42],
  });
}

function placeAddress(place) {
  return [place.direccion, place.localidad, place.provincia, place.pais]
    .filter(Boolean)
    .join(", ");
}

function setPopupPlaceSaved(button, saved) {
  button.setAttribute("aria-pressed", String(saved));
  button.textContent = saved ? "Quitar marca de guardados" : "Guardar este lugar";
}

export function updateServiceMapPlaceSaved(root, id, saved) {
  const container = root.querySelector("#services-directory-map");
  const marker = mapRecords.get(container)?.markers.get(id);
  const button = marker?.getPopup()?.getContent()?.querySelector(".service-map-popup-save");
  if (button) setPopupPlaceSaved(button, saved);
}

function createPlacePopup(place, coordinates, savedPlaceIds) {
  const popup = document.createElement("div");
  popup.className = "service-map-popup";

  const title = document.createElement("strong");
  title.textContent = place.nombre || "Lugar registrado";
  popup.append(title);

  const type = document.createElement("span");
  type.className = "service-map-popup-type";
  type.textContent = categories[place.categoria]?.label || categories.otro.label;
  popup.append(type);

  const address = placeAddress(place);
  if (address) {
    const details = document.createElement("p");
    details.textContent = address;
    popup.append(details);
  }

  if (place.descripcion) {
    const description = document.createElement("p");
    description.textContent = place.descripcion;
    popup.append(description);
  }

  const verification = document.createElement("span");
  verification.className = `service-map-popup-status${place.verificado ? " is-verified" : ""}`;
  verification.textContent = place.verificado ? "Verificado" : "Sin verificar por Huellas";
  popup.append(verification);

  const phone = typeof place.telefono === "string" ? place.telefono : "";
  const phoneHref = phone.replace(/[^\d+]/g, "");
  if (phoneHref) {
    const call = document.createElement("a");
    call.href = `tel:${phoneHref}`;
    call.className = "service-map-popup-contact";
    call.textContent = `Llamar ${phone}`;
    popup.append(call);
  }

  const email = typeof place.email === "string" ? place.email.trim() : "";
  if (email) {
    const contact = document.createElement("a");
    contact.href = `mailto:${encodeURIComponent(email)}`;
    contact.className = "service-map-popup-contact";
    contact.textContent = "Enviar email";
    popup.append(contact);
  }

  const route = document.createElement("a");
  route.href = place.comoLlegarUrl || `https://www.google.com/maps/dir/?api=1&destination=${coordinates[0]},${coordinates[1]}&travelmode=walking&dir_action=navigate`;
  route.target = "_blank";
  route.rel = "noopener noreferrer";
  route.className = "service-map-popup-route";
  route.textContent = "Ir con Google Maps";
  popup.append(route);

  const save = document.createElement("button");
  const isSaved = savedPlaceIds.has(String(place.id));
  save.type = "button";
  save.className = "service-map-popup-reviews service-map-popup-save";
  save.dataset.action = "toggle-place-save";
  save.dataset.id = String(place.id);
  setPopupPlaceSaved(save, isSaved);
  popup.append(save);

  const reviews = document.createElement("button");
  reviews.type = "button";
  reviews.className = "service-map-popup-reviews";
  reviews.dataset.action = "open-service-reviews";
  reviews.dataset.id = String(place.id);
  reviews.textContent = place.resenas?.cantidad
    ? `★ ${place.resenas.promedio} · ${place.resenas.cantidad} reseñas`
    : "Ver reseñas y opinar";
  popup.append(reviews);

  return popup;
}

function normalizedQuery(query) {
  return query.trim().replace(/\s+/g, " ").toLocaleLowerCase("es-AR");
}

function normalizedArea(value) {
  const key = normalizedQuery(value).normalize("NFD").replace(/\p{M}/gu, "").replace(/[.]/g, "");
  return /^(caba|capital federal|(?:ciudad|cdad) (?:autonoma )?de buenos aires)$/.test(key)
    ? { key: "caba", name: "Ciudad Autónoma de Buenos Aires" }
    : { key, name: value };
}

function placeSearchQuery({ address, name, locality, province, country }) {
  const areas = new Map();
  for (const value of [locality, province, country]) {
    if (!value) continue;
    const area = normalizedArea(value);
    if (!areas.has(area.key)) areas.set(area.key, area.name);
  }

  // Omite prefijos y códigos postales al pegar una dirección de otro mapa.
  const parts = address.split(/[,\n]+/).map(part => part.trim()).filter(part =>
    part && !areas.has(normalizedArea(part).key) && !/^[a-z]\d{4}(?:[a-z]{3})?\b/iu.test(part)
  );
  const street = parts.find(part => /^(?:av(?:enida)?|calle|pasaje|pje|ruta|camino)\b.*\d/iu.test(part))
    ?? parts.find(part => /\p{L}/u.test(part) && /\s\d+[a-z]?$/iu.test(part))
    ?? parts.join(", ");
  const streetAddress = street
    ?.replace(/\s+[a-z]\d{4}(?:[a-z]{3})?(?:\s.*)?$/iu, "")
    .replace(/^av\.?\s+/iu, "Avenida ")
    .replace(/\bgral\.?\s+/giu, "General ");
  return [streetAddress || name, ...areas.values()].join(", ");
}

function validPoint(lat, lng) {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90
    && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

// Nominatim convierte la dirección en latitud y longitud para ubicar el pin en el mapa.
async function geocodeAddress(query) {
  const cleanedQuery = query.trim().replace(/\s+/g, " ");
  const cacheKey = normalizedQuery(cleanedQuery);
  if (!cacheKey) return null;
  if (geocodeCache.has(cacheKey)) return geocodeCache.get(cacheKey);
  if (pendingGeocodes.has(cacheKey)) return pendingGeocodes.get(cacheKey);

  const request = geocodeQueue.then(async () => {
    const waitMs = Math.max(0, 1100 - (Date.now() - lastGeocodeAt));
    if (waitMs) await new Promise((resolve) => window.setTimeout(resolve, waitMs));
    lastGeocodeAt = Date.now();

    const params = new URLSearchParams({
      format: "jsonv2",
      q: cleanedQuery,
      limit: "1",
      addressdetails: "1",
      "accept-language": "es",
    });
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?${params}`,
        { headers: { Accept: "application/json" }, signal: controller.signal },
      );
      if (!response.ok) throw new Error("No se pudo buscar esa dirección.");
      const results = await response.json();
      const result = results[0];
      if (!result || result.lat == null || result.lon == null || result.lat === "" || result.lon === "") return null;

      const lat = Number(result.lat);
      const lng = Number(result.lon);
      if (!validPoint(lat, lng)) return null;
      return { lat, lng, label: result.display_name || cleanedQuery };
    } finally {
      window.clearTimeout(timeout);
    }
  });

  geocodeQueue = request.catch(() => null);
  pendingGeocodes.set(cacheKey, request);
  try {
    const result = await request;
    geocodeCache.set(cacheKey, result);
    return result;
  } finally {
    pendingGeocodes.delete(cacheKey);
  }
}

export function setMapFeedback(root, message, error = false) {
  const feedback = root.querySelector("[data-service-map-feedback]");
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.toggle("is-error", error);
}

function fitServiceMarkers(map, markers) {
  const L = leaflet();
  const locations = [...markers.values()].map((marker) => marker.getLatLng());
  if (!locations.length) {
    map.setView(defaultCenter, 12, { animate: false });
    return;
  }
  if (locations.length === 1) {
    map.setView(locations[0], 14, { animate: false });
    return;
  }
  map.fitBounds(L.latLngBounds(locations), { padding: [32, 32], maxZoom: 14, animate: false });
}

export function mountServicesDirectoryMap(root, places, savedPlaceIds, viewState) {
  const L = leaflet();
  const container = root?.querySelector("#services-directory-map");
  if (!container) return;

  const searchForm = root.querySelector("[data-service-map-search]");
  const searchInput = searchForm?.elements.ubicacion;
  searchInput?.addEventListener("input", () => {
    viewState.query = searchInput.value;
  });
  const previous = mapRecords.get(container);
  if (previous) removeMap(container, previous);
  const map = createMap(container);
  if (!map) {
    searchForm?.addEventListener("submit", (event) => event.preventDefault());
    for (const button of root.querySelectorAll("[data-services-map-location], [data-services-map-fit], [data-service-map-search] button"))
      button.disabled = true;
    setMapFeedback(root, "No se pudo cargar el mapa. Revisa tu conexión e inténtalo de nuevo.", true);
    return;
  }

  // Usa ubicacion.latitud y ubicacion.longitud de cada servicio para ubicar su pin.
  const markers = new Map();
  for (const place of places) {
    const coordinates = locationOf(place);
    if (!coordinates) continue;

    const marker = L.marker(coordinates, {
      icon: markerIcon(place.categoria),
      title: place.nombre || "Lugar registrado",
      alt: place.nombre || "Lugar de servicio",
    }).addTo(map);
    // Abre la información del lugar al tocar su pin.
    marker.bindPopup(createPlacePopup(place, coordinates, savedPlaceIds), { maxWidth: 280 });
    markers.set(String(place.id), marker);
  }
  if (viewState.center) map.setView(viewState.center, viewState.zoom, { animate: false });
  else fitServiceMarkers(map, markers);
  const record = {
    map,
    markers,
    active: true,
    searchMarker: null,
    userMarker: null,
  };
  map.on("moveend", () => {
    if (!record.active) return;
    const { lat, lng } = map.getCenter();
    viewState.center = [lat, lng];
    viewState.zoom = map.getZoom();
  });
  saveMapRecord(container, record);
  setMapFeedback(
    root,
    markers.size
      ? `${markers.size} ${markers.size === 1 ? "lugar visible" : "lugares visibles"} en el mapa.`
      : "No hay lugares con ubicación para mostrar en esta búsqueda.",
  );

  // El marcador de búsqueda sirve para orientarse y queda solo en el mapa.
  const markSearch = (result) => {
    record.searchMarker?.remove();
    record.searchMarker = L.marker([result.lat, result.lng], {
      icon: markerIcon("otro", true),
      title: "Zona buscada",
    }).addTo(map);
    const popup = document.createElement("div");
    popup.className = "service-map-popup";
    const label = document.createElement("strong");
    label.textContent = "Zona buscada";
    const details = document.createElement("p");
    details.textContent = result.label;
    popup.append(label, details);
    record.searchMarker.bindPopup(popup);
  };
  if (viewState.searchResult) markSearch(viewState.searchResult);

  searchForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = searchForm.querySelector("button[type='submit']");
    const query = searchInput.value.trim();
    viewState.query = searchInput.value;
    if (!query) {
      setMapFeedback(root, "Escribe una dirección, barrio o ciudad para buscar.", true);
      searchInput.focus();
      return;
    }

    if (button) button.disabled = true;
    setMapFeedback(root, "Buscando esa zona…");
    try {
      const result = await geocodeAddress(query);
      if (!record.active) return;
      if (!result) {
        setMapFeedback(root, "No encontré esa zona. Prueba con una dirección o ciudad más precisa.", true);
        return;
      }
      viewState.searchResult = result;
      markSearch(result);
      map.setView([result.lat, result.lng], 15);
      record.searchMarker.openPopup();
      setMapFeedback(root, `Mapa centrado en ${result.label}.`);
    } catch {
      if (record.active)
        setMapFeedback(root, "No se pudo buscar la dirección. Inténtalo de nuevo.", true);
    } finally {
      if (record.active && button) button.disabled = false;
    }
  });

  root.querySelector("[data-services-map-location]")?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      setMapFeedback(root, "Este navegador no ofrece ubicación actual.", true);
      return;
    }
    setMapFeedback(root, "Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!record.active) return;
        const location = [coords.latitude, coords.longitude];
        record.userMarker?.remove();
        record.userMarker = L.circleMarker(location, {
          radius: 8,
          color: "#ffffff",
          weight: 3,
          fillColor: "#3678c8",
          fillOpacity: 1,
        }).addTo(map);
        record.userMarker.bindPopup("Tu ubicación");
        map.setView(location, 15);
        setMapFeedback(root, "Mapa centrado en tu ubicación.");
      },
      () => {
        if (record.active)
          setMapFeedback(root, "No se pudo obtener tu ubicación. Puedes buscar una zona arriba.", true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });

  root.querySelector("[data-services-map-fit]")?.addEventListener("click", () => {
    if (!record.active) return;
    record.searchMarker?.remove();
    record.searchMarker = null;
    viewState.searchResult = null;
    fitServiceMarkers(map, markers);
    viewState.center = null;
    setMapFeedback(
      root,
      markers.size
        ? `${markers.size} ${markers.size === 1 ? "lugar visible" : "lugares visibles"} en el mapa.`
        : "No hay lugares con ubicación para mostrar en esta búsqueda.",
    );
  });

  root.addEventListener("click", (event) => {
    const focusButton = event.target.closest("[data-map-place-id]");
    if (!focusButton || !record.active) return;
    const marker = markers.get(focusButton.dataset.mapPlaceId);
    if (!marker) return;
    map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 15), { duration: 0.45 });
    marker.openPopup();
  });
}

// Permite marcar o arrastrar el pin para elegir la ubicación de un servicio.
export function mountServiceLocationPicker(root) {
  const L = leaflet();
  const container = root?.querySelector("#place-location-map");
  const form = container?.closest("form");
  if (!container || !form) return;

  const previous = mapRecords.get(container);
  if (previous) removeMap(container, previous);
  const map = createMap(container);

  const latitudeInput = form.elements.latitud;
  const longitudeInput = form.elements.longitud;
  const categoryInput = form.elements.categoria;
  const coordinatesInput = form.querySelector("[data-place-coordinates]");
  const lat = Number(latitudeInput.value);
  const lng = Number(longitudeInput.value);
  const hasInitialLocation =
    latitudeInput.value !== "" &&
    longitudeInput.value !== "" &&
    validPoint(lat, lng);
  map?.setView(hasInitialLocation ? [lat, lng] : defaultCenter, hasInitialLocation ? 16 : 12);

  const record = { map, marker: null, active: true };
  if (map) saveMapRecord(container, record);
  else container.hidden = true;
  let locationVersion = 0;

  // Al mover el pin, actualiza las coordenadas que el formulario enviará a POST o PUT.
  const setLocation = (latitude, longitude, message = "Pin colocado. Ya puedes guardar el lugar.") => {
    locationVersion += 1;
    latitudeInput.value = latitude.toFixed(7);
    longitudeInput.value = longitude.toFixed(7);
    coordinatesInput.value = `${latitudeInput.value}, ${longitudeInput.value}`;
    if (map) {
      if (record.marker) {
        record.marker.setLatLng([latitude, longitude]);
      } else {
        record.marker = L.marker([latitude, longitude], {
          icon: markerIcon(categoryInput.value),
          title: "Ubicación del servicio",
          draggable: true,
        }).addTo(map);
        record.marker.on("dragend", () => {
          const position = record.marker.getLatLng().wrap();
          setLocation(position.lat, position.lng);
        });
      }
    }
    setMapFeedback(root, message);
  };

  if (hasInitialLocation) {
    setLocation(lat, lng, map ? "Ubicación guardada. Toca el mapa o arrastra el pin para ajustarla." : "Ubicación guardada.");
  } else {
    setMapFeedback(root, map
      ? "Busca la calle y el número o toca el mapa para colocar el pin."
      : "No se cargó el mapa. Puedes buscar la dirección o pegar sus coordenadas.", !map);
  }

  map?.on("click", (event) => {
    const point = event.latlng.wrap();
    setLocation(point.lat, point.lng);
  });

  categoryInput.addEventListener("change", () => {
    if (record.marker) record.marker.setIcon(markerIcon(categoryInput.value));
  });

  const useCoordinates = () => {
    const match = coordinatesInput.value.match(/^\s*([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)\s*$/);
    const latitude = Number(match?.[1]);
    const longitude = Number(match?.[2]);
    if (!validPoint(latitude, longitude)) {
      setMapFeedback(root, "Pega la latitud y la longitud en este formato: -34.60, -58.38.", true);
      return;
    }
    map?.setView([latitude, longitude], 17);
    setLocation(latitude, longitude, "Coordenadas elegidas. Ya puedes guardar el lugar.");
  };
  root.querySelector("[data-place-use-coordinates]").addEventListener("click", useCoordinates);
  coordinatesInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    useCoordinates();
  });

  const searchFields = () => ({
    address: form.elements.direccion.value.trim(),
    name: form.elements.nombre.value.trim(),
    locality: form.elements.localidad.value.trim(),
    province: form.elements.provincia.value.trim(),
    country: form.elements.pais.value.trim(),
  });
  const button = root.querySelector("[data-place-locate]");
  button.addEventListener("click", async () => {
    const fields = searchFields();
    if (!(fields.address || fields.name) || !fields.locality || !fields.country) {
      setMapFeedback(root, "Completa el nombre o dirección, la localidad y el país antes de buscar.", true);
      return;
    }

    const query = placeSearchQuery(fields);
    const searchVersion = locationVersion;
    const active = () => record.active && container.isConnected;
    const stillCurrent = () => {
      if (!active() || locationVersion !== searchVersion) return false;
      if (placeSearchQuery(searchFields()) === query) return true;
      setMapFeedback(root, "Cambiaste la dirección. Vuelve a pulsar Ubicar dirección.");
      return false;
    };
    button.disabled = true;
    setMapFeedback(root, "Buscando la dirección…");
    try {
      const result = await geocodeAddress(query);
      if (!stillCurrent()) return;
      if (!result) {
        setMapFeedback(root, map
          ? "No encontré esa dirección. Prueba con la calle sola, toca el mapa o pega las coordenadas."
          : "No encontré esa dirección. Prueba con la calle sola o pega las coordenadas.", true);
        return;
      }
      map?.setView([result.lat, result.lng], 17);
      setLocation(result.lat, result.lng, map
        ? "Dirección ubicada. Arrastra el pin o toca el mapa si necesitas ajustarlo."
        : "Dirección ubicada. Ya puedes guardar el lugar.");
    } catch {
      if (stillCurrent())
        setMapFeedback(root, map
          ? "No se pudo buscar la dirección. Toca el mapa o pega las coordenadas."
          : "No se pudo buscar la dirección. Puedes pegar las coordenadas.", true);
    } finally {
      if (active()) button.disabled = false;
    }
  });
}
