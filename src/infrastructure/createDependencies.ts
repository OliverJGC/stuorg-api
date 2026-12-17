import { PrismaClient } from "@prisma/client";
import { getLogger } from "./logging/logger.js";

import { getRuntimeConfig } from "../config/runtimeConfig.js";
import type { ApplicationDependencies, RuntimeConfig } from "../types/config.js";

import { createAuthService } from "../modules/auth/authService.js";
import { createUserService } from "../modules/users/userService.js";
import { createMembershipService } from "../modules/memberships/membershipService.js";
import { createOrganizationService } from "../modules/organizations/organizationService.js";

const DATABASE_POOL_DEFAULTS = {
  connect_timeout: "3",
  connection_limit: "1",
  pool_timeout: "3",
  socket_timeout: "3",
} as const;

function addDatabasePoolDefaults(databaseUrl: string): string {
  const url = new URL(databaseUrl);

  for (const [name, value] of Object.entries(DATABASE_POOL_DEFAULTS)) {
    if (!url.searchParams.has(name)) {
      url.searchParams.set(name, value);
    }
  }

  return url.toString();
}

export function createDependencies(config: RuntimeConfig): ApplicationDependencies {
  const datasourceUrl = addDatabasePoolDefaults(config.databaseUrl);
  const database = new PrismaClient({ datasourceUrl });

  getLogger().debug("Initialized application services");

  return {
    authService: createAuthService(database, config.supabaseUrl, config.supabaseServiceRoleKey),
    userService: createUserService(database, config.supabaseUrl, config.supabaseServiceRoleKey),
    membershipService: createMembershipService(database),
    organizationService: createOrganizationService(database),
  };
}

export const { authService, userService, membershipService, organizationService } =
  createDependencies(getRuntimeConfig());
