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

    async function getMembershipsByOrganizationId(organizationId: string) {
        // Implementation for fetching memberships by organization ID
    }

    async function createMembership(userId: string, organizationId: string, isAdmin: boolean) {
        // Implementation for creating a new membership
    }

    async function updateMembership(membershipId: string, isAdmin: boolean) {
        // Implementation for updating an existing membership
    }

    async function deleteMembership(membershipId: string) {
        // Implementation for deleting a membership
    }

    return {
        getMembershipsByUserId,
        getMembershipsByOrganizationId,
        createMembership,
        updateMembership,
        deleteMembership,
    };
}

export type MembershipService = ReturnType<typeof createMembershipService>;