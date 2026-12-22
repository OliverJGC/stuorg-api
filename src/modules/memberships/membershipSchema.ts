import { z } from "zod";

import { userCreationSchema } from "../users/userSchema.js";

export const membershipCreationSchema = z.object({
  userId: z.string().uuid(),
  organizationId: z.string().uuid(),
  role: z.string().trim().min(1).max(50),
  isAdmin: z.boolean(),
});

export const validateOnboardUserSchema = z.object({
  firstName: userCreationSchema.shape.firstName,
  lastName: userCreationSchema.shape.lastName,
  email: userCreationSchema.shape.email,
  password: userCreationSchema.shape.password,
  role: z.string().trim().min(1).max(50),
  isAdmin: z.boolean(),
});

export const validateUpdatePasswordSchema = z.object({
  email: userCreationSchema.shape.email,
  password: userCreationSchema.shape.password,
});
