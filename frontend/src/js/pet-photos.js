export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const selections = new WeakMap();

export function selectedPhotos(input) {
  return selections.get(input) ?? [];
}

/** Muestra las fotos pendientes. Cada archivo conserva su original en memoria. */
export function showSelectedPhotos(input, selection = Array.from(input.files, original => ({
  original,
  file: original,
}))) {
  selections.set(input, selection);
  const preview = input.parentElement.querySelector("[data-photo-selection]");
  for (const image of preview.querySelectorAll("img[data-photo-blob]"))
    URL.revokeObjectURL(image.dataset.photoBlob);
  preview.replaceChildren();
  preview.hidden = selection.length === 0;

  for (const [index, entry] of selection.slice(0, MAX_PHOTOS).entries()) {
    const row = document.createElement("div");
    row.className = "photo-selection-row";
    if (PHOTO_TYPES.has(entry.file.type) && entry.file.size <= MAX_PHOTO_BYTES) {
      const image = document.createElement("img");
      image.alt = "";
      image.dataset.photoBlob = URL.createObjectURL(entry.file);
      image.src = image.dataset.photoBlob;
      row.append(image);
    }

    const details = document.createElement("div");
    details.className = "photo-selection-details";
    const name = document.createElement("strong");
    name.textContent = entry.original.name;
    details.append(name);
    row.append(details);

    if (PHOTO_TYPES.has(entry.file.type) && entry.file.size <= MAX_PHOTO_BYTES) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "photo-edit-button";
      button.dataset.cropIndex = String(index);
      button.textContent = entry.crop ? "Ajustar recorte" : "Recortar";
      button.setAttribute("aria-label", `${button.textContent} foto ${index + 1}`);
      button.addEventListener("click", () => {
        if (!input.disabled) openCrop(input, entry, button);
      });
      details.append(button);

      if (entry.crop) {
        const restore = document.createElement("button");
        restore.type = "button";
        restore.className = "photo-edit-button";
        restore.textContent = "Usar original";
        restore.setAttribute("aria-label", `Usar original de la foto ${index + 1}`);
        restore.addEventListener("click", () => {
          if (input.disabled) return;
          entry.file = entry.original;
          delete entry.crop;
          showSelectedPhotos(input, selection);
          preview.querySelector(`[data-crop-index="${index}"]`).focus();
        });
        details.append(restore);
      }
    }
    preview.append(row);
  }
  return selection;
}

// Dibuja en un canvas la parte de la foto elegida para el recorte.
function drawCrop(canvas, image, settings, maxSize) {
  const ratio = Number(settings.ratio);
  const zoom = Number(settings.zoom) / 100;
  const width = Math.min(image.naturalWidth, image.naturalHeight * ratio) / zoom;
  const height = width / ratio;
  const x = (image.naturalWidth - width) * Number(settings.horizontal) / 100;
  const y = (image.naturalHeight - height) * Number(settings.vertical) / 100;
  const scale = Math.min(1, maxSize / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d").drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
}

function encodePhoto(canvas, type) {
  return new Promise(resolve => canvas.toBlob(resolve, type, 0.9));
}

async function croppedPhoto(image, settings, original) {
  const canvas = document.createElement("canvas");
  drawCrop(canvas, image, settings, 1600);
  let blob = await encodePhoto(canvas, original.type);
  if (blob?.size > MAX_PHOTO_BYTES) {
    drawCrop(canvas, image, settings, 1000);
    blob = await encodePhoto(canvas, original.type);
  }
  if (!blob?.size || blob.size > MAX_PHOTO_BYTES) {
    throw new Error("No se pudo guardar el recorte. Intenta de nuevo o usa la foto original.");
  }
  const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[blob.type];
  const name = original.name.replace(/\.[^.]+$/, "");
  return new File([blob], `${name}-recortada.${extension}`, { type: blob.type });
}

async function openCrop(input, entry, trigger) {
  const dialog = document.createElement("dialog");
  dialog.className = "modal photo-crop-dialog";
  dialog.setAttribute("aria-labelledby", "photo-crop-title");
  dialog.innerHTML = `<div class="modal-inner">
    <h2 id="photo-crop-title">Recortar foto</h2>
    <form>
      <p class="modal-intro">Ajusta el encuadre con la vista previa.</p>
      <div class="crop-preview"><canvas role="img" aria-label="Vista previa del recorte"></canvas></div>
      <div class="crop-controls">
        <label>Formato
          <select name="ratio" autofocus>
            <option value="1">Cuadrado</option>
            <option value="1.3333333333333333">Horizontal</option>
            <option value="0.75">Vertical</option>
          </select>
        </label>
        <label>Acercamiento <input type="range" name="zoom" min="100" max="300" value="100"></label>
        <label>Posición horizontal <input type="range" name="horizontal" min="0" max="100" value="50"></label>
        <label>Posición vertical <input type="range" name="vertical" min="0" max="100" value="50"></label>
      </div>
      <p class="modal-error" role="alert" hidden></p>
      <div class="form-footer">
        <button type="button" class="button button-cream" data-cancel>Cancelar</button>
        <button type="submit" class="button button-primary" disabled>Aplicar recorte</button>
      </div>
    </form></div>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form");
  const canvas = form.querySelector("canvas");
  const apply = form.querySelector('button[type="submit"]');
  const error = form.querySelector("[role=alert]");
  const url = URL.createObjectURL(entry.original);
  const image = new Image();
  const showError = (message) => {
    error.hidden = false;
    error.textContent = message;
  };
  dialog.addEventListener("close", () => {
    URL.revokeObjectURL(url);
    dialog.remove();
    const next = input.parentElement?.querySelector(`[data-crop-index="${trigger.dataset.cropIndex}"]`);
    if (next?.isConnected) next.focus();
  }, { once: true });
  form.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
  dialog.showModal();
  image.src = url;
  try {
    await image.decode();
  } catch {
    if (dialog.open) showError("No se pudo abrir esta foto para recortarla.");
    return;
  }
  if (!dialog.open) return;
  if (entry.crop) {
    for (const [key, value] of Object.entries(entry.crop)) form.elements[key].value = value;
  }
  const refresh = () => drawCrop(canvas, image, Object.fromEntries(new FormData(form)), 480);
  refresh();
  form.addEventListener("input", refresh);
  apply.disabled = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    apply.disabled = true;
    error.hidden = true;
    const settings = Object.fromEntries(new FormData(form));
    try {
      const file = await croppedPhoto(image, settings, entry.original);
      if (!dialog.open) return;
      const selection = selectedPhotos(input);
      if (input.isConnected && selection.includes(entry)) {
        entry.crop = settings;
        entry.file = file;
        showSelectedPhotos(input, selection);
      }
      dialog.close();
    } catch {
      showError("No se pudo guardar el recorte. Intenta de nuevo o usa la foto original.");
      apply.disabled = false;
    }
  });
}
