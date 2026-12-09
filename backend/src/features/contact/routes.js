import { Router } from "express";
import petContactRoutes from "./routes/pets.js";
import reportContactRoutes from "./routes/reports.js";

const router = Router();
// Separa las solicitudes por una mascota de las ofertas de ayuda por un aviso.
router.use(petContactRoutes);
router.use(reportContactRoutes);

export default router;
