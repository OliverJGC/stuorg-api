import { Prisma } from "@prisma/client";

import { jest } from "@jest/globals";
import { Server } from "node:http";

import { createAppConfig } from "../mocks/configMocks.js";
import { captureLogs } from "../mocks/loggingMocks.js";

const prismaOptions = jest.fn<(options: { datasourceUrl: string }) => void>();
jest.unstable_mockModule("@prisma/client", () => ({
  Prisma,

  PrismaClient: class {
    constructor(options: { datasourceUrl: string }) {
      prismaOptions(options);
    }
  },
}));

afterEach(() => jest.restoreAllMocks());

test("boots on the configured port and retains explicit database pool settings", async () => {
  jest.replaceProperty(process, "env", {
    NODE_ENV: "test",
    PORT: "6412",
    DATABASE_URL: `${createAppConfig.databaseUrl}?connection_limit=5`,
    CORS_ORIGINS: createAppConfig.corsOrigins.join(","),
    SUPABASE_URL: createAppConfig.supabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: createAppConfig.supabaseServiceRoleKey,
  });

  const listen = jest.spyOn(Server.prototype, "listen").mockImplementation(function (
    this: Server,
    ...args: unknown[]
  ) {
    const callback = args.at(-1);
    if (typeof callback === "function") {
      callback();
    }
    return this;
  });
  const log = captureLogs();

  await import("../../src/server.js");

  expect(listen).toHaveBeenCalledWith(6412, expect.any(Function));
  expect(log.calls).toContainEqual([{ port: 6412 }, "Server listening"]);
  const url = new URL(prismaOptions.mock.calls[0]![0].datasourceUrl);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    connection_limit: "5",
    connect_timeout: "3",
    pool_timeout: "3",
    socket_timeout: "3",
  });
});
