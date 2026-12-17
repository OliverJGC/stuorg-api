import { jest } from "@jest/globals";
import request from "supertest";

import type { MembershipService } from "../../../src/modules/memberships/membershipService.js";
import type { UserService } from "../../../src/modules/users/userService.js";
import { HttpError } from "../../../src/types/httpError.js";
import { API_MESSAGE } from "../../../src/utils/constants.js";
import {
  createAuthenticatedServiceMock,
  mockAccessCookie,
  mockUser,
} from "../../mocks/authMocks.js";
import { createAppConfig } from "../../mocks/configMocks.js";

const authService = createAuthenticatedServiceMock();
const authenticatedUser = { ...mockUser, id: "123e4567-e89b-42d3-a456-426614174000" };
const createUser = jest.fn<UserService["createUser"]>();
const findUserByEmail = jest.fn<UserService["findUserByEmail"]>();
const onboardUserToOrganization = jest.fn<MembershipService["onboardUserToOrganization"]>();

jest.unstable_mockModule("../../../src/infrastructure/createDependencies.js", () => ({
  authService,
  userService: { createUser, findUserByEmail },
  membershipService: { onboardUserToOrganization },
  organizationService: {},
}));

const { createApp } = await import("../../../src/app.js");
const app = createApp(createAppConfig);
const organizationId = "9279e0cf-762e-46ef-88ec-f1833121de65";
const route = `/memberships/${organizationId}/onboard-user-to-organization`;
const user = {
  id: "fce6d655-a095-4a01-b672-7d405c52cccb",
  firstName: "Alex",
  lastName: "Smith",
  email: "alex@utep.edu",
};
const input = {
  firstName: "Alex",
  lastName: "Smith",
  email: "alex@utep.edu",
  password: "password123",
  organizationId,
  role: "Member",
  isAdmin: false,
};
const membership = {
  id: "membership-id",
  userId: user.id,
  organizationId: input.organizationId,
  organization: { name: "Chess Club" },
  role: input.role,
  isAdmin: false,
};

beforeEach(() => {
  authService.authenticateSession.mockResolvedValue({
    user: authenticatedUser,
    memberships: [
      {
        id: "admin-membership",
        userId: authenticatedUser.id,
        organizationId,
        organization: { name: "Chess Club" },
        role: "Member",
        isAdmin: true,
      },
    ],
    refreshedSession: undefined,
  });
  createUser.mockReset();
  findUserByEmail.mockReset();
  findUserByEmail.mockResolvedValue(null);
  onboardUserToOrganization.mockReset();
  createUser.mockResolvedValue(user);
  onboardUserToOrganization.mockResolvedValue(membership);
});

test("requires authentication before calling either service", async () => {
  await request(app).post(route).send(input).expect(401, { message: API_MESSAGE.UNAUTHORIZED });
  expect(findUserByEmail).not.toHaveBeenCalled();
  expect(createUser).not.toHaveBeenCalled();
  expect(onboardUserToOrganization).not.toHaveBeenCalled();
});

test.each([{ email: "alex@example.com" }, { isAdmin: "false" }, { password: "short" }])(
  "rejects invalid input %p before calling either service",
  async (invalid) => {
    await request(app)
      .post(route)
      .set("Cookie", mockAccessCookie)
      .send({ ...input, ...invalid })
      .expect(400, { message: API_MESSAGE.INVALID_INPUT });
    expect(findUserByEmail).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
    expect(onboardUserToOrganization).not.toHaveBeenCalled();
  },
);

test("creates a user and then a membership", async () => {
  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send(input)
    .expect(201, membership);
  expect(createUser).toHaveBeenCalledWith({
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    password: input.password,
  });
  expect(onboardUserToOrganization).toHaveBeenCalledWith({
    userId: user.id,
    organizationId: input.organizationId,
    role: input.role,
    isAdmin: input.isAdmin,
  });
});

test("preserves the user service's unavailable status and skips membership creation", async () => {
  createUser.mockRejectedValue(new HttpError("Auth service unavailable", 503));
  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send(input)
    .expect(503, { message: API_MESSAGE.SERVICE_UNAVAILABLE });
  expect(onboardUserToOrganization).not.toHaveBeenCalled();
});

