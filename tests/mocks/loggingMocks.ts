import { jest } from "@jest/globals";

import { Writable } from "node:stream";

import { createLogger, getLogger } from "../../src/infrastructure/logging/logger.js";

export function captureLogs() {
  const calls: unknown[][] = [];

  for (const level of ["debug", "info", "warn", "error"] as const) {
    jest.spyOn(getLogger(), level).mockImplementation((...args: unknown[]) => {
      calls.push(args);
    });
  }

  return { calls };
}

export function captureLogger() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(String(chunk));
      callback();
    },
  });
  const logger = createLogger({ environment: "production", logLevel: "debug" }, destination);

  return { logger, lines };
}
