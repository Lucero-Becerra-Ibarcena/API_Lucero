     # Anotaciones del proyecto: CRUD con Postman

Esta guía explica cómo enviar solicitudes a la API de Huellas desde Postman. Los ejemplos usan principalmente **servicios** para probar el ciclo CRUD completo.

La [colección y el entorno de Postman](../postman/README.md) permiten ejecutar una prueba de todas las rutas con datos aislados y guardar automáticamente los tokens y los IDs de prueba.

## Qué significa CRUD

- **Create (crear):** `POST`
- **Read (consultar o buscar):** `GET`
- **Update (editar):** `PUT` o `PATCH`
- **Delete (borrar):** `DELETE`

La API no usa un prefijo `/api`. Por ejemplo, la ruta de servicios es `/lugares`, no `/api/lugares`.

## Iniciar el proyecto

Abre una terminal en la carpeta principal del proyecto y ejecuta:

```bash
npm start
```

El servidor queda disponible en `http://localhost:3000`. Déjalo abierto mientras usas Postman. Comprueba la conexión con:

```text
GET http://localhost:3000/estado
```

La respuesta esperada es `200 OK`.

## Preparar Postman

Puedes crear un entorno con estas variables:

| Variable | Valor inicial | Para qué sirve |
| --- | --- | --- |
| `baseUrl` | `http://localhost:3000` | Dirección local del servidor |
| `token` | vacío | Sesión de la cuenta |
| `idLugar` | vacío | Identificador del servicio de prueba |

En las solicitudes con cuerpo, elige **Cuerpo → sin procesar → JSON**. Postman debe enviar el encabezado `Content-Type: application/json`.

## Iniciar sesión y obtener el token

Crear, editar o borrar servicios requiere una cuenta autenticada. Si todavía no tienes una cuenta de prueba, crea una:

```text
POST {{baseUrl}}/usuarios
```

```json
{
  "nombre": "Usuario de Postman",
  "email": "usuario.postman@example.com",
  "contrasena": "ClaveTemporal123!",
  "localidad": "CABA",
  "pais": "Argentina"
}
```

La contraseña debe tener entre 15 y 128 caracteres y el email debe ser único. Si el email ya existe, inicia sesión en su lugar:

```text
POST {{baseUrl}}/usuarios/login
```

```json
{
  "email": "usuario.postman@example.com",
  "contrasena": "ClaveTemporal123!"
}
```

En la respuesta, copia `sesion.token` a la variable `token`. En Postman, para las solicitudes protegidas, selecciona **Autorización → Token de portador** y escribe `{{token}}`.

El registro, el inicio de sesión y `GET /usuarios/me` muestran `usuario.creadoEn` y `usuario.editadoEn`. La fecha de edición se registra al actualizar el perfil o cambiar la contraseña. Aparece como `null` hasta que se registra una edición. El objeto `sesion` muestra `creadoEn` y `venceEn` para la sesión actual. Las fechas se envían en formato ISO 8601, en UTC.

El registro responde `201 Created`; el inicio de sesión responde `200 OK`.

## Flujos funcionales de mascotas y avisos

En Huellas, el perfil describe a la mascota y su situación actual. Los reportes registran hechos puntuales: pérdida, encuentro o peligro. La adopción es un estado del perfil; el interés en adoptar es una solicitud de contacto.

### Registrar una mascota

```text
POST {{baseUrl}}/mascotas
```

Incluye el token. Solo son obligatorios el nombre y la especie; el perfil queda privado al crearse.

```json
{
  "nombre": "Luna",
  "especie": "Perro",
  "raza": "Mestiza",
  "edad": 3,
  "sexo": "Hembra",
  "descripcion": "Tiene una mancha blanca en el pecho.",
  "ubicacion": {
    "localidad": "CABA",
    "provincia": "Ciudad Autónoma de Buenos Aires",
    "pais": "Argentina"
  }
}
```

La respuesta contiene el `id` de la mascota. Guárdalo para editar el perfil o cambiar su estado. Para ver tus perfiles, usa `GET {{baseUrl}}/mascotas/propias` con el token. Si ya sabes dónde está, puedes indicar el estado al crearla: agrega `"estado": "en_refugio"` o `"estado": "en_transito"` al mismo cuerpo. Sin estado, se crea como `registrada`.