test("keeps other membership conflict details private", async () => {
  onboardUserToOrganization.mockRejectedValue(
    new HttpError("Foreign key constraint violation", 409),
  );
  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send(input)
    .expect(409, { message: API_MESSAGE.CONFLICT });
});

test("adds an existing user with the requested role and access", async () => {
  const existingUserId = "e8afdd3a-80f6-4029-ade7-b1b9ee3261ab";
  const existingMembership = {
    ...membership,
    userId: existingUserId,
    role: "Treasurer",
    isAdmin: true,
  };
  findUserByEmail.mockResolvedValue({ id: existingUserId });
  onboardUserToOrganization.mockResolvedValue(existingMembership);

  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send({ ...input, email: " ALEX@UTEP.EDU ", role: "Treasurer", isAdmin: true })
    .expect(201, existingMembership);
  expect(findUserByEmail).toHaveBeenCalledWith("ALEX@UTEP.EDU");
  expect(onboardUserToOrganization).toHaveBeenCalledWith({
    userId: existingUserId,
    organizationId,
    role: "Treasurer",
    isAdmin: true,
  });
  expect(createUser).not.toHaveBeenCalled();
});

test("returns a clear message when the existing user already belongs to the organization", async () => {
  findUserByEmail.mockResolvedValue({ id: user.id });
  onboardUserToOrganization.mockRejectedValue(
    new HttpError(API_MESSAGE.MEMBERSHIP_ALREADY_EXISTS, 409),
  );

  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send(input)
    .expect(409, { message: API_MESSAGE.MEMBERSHIP_ALREADY_EXISTS });
  expect(createUser).not.toHaveBeenCalled();
});

test("reports email lookup errors without creating a user", async () => {
  findUserByEmail.mockRejectedValue(new HttpError("Database unavailable", 503));
  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send(input)
    .expect(503, { message: API_MESSAGE.SERVICE_UNAVAILABLE });
  expect(createUser).not.toHaveBeenCalled();
  expect(onboardUserToOrganization).not.toHaveBeenCalled();
});

test("rejects an authenticated user who is not an organization administrator", async () => {
  authService.authenticateSession.mockResolvedValue({
    user: authenticatedUser,
    memberships: [
      {
        id: "member",
        userId: authenticatedUser.id,
        organizationId,
        organization: { name: "Chess Club" },
        role: "Member",
        isAdmin: false,
      },
    ],
    refreshedSession: undefined,
  });
  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send({ ...input, isAdmin: true })
    .expect(403, { message: API_MESSAGE.FORBIDDEN });
  expect(createUser).not.toHaveBeenCalled();
  expect(onboardUserToOrganization).not.toHaveBeenCalled();
});

test("rejects an admin of another organization", async () => {
  authService.authenticateSession.mockResolvedValue({
    user: authenticatedUser,
    memberships: [
      {
        id: "admin",
        userId: authenticatedUser.id,
        organizationId: "d4e88c03-a33c-40be-9929-c4daf8d272e1",
        organization: { name: "Other" },
        role: "Member",
        isAdmin: true,
      },
    ],
    refreshedSession: undefined,
  });
  await request(app).post(route).set("Cookie", mockAccessCookie).send(input).expect(403);
  expect(createUser).not.toHaveBeenCalled();
});

test("rejects an invalid organization ID before calling services", async () => {
  await request(app)
    .post("/memberships/invalid/onboard-user-to-organization")
    .set("Cookie", mockAccessCookie)
    .send(input)
    .expect(400, { message: API_MESSAGE.BAD_REQUEST });
  expect(createUser).not.toHaveBeenCalled();
});

test("uses the authorized URL organization even if the body specifies another", async () => {
  await request(app)
    .post(route)
    .set("Cookie", mockAccessCookie)
    .send({ ...input, organizationId: "d4e88c03-a33c-40be-9929-c4daf8d272e1" })
    .expect(201);
  expect(onboardUserToOrganization).toHaveBeenCalledWith(
    expect.objectContaining({ organizationId }),
  );
});
