import { jest } from "@jest/globals";
import type { PrismaClient, Prisma } from "@prisma/client";

import type { AuthClient } from "../../src/types/config.js";
import {
  createOrganizationService,
  type OrganizationService,
} from "../../src/modules/organizations/organizationService.js";

import { mockCredentials } from "./authMocks.js";
import { mockMembership } from "./membershipMocks.js";

export function createOrganizationDependencies() {
  const auth = {
    createUser: jest.fn<AuthClient["createUser"]>(),
    deleteUser: jest.fn<AuthClient["deleteUser"]>(),
  };
  const findFirst = jest.fn<(input: unknown) => Promise<{ id: string } | null>>();
  const transaction =
    jest.fn<
      (callback: (client: Prisma.TransactionClient) => Promise<unknown>) => Promise<unknown>
    >();
  const database = {
    $transaction: transaction,
    organization: { findFirst },
  } as unknown as PrismaClient;

  return {
    auth,
    database,
    findFirst,
    transaction,
    organizationService: createOrganizationService(database, auth),
  };
}

export const mockOrganizationInput = {
  name: "Engineering Club",
  admin: {
    firstName: "Alex",
    lastName: "Rivera",
    email: "alex@miners.utep.edu",
    password: "example-password",
    role: "President",
  },
};

export function createOrganizationServiceMock() {
  return {
    createOrganization: jest.fn<OrganizationService["createOrganization"]>(),
    validateOrganizationName: jest.fn<OrganizationService["validateOrganizationName"]>(),
  };
}

export const mockChessClubInput = {
  name: mockMembership.organization.name,
  admin: { ...mockCredentials, firstName: "Alex", lastName: "Smith", role: "President" },
};