| Estado | Uso |
| --- | --- |
| `registrada` | Perfil básico, todavía sin oferta pública |
| `en_adopcion` | Busca familia; el perfil se publica |
| `en_refugio` | Actualmente está bajo cuidado de un refugio |
| `en_transito` | Actualmente vive temporalmente con una familia de tránsito |
| `adoptada` | La adopción terminó; el perfil sale de las búsquedas públicas |

El estado dice qué situación tiene la mascota. El rol `refugio` o `transito` identifica a una persona colaboradora. Para invitar una cuenta existente, usa `POST {{baseUrl}}/mascotas/{{idMascota}}/responsables` con `{"email":"persona@example.com","rol":"transito"}` o `rol: "refugio"`. La persona invitada debe aceptar antes de acceder al perfil. Quien crea el perfil queda como responsable principal.

La persona invitada acepta con su propio token mediante `POST {{baseUrl}}/mascotas/{{idMascota}}/responsables/aceptar`. Una vez aceptada, puede consultar el perfil en `GET {{baseUrl}}/mascotas/propias`.

Por ejemplo, el mismo alta puede registrar una mascota en tránsito:

```json
{
  "nombre": "Luna",
  "especie": "Perro",
  "estado": "en_transito"
}
```

Usa `"estado": "en_refugio"` si el animal está en un refugio.

### Ofrecer una mascota en adopción o marcarla como adoptada

Para publicar un perfil que busca familia, cambia el estado:

```text
PATCH {{baseUrl}}/mascotas/{{idMascota}}/estado
```

```json
{
  "estado": "en_adopcion"
}
```

La API publica el perfil. Una persona interesada envía `POST {{baseUrl}}/contacto/solicitudes` con `tipo: "adopcion"` y un mensaje. El responsable acepta o rechaza la solicitud y decide si comparte su contacto. Aceptarla no marca automáticamente la mascota como adoptada: cuando la adopción se completa, el responsable envía `{"estado":"adoptada"}` a la misma ruta. Si hay un aviso de pérdida abierto, primero hay que resolverlo o cancelarlo.

La solicitud incluye `mascotaId`, `tipo` y `mensaje`. El responsable la responde en `PATCH {{baseUrl}}/contacto/solicitudes/{{idSolicitud}}` con `{"decision":"aceptar","compartirContacto":false}` o la rechaza con `decision: "rechazar"`.

```json
{
  "mascotaId": "ID_DE_MASCOTA",
  "tipo": "adopcion",
  "mensaje": "Quiero adoptarla. Vivo en un departamento y tengo experiencia con perros."
}
```

### Avisar que una mascota está perdida

Solo una persona que administra el perfil puede publicar el aviso:

```text
POST {{baseUrl}}/mascotas/{{idMascota}}/reportes/perdida
```

```json
{
  "fecha": "2026-11-30T18:30:00-03:00",
  "localidad": "Palermo",
  "provincia": "Ciudad Autónoma de Buenos Aires",
  "pais": "Argentina",
  "descripcion": "Se perdió cerca de Plaza Italia. Lleva collar azul y responde al nombre Luna.",
  "latitud": -34.5805,
  "longitud": -58.4203
}
```

La localidad y una descripción de al menos 10 caracteres son obligatorias. Las coordenadas son opcionales, pero deben enviarse juntas. El perfil se publica con sus datos públicos y el aviso queda abierto. Las coordenadas exactas solo aparecen al responsable; las búsquedas públicas muestran la zona general.

Si el perfil figura como `adoptada`, primero cambia su estado a `registrada` para poder publicar una pérdida.

La respuesta es el perfil actualizado. El identificador del aviso queda en `reportePerdida.reporteId`.

Busca casos abiertos con `GET {{baseUrl}}/reportes?tipo=perdida` o `GET {{baseUrl}}/mascotas?estado=perdida`. Para cerrar el aviso cuando la mascota aparece, usa el `reporteId` de la respuesta:

```text
PATCH {{baseUrl}}/reportes/{{idReporte}}/estado
```

```json
{
  "estado": "resuelto"
}
```

También se puede usar `cancelado` si el aviso se publicó por error. Solo el creador del aviso o una persona que administra la mascota puede cerrarlo.

### Registrar un animal encontrado o en peligro

Usa `POST {{baseUrl}}/reportes` con el token. No hace falta que exista un perfil de esa mascota. Si ya conoces un perfil, agrega su `mascotaId` para relacionar el aviso.

