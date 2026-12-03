import type { PrismaClient } from "@prisma/client";
import type { Membership } from "./types.js";

export function createMembershipService(database: PrismaClient) {
  async function getMembershipsByUserId(userId: string): Promise<Membership[]> {
    const memberships = await database.membership.findMany({
      where: { userId },
      include: {
        organization: true,
      },
    });

    return memberships;
  }

  return { getMembershipsByUserId };
}

export type MembershipService = ReturnType<typeof createMembershipService>;
