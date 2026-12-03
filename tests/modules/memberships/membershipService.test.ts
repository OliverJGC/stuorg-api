import { jest } from "@jest/globals";
import type { PrismaClient } from "@prisma/client";

import { createMembershipService } from "../../../src/modules/memberships/membershipService.js";

import { mockMembership as membership } from "../../mocks/membershipMocks.js";

test("queries only the requested user's memberships and includes each organization", async () => {
  const findMany = jest.fn<() => Promise<unknown[]>>().mockResolvedValue([membership]);
  const database = { membership: { findMany } } as unknown as PrismaClient;
  const service = createMembershipService(database);

  await expect(service.getMembershipsByUserId("user-1")).resolves.toEqual([membership]);
  expect(findMany).toHaveBeenCalledWith({
    where: { userId: "user-1" },
    include: { organization: true },
  });
});
