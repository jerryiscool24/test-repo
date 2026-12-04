import type { Database } from "@boilerplate/db/client";
import type { HealthResponse } from "@boilerplate/shared/health";
import { Hono } from "hono";
import type { AppEnv } from "@/middleware/types";
import { checkHealth } from "@/modules/health/health-service";

export const healthRoutes = ({ db }: { db: Database }) =>
  new Hono<AppEnv>().get("/", async (c) => {
    await checkHealth(db);
    return c.json<HealthResponse>({ status: "ok", checks: { database: "ok" } });
  });
