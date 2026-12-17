import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";

import { createLogger } from "./infrastructure/logging/logger.js";
import { createHttpLoggingMiddleware } from "./middleware/httpLoggingMiddleware.js";
import { handleErrorMiddleware } from "./middleware/handleErrorMiddleware.js";
import {
  authService,
  membershipService,
  organizationService,
  userService,
} from "./infrastructure/createDependencies.js";
import { createAuthRouter } from "./modules/auth/authRoutes.js";
import { createMembershipRouter } from "./modules/memberships/membershipRouter.js";
import { createOrganizationRouter } from "./modules/organizations/organizationRoutes.js";
import type { RuntimeConfig } from "./types/config.js";
import { createCookieOptions } from "./utils/cookies.js";
import { requireAuthMiddleware } from "./middleware/requiereAuthMiddleware.js";

export function createApp(
  config: RuntimeConfig,
  logger: Logger = createLogger(config),
): express.Express {
  const app = express();
  app.locals.cookieOptions = createCookieOptions(config);
  app.use(...createHttpLoggingMiddleware(logger));
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  app.use(helmet());

  app.use(
    cors({
      allowedHeaders: ["Authorization", "Content-Type"],
      credentials: true,
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }

        callback(null, false);
      },
    }),
  );
  app.use(express.json({ inflate: false, limit: "100kb" }));
  app.use(cookieParser());

  app.use(
    "/auth",
    (_request, response, next) => {
      response.locals.logRoutePrefix = "/auth";
      next();
    },
    createAuthRouter(authService),
  );

  // Require authentication for all routes after this point
  app.use(requireAuthMiddleware(authService));

  app.use(
    "/memberships",
    (_request, response, next) => {
      response.locals.logRoutePrefix = "/memberships";
      next();
    },
    createMembershipRouter(membershipService, userService),
  );

  app.use(
    "/organizations",
    (_request, response, next) => {
      response.locals.logRoutePrefix = "/organizations";
      next();
    },
    createOrganizationRouter(organizationService),
  );

  app.use(...handleErrorMiddleware);

  return app;
}
