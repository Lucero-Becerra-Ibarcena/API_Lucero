import { Router } from "express";
import authRoutes from "./routes/auth.js";
import favoritesRoutes from "./routes/favorites.js";
import profileRoutes from "./routes/profile.js";
import accountRoutes from "./routes/account.js";
import publicRoutes from "./routes/public.js";
import savedPlacesRoutes from "./routes/saved-places.js";
import recoveryRoutes from "./routes/recovery.js";

const router = Router();
// Reúne las rutas de cuentas, sesiones y datos guardados.
router.use(authRoutes);
router.use(recoveryRoutes);
router.use(favoritesRoutes);
router.use(savedPlacesRoutes);
router.use(profileRoutes);
router.use(accountRoutes);
router.use(publicRoutes);

export default router;
