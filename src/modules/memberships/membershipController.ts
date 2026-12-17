import type { Request, RequestHandler, Response } from "express";

import type { MembershipService } from "./membershipService.js";
import type { UserService } from "../users/userService.js";

import { validateOnboardUserSchema } from "./membershipSchema.js";
import { API_MESSAGE } from "../../utils/constants.js";
import { getLogger } from "../../infrastructure/logging/logger.js";
import { HttpError } from "../../types/httpError.js";
import { getHttpErrorMessage } from "../../utils/errorHelpers.js";

type MembershipController = {
  onboardUserToOrganizationController: RequestHandler;
};

export function createMembershipController(
  membershipService: MembershipService,
  userService: UserService,
): MembershipController {
  async function onboardUserToOrganizationController(request: Request, response: Response) {
    const input = validateOnboardUserSchema.safeParse(request.body);

    if (!input.success) {
      getLogger().warn(
        { operation: "onboardUserToOrganizationController", status: 400 },
        "[membershipController] Request validation failed",
      );
      response.status(400).json({ message: API_MESSAGE.INVALID_INPUT });
      return;
    }

    const { firstName, lastName, email, password, role, isAdmin } = input.data;
    const organizationId = response.locals.membership.organizationId as string;

    try {
      const isEmailTaken = await userService.checkEmailExists(email);

      if (isEmailTaken) {
        getLogger().warn(
          { operation: "onboardUserToOrganizationController", status: 409 },
          "[membershipController] User email already exists",
        );
        response.status(409).json({ message: API_MESSAGE.EMAIL_ALREADY_EXISTS });
        return;
      }

      const userCreated = await userService.createUser({ firstName, lastName, email, password });

      const membershipCreated = await membershipService.onboardUserToOrganization({
        userId: userCreated.id,
        organizationId,
        role,
        isAdmin,
      });

      response.status(201).json(membershipCreated);
    } catch (error) {
      const status = error instanceof HttpError ? error.statusCode : 500;

      getLogger().error(
        { operation: "onboardUserToOrganizationController", status },
        "[membershipController] Error during user onboarding",
      );

      response.status(status).json({ message: getHttpErrorMessage(status) });
    }
  }
  return { onboardUserToOrganizationController };
}
