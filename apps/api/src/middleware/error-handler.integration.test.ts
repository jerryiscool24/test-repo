import { errorResponseSchema } from "@boilerplate/shared/errors";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/errors";
import { validate } from "@/middleware/validate";
import { useTestApp } from "@/testing/test-app";

describe("error format", () => {
  const t = useTestApp();

  it.each([
    [new NotFoundError("Note not found"), 404, "NOT_FOUND"],
    [new ForbiddenError("Not your note"), 403, "FORBIDDEN"],
    [new UnauthorizedError("Sign in first"), 401, "UNAUTHORIZED"],
    [new ConflictError("Title already used"), 409, "CONFLICT"],
    [new ValidationError("Title is too long"), 400, "VALIDATION_ERROR"],
  ])("maps %s to %i %s", async (error, status, code) => {
    t.app.get("/test/throws", () => {
      throw error;
    });

    const response = await t.request("/api/test/throws");

    expect(response.status).toBe(status);
    expect(errorResponseSchema.parse(await response.json()).error).toMatchObject({
      code,
      message: error.message,
    });
  });

  it("includes details when the error has them", async () => {
    t.app.get("/test/throws", () => {
      throw new ConflictError("Title already used", { details: { field: "title" } });
    });

    const response = await t.request("/api/test/throws");

    expect(await response.json()).toEqual({
      error: { code: "CONFLICT", message: "Title already used", details: { field: "title" } },
    });
  });

  it("reports zod validation failures in the same format", async () => {
    t.app.post(
      "/test/widgets",
      validate("json", z.object({ title: z.string().min(1), body: z.string() })),
      (c) => c.json(c.req.valid("json")),
    );

    const response = await t.requestJson("/api/test/widgets", "POST", { title: "" });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request",
        details: {
          issues: [
            { path: "json.title", message: "Too small: expected string to have >=1 characters" },
            { path: "json.body", message: "Invalid input: expected string, received undefined" },
          ],
        },
      },
    });
  });

  it("rejects a malformed JSON body as a bad request", async () => {
    t.app.post("/test/widgets", validate("json", z.object({ title: z.string() })), (c) =>
      c.json(c.req.valid("json")),
    );

    const response = await t.request("/api/test/widgets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });

    expect(response.status).toBe(400);
    expect(errorResponseSchema.parse(await response.json()).error.code).toBe("BAD_REQUEST");
  });

  it("answers unknown routes with NOT_FOUND", async () => {
    const response = await t.request("/api/does-not-exist");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "No route for GET /api/does-not-exist" },
    });
  });

  it("hides unexpected errors behind a generic 500 and logs them", async () => {
    t.app.get("/test/throws", () => {
      throw new Error("connection string leaked: postgres://secret");
    });

    const response = await t.request("/api/test/throws");

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    const errorLine = t.logs.find((line) => line.level === "error");
    expect(errorLine?.msg).toBe("unhandled error");
    expect(errorLine?.requestId).toBe(response.headers.get("x-request-id"));
  });
});
