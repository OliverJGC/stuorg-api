import { jest } from "@jest/globals";
import request from "supertest";

import { createAppConfig } from "../mocks/configMocks.js";
import { createAuthServiceMock, mockAccessCookie } from "../mocks/authMocks.js";
import { HttpError } from "../../src/types/httpError.js";
import { API_MESSAGE } from "../../src/utils/constants.js";

const authService = createAuthServiceMock();

jest.unstable_mockModule("../../src/infrastructure/createDependencies.js", () => ({
  authService,
  organizationService: {},
}));

const { createApp } = await import("../../src/app.js");
const app = createApp(createAppConfig);
beforeEach(() => jest.resetAllMocks());

test("rejects a request without a session", async () => {
  const response = await request(app).post("/organizations/name-availability");
  expect(response.status).toBe(401);
  expect(authService.authenticateSession).not.toHaveBeenCalled();
});

test("rejects an invalid session", async () => {
  authService.authenticateSession.mockRejectedValue(new HttpError("Invalid session", 401));
  const response = await request(app)
    .post("/organizations/name-availability")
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
    .post("/organizations/name-availability")
    .set("Cookie", mockAccessCookie);
  expect(response.status).toBe(status);
  expect(response.body).toEqual({ message });
  expect(response.headers["set-cookie"]).toBeUndefined();
});
