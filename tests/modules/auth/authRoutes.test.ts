import { getHttpErrorMessage } from "../../../src/utils/errorHelpers.js";
import { API_MESSAGE } from "../../../src/utils/constants.js";
import { jest } from "@jest/globals";
import request from "supertest";
import { createAppConfig } from "../../mocks/configMocks.js";
import { HttpError } from "../../../src/types/httpError.js";
import {
  createAuthServiceMock,
  mockProfile,
  mockSession as session,
} from "../../mocks/authMocks.js";
import { mockProfileMembership } from "../../mocks/membershipMocks.js";

const service = createAuthServiceMock();
jest.unstable_mockModule("../../../src/infrastructure/createDependencies.js", () => ({
  authService: service,
  membershipService: {},
  userService: {},
  organizationService: {},
}));
const { createApp } = await import("../../../src/app.js");
const app = createApp(createAppConfig);
const origin = "http://localhost:3000";

beforeEach(() => jest.resetAllMocks());

describe("auth routes", () => {
  it("signs in with HTTP-only cookies and does not return tokens", async () => {
    service.signIn.mockResolvedValue(session);
    const response = await request(app)
      .post("/auth/sign-in")
      .set("Origin", origin)
      .send({ email: "a@utep.edu", password: "secret" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    expect(response.get("Set-Cookie")?.join(" ")).toContain("HttpOnly");
    expect(response.get("Set-Cookie")?.join(" ")).not.toContain("Secure");
    expect(JSON.stringify(response.body)).not.toContain("refresh");
  });

  it("sets secure cookies in production", async () => {
    const productionApp = createApp({ ...createAppConfig, environment: "production" });
    service.signIn.mockResolvedValue(session);
    const response = await request(productionApp)
      .post("/auth/sign-in")
      .set("Origin", origin)
      .send({ email: "a@utep.edu", password: "secret" });
    expect(response.get("Set-Cookie")?.join(" ")).toContain("Secure");
  });

  it("returns a generic response for invalid credentials", async () => {
    service.signIn.mockRejectedValue(new HttpError(API_MESSAGE.UNAUTHORIZED, 401));
    const response = await request(app)
      .post("/auth/sign-in")
      .set("Origin", origin)
      .send({ email: "a@utep.edu", password: "wrong" });
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: API_MESSAGE.UNAUTHORIZED });
  });

  it("returns an unavailable response without clearing sessions on provider failure", async () => {
    service.authenticateSession.mockRejectedValue(
      new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503),
    );
    const response = await request(app)
      .get("/auth/session")
      .set("Origin", origin)
      .set("Cookie", ["stuorg_refresh=refresh"]);
    expect(response.status).toBe(503);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("omits CORS access headers for unconfigured sign-in origins", async () => {
    service.signIn.mockResolvedValue(session);
    const response = await request(app)
      .post("/auth/sign-in")
      .set("Origin", "https://evil.example")
      .send({ email: "a@utep.edu", password: "secret" });
    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it("requires a session to restore memberships", async () => {
    const response = await request(app).get("/auth/session").set("Origin", origin);
    expect(response.status).toBe(401);
  });

  it("returns the profile and memberships and updates refreshed cookies", async () => {
    const user = mockProfile;
    const memberships = [mockProfileMembership];
    service.authenticateSession.mockResolvedValue({
      user,
      memberships,
      refreshedSession: session,
    });
    const response = await request(app)
      .get("/auth/session")
      .set("Origin", origin)
      .set("Cookie", ["stuorg_access=old", "stuorg_refresh=oldrefresh"]);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ user, memberships });
    expect(response.get("Set-Cookie")?.join(" ")).toContain("stuorg_refresh=refresh");
  });

  it("returns the session data without setting cookies when no tokens were refreshed", async () => {
    const user = mockProfile;
    service.authenticateSession.mockResolvedValue({
      user,
      memberships: [],
      refreshedSession: undefined,
    });

    const response = await request(app)
      .get("/auth/session")
      .set("Origin", origin)
      .set("Cookie", ["stuorg_access=access"]);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ user, memberships: [] });
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("returns a generic error when profile lookup throws", async () => {
    service.authenticateSession.mockRejectedValue(new Error("Record not found"));
    const response = await request(app)
      .get("/auth/session")
      .set("Origin", origin)
      .set("Cookie", ["stuorg_access=access"]);
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: "An unexpected error occurred." });
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("clears cookies on sign out", async () => {
    service.signOut.mockResolvedValue(undefined);
    const response = await request(app)
      .post("/auth/sign-out")
      .set("Origin", origin)
      .set("Cookie", ["stuorg_access=access", "stuorg_refresh=refresh"]);
    expect(response.status).toBe(200);
    expect(response.get("Set-Cookie")?.join(" ")).toContain("Expires=Thu, 01 Jan 1970");
  });
});

test("rejects invalid sign-in input", async () => {
  const response = await request(app).post("/auth/sign-in").set("Origin", origin).send({});
  expect(response.status).toBe(400);
  expect(service.signIn).not.toHaveBeenCalled();
});

test.each([401, 503])("handles sign-out failure %i", async (status) => {
  service.signOut.mockRejectedValueOnce(new HttpError(getHttpErrorMessage(status), status));
  const response = await request(app).post("/auth/sign-out").set("Origin", origin);
  expect(response.status).toBe(status);
  expect(Boolean(response.headers["set-cookie"])).toBe(status === 401);
});

test("clears cookies when session restoration fails with 401", async () => {
  service.authenticateSession.mockRejectedValueOnce(new HttpError(API_MESSAGE.UNAUTHORIZED, 401));
  const response = await request(app)
    .get("/auth/session")
    .set("Origin", origin)
    .set("Cookie", "stuorg_access=old");
  expect(response.status).toBe(401);
  expect(response.headers["set-cookie"]).toBeDefined();
});

test("passes malformed cookie encoding to session validation", async () => {
  service.authenticateSession.mockRejectedValue(new HttpError(API_MESSAGE.UNAUTHORIZED, 401));
  const response = await request(app)
    .get("/auth/session")
    .set("Origin", origin)
    .set("Cookie", "stuorg_access=%ZZ");
  expect(response.status).toBe(401);
  expect(service.authenticateSession).toHaveBeenCalledWith("%ZZ", undefined);
});
