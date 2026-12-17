import { jest } from "@jest/globals";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";

import { createOrganizationService } from "../../../src/modules/organizations/organizationService.js";
import { API_MESSAGE } from "../../../src/utils/constants.js";
import { createAuthenticatedServiceMock, mockAccessCookie } from "../../mocks/authMocks.js";
import { createAppConfig } from "../../mocks/configMocks.js";

const findFirst = jest.fn<() => Promise<{ id: string } | null>>();
const database = { organization: { findFirst } } as unknown as PrismaClient;
const authService = createAuthenticatedServiceMock();
jest.unstable_mockModule("../../../src/infrastructure/createDependencies.js", () => ({
  authService,
  membershipService: {},
  userService: {},
  organizationService: createOrganizationService(database),
}));

const { createApp } = await import("../../../src/app.js");
const app = createApp(createAppConfig);
const route = "/organizations/name-availability";

beforeEach(() => {
  findFirst.mockReset();
  authService.authenticateSession.mockClear();
});

test("rejects signed-out users before looking up the name", async () => {
  await request(app).post(route).send({ name: "Chess Club" }).expect(401, {
    message: API_MESSAGE.UNAUTHORIZED,
  });
  expect(findFirst).not.toHaveBeenCalled();
});

test("rejects a blank name before looking it up", async () => {
  await request(app).post(route).set("Cookie", mockAccessCookie).send({ name: " " }).expect(400, {
    message: API_MESSAGE.INVALID_INPUT,
  });
  expect(findFirst).not.toHaveBeenCalled();
});

test.each([
  { organization: null, isAvailable: true },
  { organization: { id: "organization-id" }, isAvailable: false },
])(
  "checks the trimmed name regardless of case (available: $isAvailable)",
  async ({ organization, isAvailable }) => {
    findFirst.mockResolvedValue(organization);
    await request(app)
      .post(route)
      .set("Cookie", mockAccessCookie)
      .send({ name: "  Chess Club  " })
      .expect(200, {
        name: "Chess Club",
        isAvailable,
      });
    expect(authService.authenticateSession).toHaveBeenCalledTimes(1);
    expect(findFirst).toHaveBeenCalledWith({
      where: { name: { equals: "Chess Club", mode: "insensitive" } },
      select: { id: true },
    });
  },
);
