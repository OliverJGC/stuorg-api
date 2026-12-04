import { z } from "zod";

export const validateNameSchema = z.object({ name: z.string().trim().min(1) });
