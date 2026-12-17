import type { RequestHandler } from "express";

import { getLogger } from "../infrastructure/logging/logger.js";
import type { Membership } from "../modules/memberships/types.js";
import { API_MESSAGE } from "../utils/constants.js";

export const requireAdminAccessMiddleware: RequestHandler = (_request, response, next) => {
  const membership = response.locals.membership as Membership;

  if (!membership.isAdmin) {
    getLogger().warn(
      { operation: "requireAdminAccessMiddleware", status: 403 },
      "[requireAdminAccessMiddleware] Administrator access required",
    );
    response.status(403).json({ message: API_MESSAGE.FORBIDDEN });
    return;
  }

  next();
};
