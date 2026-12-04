import type { Logger } from "@/logger";

/** Hono environment shared by every route: values middleware puts on the context. */
export type AppEnv = {
  Variables: {
    /** ID of the current request (from the X-Request-Id header or generated). */
    requestId: string;
    /** Logger bound to the current request: every line carries `requestId`. */
    logger: Logger;
  };
};
