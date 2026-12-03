import type { Request, RequestHandler, Response } from "express";

import { getLogger } from "../../infrastructure/logging/logger.js";
import { HttpError } from "../../types/httpError.js";
import { ACCESS_COOKIE, API_MESSAGE, REFRESH_COOKIE } from "../../utils/constants.js";
import { clearSessionCookies, setSessionCookies } from "../../utils/cookies.js";
import { getHttpErrorMessage } from "../../utils/errorHelpers.js";
import { signInSchema } from "./authSchema.js";
import type { AuthService } from "./authService.js";

type AuthController = {
  signInController: RequestHandler;
  restoreSessionController: RequestHandler;
  signOutController: RequestHandler;
};

export function createAuthController(service: AuthService): AuthController {
  async function signInController(request: Request, response: Response) {
    const cookieOptions = request.app.locals.cookieOptions;
    const input = signInSchema.safeParse(request.body);

    if (!input.success) {
      getLogger().warn(
        { operation: "signInController", status: 400 },
        "[authController] Request validation failed",
      );
      response.status(400).json({ message: API_MESSAGE.INVALID_INPUT });
      return;
    }

    try {
      const session = await service.signIn(input.data.email, input.data.password);
      setSessionCookies(response, session, cookieOptions);
      getLogger().info(
        { operation: "signInController", status: 200 },
        "[authController] Returning sign-in response",
      );
      response.json({ ok: true });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;

      if (status === 401) {
        clearSessionCookies(response, cookieOptions);
      }

      getLogger().error(
        { operation: "signInController", status },
        "[authController] Authentication request failed",
      );
      response.status(status).json({
        message: getHttpErrorMessage(status),
      });
    }
  }

  async function restoreSessionController(request: Request, response: Response) {
    const cookieOptions = request.app.locals.cookieOptions;
    const access = request.cookies[ACCESS_COOKIE];
    const refresh = request.cookies[REFRESH_COOKIE];

    if (!access && !refresh) {
      getLogger().warn(
        { operation: "restoreSessionController", status: 401 },
        "[authController] Session cookies missing",
      );
      response.status(401).json({ message: API_MESSAGE.UNAUTHORIZED });
      return;
    }

    try {
      const result = await service.authenticateSession(access, refresh);

      if (result.refreshedSession) {
        setSessionCookies(response, result.refreshedSession, cookieOptions);
      }

      getLogger().info(
        { operation: "restoreSessionController", status: 200 },
        "[authController] Returning session response",
      );
      response.set("Cache-Control", "no-store").json({
        user: result.user,
        memberships: result.memberships,
      });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;

      if (status === 401) {
        clearSessionCookies(response, cookieOptions);
      }

      getLogger().error(
        { operation: "restoreSessionController", status },
        "[authController] Authentication request failed",
      );
      response.status(status).json({
        message: getHttpErrorMessage(status),
      });
    }
  }

  async function signOutController(request: Request, response: Response) {
    const cookieOptions = request.app.locals.cookieOptions;
    try {
      await service.signOut(request.cookies[ACCESS_COOKIE], request.cookies[REFRESH_COOKIE]);
      clearSessionCookies(response, cookieOptions);
      getLogger().info(
        { operation: "signOutController", status: 200 },
        "[authController] Returning sign-out response",
      );
      response.json({ ok: true });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;

      if (status === 401) {
        clearSessionCookies(response, cookieOptions);
      }

      getLogger().error(
        { operation: "signOutController", status },
        "[authController] Authentication request failed",
      );
      response.status(status).json({
        message: getHttpErrorMessage(status),
      });
    }
  }

  return { signInController, restoreSessionController, signOutController };
}
