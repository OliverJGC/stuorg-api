import { jest } from "@jest/globals";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";

import { createAppConfig } from "../mocks/configMocks.js";
import { requireAuthMiddleware } from "../../src/middleware/requiereAuthMiddleware.js";
import { requireMembershipAccessMiddleware } from "../../src/middleware/requiereMembershipAccess.js";
import {
  createAuthServiceMock,
  mockUser as user,
  mockRestoredSession as session,
  mockRefreshedSession as refreshedSession,
  mockSessionCookie as cookie,
  mockCredentials as credentials,
} from "../mocks/authMocks.js";
import { mockMembership as membership } from "../mocks/membershipMocks.js";
import {
  createOrganizationServiceMock,
  mockChessClubInput as organizationInput,
} from "../mocks/organizationMocks.js";
import { HttpError } from "../../src/types/httpError.js";
import { API_MESSAGE } from "../../src/utils/constants.js";
import { createCookieOptions } from "../../src/utils/cookies.js";

const authService = createAuthServiceMock();
const organizationService = createOrganizationServiceMock();

jest.unstable_mockModule("../../src/infrastructure/createDependencies.js", () => ({
  authService,
  organizationService,
}));

const { createApp } = await import("../../src/app.js");
const app = createApp({ ...createAppConfig, environment: "production" });

beforeEach(() => jest.resetAllMocks());

function expectRefreshedCookies(cookies: unknown) {
  expect(cookies).toEqual([
    expect.stringMatching(
      /^stuorg_access=access-new; Max-Age=90;.*HttpOnly; Secure; SameSite=Lax$/,
    ),
    expect.stringMatching(
      /^stuorg_refresh=refresh-new; Max-Age=31536000;.*HttpOnly; Secure; SameSite=Lax$/,
    ),
  ]);
}

test("signs in without returning tokens in the response body", async () => {
  authService.signIn.mockResolvedValue(refreshedSession);
  const response = await request(app).post("/auth/sign-in").send(credentials).expect(200);
  expect(response.body).toEqual({ ok: true });
  expectRefreshedCookies(response.headers["set-cookie"]);
  expect(authService.signIn).toHaveBeenCalledWith(credentials.email, credentials.password);
});

test("rejects invalid sign-in input before calling the provider", async () => {
  await request(app).post("/auth/sign-in").send({ email: "invalid" }).expect(400, {
    message: API_MESSAGE.INVALID_INPUT,
  });
  expect(authService.signIn).not.toHaveBeenCalled();
});

test("rejects session restoration without cookies", async () => {
  await request(app).get("/auth/session").expect(401, { message: API_MESSAGE.UNAUTHORIZED });
  expect(authService.authenticateSession).not.toHaveBeenCalled();
});

test.each([false, true])("returns uncached session data (refresh: %s)", async (refresh) => {
  authService.authenticateSession.mockResolvedValue({
    ...session,
    refreshedSession: refresh ? refreshedSession : undefined,
  });
  const response = await request(app).get("/auth/session").set("Cookie", cookie).expect(200);
  expect(response.body).toEqual({ user, memberships: [membership] });
  expect(response.headers["cache-control"]).toBe("no-store");
  if (refresh) {
    expectRefreshedCookies(response.headers["set-cookie"]);
  } else {
    expect(response.headers["set-cookie"]).toBeUndefined();
  }
});

test("passes both tokens to sign-out and clears the cookies on success", async () => {
  const response = await request(app).post("/auth/sign-out").set("Cookie", cookie).expect(200);
  expect(response.body).toEqual({ ok: true });
  expect(authService.signOut).toHaveBeenCalledWith("access-old", "refresh-old");
  expectClearedCookies(response.headers["set-cookie"]);
});

function expectClearedCookies(cookies: unknown) {
  expect(cookies).toEqual([
    expect.stringMatching(/^stuorg_access=;.*Expires=Thu, 01 Jan 1970/),
    expect.stringMatching(/^stuorg_refresh=;.*Expires=Thu, 01 Jan 1970/),
  ]);
}

test.each([
  ["post", "/auth/sign-in", "signIn"],
  ["get", "/auth/session", "authenticateSession"],
  ["post", "/auth/sign-out", "signOut"],
] as const)(
  "%s %s clears rejected sessions and preserves cookies on outages",
  async (method, path, operation) => {
    authService[operation].mockRejectedValueOnce(new HttpError("provider details", 401));
    authService[operation].mockRejectedValueOnce(new Error("private dependency details"));

    const makeRequest = () => {
      const pendingRequest = request(app)[method](path).set("Cookie", cookie);

      return operation === "signIn" ? pendingRequest.send(credentials) : pendingRequest;
    };

    const unauthorized = await makeRequest().expect(401, { message: API_MESSAGE.UNAUTHORIZED });
    expectClearedCookies(unauthorized.headers["set-cookie"]);

    const outage = await makeRequest().expect(500, { message: API_MESSAGE.INTERNAL_SERVER_ERROR });
    expect(outage.headers["set-cookie"]).toBeUndefined();
  },
);

test("refreshes a protected request using only its refresh cookie", async () => {
  authService.authenticateSession.mockResolvedValue({ ...session, refreshedSession });
  organizationService.validateOrganizationName.mockResolvedValue({
    name: "Chess Club",
    available: true,
  });

  const response = await request(app)
    .post("/organizations/name-availability")
    .set("Cookie", "stuorg_refresh=refresh-old")
    .send({ name: "  Chess Club  " })
    .expect(200, { name: "Chess Club", available: true });

  expect(authService.authenticateSession).toHaveBeenCalledWith(undefined, "refresh-old");
  expect(organizationService.validateOrganizationName).toHaveBeenCalledWith("Chess Club");
  expectRefreshedCookies(response.headers["set-cookie"]);
});

