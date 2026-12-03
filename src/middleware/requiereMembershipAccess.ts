import type { RequestHandler } from "express";
import { getLogger } from "../infrastructure/logging/logger.js";
import type { Membership } from "../modules/memberships/types.js";
import { API_MESSAGE } from "../utils/constants.js";
export function requireMembershipAccessMiddleware(): RequestHandler {
  return async (request, response, next) => {
    const organizationId = request.params.organizationId as string;
    const userId = response.locals.user?.id as string | undefined;
    const memberships = response.locals.memberships as Membership[];

    if (!organizationId || !userId || !memberships) {
      getLogger().warn(
        { operation: "requireMembershipAccessMiddleware", status: 400 },
        "[requireMembershipAccessMiddleware] Missing required parameters",
      );
      response.status(400).json({ message: API_MESSAGE.BAD_REQUEST });
      return;
    }

    const organizationMembership = memberships.find(
      (membership) => membership.organizationId === organizationId,
    );

    if (!organizationMembership) {
      getLogger().warn(
        { operation: "requireMembershipAccessMiddleware", status: 403 },
        "[requireMembershipAccessMiddleware] User does not have access to the organization",
      );
      response.status(403).json({ message: API_MESSAGE.FORBIDDEN });
      return;
    }

    response.locals.membership = organizationMembership;

    next();
  };
}
