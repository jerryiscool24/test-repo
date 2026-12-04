import { z } from "zod";

/** GET /api/auth-config: which optional sign-in methods the API has turned on. */
export const authConfigResponseSchema = z.object({
  providers: z.object({
    google: z.boolean(),
  }),
});

export type AuthConfigResponse = z.infer<typeof authConfigResponseSchema>;
