import { jest } from "@jest/globals";
import type { PrismaClient } from "@prisma/client";

import { createAuthService, type AuthService } from "../../src/modules/auth/authService.js";
import type { AuthSession, RestoredSession, SessionUser } from "../../src/modules/auth/types.js";
import { mockMembership } from "./membershipMocks.js";

export const mockUser = {
  id: "user-1",
  firstName: "Alex",
  lastName: "Smith",
} satisfies SessionUser;
export const mockCredentials = { email: "alex@miners.utep.edu", password: "example-password" };
export const mockSession = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresIn: 3600,
} satisfies AuthSession;
export const mockRefreshedSession = {
  accessToken: "access-new",
  refreshToken: "refresh-new",
  expiresIn: 90,
} satisfies AuthSession;
export const mockRestoredSession = {
  user: mockUser,
  memberships: [mockMembership],
  refreshedSession: undefined,
} satisfies RestoredSession;
export const mockSessionCookie = "stuorg_access=access-old; stuorg_refresh=refresh-old";
export const mockAccessCookie = "stuorg_access=valid";
export const mockProfile = {
  id: "user-one",
  firstName: "Alex",
  lastName: "Rivera",
} satisfies SessionUser;

export function createAuthServiceMock() {
  return {
    signIn: jest.fn<AuthService["signIn"]>(),
    authenticateSession: jest.fn<AuthService["authenticateSession"]>(),
    signOut: jest.fn<AuthService["signOut"]>(),
  };
}

export function createAuthenticatedServiceMock() {
  const service = createAuthServiceMock();
  service.authenticateSession.mockResolvedValue({
    user: mockUser,
    memberships: [],
    refreshedSession: undefined,
  });

  return service;
}

export function createAuthServiceDependencies() {
  const findMany = jest.fn<() => Promise<unknown>>();
  const findUniqueOrThrow = jest.fn<() => Promise<unknown>>();
  const database = {
    user: { findUniqueOrThrow },
    membership: { findMany },
  } as unknown as PrismaClient;

  return {
    findMany,
    findUniqueOrThrow,
    fetchMock: jest.fn<typeof fetch>(),
    service: createAuthService(database, "https://supabase.example", "server-key"),
  };
}
