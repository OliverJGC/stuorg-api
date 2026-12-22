import { jest } from "@jest/globals";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";

import { createAppConfig } from "../mocks/configMocks.js";
import { requireAuthMiddleware } from "../../src/middleware/requiereAuthMiddleware.js";
import { requireMembershipAccessMiddleware } from "../../src/middleware/requiereMembershipAccess.js";
import {
  createAuthServiceMock,
  createAuthServiceDependencies,
  mockUser as user,
  mockRestoredSession as session,
  mockRefreshedSession as refreshedSession,
  mockSessionCookie as cookie,
  mockCredentials as credentials,
} from "../mocks/authMocks.js";
import { mockMembership as membership } from "../mocks/membershipMocks.js";
import { HttpError } from "../../src/types/httpError.js";
import { API_MESSAGE } from "../../src/utils/constants.js";
import { createCookieOptions } from "../../src/utils/cookies.js";

const authService = createAuthServiceMock();
jest.unstable_mockModule("../../src/infrastructure/createDependencies.js", () => ({
  authService,
  organizationService: {},
  membershipService: {},
  userService: {},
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
    authService[operation].mockRejectedValueOnce(new HttpError(API_MESSAGE.UNAUTHORIZED, 401));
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

  const response = await request(app)
    .get("/unregistered")
    .set("Cookie", "stuorg_refresh=refresh-old")
    .expect(404, { message: API_MESSAGE.NOT_FOUND });

  expect(authService.authenticateSession).toHaveBeenCalledWith(undefined, "refresh-old");
  expectRefreshedCookies(response.headers["set-cookie"]);
});

test("returns 404 for an authenticated request to an unknown route", async () => {
  authService.authenticateSession.mockResolvedValue(session);
  await request(app).get("/unregistered").set("Cookie", cookie).expect(404, {
    message: API_MESSAGE.NOT_FOUND,
  });
});

describe("membership access middleware on an isolated fixture route", () => {
  const organizationId = "9279e0cf-762e-46ef-88ec-f1833121de65";
  const validUser = { ...user, id: "123e4567-e89b-42d3-a456-426614174000" };
  const otherOrganizationId = "d4e88c03-a33c-40be-9929-c4daf8d272e1";
  const organizationMembership = { ...membership, organizationId };
  function createMembershipFixture(locals: object) {
    const fixture = express();
    fixture.use((_request, response, next) => {
      Object.assign(response.locals, locals);
      next();
    });
    fixture.get(
      ["/memberships", "/memberships/:organizationId"],
      requireMembershipAccessMiddleware,
      (_request, response) => {
        response.json(response.locals.membership);
      },
    );
    return fixture;
  }

  test("passes the matching membership from an authenticated session to the next handler", async () => {
    authService.authenticateSession.mockResolvedValue({
      ...session,
      user: validUser,
      memberships: [{ ...membership, organizationId: otherOrganizationId }, organizationMembership],
    });

    const fixture = express();
    fixture.locals.cookieOptions = createCookieOptions(createAppConfig);
    fixture.use(cookieParser());
    fixture.get(
      "/memberships/:organizationId",
      requireAuthMiddleware(authService),
      requireMembershipAccessMiddleware,
      (_request, response) => {
        response.json({ user: response.locals.user, membership: response.locals.membership });
      },
    );

    await request(fixture).get(`/memberships/${organizationId}`).set("Cookie", cookie).expect(200, {
      user: validUser,
      membership: organizationMembership,
    });
  });

  test("rejects an authenticated request without membership in the requested organization", async () => {
    const fixture = createMembershipFixture({ user: validUser, memberships: [membership] });
    await request(fixture).get(`/memberships/${otherOrganizationId}`).expect(403, {
      message: API_MESSAGE.FORBIDDEN,
    });
  });

  test("rejects a request without an organization ID", async () => {
    const fixture = createMembershipFixture({ user: validUser, memberships: [membership] });
    await request(fixture).get("/memberships").expect(400, {
      message: API_MESSAGE.BAD_REQUEST,
    });
  });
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

test("rejects a revoked session on a protected route and clears both cookies", async () => {
  authService.authenticateSession.mockRejectedValue(new HttpError(API_MESSAGE.UNAUTHORIZED, 401));
  const response = await request(app)
    .get("/unregistered")
    .set("Cookie", cookie)
    .expect(401, { message: API_MESSAGE.UNAUTHORIZED });
  expectClearedCookies(response.headers["set-cookie"]);
});

test("rejects a protected request when the provider rejects its access and refresh tokens", async () => {
  const { service, findUniqueOrThrow, findMany } = createAuthServiceDependencies();
  const provider = jest.spyOn(globalThis, "fetch");
  provider
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }));
  try {
    const fixture = express();
    fixture.locals.cookieOptions = createCookieOptions(createAppConfig);
    fixture.use(cookieParser());
    const handler = jest.fn();
    fixture.get("/protected", requireAuthMiddleware(service), handler);

    const result = await request(fixture).get("/protected").set("Cookie", cookie).expect(401, {
      message: API_MESSAGE.UNAUTHORIZED,
    });

    expectClearedCookies(result.headers["set-cookie"]);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(provider.mock.calls[0]?.[0]).toContain("/auth/v1/user");
    expect(provider.mock.calls[1]?.[0]).toContain("grant_type=refresh_token");
    expect(findUniqueOrThrow).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  } finally {
    provider.mockRestore();
  }
});
