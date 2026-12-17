import { jest } from "@jest/globals";
import type { PrismaClient } from "@prisma/client";

import { createMembershipService } from "../../../src/modules/memberships/membershipService.js";

const input = {
  userId: "123e4567-e89b-42d3-a456-426614174000",
  organizationId: "9279e0cf-762e-46ef-88ec-f1833121de65",
  role: "Member",
  isAdmin: false,
};
const membership = { id: "membership", ...input, organization: { name: "Chess Club" } };
const findFirst = jest.fn<() => Promise<unknown>>();
const create = jest.fn<() => Promise<unknown>>();
const database = { membership: { findFirst, create } } as unknown as PrismaClient;
const service = createMembershipService(database);

beforeEach(() => {
  findFirst.mockReset();
  create.mockReset();
  findFirst.mockResolvedValue(null);
  create.mockResolvedValue(membership);
});

test("creates a membership when one does not already exist", async () => {
  await expect(service.onboardUserToOrganization(input)).resolves.toEqual(membership);
  expect(findFirst).toHaveBeenCalledWith({
    where: { userId: input.userId, organizationId: input.organizationId },
  });
  expect(create).toHaveBeenCalledWith({
    data: input,
    include: { organization: { select: { name: true } } },
  });
});

test("rejects a duplicate membership", async () => {
  findFirst.mockResolvedValue(membership);
  await expect(service.onboardUserToOrganization(input)).rejects.toMatchObject({ statusCode: 409 });
  expect(create).not.toHaveBeenCalled();
});

test("rejects invalid input before querying the database", async () => {
  await expect(service.onboardUserToOrganization({ ...input, role: " " })).rejects.toMatchObject({
    statusCode: 400,
  });
  expect(findFirst).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});
