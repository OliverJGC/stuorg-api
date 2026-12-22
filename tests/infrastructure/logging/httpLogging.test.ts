import { jest } from "@jest/globals";
import { Writable } from "node:stream";
import request from "supertest";
import express from "express";

import {
  createAuthenticatedServiceMock,
  createAuthServiceDependencies,
  mockAccessCookie,
  mockSession,
} from "../../mocks/authMocks.js";
import { captureLogger } from "../../mocks/loggingMocks.js";
import { createAppConfig } from "../../mocks/configMocks.js";
import { createLogger } from "../../../src/infrastructure/logging/logger.js";
import { createHttpLoggingMiddleware } from "../../../src/middleware/httpLoggingMiddleware.js";

const authService = createAuthenticatedServiceMock();
jest.unstable_mockModule("../../../src/infrastructure/createDependencies.js", () => ({
  authService,
  membershipService: {},
  userService: {},
  organizationService: {},
}));
const { createApp } = await import("../../../src/app.js");

type LogEvent = {
  reqId: string;
  msg: string;
  level: number;
  method?: string;
  route?: string;
  status?: number;
  duration_ms?: number;
};

function captureApp() {
  const { logger, lines } = captureLogger();

  return {
    app: createApp(createAppConfig, logger),
    lines,
    events: () => lines.map((line) => JSON.parse(line) as LogEvent),
  };
}

const credentials = { email: "private-email@utep.edu", password: "private-password" };

describe("HTTP logging", () => {
  beforeEach(() => {
    authService.signIn.mockReset().mockResolvedValue(mockSession);
  });
  afterEach(() => jest.restoreAllMocks());

  it("logs a route without a configured prefix", async () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(String(chunk));
        callback();
      },
    });
    const app = express();
    app.use(
      ...createHttpLoggingMiddleware(
        createLogger({ environment: "production", logLevel: "info" }, destination),
      ),
    );
    app.get("/health", (_request, response) => response.sendStatus(200));
    await request(app).get("/health");
    expect(JSON.parse(lines[0]!)).toMatchObject({ route: "/health", status: 200 });
  });

  it("does not log successful CORS preflights", async () => {
    const { app, events } = captureApp();
    const response = await request(app)
      .options("/auth/sign-in")
      .set("Origin", "http://localhost:3000")
      .set("Access-Control-Request-Method", "POST");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(response.headers["x-request-id"]).toBeDefined();
    expect(events()).toHaveLength(0);
  });

  it("uses one request ID across service, controller, and HTTP logs", async () => {
    const { app, events, lines } = captureApp();
    authService.signIn.mockImplementation(createAuthServiceDependencies().service.signIn);
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ code: "private-code", message: "private-provider-message" }), {
        status: 400,
      }),
    );

    const response = await request(app)
      .post("/auth/sign-in?token=private-query")
      .set("X-Request-ID", "private-incoming-id")
      .set("Authorization", "Bearer private-auth")
      .set("Cookie", "refresh=private-cookie")
      .send(credentials);
    expect(response.status).toBe(401);
    const reqId: unknown = response.headers["x-request-id"];
    expect(reqId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(events().every((event) => event.reqId === reqId)).toBe(true);
    expect(events()).toContainEqual(
      expect.objectContaining({ msg: "[authService] Auth provider rejected session request" }),
    );
    expect(events()).toContainEqual(
      expect.objectContaining({
        msg: "[authController] Sign-in request failed",
        operation: "signInController",
        status: 401,
      }),
    );
    const summaries = events().filter((event) => event.duration_ms !== undefined);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      method: "POST",
      route: "/auth/sign-in",
      status: 401,
      level: 40,
    });
    expect(lines.join("")).not.toMatch(/private-|headers|stack|cause|remoteAddress|userAgent/);
  });

  it("summarizes malformed JSON and unknown routes without logging raw URLs or payloads", async () => {
    const { app, events, lines } = captureApp();
    const malformed = await request(app)
      .post("/auth/sign-in?password=private-query")
      .set("Content-Type", "application/json")
      .send('{"password":"private-body"');
    const missing = await request(app)
      .get("/private-path?token=private-token")
      .set("Cookie", mockAccessCookie);
    expect(malformed.status).toBe(400);
    expect(missing.status).toBe(404);
    expect(events()).toHaveLength(3);
    expect(events()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 400, level: 50, msg: "Invalid JSON request body" }),
        expect.objectContaining({ status: 400, route: "<unmatched>", level: 40 }),
        expect.objectContaining({ status: 404, route: "<unmatched>", level: 40 }),
      ]),
    );
    expect(lines.join("")).not.toContain("private-");
  });

  it("uses error for 5xx and omits automatic raw error details", async () => {
    const { app, events, lines } = captureApp();
    authService.signIn.mockRejectedValue(new Error("private-error-message"));
    const response = await request(app).post("/auth/sign-in").send(credentials);
    expect(response.status).toBe(500);
    const summaries = events().filter((event) => event.duration_ms !== undefined);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ level: 50, status: 500, msg: "Request failed" });
    expect(lines.join("")).not.toMatch(/private-|stack|"err"/);
  });

  it("keeps simultaneous requests isolated and logs successful outcomes at info", async () => {
    const { app, events } = captureApp();
    authService.signIn.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return mockSession;
    });
    const responses = await Promise.all([
      request(app).post("/auth/sign-in").send(credentials),
      request(app).get("/auth/session").set("Cookie", mockAccessCookie),
    ]);
    const firstId: unknown = responses[0]?.headers["x-request-id"];
    const secondId: unknown = responses[1]?.headers["x-request-id"];
    expect(firstId).not.toBe(secondId);
    expect(
      events().filter((event) => event.reqId === firstId && event.duration_ms !== undefined),
    ).toHaveLength(1);
    expect(
      events().filter((event) => event.reqId === secondId && event.duration_ms !== undefined),
    ).toEqual([
      expect.objectContaining({
        level: 30,
        status: 200,
        route: "/auth/session",
      }),
    ]);
    expect(events().every((event) => event.reqId === firstId || event.reqId === secondId)).toBe(
      true,
    );
  });
});
