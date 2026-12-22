import { jest } from "@jest/globals";
import { Prisma, type PrismaClient } from "@prisma/client";

import { createUserService } from "../../../src/modules/users/userService.js";
import { userCreationSchema } from "../../../src/modules/users/userSchema.js";

const id = "123e4567-e89b-42d3-a456-426614174000";
const input = {
  firstName: " Ada ",
  lastName: " Miner ",
  email: "ada@miners.utep.edu",
  password: "password123",
};
const user = {
  id,
  firstName: "Ada",
  lastName: "Miner",
  email: input.email,
  createdAt: new Date(),
  updatedAt: new Date(),
};
const create = jest.fn<() => Promise<typeof user>>();
const findFirst = jest.fn<() => Promise<{ id: string } | null>>();
const fetchMock = jest.fn<typeof fetch>();
const database = { user: { create, findFirst } } as unknown as PrismaClient;
const service = createUserService(database, "https://example.supabase.co", "secret");
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const createUser = (value = input) => service.createUser(value);

beforeEach(() => {
  jest.resetAllMocks();
  global.fetch = fetchMock;
  create.mockResolvedValue(user);
  findFirst.mockResolvedValue(null);
});

test("finds the existing user ID by email case-insensitively", async () => {
  findFirst.mockResolvedValue({ id });
  await expect(service.findUserByEmail("ADA@MINERS.UTEP.EDU")).resolves.toEqual({ id });
  expect(findFirst).toHaveBeenCalledWith({
    where: { email: { equals: "ADA@MINERS.UTEP.EDU", mode: "insensitive" } },
    select: { id: true },
  });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

test("returns null when no email matches", async () => {
  await expect(service.findUserByEmail(input.email)).resolves.toBeNull();
});

test("maps database errors during the email lookup", async () => {
  findFirst.mockRejectedValue(new Error("database unavailable"));
  await expect(service.findUserByEmail(input.email)).rejects.toMatchObject({ status: 500 });
  expect(fetchMock).not.toHaveBeenCalled();
});

test("creates a confirmed auth account and a user with its ID", async () => {
  fetchMock.mockResolvedValueOnce(json({ id }));
  await expect(createUser()).resolves.toEqual({
    id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
  });
  expect(fetchMock).toHaveBeenCalledWith(
    "https://example.supabase.co/auth/v1/admin/users",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ email: input.email, password: input.password, email_confirm: true }),
    }),
  );
  expect(create).toHaveBeenCalledWith({
    data: { id, firstName: "Ada", lastName: "Miner", email: input.email },
  });
});

test.each(["a@utep.edu", "a@MINERS.UTEP.EDU"])("accepts an allowed domain: %s", (email) => {
  expect(userCreationSchema.safeParse({ ...input, email }).success).toBe(true);
});

test.each([
  { ...input, firstName: "   " },
  { ...input, lastName: "" },
  { ...input, email: "a@evilutep.edu" },
  { ...input, email: "a@utep.edu.example.com" },
  { ...input, email: "invalid" },
  { ...input, password: "short" },
])("rejects invalid input before calling dependencies", async (invalid) => {
  await expect(createUser(invalid)).rejects.toMatchObject({ status: 400 });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

test("deletes the auth account and maps the database error when insertion fails", async () => {
  fetchMock
    .mockResolvedValueOnce(json({ id }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  create.mockRejectedValueOnce(
    new Prisma.PrismaClientKnownRequestError("failure", { code: "P2002", clientVersion: "test" }),
  );
  await expect(createUser()).rejects.toMatchObject({ status: 409 });
  expect(fetchMock).toHaveBeenLastCalledWith(
    `https://example.supabase.co/auth/v1/admin/users/${id}`,
    expect.objectContaining({ method: "DELETE" }),
  );
});

test("reports a cleanup failure", async () => {
  fetchMock.mockResolvedValueOnce(json({ id })).mockRejectedValueOnce(new Error("network"));
  create.mockRejectedValueOnce(new Error("database"));
  await expect(createUser()).rejects.toMatchObject({
    status: 500,
    message: "User creation and auth account cleanup failed",
  });
});

test.each([json({}, 400), json({}, 401), json({}, 429), json({}, 500), json({ id: "bad" })])(
  "rejects auth failures without inserting a user",
  async (response) => {
    fetchMock.mockResolvedValueOnce(response);
    await expect(createUser()).rejects.toMatchObject({ status: 503 });
    expect(create).not.toHaveBeenCalled();
  },
);

test("updates only the target Auth password using server credentials", async () => {
  fetchMock.mockResolvedValueOnce(json({ id }));
  await expect(service.updateUserPassword(id, input.password)).resolves.toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith(`https://example.supabase.co/auth/v1/admin/users/${id}`, {
    method: "PUT",
    headers: {
      apikey: "secret",
      Authorization: "Bearer secret",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: input.password }),
  });
  expect(create).not.toHaveBeenCalled();
});

test.each([400, 503])("maps a rejected password update (%s)", async (status) => {
  fetchMock.mockResolvedValueOnce(json({}, status));
  await expect(service.updateUserPassword(id, input.password)).rejects.toMatchObject({
    status: 503,
  });
});

test("maps network failure during password update", async () => {
  fetchMock.mockRejectedValueOnce(new Error("network"));
  await expect(service.updateUserPassword(id, input.password)).rejects.toMatchObject({
    status: 503,
  });
});
