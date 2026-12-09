import { Router } from "express";
import contactRoutes from "../features/contact/routes.js";
import petRoutes from "../features/pets/routes.js";
import placeRoutes from "../features/places/routes.js";
import reportRoutes from "../features/reports/routes.js";
import userRoutes from "../features/users/routes.js";

// Express combina el prefijo con la ruta interna. Por ejemplo, /mascotas + /:id.
const apiRoutes = Router();

apiRoutes.use("/usuarios", userRoutes);
apiRoutes.use("/mascotas", petRoutes);
apiRoutes.use("/reportes", reportRoutes);
apiRoutes.use("/contacto", contactRoutes);
apiRoutes.use("/lugares", placeRoutes);

export default apiRoutes;
