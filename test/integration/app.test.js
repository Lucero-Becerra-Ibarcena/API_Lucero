import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Las pruebas envían solicitudes HTTP a la aplicación con datos temporales.
test("registro, sesión y CRUD de servicios", async (t) => {
  const directorio = await mkdtemp(join(tmpdir(), "huellas-test-"));
  process.env.SQLITE_PATH = join(directorio, "pruebas.sqlite");
  process.env.DOCUMENTS_PATH = join(directorio, "mascotas.json");
  process.env.PHOTOS_DIR = join(directorio, "fotos");
  process.env.NODE_ENV = "test";
  process.env.HUELLAS_APP_URL = "http://127.0.0.1:3000";
  process.env.HUELLAS_MAIL_PREVIEW = "1";

  const { default: app } = await import("../../backend/src/app.js");
  const { db } = await import("../../backend/src/infrastructure/database.js");
  const servidor = app.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  t.after(async () => {
    await new Promise((resolve, reject) =>
      servidor.close((error) => (error ? reject(error) : resolve())),
    );
    db.close();
    await rm(directorio, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${servidor.address().port}`;
  async function solicitar(ruta, { metodo = "GET", token, cuerpo } = {}) {
    const respuesta = await fetch(`${baseUrl}${ruta}`, {
      method: metodo,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cuerpo ? { "Content-Type": "application/json" } : {}),
      },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    });
    return {
      estado: respuesta.status,
      datos: respuesta.status === 204 ? null : await respuesta.json(),
    };
  }

  const sinSesion = await solicitar("/usuarios/me");
  assert.equal(sinSesion.estado, 401);

  const claveCorta = await solicitar("/usuarios", {
    metodo: "POST",
    cuerpo: {
      nombre: "Cuenta incompleta",
      email: "corta@example.com",
      contrasena: "Corta1234!",
    },
  });
  assert.equal(claveCorta.estado, 400);
  assert.match(claveCorta.datos.mensaje, /15 y 128/);

  const alta = await solicitar("/usuarios", {
    metodo: "POST",
    cuerpo: {
      nombre: "Cuenta de prueba",
      email: "prueba@example.com",
      contrasena: "ClaveDePrueba123!",
      localidad: "CABA",
      pais: "Argentina",
    },
  });
  assert.equal(alta.estado, 201);
  let token = alta.datos.sesion.token;
  assert.ok(token);
  const creadoEn = alta.datos.usuario.creadoEn;
  assert.equal(new Date(creadoEn).toISOString(), creadoEn);
  assert.equal(alta.datos.usuario.editadoEn, null);
  const { creadoEn: sesionCreadaEn, venceEn } = alta.datos.sesion;
  assert.equal(Date.parse(venceEn) - Date.parse(sesionCreadaEn), 7 * 86_400_000);

  const perfil = await solicitar("/usuarios/me", { token });
  assert.equal(perfil.estado, 200);
  assert.equal(perfil.datos.usuario.email, "prueba@example.com");
  assert.equal(perfil.datos.usuario.creadoEn, creadoEn);
  assert.equal(perfil.datos.usuario.editadoEn, null);
  assert.deepEqual(perfil.datos.sesion, { creadoEn: sesionCreadaEn, venceEn });

  const perfilEditado = await solicitar("/usuarios/me", {
    metodo: "PATCH",
    token,
    cuerpo: { localidad: "La Plata" },
  });
  assert.equal(perfilEditado.estado, 200);
  assert.equal(perfilEditado.datos.usuario.creadoEn, creadoEn);
  const edicionPerfil = perfilEditado.datos.usuario.editadoEn;
  assert.equal(new Date(edicionPerfil).toISOString(), edicionPerfil);
  const perfilPublico = await solicitar(`/usuarios/${alta.datos.usuario.id}`);
  assert.deepEqual(perfilPublico.datos.usuario, { id: alta.datos.usuario.id });

  for (const ruta of [
    "/mascotas",
    "/mascotas/propias",
    "/reportes",
    "/reportes/mios",
    "/contacto/solicitudes",
    "/contacto/reportes/solicitudes",
    "/usuarios/me/favoritos",
  ]) {
    const respuesta = await solicitar(ruta, { token });
    assert.equal(respuesta.estado, 200, `${ruta} responde correctamente`);
  }

  const cambioPerfil = await solicitar("/usuarios/me", {
    metodo: "PATCH",
    token,
    cuerpo: { localidad: "La Plata" },
  });
  assert.equal(cambioPerfil.estado, 200);
  assert.equal(cambioPerfil.datos.usuario.localidad, "La Plata");

  const favorito = await solicitar("/usuarios/me/favoritos/mascota-de-prueba", {
    metodo: "PUT",
    token,
  });
  assert.equal(favorito.estado, 204);
  const favoritoGuardado = await solicitar("/usuarios/me/favoritos", { token });
  assert.deepEqual(favoritoGuardado.datos.mascotaIds, ["mascota-de-prueba"]);
  assert.equal(
    (
      await solicitar("/usuarios/me/favoritos/mascota-de-prueba", {
        metodo: "DELETE",
        token,
      })
    ).estado,
    204,
  );

  const altaMascota = await solicitar("/mascotas", {
    metodo: "POST",
    token,
    cuerpo: { nombre: "Mora", especie: "Perro", publicar: true },
  });
  assert.equal(altaMascota.estado, 201);
  const idMascota = altaMascota.datos.id;
  const edicionMascota = await solicitar(`/mascotas/${idMascota}`, {
    metodo: "PUT",
    token,
    cuerpo: { raza: "Mestiza" },
  });
  assert.equal(edicionMascota.estado, 200);
  const cambioEstado = await solicitar(`/mascotas/${idMascota}/estado`, {
    metodo: "PATCH",
    token,
    cuerpo: { estado: "en_adopcion" },
  });
  assert.equal(cambioEstado.estado, 200);
  assert.equal(
    (
      await solicitar(`/mascotas/${idMascota}`, { token })
    ).datos.estado,
    "en_adopcion",
  );

  const altaLugar = await solicitar("/lugares", {
    metodo: "POST",
    token,
    cuerpo: {
      nombre: "Veterinaria de prueba",
      categoria: "veterinaria",
      descripcion: "Lugar creado por la prueba de integración",
      localidad: "CABA",
      pais: "Argentina",
      latitud: -34.6037,
      longitud: -58.3816,
    },
  });
  assert.equal(altaLugar.estado, 201);
  const id = altaLugar.datos.id;

  const marcarLugar = await solicitar(
    `/usuarios/me/lugares-guardados/${id}`,
    { metodo: "PUT", token },
  );
  assert.equal(marcarLugar.estado, 204);
  const lugaresGuardados = await solicitar(
    "/usuarios/me/lugares-guardados",
    { token },
  );
  assert.deepEqual(lugaresGuardados.datos.lugarIds, [id]);
  assert.equal(
    (
      await solicitar(`/usuarios/me/lugares-guardados/${id}`, {
        metodo: "DELETE",
        token,
      })
    ).estado,
    204,
  );
  const importarLugaresGuardados = await solicitar(
    "/usuarios/me/lugares-guardados",
    { metodo: "POST", token, cuerpo: { lugarIds: [String(id), String(id)] } },
  );
  assert.deepEqual(importarLugaresGuardados.datos.lugarIds, [id]);

  const consulta = await solicitar(`/lugares/${id}`, { token });
  assert.equal(consulta.estado, 200);

  const edicion = await solicitar(`/lugares/${id}`, {
    metodo: "PUT",
    token,
    cuerpo: { descripcion: "Descripción editada" },
  });
  assert.equal(edicion.estado, 200);
  assert.equal(edicion.datos.descripcion, "Descripción editada");

  const nuevaResena = await solicitar(`/lugares/${id}/resenas`, {
    metodo: "POST",
    token,
    cuerpo: { puntuacion: 5, comentario: "Atención de prueba" },
  });
  assert.equal(nuevaResena.estado, 201);
  const edicionResena = await solicitar(
    `/lugares/${id}/resenas/${nuevaResena.datos.id}`,
    {
      metodo: "PUT",
      token,
      cuerpo: { puntuacion: 4, comentario: "Reseña actualizada" },
    },
  );
  assert.equal(edicionResena.estado, 200);
  assert.equal(
    (
      await solicitar(`/lugares/${id}/resenas/${nuevaResena.datos.id}`, {
        metodo: "DELETE",
        token,
      })
    ).estado,
    200,
  );

  const borrado = await solicitar(`/lugares/${id}`, {
    metodo: "DELETE",
    token,
  });
  assert.equal(borrado.estado, 200);
  assert.equal((await solicitar(`/lugares/${id}`)).estado, 404);
  assert.deepEqual(
    (await solicitar("/usuarios/me/lugares-guardados", { token })).datos
      .lugarIds,
    [],
  );

  const borradoMascota = await solicitar(`/mascotas/${idMascota}`, {
    metodo: "DELETE",
    token,
  });
  assert.equal(borradoMascota.estado, 200);
  assert.equal((await solicitar(`/mascotas/${idMascota}`)).estado, 404);

  const cambioContrasena = await solicitar("/usuarios/me/contrasena", {
    metodo: "PATCH",
    token,
    cuerpo: {
      contrasenaActual: "ClaveDePrueba123!",
      nuevaContrasena: "ClaveNuevaDePrueba456!",
    },
  });
  assert.equal(cambioContrasena.estado, 200);
  assert.notEqual(cambioContrasena.datos.sesion.token, token);
  assert.equal(cambioContrasena.datos.usuario.creadoEn, creadoEn);
  const edicionContrasena = cambioContrasena.datos.usuario.editadoEn;
  assert.ok(edicionContrasena > edicionPerfil);
  assert.equal((await solicitar("/usuarios/me", { token })).estado, 401);
  token = cambioContrasena.datos.sesion.token;
  const perfilConNuevaSesion = await solicitar("/usuarios/me", { token });
  assert.equal(perfilConNuevaSesion.estado, 200);
  assert.equal(perfilConNuevaSesion.datos.usuario.editadoEn, edicionContrasena);
  assert.deepEqual(perfilConNuevaSesion.datos.sesion, {
    creadoEn: cambioContrasena.datos.sesion.creadoEn,
    venceEn: cambioContrasena.datos.sesion.venceEn,
  });

  const loginAnterior = await solicitar("/usuarios/login", {
    metodo: "POST",
    cuerpo: {
      email: "prueba@example.com",
      contrasena: "ClaveDePrueba123!",
    },
  });
  assert.equal(loginAnterior.estado, 401);

  const login = await solicitar("/usuarios/login", {
    metodo: "POST",
    cuerpo: {
      email: "PRUEBA@example.com",
      contrasena: "ClaveNuevaDePrueba456!",
    },
  });
  assert.equal(login.estado, 200);
  assert.ok(login.datos.sesion.token);
  assert.equal(login.datos.usuario.editadoEn, edicionContrasena);

  const correos = [];
  t.mock.method(console, "info", mensaje => correos.push(mensaje));
  const pedirEnlace = (email) => solicitar("/usuarios/recuperar-contrasena", {
    metodo: "POST",
    cuerpo: { email },
  });
  const esperaCorreo = () => new Promise(resolve => setImmediate(resolve));
  const extraerEnlace = () => new URL(correos.at(-1).match(/http:\/\/[^\s]+/)[0]);
  const claveRestablecida = "Clave recuperada de prueba!";
  const restablecer = (enlace) => solicitar("/usuarios/restablecer-contrasena", {
    metodo: "POST",
    cuerpo: {
      token: new URLSearchParams(enlace.hash.slice(1)).get("token"),
      nuevaContrasena: claveRestablecida,
    },
  });

  const recuperacion = await pedirEnlace("PRUEBA@example.com");
  assert.equal(recuperacion.estado, 202);
  assert.deepEqual(await pedirEnlace("sin-cuenta@example.com"), recuperacion);
  assert.deepEqual(await pedirEnlace("prueba@example.com"), recuperacion);
  await esperaCorreo();
  assert.equal(correos.length, 1);
  const enlaceVencido = extraerEnlace();
  assert.equal(enlaceVencido.pathname, "/app/restablecer-contrasena");
  assert.equal(enlaceVencido.search, "");
  const paginaReset = await fetch(baseUrl + enlaceVencido.pathname);
  assert.equal(paginaReset.headers.get("Referrer-Policy"), "no-referrer");
  assert.match(await paginaReset.text(), /Restablecer contraseña/);

  db.prepare("UPDATE recuperaciones_contrasena SET solicitado_en = 0, vence_en = 0").run();
  assert.equal((await restablecer(enlaceVencido)).estado, 400);
  assert.equal((await solicitar("/usuarios/me", { token })).estado, 200);
  assert.equal((await pedirEnlace("prueba@example.com")).estado, 202);
  await esperaCorreo();
  assert.equal(correos.length, 2);
  const enlaceValido = extraerEnlace();
  assert.equal((await restablecer(enlaceValido)).estado, 200);
  assert.equal((await restablecer(enlaceValido)).estado, 400);
  assert.equal((await solicitar("/usuarios/me", { token })).estado, 401);
  assert.equal((await solicitar("/usuarios/me", { token: login.datos.sesion.token })).estado, 401);
  assert.equal((await solicitar("/usuarios/login", {
    metodo: "POST",
    cuerpo: { email: "prueba@example.com", contrasena: "ClaveNuevaDePrueba456!" },
  })).estado, 401);
  assert.equal((await solicitar("/usuarios/login", {
    metodo: "POST",
    cuerpo: { email: "prueba@example.com", contrasena: claveRestablecida },
  })).estado, 200);
});
