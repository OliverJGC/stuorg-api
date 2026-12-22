import { Prisma } from "@prisma/client";

import { getLogger } from "../infrastructure/logging/logger.js";
import { HttpError } from "../types/httpError.js";
import { API_MESSAGE } from "./constants.js";
import { getHttpErrorMessage } from "./errorHelpers.js";

const prismaErrors: Record<string, number> = {
  P2000: 400,
  P2001: 404,
  P2002: 409,
  P2003: 409,
  P2011: 400,
  P2014: 409,
  P2015: 404,
  P2024: 503,
  P2025: 404,
  P2028: 500,
  P2034: 409,
  P2037: 503,
};

export function handleAndLogPrismaError(error: unknown): HttpError {
  // Keep existing HTTP errors unchanged.
  if (error instanceof HttpError) {
    return error;
  }

  // For a known Prisma error, log its code and use the matching HTTP status.
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const status = prismaErrors[error.code] ?? 500;
    getLogger().error(
      {
        dependency: "prisma",
        code: error.code in prismaErrors ? error.code : "unknown",
        status,
      },
      "Database operation failed",
    );
    return new HttpError(getHttpErrorMessage(status), status);
  }

  // We don't recognize this error, so treat it as a database failure. Only call this helper around database operations.
  getLogger().error(
    { dependency: "prisma", code: "unknown", status: 500 },
    "Database operation failed",
  );
  return new HttpError(API_MESSAGE.INTERNAL_SERVER_ERROR, 500);
}
