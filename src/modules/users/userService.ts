import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { getLogger } from "../../infrastructure/logging/logger.js";
import { API_MESSAGE } from "../../utils/constants.js";
import { HttpError } from "../../types/httpError.js";
import { handleAndLogPrismaError } from "../../utils/handleAndLogPrismaError.js";
import { userCreationSchema } from "./userSchema.js";
import type { CreatedUser, CreateUserInput } from "./types.js";

export function createUserService(database: PrismaClient, baseUrl: string, apiKey: string) {
  const headers = {
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  async function cleanupUser(userId: string): Promise<void> {
    try {
      const cleanup = await fetch(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "DELETE",
        headers,
      });

      if (!cleanup.ok) {
        throw new Error("Auth account cleanup failed");
      }

      getLogger().info(
        { operation: "cleanupUser" },
        "[userService] Removed auth account after database failure",
      );
    } catch {
      getLogger().error(
        { operation: "cleanupUser", status: 503, userId },
        "[userService] Auth account cleanup failed",
      );
      throw new HttpError(API_MESSAGE.USER_CREATION_CLEANUP_FAILED, 500);
    }
  }

  async function findUserByEmail(email: string): Promise<{ id: string } | null> {
    try {
      return await database.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      });
    } catch (error) {
      throw handleAndLogPrismaError(error);
    }
  }

  async function createUser(userInput: CreateUserInput): Promise<CreatedUser> {
    const input = userCreationSchema.safeParse(userInput);

    if (!input.success) {
      getLogger().warn({ operation: "createUser", status: 400 }, "[userService] Invalid user data");
      throw new HttpError(API_MESSAGE.BAD_REQUEST, 400);
    }

    const { firstName, lastName, email, password } = input.data;

    let authResponse: Response;
    try {
      authResponse = await fetch(`${baseUrl}/auth/v1/admin/users`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
        }),
      });
    } catch {
      getLogger().error(
        { operation: "createUser", status: 503 },
        "[userService] Auth account creation failed",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    if (!authResponse.ok) {
      getLogger().error(
        { operation: "createUser", status: 503, providerStatus: authResponse.status },
        "[userService] Auth account creation failed",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    let userId: string;
    try {
      const data = await authResponse.json();
      userId = z.string().uuid().parse(data.id);
    } catch {
      getLogger().error(
        { operation: "createUser", status: 503 },
        "[userService] Auth provider returned invalid user data",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    getLogger().info({ operation: "createUser" }, "[userService] Created auth account");

    try {
      const user = await database.user.create({
        data: {
          id: userId,
          firstName,
          lastName,
          email,
        },
      });
      getLogger().info({ operation: "createUser" }, "[userService] Created user in database");

      return { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email };
    } catch (error) {
      // If the database operation fails, we need to clean up the auth account we just created to avoid leaving opened accounts
      const databaseError = handleAndLogPrismaError(error);

      await cleanupUser(userId);
      throw databaseError;
    }
  }

  async function updateUserPassword(userId: string, newPassword: string): Promise<void> {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ password: newPassword }),
      });
    } catch {
      getLogger().error(
        { operation: "updateUserPassword", status: 503 },
        "[userService] Auth account password update failed",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    if (!response.ok) {
      getLogger().error(
        { operation: "updateUserPassword", status: 503, providerStatus: response.status },
        "[userService] Auth account password update failed",
      );
      throw new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503);
    }

    getLogger().info(
      { operation: "updateUserPassword" },
      "[userService] Updated user password in auth service",
    );
  }

  return { findUserByEmail, createUser, updateUserPassword };
}

export type UserService = ReturnType<typeof createUserService>;
