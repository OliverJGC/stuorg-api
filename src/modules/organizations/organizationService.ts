import type { PrismaClient } from "@prisma/client";

import { getLogger } from "../../infrastructure/logging/logger.js";
import { handleAndLogPrismaError } from "../../utils/handleAndLogPrismaError.js";
import type { OrganizationNameValidation } from "./types.js";

export function createOrganizationService(database: PrismaClient) {
  async function validateOrganizationName(name: string): Promise<OrganizationNameValidation> {
    try {
      const organization = await database.organization.findFirst({
        where: { name: { equals: name.trim(), mode: "insensitive" } },
        select: { id: true },
      });

      getLogger().info(
        { operation: "validateOrganizationName" },
        "[organizationService] Checked organization name availability",
      );
      return { name, available: organization === null };
    } catch (error) {
      throw handleAndLogPrismaError(error);
    }
  }

  return { validateOrganizationName };
}

export type OrganizationService = ReturnType<typeof createOrganizationService>;