test("returns 404 for an authenticated request to an unknown route", async () => {
  authService.authenticateSession.mockResolvedValue(session);
  await request(app).get("/unregistered").set("Cookie", cookie).expect(404, {
    message: API_MESSAGE.NOT_FOUND,
  });
});

describe("membership access middleware on an isolated fixture route", () => {
  function createMembershipFixture(locals: object) {
    const fixture = express();
    fixture.use((_request, response, next) => {
      Object.assign(response.locals, locals);
      next();
    });
    fixture.get(
      ["/memberships", "/memberships/:organizationId"],
      requireMembershipAccessMiddleware(),
      (_request, response) => {
        response.json(response.locals.membership);
      },
    );
    return fixture;
  }

  test("passes the matching membership from an authenticated session to the next handler", async () => {
    authService.authenticateSession.mockResolvedValue({
      ...session,
      memberships: [{ ...membership, organizationId: "other-org" }, membership],
    });

    const fixture = express();
    fixture.locals.cookieOptions = createCookieOptions(createAppConfig);
    fixture.use(cookieParser());
    fixture.get(
      "/memberships/:organizationId",
      requireAuthMiddleware(authService),
      requireMembershipAccessMiddleware(),
      (_request, response) => {
        response.json({ user: response.locals.user, membership: response.locals.membership });
      },
    );

    await request(fixture).get("/memberships/org-1").set("Cookie", cookie).expect(200, {
      user,
      membership,
    });
  });

  test("rejects an authenticated request without membership in the requested organization", async () => {
    const fixture = createMembershipFixture({ user, memberships: [membership] });
    await request(fixture).get("/memberships/other-org").expect(403, {
      message: API_MESSAGE.FORBIDDEN,
    });
  });

  test.each([
    ["/memberships", { user, memberships: [membership] }],
    ["/memberships/org-1", { memberships: [membership] }],
    ["/memberships/org-1", { user }],
  ])("rejects incomplete membership context for %s", async (path, locals) => {
    await request(createMembershipFixture(locals)).get(path).expect(400, {
      message: API_MESSAGE.BAD_REQUEST,
    });
  });
});

test("rejects an authenticated organization creation request with invalid input", async () => {
  authService.authenticateSession.mockResolvedValue(session);
  await request(app).post("/organizations").set("Cookie", cookie).send({}).expect(400, {
    message: API_MESSAGE.INVALID_INPUT,
  });
  expect(organizationService.createOrganization).not.toHaveBeenCalled();
});

test("returns the created organization and admin to an authenticated caller", async () => {
  authService.authenticateSession.mockResolvedValue(session);
  const result = {
    organization: { id: membership.organizationId, name: organizationInput.name },
    admin: { ...user, email: credentials.email, role: organizationInput.admin.role },
  };
  organizationService.createOrganization.mockResolvedValue(result);
  await request(app)
    .post("/organizations")
    .set("Cookie", cookie)
    .send(organizationInput)
    .expect(201, result);
  expect(organizationService.createOrganization).toHaveBeenCalledWith(organizationInput);
});

test("rejects an invalid name without calling the organization service", async () => {
  authService.authenticateSession.mockResolvedValue(session);
  await request(app)
    .post("/organizations/name-availability")
    .set("Cookie", cookie)
    .send({ name: " " })
    .expect(400, {
      message: API_MESSAGE.INVALID_INPUT,
    });
  expect(organizationService.validateOrganizationName).not.toHaveBeenCalled();
});

test("returns a reason when an authenticated caller checks a taken name", async () => {
  authService.authenticateSession.mockResolvedValue(session);
  organizationService.validateOrganizationName.mockResolvedValue({
    name: "Chess Club",
    available: false,
  });
  await request(app)
    .post("/organizations/name-availability")
    .set("Cookie", cookie)
    .send({ name: "Chess Club" })
    .expect(200, {
      name: "Chess Club",
      available: false,
      message: API_MESSAGE.ORGANIZATION_NAME_TAKEN,
    });
});

test.each([
  [new HttpError("dependency detail", 503), 503, API_MESSAGE.SERVICE_UNAVAILABLE],
  [new Error("dependency detail"), 500, API_MESSAGE.INTERNAL_SERVER_ERROR],
])("returns safe organization errors for %s", async (error, status, message) => {
  authService.authenticateSession.mockResolvedValue(session);
  organizationService.validateOrganizationName.mockRejectedValue(error);
  organizationService.createOrganization.mockRejectedValue(error);
  await request(app)
    .post("/organizations/name-availability")
    .set("Cookie", cookie)
    .send({ name: "Chess Club" })
    .expect(status, { message });
  await request(app)
    .post("/organizations")
    .set("Cookie", cookie)
    .send(organizationInput)
    .expect(status, { message });
});

test("returns 401 for an unauthenticated request to an unknown route", async () => {
  await request(app).get("/unregistered").expect(401, { message: API_MESSAGE.UNAUTHORIZED });
});

test("omits CORS access headers for sign-in from an unconfigured origin", async () => {
  authService.signIn.mockResolvedValue(refreshedSession);
  const response = await request(app)
    .post("/auth/sign-in")
    .set("Origin", "https://untrusted.example")
    .send(credentials)
    .expect(200, { ok: true });

  expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
});

test("allows a signed-out caller to create an organization", async () => {
  const result = {
    organization: { id: membership.organizationId, name: organizationInput.name },
    admin: { ...user, email: credentials.email, role: organizationInput.admin.role },
  };
  organizationService.createOrganization.mockResolvedValue(result);

  await request(app).post("/organizations").send(organizationInput).expect(201, result);
  expect(organizationService.createOrganization).toHaveBeenCalledWith(organizationInput);
});
