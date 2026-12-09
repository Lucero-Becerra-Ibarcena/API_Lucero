// Alterna la visibilidad de la contraseña sin modificar lo escrito.
export function togglePassword(button) {
  const input = document.getElementById(button.getAttribute("aria-controls"));
  const showing = input.type === "password";
  input.type = showing ? "text" : "password";
  button.textContent = showing ? "Ocultar" : "Mostrar";
  button.setAttribute("aria-label", showing ? "Ocultar contraseña" : "Mostrar contraseña");
}
