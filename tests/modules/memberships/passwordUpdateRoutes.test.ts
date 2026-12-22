import { API_MESSAGE } from "../../../src/utils/constants.js";
import { jest } from "@jest/globals";
import request from "supertest";
import type { MembershipService } from "../../../src/modules/memberships/membershipService.js";
import type { UserService } from "../../../src/modules/users/userService.js";
import { HttpError } from "../../../src/types/httpError.js";
import {
  createAuthenticatedServiceMock,
  mockAccessCookie,
  mockUser,
} from "../../mocks/authMocks.js";
import { createAppConfig } from "../../mocks/configMocks.js";
import { mockMembership } from "../../mocks/membershipMocks.js";

const authService = createAuthenticatedServiceMock();
const findUserByEmail = jest.fn<UserService["findUserByEmail"]>();
const getMembershipByUserId = jest.fn<MembershipService["getMembershipByUserId"]>();
const updateUserPassword = jest.fn<UserService["updateUserPassword"]>();

jest.unstable_mockModule("../../../src/infrastructure/createDependencies.js", () => ({
  authService,
  userService: { findUserByEmail, updateUserPassword },
  membershipService: { getMembershipByUserId },
  organizationService: {},
}));

const { createApp } = await import("../../../src/app.js");
const app = createApp(createAppConfig);
const organizationId = "9279e0cf-762e-46ef-88ec-f1833121de65";
const route = `/memberships/${organizationId}/update-password`;
const targetId = "fce6d655-a095-4a01-b672-7d405c52cccb";
const targetMembership = { ...mockMembership, userId: targetId, organizationId };
const actorMembership = { ...mockMembership, userId: mockUser.id, organizationId, isAdmin: true };
const input = { email: "ada@utep.edu", password: "example-password" };

beforeEach(() => {
  jest.resetAllMocks();
  authService.authenticateSession.mockResolvedValue({
    user: mockUser,
    memberships: [actorMembership],
    refreshedSession: undefined,
  });
  findUserByEmail.mockResolvedValue({ id: targetId });
  getMembershipByUserId.mockResolvedValue([targetMembership]);
  updateUserPassword.mockResolvedValue(undefined);
});

function submit(body: object = input) {
  return request(app).patch(route).set("Cookie", mockAccessCookie).send(body);
}

test.each([false, true])("updates another member's password (Admin: %s)", async (isAdmin) => {
  getMembershipByUserId.mockResolvedValue([{ ...targetMembership, isAdmin }]);
  const response = await submit().expect(200);
  expect(updateUserPassword).toHaveBeenCalledWith(targetId, input.password);
  expect(response.headers["set-cookie"]).toBeUndefined();
});

test("implements the agreed PATCH request and response", async () => {
  await request(app)
    .patch(route)
    .set("Cookie", mockAccessCookie)
    .send({ email: input.email, password: input.password })
    .expect(200, { ok: true });
});

test("rejects unauthenticated requests", async () => {
  await request(app).patch(route).send(input).expect(401);
  expect(updateUserPassword).not.toHaveBeenCalled();
});

test.each([{ memberships: [] }, { memberships: [{ ...actorMembership, isAdmin: false }] }])(
  "rejects callers without Admin access (%j)",
  async ({ memberships }) => {
    authService.authenticateSession.mockResolvedValue({
      user: mockUser,
      memberships,
      refreshedSession: undefined,
    });
    await submit().expect(403);
    expect(findUserByEmail).not.toHaveBeenCalled();
    expect(updateUserPassword).not.toHaveBeenCalled();
  },
);

test.each([{ email: "ada@example.com" }, { password: "short" }, { password: "x".repeat(1025) }])(
  "rejects invalid input before lookup",
  async (invalid) => {
    await submit({ ...input, ...invalid }).expect(400);
    expect(findUserByEmail).not.toHaveBeenCalled();
  },
);

test("normalizes the email before lookup", async () => {
  await submit({ ...input, email: " ADA@UTEP.EDU " }).expect(200);
  expect(findUserByEmail).toHaveBeenCalledWith(input.email);
});

test("rejects self updates", async () => {
  findUserByEmail.mockResolvedValue({ id: mockUser.id });
  await submit().expect(403);
  expect(updateUserPassword).not.toHaveBeenCalled();
});

test.each([false, true])("rejects unknown or outside members (known: %s)", async (known) => {
  if (!known) {
    findUserByEmail.mockResolvedValue(null);
  }
  getMembershipByUserId.mockResolvedValue([{ ...targetMembership, organizationId: "other" }]);
  const response = await submit().expect(404);
  expect(updateUserPassword).not.toHaveBeenCalled();
  expect(response.body).toEqual({ message: "User is not a member of this organization" });
});

test("returns a service unavailable error when Supabase rejects the update", async () => {
  updateUserPassword.mockRejectedValue(new HttpError(API_MESSAGE.SERVICE_UNAVAILABLE, 503));
  await submit().expect(503);
});

test("rejects a missing request body with 400", async () => {
  await request(app).patch(route).set("Cookie", mockAccessCookie).expect(400);
  expect(findUserByEmail).not.toHaveBeenCalled();
});

test("updates a target with memberships in multiple organizations using the selected organization", async () => {
  getMembershipByUserId.mockResolvedValue([
    { ...targetMembership, organizationId: "other" },
    targetMembership,
  ]);
  await submit().expect(200, { ok: true });
  expect(updateUserPassword).toHaveBeenCalledWith(targetId, input.password);
});

test.each(["user", "membership"] as const)(
  "returns a safe 500 when the %s lookup fails",
  async (lookup) => {
    const error = new HttpError(API_MESSAGE.INTERNAL_SERVER_ERROR, 500);
    if (lookup === "user") {
      findUserByEmail.mockRejectedValue(error);
    } else {
      getMembershipByUserId.mockRejectedValue(error);
    }

    await submit().expect(500, { message: API_MESSAGE.INTERNAL_SERVER_ERROR });
    expect(updateUserPassword).not.toHaveBeenCalled();
  },
);