```json
{
  "tipo": "en_peligro",
  "mascotaId": "ID_DE_MASCOTA_OPCIONAL",
  "especie": "Perro",
  "descripcion": "Está herido y no puede apoyar una pata. Se encuentra junto a la entrada norte del parque.",
  "localidad": "Palermo",
  "provincia": "Ciudad Autónoma de Buenos Aires",
  "pais": "Argentina",
  "referenciaUbicacion": "Entrada norte del parque, junto a la fuente",
  "fechaHecho": "2026-11-30T18:30:00-03:00",
  "latitud": -34.5805,
  "longitud": -58.4203
}
```

`tipo` puede ser `encontrada` para un animal hallado o `en_peligro` para una situación de riesgo. Especie, localidad y descripción son obligatorias; la descripción debe tener entre 10 y 1500 caracteres. También se pueden filtrar los avisos con `GET {{baseUrl}}/reportes?tipo=encontrada`, `GET {{baseUrl}}/reportes?tipo=en_peligro` o por localidad. Las coordenadas exactas solo son visibles para quien creó el reporte y para responsables de un perfil relacionado.

Quien quiera ayudar envía `POST {{baseUrl}}/contacto/reportes/solicitudes` con `reporteId` y un mensaje. El reportante responde con `PATCH {{baseUrl}}/contacto/reportes/solicitudes/{{idSolicitud}}`; solo se comparte su email y teléfono si acepta y autoriza el contacto. El creador consulta sus reportes con `GET {{baseUrl}}/reportes/mios` y cierra el caso con `PATCH /reportes/{{idReporte}}/estado`. Al cerrarlo, las solicitudes abiertas se rechazan y el contacto autorizado se revoca.

```json
{
  "reporteId": 42,
  "mensaje": "Puedo acercarme al parque y ayudar. ¿Me confirma el punto exacto?"
}
```

`referenciaUbicacion` es pública: describe un punto de referencia, no un domicilio particular ni datos personales.

La creación responde con `201 Created` y devuelve `reporte.id`, que se usa para consultar o cerrar ese aviso.

## Probar el CRUD de servicios

Usa un servicio propio de prueba para editarlo y eliminarlo. Los seis servicios iniciales de CABA sirven para consultar el listado y el mapa, pero no pertenecen a tu cuenta y no se pueden editar ni borrar con ella.

### 1. Crear un servicio

```text
POST {{baseUrl}}/lugares
```

Incluye el token y envía este cuerpo:

```json
{
  "nombre": "Lugar de prueba Postman",
  "categoria": "tienda",
  "descripcion": "Registro temporal para comprobar el CRUD",
  "direccion": "Av. de prueba 123",
  "localidad": "CABA",
  "provincia": "Ciudad Autónoma de Buenos Aires",
  "pais": "Argentina",
  "telefono": "",
  "email": "",
  "latitud": -34.6037,
  "longitud": -58.3816,
  "guardia": false
}
```

La respuesta esperada es `201 Created`. Copia el `id` devuelto a la variable `idLugar`.

Las categorías aceptadas son: `veterinaria`, `guardia`, `tienda`, `peluqueria`, `refugio`, `guarderia`, `escuela`, `perrera`, `parque`, `pet_friendly` y `otro`. El nombre, categoría, localidad, país y coordenadas son obligatorios. `guardia` debe ser `true` o `false`.

### 2. Consultar los servicios

El listado es público y no requiere token:

```text
GET {{baseUrl}}/lugares?localidad=CABA
```

Para consultar solo el registro creado:

```text
GET {{baseUrl}}/lugares/{{idLugar}}
```

Ambas respuestas esperadas son `200 OK`. En el listado deben aparecer los servicios iniciales y el servicio de prueba.

### 3. Editar el servicio propio

```text
PUT {{baseUrl}}/lugares/{{idLugar}}
```

Incluye el token. Se pueden enviar solo los campos que quieras cambiar; por ejemplo:

```json
{
  "descripcion": "Descripción modificada desde Postman"
}
```

La respuesta esperada es `200 OK` y debe mostrar la descripción nueva.

### 4. Borrar el servicio propio

```text
DELETE {{baseUrl}}/lugares/{{idLugar}}
```

Incluye el token. La respuesta esperada es `200 OK` con un mensaje de confirmación. Repite el `GET` individual: debería devolver `404 Not Found`.

