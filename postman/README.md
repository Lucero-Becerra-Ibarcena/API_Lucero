# Probar Huellas con Postman

## Importar la colección y el entorno

1. Desde la raíz del proyecto, verifica que tengas Node.js 22.5 o superior. Si falta la carpeta `node_modules`, ejecuta `npm ci`.
2. En Postman Desktop, usa **Import** para importar `Huellas API.postman_collection.json` y `Huellas Local.postman_environment.json`.
3. Selecciona el entorno **Huellas local**. Para la prueba completa, sus valores iniciales alcanzan.

## Ejecutar la prueba completa

1. Desde la raíz del proyecto, ejecuta `node postman/iniciar-pruebas.mjs`. La API de prueba escucha en `http://127.0.0.1:3001` y usa archivos temporales para la base, los perfiles y las fotos. Si el puerto está ocupado, ejecuta `node postman/iniciar-pruebas.mjs 3002` y actualiza `baseUrl` en Postman.
2. En **Settings → General → Working directory**, selecciona la raíz del proyecto, la carpeta que contiene `package.json`. Así Postman encuentra `postman/fixtures/mascota-prueba.png`. Si **Subir foto PNG** muestra el archivo sin seleccionar, abre su pestaña **Body → binary**, elige ese PNG y guarda la solicitud. [Configuración del directorio de trabajo](https://learning.postman.com/v11/docs/getting-started/installation/settings#working-directory)
3. En la colección **Huellas API**, abre el menú de la carpeta **Prueba completa** y selecciona **Run folder**. Confirma que el entorno sea **Huellas local** y ejecuta la carpeta en el orden indicado. La primera solicitud genera dos cuentas ficticias con correos `@example.com`. La colección guarda los tokens e identificadores a medida que avanza y elimina los registros de prueba al final.
4. Comprueba que las pruebas pasen. La carpeta verifica también respuestas de error esperadas, como `401` al intentar entrar con la contraseña anterior y `403` al pedir un contacto cuyo permiso se revocó. Si una solicitud recibe un estado distinto del esperado, la ejecución se detiene para que puedas revisar ese resultado. Corregido el problema, puedes volver a ejecutar la carpeta desde el principio.
5. Presiona **Ctrl+C** en la terminal del servidor de prueba para detenerlo y limpiar el almacenamiento temporal, incluso si la ejecución se interrumpió antes de llegar a la última solicitud.

La carpeta recorre usuarios, autenticación, perfiles, mascotas, fotos, favoritos, responsables, reportes, solicitudes de contacto, lugares y reseñas. Incluye las rutas de estado, ayuda y entrada a la app. Puedes abrir cada solicitud para ver su método, URL, encabezados, cuerpo y pruebas.

## Entrar con tu cuenta de Huellas en la API habitual

1. Inicia tu API habitual con `npm start` y confirma que `baseUrlCuenta` apunta a ella. Por defecto usa `http://localhost:3000`.
2. En el entorno **Huellas local**, completa los valores locales de `email` y `contrasena` con los de tu cuenta de Huellas.
3. En **Mi cuenta local**, ejecuta **Iniciar sesión**. Envía `POST /usuarios/login`. Cuando responde `200 OK`, guarda `tokenCuenta` para **Ver mi perfil**, **Cambiar contraseña** y **Cerrar sesión**.
4. Para cambiar la contraseña, completa `nuevaContrasena` con una clave de entre 15 y 128 caracteres y ejecuta **Cambiar contraseña**. La solicitud actualiza la clave y el token guardados en el entorno.

Usa **Prueba completa** en el servidor aislado, porque la carpeta crea, modifica y elimina datos. **Mi cuenta local** apunta a tu API habitual y se usa con **Send** en cada solicitud.

## Ejecutar desde la terminal

Con el servidor de prueba en marcha, ejecuta esto desde la raíz del proyecto si tienes Newman instalado. [Referencia de opciones de Newman](https://learning.postman.com/docs/collections/using-newman-cli/newman-options)

```powershell
newman run "postman/Huellas API.postman_collection.json" -e "postman/Huellas Local.postman_environment.json" --folder "Prueba completa" --working-dir "." --bail
```
