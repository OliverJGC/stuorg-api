import type { Request, RequestHandler, Response } from "express";

import type { MembershipService } from "./membershipService.js";
import type { UserService } from "../users/userService.js";

import { validateOnboardUserSchema, validateUpdatePasswordSchema } from "./membershipSchema.js";
import { API_MESSAGE } from "../../utils/constants.js";
import { getLogger } from "../../infrastructure/logging/logger.js";
import type { HttpError } from "../../types/httpError.js";

type MembershipController = {
  onboardUserToOrganizationController: RequestHandler;
  updateUserPasswordController: RequestHandler;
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
        "[membershipController] User onboarding request failed",
      );

      response.status(statusCode).json({ message });
    }
  }

  async function updateUserPasswordController(request: Request, response: Response) {
    const input = validateUpdatePasswordSchema.safeParse(request.body);

    if (!input.success) {
      getLogger().warn(
        { operation: "updateUserPasswordController", status: 400 },
        "[membershipController] Request validation failed",
      );
      response.status(400).json({ message: API_MESSAGE.INVALID_INPUT });
      return;
    }

    const { email, password } = input.data;

    try {
      const user = await userService.findUserByEmail(email.toLowerCase());

      if (!user) {
        getLogger().warn(
          { operation: "updateUserPasswordController", status: 404 },
          "[membershipController] User not found",
        );
        response.status(404).json({ message: API_MESSAGE.USER_NOT_MEMBER });
        return;
      }

      const adminUserId = response.locals.user.id as string;

      if (user.id === adminUserId) {
        getLogger().warn(
          { operation: "updateUserPasswordController", status: 403 },
          "[membershipController] Admin cannot update their own password",
        );
        response.status(403).json({ message: API_MESSAGE.FORBIDDEN });
        return;
      }

      const organizationId = response.locals.membership.organizationId as string;
      const membership = await membershipService.getMembershipByUserId(user.id);
      const isUserInOrganization = membership.some((m) => m.organizationId === organizationId);

      if (!isUserInOrganization) {
        getLogger().warn(
          { operation: "updateUserPasswordController", status: 404 },
          "[membershipController] User is not part of the organization",
        );
        response.status(404).json({ message: API_MESSAGE.USER_NOT_MEMBER });
        return;
      }

      await userService.updateUserPassword(user.id, password);
      getLogger().info(
        { operation: "updateUserPasswordController", status: 200 },
        "[membershipController] Returning password update response",
      );
      response.status(200).json({ ok: true });
    } catch (error) {
      const { statusCode, message } = error as HttpError;

      getLogger().error(
        { operation: "updateUserPasswordController", status: statusCode },
        "[membershipController] Password update request failed",
      );

      response.status(statusCode).json({ message });
    }
  }

  return { onboardUserToOrganizationController, updateUserPasswordController };
}
