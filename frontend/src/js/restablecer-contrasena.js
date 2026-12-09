import { api, clearSession } from "./api.js";
import { togglePassword } from "./password-fields.js";

// Lee del enlace el token que autoriza el cambio de contraseña.
const token = new URLSearchParams(location.hash.slice(1)).get("token");
history.replaceState(null, "", location.pathname);

const form = document.querySelector("#reset-form");
const error = document.querySelector("#reset-error");
const toggle = form.querySelector(".password-toggle");
const submit = form.querySelector('button[type="submit"]');

if (!token) {
  document.querySelector("#missing-link").hidden = false;
} else {
  form.hidden = false;
  toggle.addEventListener("click", () => togglePassword(toggle));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.hidden = true;
    const { nuevaContrasena, confirmacion } = Object.fromEntries(new FormData(form));
    if (nuevaContrasena !== confirmacion) {
      error.textContent = "Las contraseñas no coinciden.";
      error.hidden = false;
      return;
    }
    submit.disabled = true;
    try {
      await api("/usuarios/restablecer-contrasena", {
        method: "POST",
        body: JSON.stringify({ token, nuevaContrasena }),
      });
      clearSession();
      location.replace("/?acceso=restablecido");
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
      submit.disabled = false;
    }
  });
}
