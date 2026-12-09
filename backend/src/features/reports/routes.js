import { Router } from "express";
import readRoutes from "./routes/read.js";
import writeRoutes from "./routes/write.js";

const router = Router();
router.use(readRoutes);
router.use(writeRoutes);

export default router;
