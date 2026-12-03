import express from "express";
import pino from "pino";
import request from "supertest";

import { createHttpLoggingMiddleware } from "../../../src/middleware/httpLoggingMiddleware.js";

test("records a route template even when no router prefix was supplied", async () => {
  const events: unknown[] = [];
  const logger = pino(
    { level: "info" },
    {
      write(line: string) {
        events.push(JSON.parse(line));
      },
    },
  );
  const app = express();
  app.use(...createHttpLoggingMiddleware(logger));
  app.get("/items/:id", (_request, response) => {
    response.sendStatus(204);
  });

  const response = await request(app).get("/items/example").expect(204);
  expect(events).toContainEqual(
    expect.objectContaining({
      route: "/items/:id",
      status: response.status,
      reqId: response.headers["x-request-id"],
    }),
  );
});

test("logs a request failure without serializing dependency error details", async () => {
  const events: unknown[] = [];
  const logger = pino(
    { level: "info" },
    {
      write(line: string) {
        events.push(JSON.parse(line));
      },
    },
  );
  const app = express();
  app.use(...createHttpLoggingMiddleware(logger));
  app.get("/failure", (_request, response) => {
    Object.assign(response, { err: new Error("private dependency details") });
    response.status(500).json({ message: "Internal server error" });
  });

  await request(app).get("/failure").expect(500);
  expect(events).toContainEqual(
    expect.objectContaining({
      level: 50,
      route: "/failure",
      status: 500,
      msg: "Request failed",
    }),
  );
  expect(JSON.stringify(events)).not.toContain("private dependency details");
});
