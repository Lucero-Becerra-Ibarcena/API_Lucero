# Huellas

Aplicación web y API para registrar, buscar y cuidar mascotas en comunidad. El servidor Express entrega la interfaz y la API desde el mismo origen.

## Requisitos e inicio

- Node.js 22.5 o posterior (usa `node:sqlite`).
- npm.

```bash
npm install
npm start
```

Abre <http://localhost:3000>. Puedes cambiar el puerto con `PORT` y el directorio persistente de datos con `DATA_DIR`. `SQLITE_PATH`, `DOCUMENTS_PATH` y `PHOTOS_DIR` permiten configurar cada almacén por separado.

## Estructura

```text
backend/
  src/
    app.js                 Configura Express, la interfaz y los errores HTTP
    server.js              Inicia el servidor
    index/api.js           Registra los módulos y prefijos de la API
    config/
      database.js          Esquema SQLite y consultas compartidas
      documentos.js        Lectura y escritura de perfiles JSON
    middleware/
      auth.js              Validación de sesiones y permisos
    modules/
      users/routes.js      Registro, sesión y perfil de usuario
      pets/routes.js       Perfiles, búsqueda y estados de mascotas
      contact/routes.js    Solicitudes y permisos para compartir contacto
      places/routes.js     Servicios y puntos del mapa
frontend/
  src/
    index.html             Entrada de la aplicación web
    ayuda.html             Guía de la API
    css/
      styles.css           Variables, colores y componentes visuales
      layout.css           Distribución y adaptación de pantallas
      theme.css            Ajustes de componentes sobre la base visual
    js/
      app.js               Navegación, vistas, formularios y acciones
      api.js               Solicitudes HTTP y sesión local
      ui.js                Tarjetas y elementos reutilizables
      icons.js             Catálogo de iconos SVG
data/                      Almacenes locales (ignorados por Git)
postman/                   Ajustes del espacio de trabajo de Postman
index.js                   Entrada del paquete para importar la aplicación Express
```

`backend/src/index/api.js` es el índice central de rutas: para sumar un área nueva, se crea su módulo bajo `backend/src/modules/` y se registra allí. La interfaz se sirve directamente desde `frontend/src/`, sin un proceso de compilación.

Las hojas de estilo se cargan en orden `styles.css`, `layout.css` y `theme.css`. La última compacta la portada, completa componentes nuevos (fichas sin foto, menú de gestión) y ajusta la legibilidad del texto más chico sin reescribir la base.

## Pantallas

| Pantalla          | URL                 |
| ----------------- | ------------------- |
| Inicio            | `/app/inicio`       |
| Buscar mascotas   | `/app/buscar`       |
| Avisos de pérdida | `/app/avisos`       |
| Adopciones        | `/app/adopcion`     |
| Servicios         | `/app/servicios`    |
| Mis mascotas      | `/app/mascotas`     |
| Ficha pública     | `/app/mascotas/:id` |
| Cuenta y mensajes | `/app/cuenta`       |
| Publicar aviso    | `/app/publicar`     |
| Sobre Huellas     | `/app/sobre`        |

Las rutas `/app/...` cargan la misma aplicación y conservan la pantalla al abrir o recargar un enlace. Los filtros se pueden compartir en la URL, por ejemplo `/app/buscar?q=Luna&localidad=Palermo`.

## Datos

- `data/red-mascotas.sqlite`: cuentas, sesiones, favoritos, responsables, solicitudes, avisos, lugares y reseñas.
- `data/mascotas-documentos.json`: perfiles flexibles de mascotas; se crea al guardar el primer perfil.
- `data/uploads/mascotas/`: fotos cargadas por responsables; se crea al subir la primera imagen.

La base de datos, los perfiles locales y las fotos cargadas se excluyen de Git. En desarrollo se guardan en `data/`; en producción se debe configurar `DATA_DIR` para apuntar a almacenamiento persistente del servidor. La aplicación debe ejecutarse como una sola instancia mientras use SQLite y archivos locales.

## Usar la cuenta en varios dispositivos

Publica el servidor una sola vez en una dirección HTTPS y haz que cada dispositivo abra esa misma dirección. El servidor persiste las cuentas y los cambios; cada dispositivo inicia sesión por separado. Los favoritos de las cuentas también se guardan en la base central.

Para un despliegue inicial, se puede mantener SQLite, los perfiles JSON y las fotos en un disco persistente adjunto al servidor. Configura `DATA_DIR` con la ruta de montaje del disco y no escales el servicio a varias instancias. La guía de despliegue y migración de los datos actuales está en [docs/ALOJAMIENTO.md](docs/ALOJAMIENTO.md).

## API

La guía completa con ejemplos está en <http://localhost:3000/ayuda>. Las rutas principales son:

Para ejecutar las operaciones CRUD desde Postman, consulta la [guía de anotaciones en español](docs/ANOTACIONES_POSTMAN.md), con pasos, cuerpos JSON y autenticación.

| Método           | Ruta                    | Uso                                                |
| ---------------- | ----------------------- | -------------------------------------------------- |
| GET              | `/estado`               | Estado del servidor                                |
| POST             | `/usuarios`             | Crear una cuenta e iniciar sesión                  |
| POST             | `/usuarios/login`       | Iniciar sesión                                     |
| GET/PATCH/DELETE | `/usuarios/me`          | Consultar, editar o eliminar la cuenta              |
| PATCH            | `/usuarios/me/contrasena` | Cambiar la contraseña                              |
| POST             | `/usuarios/logout`      | Cerrar sesión                                      |
| GET              | `/usuarios/me/favoritos` | Consultar favoritos sincronizados de la cuenta    |
| PUT/DELETE        | `/usuarios/me/favoritos/:mascotaId` | Guardar o quitar un favorito             |
| GET/POST         | `/mascotas`             | Buscar perfiles publicados o registrar una mascota |
| GET              | `/mascotas/propias`     | Listar perfiles propios y compartidos              |
| POST             | `/mascotas/:id/fotos`   | Subir una foto JPG, PNG o WebP                      |
| GET              | `/mascotas/:id/fotos/:nombre` | Consultar foto según permisos del perfil        |
| PUT              | `/mascotas/:id`         | Editar un perfil                                     |
| PATCH            | `/mascotas/:id/estado`  | Cambiar el estado                                    |
| DELETE           | `/mascotas/:id`         | Eliminar un perfil                                   |
| POST/GET/DELETE  | `/contacto/solicitudes` | Enviar, consultar o cancelar solicitudes pendientes |
| GET/POST         | `/lugares`              | Consultar o agregar servicios                      |
| GET/PUT/DELETE   | `/lugares/:id`          | Consultar, editar o eliminar un servicio propio     |

Las rutas privadas requieren `Authorization: Bearer <token>`. Los perfiles públicos no exponen datos privados como coordenadas exactas, teléfono, email ni información médica restringida.
