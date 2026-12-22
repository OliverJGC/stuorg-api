import { Router } from "express";

import { createMembershipController } from "./membershipController.js";
import type { MembershipService } from "./membershipService.js";
import type { UserService } from "../users/userService.js";
import { requireMembershipAccessMiddleware } from "../../middleware/requiereMembershipAccess.js";
import { requireAdminAccessMiddleware } from "../../middleware/requireAdminAccess.js";

export function createMembershipRouter(
  membershipService: MembershipService,
  userService: UserService,
): Router {
  const router = Router();
  const membershipController = createMembershipController(membershipService, userService);

  router.post(
    "/:organizationId/onboard-user-to-organization",
    requireMembershipAccessMiddleware,
    requireAdminAccessMiddleware,
    membershipController.onboardUserToOrganizationController,
  );

  router.patch(
    "/:organizationId/update-password",
    requireMembershipAccessMiddleware,
    requireAdminAccessMiddleware,
    membershipController.updateUserPasswordController,
  );

  return router;
}
