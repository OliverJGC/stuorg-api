import type { PrismaClient } from "@prisma/client";
import { getLogger } from "../../infrastructure/logging/logger.js";
import { HttpError } from "../../types/httpError.js";
import { handleAndLogPrismaError } from "../../utils/handleAndLogPrismaError.js";

import { membershipCreationSchema } from "./membershipSchema.js";
import type { Membership, UserToOnboard } from "./types.js";

export function createMembershipService(database: PrismaClient) {
  async function onboardUserToOrganization(userToOnboard: UserToOnboard): Promise<Membership> {
    const input = membershipCreationSchema.safeParse(userToOnboard);

    if (!input.success) {
      getLogger().warn(
        { operation: "onboardUserToOrganization", status: 400 },
        "[membershipService] Invalid membership data",
      );
      throw new HttpError("Invalid membership data", 400);
    }

    const { userId, organizationId, role, isAdmin } = input.data;

    let existingMembership;
    try {
      existingMembership = await database.membership.findFirst({
        where: { userId, organizationId },
      });
    } catch (error) {
      throw handleAndLogPrismaError(error);
    }

    if (existingMembership) {
      getLogger().warn(
        { operation: "onboardUserToOrganization", status: 409 },
        "[membershipService] Membership already exists",
      );
      throw new HttpError("Membership already exists", 409);
    }

    let membership: Membership;
    try {
      membership = await database.membership.create({
        data: {
          userId,
          organizationId,
          role,
          isAdmin,
        },
        include: {
          organization: {
            select: {
              name: true,
            },
          },
        },
      });
    } catch (error) {
      throw handleAndLogPrismaError(error);
    }

    getLogger().info(
      { operation: "onboardUserToOrganization", status: 201 },
      "[membershipService] User onboarded to organization",
    );

    return membership;
  }

  return { onboardUserToOrganization };
}

export type MembershipService = ReturnType<typeof createMembershipService>;
