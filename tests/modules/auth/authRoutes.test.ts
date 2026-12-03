import { jest } from "@jest/globals";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { createAuthRouter } from "../../../src/modules/auth/authRoutes.js";
import { createAuthOriginMiddleware } from "../../../src/middleware/authOriginMiddleware.js";
import { HttpError } from "../../../src/types/httpError.js";
import type { AuthService } from "../../../src/modules/auth/authService.js";
import { createCookieOptions } from "../../../src/utils/cookies.js";

const service = {
  signIn: jest.fn<AuthService["signIn"]>(),
  authenticateSession: jest.fn<AuthService["authenticateSession"]>(),
  signOut: jest.fn<AuthService["signOut"]>(),
};
const app = express();
app.locals.cookieOptions = createCookieOptions({ environment: "test" });
app.use(express.json());
app.use(cookieParser());
app.use("/auth", createAuthOriginMiddleware(["http://localhost:3000"]), createAuthRouter(service));
const origin = "http://localhost:3000";
const session = { accessToken: "access", refreshToken: "refresh", expiresIn: 3600 };

describe("auth routes", () => {
  beforeEach(() => jest.resetAllMocks());

  it("signs in with HTTP-only cookies and does not return tokens", async () => {
    service.signIn.mockResolvedValue(session);
    const response = await request(app)
      .post("/auth/sign-in")
      .set("Origin", origin)
      .send({ email: "a@utep.edu", password: "secret" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
    expect(response.headers["set-cookie"].join(" ")).toContain("HttpOnly");
    expect(response.headers["set-cookie"].join(" ")).not.toContain("Secure");
    expect(JSON.stringify(response.body)).not.toContain("refresh");
  });

  it("sets secure cookies in production", async () => {
    app.locals.cookieOptions = createCookieOptions({ environment: "production" });
    service.signIn.mockResolvedValue(session);
    try {
      const response = await request(app)
        .post("/auth/sign-in")
        .set("Origin", origin)
        .send({ email: "a@utep.edu", password: "secret" });
      expect(response.headers["set-cookie"].join(" ")).toContain("Secure");
    } finally {
      app.locals.cookieOptions = createCookieOptions({ environment: "test" });
    }
  });

  it("returns a generic response for invalid credentials", async () => {
    service.signIn.mockRejectedValue(new HttpError("private provider detail", 401));
    const response = await request(app)
      .post("/auth/sign-in")
      .set("Origin", origin)
      .send({ email: "a@utep.edu", password: "wrong" });
    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body)).not.toContain("private provider detail");
  });

  it("returns an unavailable response without clearing sessions on provider failure", async () => {
    service.authenticateSession.mockRejectedValue(new HttpError("private provider detail", 503));
    const response = await request(app)
      .get("/auth/session")
      .set("Origin", origin)
      .set("Cookie", ["stuorg_refresh=refresh"]);
    expect(response.status).toBe(503);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("rejects untrusted origins before sign in", async () => {
    const response = await request(app)
      .post("/auth/sign-in")
      .set("Origin", "https://evil.example")
      .send({ email: "a@utep.edu", password: "secret" });
    expect(response.status).toBe(403);
    expect(service.signIn).not.toHaveBeenCalled();
  });

  it("requires a session to restore memberships", async () => {
    const response = await request(app).get("/auth/session").set("Origin", origin);
    expect(response.status).toBe(401);
  });

  it("returns the profile and memberships and updates refreshed cookies", async () => {
    const user = { id: "user-one", firstName: "Alex", lastName: "Rivera" };
    const memberships = [
      {
        id: "one",
        userId: "user-one",
        organizationId: "org-one",
        organization: { name: "Club" },
        role: "Member",
        isAdmin: false,
      },
    ];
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
    expect(response.headers["set-cookie"].join(" ")).toContain("stuorg_refresh=refresh");
  });

  it("returns the session data without setting cookies when no tokens were refreshed", async () => {
    const user = { id: "user-one", firstName: "Alex", lastName: "Rivera" };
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
    expect(response.headers["set-cookie"].join(" ")).toContain("Expires=Thu, 01 Jan 1970");
  });
});

test("rejects invalid sign-in input", async () => {
  const response = await request(app).post("/auth/sign-in").set("Origin", origin).send({});
  expect(response.status).toBe(400);
  expect(service.signIn).not.toHaveBeenCalled();
});

test.each([401, 503])("handles sign-out failure %i", async (status) => {
  service.signOut.mockRejectedValueOnce(new HttpError("private", status));
  const response = await request(app).post("/auth/sign-out").set("Origin", origin);
  expect(response.status).toBe(status);
  expect(Boolean(response.headers["set-cookie"])).toBe(status === 401);
});

test("clears cookies when session restoration fails with 401", async () => {
  service.authenticateSession.mockRejectedValueOnce(new HttpError("expired", 401));
  const response = await request(app)
    .get("/auth/session")
    .set("Origin", origin)
    .set("Cookie", "stuorg_access=old");
  expect(response.status).toBe(401);
  expect(response.headers["set-cookie"]).toBeDefined();
});

test("passes malformed cookie encoding to session validation", async () => {
  service.authenticateSession.mockRejectedValue(new HttpError("Invalid session", 401));
  const response = await request(app)
    .get("/auth/session")
    .set("Origin", origin)
    .set("Cookie", "stuorg_access=%ZZ");
  expect(response.status).toBe(401);
  expect(service.authenticateSession).toHaveBeenCalledWith("%ZZ", undefined);
});
