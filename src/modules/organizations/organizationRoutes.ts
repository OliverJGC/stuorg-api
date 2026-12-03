import { Router, type RequestHandler } from "express";

import { createOrganizationController } from "./organizationController.js";
import type { OrganizationService } from "./organizationService.js";

export function createOrganizationRouter(
  service: OrganizationService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  const organizationController = createOrganizationController(service);

  router.post(
    "/name-availability",
    requireAuth,
    organizationController.validateOrganizationNameController,
  );
  router.post("/", organizationController.createOrganizationController);

  return router;
}
