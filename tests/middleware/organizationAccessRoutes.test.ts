import { jest } from "@jest/globals";
import request from "supertest";

import { createAppConfig } from "../../mocks/createAppConfig.js";
import type { AuthService } from "../../src/modules/auth/authService.js";
import { HttpError } from "../../src/types/httpError.js";
import { API_MESSAGE } from "../../src/utils/constants.js";

const authService = {
  signIn: jest.fn<AuthService["signIn"]>(),
  authenticateSession: jest.fn<AuthService["authenticateSession"]>(),
  signOut: jest.fn<AuthService["signOut"]>(),
};

jest.unstable_mockModule("../../src/infrastructure/createDependencies.js", () => ({
  authService,
  organizationService: {},
}));

const { createApp } = await import("../../src/app.js");
const app = createApp(createAppConfig);
const membership = {
  id: "membership-1",
  userId: "user-1",
  organizationId: "org-1",
  organization: { name: "Chess Club" },
  role: "Member",
  isAdmin: false,
};

beforeEach(() => jest.resetAllMocks());

test("returns the organization for an authenticated member", async () => {
  authService.authenticateSession.mockResolvedValue({
    user: { id: "user-1", firstName: "Alex", lastName: "Smith" },
    memberships: [membership],
    refreshedSession: undefined,
  });

  const response = await request(app)
    .get("/organizations/org-1/test")
    .set("Cookie", "stuorg_access=valid");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ organization: { id: "org-1", name: "Chess Club" } });
});

test("rejects a request without a session", async () => {
  const response = await request(app).get("/organizations/org-1/test");
  expect(response.status).toBe(401);
  expect(authService.authenticateSession).not.toHaveBeenCalled();
});

test("rejects an invalid session", async () => {
  authService.authenticateSession.mockRejectedValue(new HttpError("Invalid session", 401));
  const response = await request(app)
    .get("/organizations/org-1/test")
    .set("Cookie", "stuorg_access=invalid");
  expect(response.status).toBe(401);
  expect(response.headers["set-cookie"]).toHaveLength(2);
});

test.each([
  [new HttpError("Provider details", 503), 503, API_MESSAGE.SERVICE_UNAVAILABLE],
  [new HttpError("Provider details", 429), 429, API_MESSAGE.TOO_MANY_REQUESTS],
  [new Error("Database details"), 500, API_MESSAGE.INTERNAL_SERVER_ERROR],
])("preserves cookies when session restoration fails with %s", async (error, status, message) => {
  authService.authenticateSession.mockRejectedValue(error);
  const response = await request(app)
    .get("/organizations/org-1/test")
    .set("Cookie", "stuorg_access=valid");
  expect(response.status).toBe(status);
  expect(response.body).toEqual({ message });
  expect(response.headers["set-cookie"]).toBeUndefined();
});

test("rejects access to a different organization", async () => {
  authService.authenticateSession.mockResolvedValue({
    user: { id: "user-1", firstName: "Alex", lastName: "Smith" },
    memberships: [membership],
    refreshedSession: undefined,
  });
  const response = await request(app)
    .get("/organizations/org-2/test")
    .set("Cookie", "stuorg_access=valid");
  expect(response.status).toBe(403);
});
