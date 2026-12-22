import type { PrismaClient } from "@prisma/client";

import { API_MESSAGE } from "../../utils/constants.js";
import { handleAndLogPrismaError } from "../../utils/handleAndLogPrismaError.js";
import { getHttpErrorMessage } from "../../utils/errorHelpers.js";
import { HttpError } from "../../types/httpError.js";
import type { AuthSession, ProviderSession, RestoredSession, SessionUser } from "./types.js";
import { getLogger } from "../../infrastructure/logging/logger.js";

export function createAuthService(database: PrismaClient, baseUrl: string, apiKey: string) {
  async function providerRequest(path: string, options: RequestInit): Promise<Response> {
    try {
      return await fetch(`${baseUrl}/auth/v1/${path}`, {
        ...options,
        headers: { apikey: apiKey, "Content-Type": "application/json", ...options.headers },
      });
    } catch {
      getLogger().error(
        { operation: "authRequest", status: 503 },
        "[authService] Auth service unavailable",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }
  }

  async function sessionRequest(body: object, grant: string): Promise<AuthSession> {
    const response = await providerRequest(`token?grant_type=${grant}`, {
      method: "POST",
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      let status = 401;
      if (response.status >= 500) {
        status = 503;
      } else if (response.status === 429) {
        status = 429;
      }
      getLogger().warn(
        { operation: "sessionRequest", status },
        "[authService] Auth provider rejected session request",
      );
      throw new HttpError(getHttpErrorMessage(status), status);
    }
    let data: ProviderSession;

    try {
      data = (await response.json()) as ProviderSession;
      if (
        typeof data.access_token !== "string" ||
        typeof data.refresh_token !== "string" ||
        !Number.isFinite(data.expires_in) ||
        data.expires_in <= 0
      ) {
        throw new Error();
      }
    } catch {
      getLogger().error(
        { operation: "sessionRequest", status: 503 },
        "[authService] Auth provider returned an invalid session",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in,
    };
  }

  async function getUser(accessToken: string): Promise<string | null> {
    const response = await providerRequest("user", {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (response.status === 401 || response.status === 403) {
      getLogger().info(
        { operation: "getUser", status: 401 },
        "[authService] Access token rejected",
      );
      return null;
    }

    if (!response.ok) {
      getLogger().error(
        { operation: "getUser", status: 503 },
        "[authService] Auth provider user lookup failed",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    let user: { id?: unknown } | null;

    try {
      user = (await response.json()) as { id?: unknown } | null;
    } catch {
      getLogger().error(
        { operation: "getUser", status: 503 },
        "[authService] Auth provider returned invalid user data",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    if (typeof user?.id !== "string" || !user.id) {
      getLogger().error(
        { operation: "getUser", status: 503 },
        "[authService] Auth provider returned invalid user data",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    return user.id;
  }

  return {
    signIn(email: string, password: string): Promise<AuthSession> {
      return sessionRequest({ email, password }, "password");
    },

    async authenticateSession(
      accessToken: string | undefined,
      refreshToken: string | undefined,
    ): Promise<RestoredSession> {
      // Validate the access token before loading user data.
      let userId = accessToken ? await getUser(accessToken) : null;
      let refreshedSession: AuthSession | undefined;

      // Refresh ONLY when the access token is missing or rejected.
      if (!userId && refreshToken) {
        refreshedSession = await sessionRequest({ refresh_token: refreshToken }, "refresh_token");
        userId = await getUser(refreshedSession.accessToken);
      }

      // If the user ID is still not available, it means the session is invalid or expired.
      if (!userId) {
        getLogger().warn(
          { operation: "authenticateSession", status: 401 },
          "[authService] Session expired",
        );
        throw new HttpError(API_MESSAGE.UNAUTHORIZED, 401);
      }

      try {
        // Load the authenticated user and their organization memberships.
        const user = await database.user.findUniqueOrThrow({
          where: { id: userId },
          select: { id: true, firstName: true, lastName: true, email: true },
        });

        // Load the user's memberships from the database, including organization names.
        const membershipsFromDatabase = await database.membership.findMany({
          where: { userId: user.id },
          select: {
            id: true,
            userId: true,
            organizationId: true,
            organization: { select: { name: true } },
            role: true,
            isAdmin: true,
          },
          orderBy: { organization: { name: "asc" } },
        });

        getLogger().info(
          { operation: "authenticateSession" },
          "[authService] Authenticated session and loaded memberships",
        );
        return { user, memberships: membershipsFromDatabase, refreshedSession };
      } catch (error) {
        throw handleAndLogPrismaError(error);
      }
    },

    async signOut(
      accessToken: string | undefined,
      refreshToken: string | undefined,
    ): Promise<void> {
      let token = accessToken;

      if ((!token || !(await getUser(token))) && refreshToken) {
        try {
          token = (await sessionRequest({ refresh_token: refreshToken }, "refresh_token"))
            .accessToken;
        } catch (error) {
          if (error instanceof HttpError && error.statusCode === 401) {
            return;
          }
          throw error;
        }
      }

      if (!token) {
        return;
      }

      const response = await providerRequest("logout?scope=local", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok && response.status !== 401 && response.status !== 403) {
        getLogger().error(
          { operation: "signOut", status: 503 },
          "[authService] Auth provider logout failed",
        );
        throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
      }

      getLogger().info({ operation: "signOut" }, "[authService] Signed out session");
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
