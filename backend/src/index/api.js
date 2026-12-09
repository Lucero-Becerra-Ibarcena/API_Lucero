import { Router } from "express";
import contactRoutes from "../features/contact/routes.js";
import petRoutes from "../features/pets/routes.js";
import placeRoutes from "../features/places/routes.js";
import reportRoutes from "../features/reports/routes.js";
import userRoutes from "../features/users/routes.js";

// Punto central para registrar módulos y prefijos de la API.
const apiRoutes = Router();

apiRoutes.use("/usuarios", userRoutes);
apiRoutes.use("/mascotas", petRoutes);
apiRoutes.use("/reportes", reportRoutes);
apiRoutes.use("/contacto", contactRoutes);
apiRoutes.use("/lugares", placeRoutes);

export default apiRoutes;
