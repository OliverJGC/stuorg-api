import type { CookieOptions, Response } from "express";
import type { AuthSession } from "../modules/auth/types.js";
import type { RuntimeConfig } from "../types/config.js";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "./constants.js";

export function setSessionCookies(
  response: Response,
  session: AuthSession,
  options: CookieOptions,
) {
  response.cookie(ACCESS_COOKIE, session.accessToken, {
    ...options,
    maxAge: session.expiresIn * 1000,
  });
  response.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...options,
    maxAge: 365 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookies(response: Response, options: CookieOptions) {
  response.clearCookie(ACCESS_COOKIE, options);
  response.clearCookie(REFRESH_COOKIE, options);
}

export function createCookieOptions(config: Pick<RuntimeConfig, "environment">): CookieOptions {
  return {
    httpOnly: true,
    secure: config.environment === "production",
    sameSite: "lax",
    path: "/",
  };
}
