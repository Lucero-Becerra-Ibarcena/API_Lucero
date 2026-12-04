# Alojamiento para usar Huellas en varios dispositivos

La app debe estar alojada una sola vez en Internet. Todos los dispositivos deben abrir la misma dirección de Huellas; no deben ejecutar copias independientes en `localhost`.

## Despliegue inicial

Para mantener la arquitectura actual y sus datos, usa un servicio Node/Express con un disco persistente adjunto. Configura:

- Comando de instalación: `npm install`
- Comando de inicio: `npm start`
- Variable de entorno: `DATA_DIR=/var/data`
- Montaje del disco persistente: `/var/data`
- Una sola instancia del servicio

Por ejemplo, en Render crea un servicio web Node y adjunta un disco persistente con ruta de montaje `/var/data`; los discos persistentes están disponibles en servicios pagos y el disco limita el servicio a una instancia ([documentación de Render](https://render.com/docs/disks)). En otro proveedor, usa el equivalente de almacenamiento persistente.

Con `DATA_DIR`, la app guarda en el disco persistente la base SQLite, los perfiles JSON y las fotos. Si no se configura, durante el desarrollo usa la carpeta local `data/`.

`SQLITE_PATH`, `DOCUMENTS_PATH` y `PHOTOS_DIR` permiten cambiar una ruta específica. Si se configuran, asegúrate de que también apunten al disco persistente.

## Datos que se comparten

- SQLite: cuentas, sesiones, permisos, favoritos, solicitudes, avisos, lugares y reseñas.
- `mascotas-documentos.json`: perfiles de mascotas y su información.
- `uploads/mascotas/`: archivos de fotos.

Al iniciar sesión en otro dispositivo, la API consulta los mismos almacenes y devuelve los datos de esa cuenta. El token de sesión se crea por dispositivo; no hace falta copiarlo entre navegadores. Los favoritos que existían en el navegador antes de esta actualización se importan a la primera cuenta que inicie sesión en ese navegador.

## Migrar los datos locales existentes

El alojamiento comienza con un disco vacío; no recibe automáticamente la carpeta `data/` de esta computadora. Antes de usarlo con cuentas reales:

1. Haz una copia de seguridad de la carpeta `data/` actual.
2. Detén el servidor local antes de preparar una copia consistente de SQLite. Conserva juntos los archivos relacionados con la base SQLite, el JSON de mascotas y la carpeta de fotos.
3. Copia esos datos al disco persistente del servicio, respetando los nombres y subcarpetas.
4. Inicia el servicio con `DATA_DIR=/var/data` y verifica que aparezcan las cuentas, perfiles y fotos existentes.

No subas `data/` a Git ni sincronices la base SQLite mediante una unidad de red. El disco persistente debe pertenecer al servicio que ejecuta la API.

## Límite de esta configuración

SQLite y los archivos locales son una solución sencilla para una primera versión con un único servidor. Mantén copias de seguridad externas. Si se necesita ejecutar varias instancias de la API o crecer en concurrencia, migra los datos a PostgreSQL administrado y las fotos a almacenamiento de objetos.
