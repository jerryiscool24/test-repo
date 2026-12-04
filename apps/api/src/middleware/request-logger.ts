import type { MiddlewareHandler } from "hono";
import type { Logger } from "@/logger";
import type { AppEnv } from "@/middleware/types";

/**
 * Puts a child logger bound to the request ID on the context (`c.var.logger`) and logs
 * one line per request when it completes. Use `c.var.logger` in routes so every line
 * of a request carries the same `requestId`. Must run after the requestId middleware.
 */
export const requestLogger =
  (logger: Logger): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const startedAt = performance.now();
    const log = logger.child({ requestId: c.var.requestId });
    c.set("logger", log);

    await next();

    log.info(
      {
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: Math.round(performance.now() - startedAt),
      },
      "request completed",
    );
  };
