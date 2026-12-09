import { Router } from "express";
import { seedInitialPlaces } from "./seed.js";
import readRoutes from "./routes/read.js";
import reviewRoutes from "./routes/reviews.js";
import crudRoutes from "./routes/crud.js";

const router = Router();
// Carga los servicios iniciales si todavía no se agregaron.
seedInitialPlaces();
router.use(readRoutes);
router.use(reviewRoutes);
router.use(crudRoutes);

export default router;
