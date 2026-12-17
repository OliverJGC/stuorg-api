import { z } from "zod";

const allowedEmailDomains = new Set(["miners.utep.edu", "utep.edu"]);

export const userCreationSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .max(254)
    .refine(
      (email) => allowedEmailDomains.has(email.split("@").at(-1)?.toLowerCase() ?? ""),
      "Email must use an approved UTEP domain",
    ),
  password: z.string().min(8, "Password must be at least 8 characters long").max(1024),
});
