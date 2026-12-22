import { jest } from "@jest/globals";
import { Prisma, type PrismaClient } from "@prisma/client";

import { createMembershipService } from "../../../src/modules/memberships/membershipService.js";
import { API_MESSAGE } from "../../../src/utils/constants.js";

const input = {
  userId: "123e4567-e89b-42d3-a456-426614174000",
  organizationId: "9279e0cf-762e-46ef-88ec-f1833121de65",
  role: "Member",
  isAdmin: false,
};
const membership = { id: "membership", ...input, organization: { name: "Chess Club" } };
const findFirst = jest.fn<() => Promise<unknown>>();
const findMany = jest.fn<() => Promise<unknown>>();
const create = jest.fn<() => Promise<unknown>>();
const database = { membership: { findFirst, findMany, create } } as unknown as PrismaClient;
const service = createMembershipService(database);

beforeEach(() => {
  findFirst.mockReset();
  findMany.mockReset();
  create.mockReset();
  findFirst.mockResolvedValue(null);
  create.mockResolvedValue(membership);
});

test("returns an empty list when the requested user has no memberships", async () => {
  const memberships: (typeof membership)[] = [];
  findMany.mockResolvedValue(memberships);

  await expect(service.getMembershipByUserId(input.userId)).resolves.toEqual(memberships);
  expect(findMany).toHaveBeenCalledWith({
    where: { userId: input.userId },
    select: {
      id: true,
      userId: true,
      organizationId: true,
      organization: { select: { name: true } },
      role: true,
      isAdmin: true,
    },
  });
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
  await expect(service.onboardUserToOrganization(input)).rejects.toMatchObject({
    statusCode: 409,
    message: API_MESSAGE.MEMBERSHIP_ALREADY_EXISTS,
  });
  expect(create).not.toHaveBeenCalled();
});

test("reports a generic conflict if another request creates the membership first", async () => {
  create.mockRejectedValue(
    new Prisma.PrismaClientKnownRequestError("Unique constraint violation", {
      code: "P2002",
      clientVersion: "test",
      meta: { target: ["userId", "organizationId"] },
    }),
  );

  await expect(service.onboardUserToOrganization(input)).rejects.toMatchObject({
    statusCode: 409,
    message: API_MESSAGE.CONFLICT,
  });
});

test("rejects invalid input before querying the database", async () => {
  await expect(service.onboardUserToOrganization({ ...input, role: " " })).rejects.toMatchObject({
    statusCode: 400,
  });
  expect(findFirst).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

test("finds memberships belonging to the target user", async () => {
  findMany.mockResolvedValue([membership]);
  await expect(service.getMembershipByUserId(input.userId)).resolves.toEqual([membership]);
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { userId: input.userId } }),
  );
});

test("reports membership lookup failures", async () => {
  findMany.mockRejectedValue(new Error("database"));
  await expect(service.getMembershipByUserId(input.userId)).rejects.toMatchObject({ status: 500 });
});
