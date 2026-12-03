import { Router } from "express";

import { createAuthController } from "./authController.js";
import type { AuthService } from "./authService.js";

export function createAuthRouter(service: AuthService): Router {
  const router = Router();
  const authController = createAuthController(service);

  router.post("/sign-in", authController.signInController);
  router.get("/session", authController.restoreSessionController);
  router.post("/sign-out", authController.signOutController);

  return router;
}
