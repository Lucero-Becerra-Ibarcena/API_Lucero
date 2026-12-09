import { Router } from "express";
import readRoutes from "./routes/read.js";
import createRoutes from "./routes/create.js";
import reportRoutes from "./routes/reports.js";
import responsibleRoutes from "./routes/responsibles.js";
import manageRoutes from "./routes/manage.js";

// Reúne las rutas de fichas, fotos y responsables.
const router = Router();
// La ruta de responsables debe evaluarse antes de la búsqueda por campo y valor.
router.use(responsibleRoutes);
router.use(readRoutes);
router.use(createRoutes);
router.use(reportRoutes);
router.use(manageRoutes);

export default router;
