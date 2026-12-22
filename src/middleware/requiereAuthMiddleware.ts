import { getLogger } from "../infrastructure/logging/logger.js";
import type { RequestHandler } from "express";
import type { AuthService } from "../modules/auth/authService.js";
import type { HttpError } from "../types/httpError.js";
import { API_MESSAGE } from "../utils/constants.js";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "../utils/constants.js";
import { setSessionCookies, clearSessionCookies } from "../utils/cookies.js";

export function requireAuthMiddleware(authService: AuthService): RequestHandler {
  return async (request, response, next) => {
    const cookieOptions = request.app.locals.cookieOptions;
    const access = request.cookies[ACCESS_COOKIE];
    const refresh = request.cookies[REFRESH_COOKIE];

    if (!access && !refresh) {
      getLogger().warn(
        { operation: "requireAuthMiddleware", status: 401 },
        "[requireAuthMiddleware] Session cookies missing",
      );
      response.status(401).json({ message: API_MESSAGE.UNAUTHORIZED });
      return;
    }

    try {
      const session = await authService.authenticateSession(access, refresh);

      const { user, memberships } = session;

      if (session.refreshedSession) {
        setSessionCookies(response, session.refreshedSession, cookieOptions);
      }

      response.locals.user = user;
      response.locals.memberships = memberships;
    } catch (error) {
      const { statusCode, message } = error as HttpError;

      if (statusCode >= 500) {
        getLogger().error(
          { operation: "requireAuthMiddleware", status: statusCode },
          "[requireAuthMiddleware] Session restoration failed",
        );
      } else {
        getLogger().warn(
          { operation: "requireAuthMiddleware", status: statusCode },
          "[requireAuthMiddleware] Session restoration failed",
        );
      }

      if (statusCode === 401) {
        clearSessionCookies(response, cookieOptions);
      }

      response.status(statusCode).json({ message });
      return;
    }

    next();
  };
}