## Rutas CRUD de otras áreas

Las rutas de escritura requieren token, salvo el registro de cuenta y el inicio de sesión.

| Área | Método y ruta | Operación |
| --- | --- | --- |
| Cuenta | `POST /usuarios` | Crear cuenta e iniciar sesión |
| Cuenta | `POST /usuarios/login` | Iniciar sesión |
| Cuenta | `GET /usuarios/me` | Consultar la cuenta propia |
| Cuenta | `PATCH /usuarios/me` | Editar datos propios |
| Cuenta | `DELETE /usuarios/me` | Borrar la cuenta propia |
| Mascotas | `GET /mascotas` | Buscar perfiles publicados |
| Mascotas | `GET /mascotas/propias` | Consultar perfiles propios y compartidos |
| Mascotas | `POST /mascotas` | Crear un perfil |
| Mascotas | `PUT /mascotas/:id` | Editar un perfil autorizado |
| Mascotas | `PATCH /mascotas/:id/estado` | Ofrecer en adopción o marcar como adoptada |
| Mascotas | `POST /mascotas/:id/reportes/perdida` | Publicar un aviso de pérdida |
| Mascotas | `DELETE /mascotas/:id` | Borrar un perfil autorizado |
| Reportes | `GET /reportes` | Buscar avisos abiertos |
| Reportes | `GET /reportes/mios` | Consultar avisos propios y sus coordenadas privadas |
| Reportes | `GET /reportes/:id` | Consultar un aviso; los permisos habilitan coordenadas privadas |
| Reportes | `POST /reportes` | Registrar un animal encontrado o en peligro |
| Reportes | `PATCH /reportes/:id/estado` | Resolver o cancelar un aviso |
| Contacto | `POST /contacto/solicitudes` | Consultar, pedir adopción o informar un avistamiento |
| Contacto | `POST /contacto/reportes/solicitudes` | Ofrecer ayuda a quien creó un reporte |
| Contacto | `GET /contacto/reportes/solicitudes` | Consultar solicitudes de ayuda propias y recibidas |
| Servicios | `GET /lugares` o `GET /lugares/:id` | Consultar servicios |
| Servicios | `POST /lugares` | Agregar un servicio |
| Servicios | `PUT /lugares/:id` | Editar un servicio propio |
| Servicios | `DELETE /lugares/:id` | Borrar un servicio propio |

En las rutas que muestran `:id`, reemplaza ese texto por el identificador real. Para `GET /mascotas/propias`, agrega el token; `GET /mascotas` solo muestra perfiles publicados.

**Precaución:** `DELETE /usuarios/me` elimina la cuenta. Para probarlo, utiliza una cuenta descartable, incluye el token y envía la contraseña actual en el cuerpo:

```json
{
  "contrasena": "ClaveTemporal123!"
}
```

## Reseñas de servicios

Las reseñas de Huellas son distintas de las reseñas de Google. Para probarlas, consulta primero un servicio y usa su identificador:

| Método y ruta | Operación | Autenticación |
| --- | --- | --- |
| `GET /lugares/:id/resenas` | Consultar reseñas | No requerida |
| `POST /lugares/:id/resenas` | Crear una reseña propia | Requerida |
| `PUT /lugares/:id/resenas/:resenaId` | Editar la reseña propia | Requerida |
| `DELETE /lugares/:id/resenas/:resenaId` | Borrar la reseña propia | Requerida |

Ejemplo para crear una reseña:

```json
{
  "puntuacion": 5,
  "comentario": "Buena atención y explicaron claramente el tratamiento."
}
```

La puntuación debe ser un número del 1 al 5. Una cuenta puede publicar una reseña por servicio; la respuesta de consulta incluye `miResena.id`, que sirve como `:resenaId` para editar o borrar la propia.

## Respuestas de error habituales

| Código | Qué revisar |
| --- | --- |
| `400` — Solicitud incorrecta | El cuerpo JSON, una categoría, un campo o una coordenada no es válido |
| `401` — No autenticado | Falta el token o venció la sesión |
| `403` — Sin permiso | El registro pertenece a otra cuenta o no tiene creador asignado |
| `404` — No encontrado | El identificador no existe o el registro ya fue borrado |
| `409` — Conflicto | El email ya está registrado o ya existe una reseña propia para ese servicio |

La guía web de la API también está disponible en `http://localhost:3000/ayuda`.
