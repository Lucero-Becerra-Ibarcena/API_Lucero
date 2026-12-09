import { Router } from "express";
import readRoutes from "./routes/read.js";
import writeRoutes from "./routes/write.js";

const router = Router();
// Reúne las consultas y los cambios de estado de los avisos.
router.use(readRoutes);
router.use(writeRoutes);

export default router;
