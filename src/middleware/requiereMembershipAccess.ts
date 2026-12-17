import type { RequestHandler } from "express";
import { z } from "zod";
import { getLogger } from "../infrastructure/logging/logger.js";
import type { Membership } from "../modules/memberships/types.js";
import { API_MESSAGE } from "../utils/constants.js";

export const requireMembershipAccessMiddleware: RequestHandler = (request, response, next) => {
  const organizationId = request.params.organizationId as string;
  const memberships = response.locals.memberships as Membership[];

  const isOrganizationId = z.string().uuid().safeParse(organizationId).success;

  if (!isOrganizationId) {
    getLogger().warn(
      { operation: "requireMembershipAccessMiddleware", status: 400 },
      "[requireMembershipAccessMiddleware] Invalid or missing required parameters",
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
