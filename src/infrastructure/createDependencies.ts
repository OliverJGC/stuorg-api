import { PrismaClient } from "@prisma/client";

import { getRuntimeConfig } from "../config/runtimeConfig.js";
import { createAuthService } from "../modules/auth/authService.js";
import { createOrganizationService } from "../modules/organizations/organizationService.js";
import type { ApplicationDependencies, RuntimeConfig } from "../types/config.js";
import { createSupabaseAuthClient } from "./auth/supabaseAuthClient.js";
import { getLogger } from "./logging/logger.js";
import { createMembershipService } from "../modules/memberships/membershipService.js";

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
  const auth = createSupabaseAuthClient(config.supabaseUrl, config.supabaseServiceRoleKey);
  const database = new PrismaClient({ datasourceUrl });

  getLogger().debug("Initialized application services");

  return {
    authService: createAuthService(database, config.supabaseUrl, config.supabaseServiceRoleKey),
    organizationService: createOrganizationService(database, auth),
    membershipService: createMembershipService(database),
  };
}

export const { authService, organizationService, membershipService } =
  createDependencies(getRuntimeConfig());
