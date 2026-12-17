import type { Request, RequestHandler, Response } from "express";

import type { MembershipService } from "./membershipService.js";
import type { UserService } from "../users/userService.js";

import { validateOnboardUserSchema } from "./membershipSchema.js";
import { API_MESSAGE } from "../../utils/constants.js";
import { getLogger } from "../../infrastructure/logging/logger.js";
import type { HttpError } from "../../types/httpError.js";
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
      const existingUser = await userService.findUserByEmail(email);

      if (existingUser) {
        const membershipCreated = await membershipService.onboardUserToOrganization({
          userId: existingUser.id,
          organizationId,
          role,
          isAdmin,
        });

        getLogger().info(
          { operation: "onboardUserToOrganizationController", status: 201 },
          "[membershipController] Returning membership for existing user",
        );
        response.status(201).json(membershipCreated);
        return;
      }

      const userCreated = await userService.createUser({ firstName, lastName, email, password });

      const membershipCreated = await membershipService.onboardUserToOrganization({
        userId: userCreated.id,
        organizationId,
        role,
        isAdmin,
      });

      getLogger().info(
        { operation: "onboardUserToOrganizationController", status: 201 },
        "[membershipController] Returning membership for new user",
      );
      response.status(201).json(membershipCreated);
    } catch (error) {
      const { statusCode, message } = error as HttpError;

      getLogger().error(
        { operation: "onboardUserToOrganizationController", status: statusCode },
        "[membershipController] Error during user onboarding",
      );

      if (message === API_MESSAGE.MEMBERSHIP_ALREADY_EXISTS) {
        response.status(statusCode).json({ message });
        return;
      }

      response.status(statusCode).json({
        message: getHttpErrorMessage(statusCode),
      });
    }
  }
  return { onboardUserToOrganizationController };
}
