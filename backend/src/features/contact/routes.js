import { Router } from "express";
import petContactRoutes from "./routes/pets.js";
import reportContactRoutes from "./routes/reports.js";

const router = Router();
router.use(petContactRoutes);
router.use(reportContactRoutes);

export default router;
