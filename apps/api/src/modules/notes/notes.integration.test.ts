import { demoUser, seed } from "@boilerplate/db/seed";
import { errorResponseSchema } from "@boilerplate/shared/errors";
import { notePageSchema, noteSchema } from "@boilerplate/shared/notes";
import { beforeAll, describe, expect, it } from "vitest";
import type { TestBrowser } from "@/testing/test-app";
import { useTestApp } from "@/testing/test-app";
import { ensureTestBucket } from "@/testing/test-storage";
import { signInAsNewUser } from "@/testing/test-users";

const MISSING_ID = "00000000-0000-7000-8000-000000000001";

const createNote = async (browser: TestBrowser, input: { title: string; body?: string }) => {
  const response = await browser.requestJson("/api/notes", "POST", input);
  expect(response.status).toBe(201);
  return noteSchema.parse(await response.json());
};

const listNotes = async (browser: TestBrowser, query = "") => {
  const response = await browser.request(`/api/notes${query}`);
  expect(response.status).toBe(200);
  return notePageSchema.parse(await response.json());
};

const expectError = async (response: Response, status: number, code: string) => {
  expect(response.status).toBe(status);
  const body = errorResponseSchema.parse(await response.json());
  expect(body.error.code).toBe(code);
  return body.error;
};

describe("notes API", () => {
  const t = useTestApp();
  // Deleting a note deletes its files too.
  beforeAll(ensureTestBucket);

  describe("anonymous requests", () => {
    it.each([
      ["GET", "/api/notes"],
      ["POST", "/api/notes"],
      ["GET", `/api/notes/${MISSING_ID}`],
      ["PATCH", `/api/notes/${MISSING_ID}`],
      ["DELETE", `/api/notes/${MISSING_ID}`],
    ])("rejects %s %s with 401", async (method, path) => {
      const browser = t.browser();
      const response =
        method === "POST" || method === "PATCH"
          ? await browser.requestJson(path, method, { title: "x" })
          : await browser.request(path, { method });

      expect(response.status).toBe(401);
      expect(errorResponseSchema.parse(await response.json())).toEqual({
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
    });
  });

  describe("CRUD", () => {
    it("creates a note and reads it back", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const created = await createNote(browser, { title: "  Groceries  ", body: "Milk, eggs" });

      expect(created).toMatchObject({ title: "Groceries", body: "Milk, eggs" });
      const response = await browser.request(`/api/notes/${created.id}`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(created);
    });

    it("defaults the body to empty", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const created = await createNote(browser, { title: "Title only" });

      expect(created.body).toBe("");
    });

    it("lists the user's notes, newest first", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      await createNote(browser, { title: "First" });
      await createNote(browser, { title: "Second" });

      const page = await listNotes(browser);

      expect(page.items.map((note) => note.title)).toEqual(["Second", "First"]);
      expect(page.nextCursor).toBeNull();
    });

    it("updates only the fields sent", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const created = await createNote(browser, { title: "Draft", body: "Keep me" });

      const response = await browser.requestJson(`/api/notes/${created.id}`, "PATCH", {
        title: "Final",
      });

      expect(response.status).toBe(200);
      const updated = noteSchema.parse(await response.json());
      expect(updated).toMatchObject({ id: created.id, title: "Final", body: "Keep me" });
      expect(Date.parse(updated.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
      const reread = await browser.request(`/api/notes/${created.id}`);
      expect(await reread.json()).toEqual(updated);
    });

    it("deletes a note", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const created = await createNote(browser, { title: "Short-lived" });

      const response = await browser.request(`/api/notes/${created.id}`, { method: "DELETE" });

      expect(response.status).toBe(204);
      await expectError(await browser.request(`/api/notes/${created.id}`), 404, "NOT_FOUND");
      expect((await listNotes(browser)).items).toEqual([]);
    });

    it.each([
      ["GET", undefined],
      ["PATCH", { title: "x" }],
      ["DELETE", undefined],
    ])("answers %s of a missing note with 404", async (method, body) => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const path = `/api/notes/${MISSING_ID}`;

      const response = body
        ? await browser.requestJson(path, method, body)
        : await browser.request(path, { method });

      const error = await expectError(response, 404, "NOT_FOUND");
      expect(error.message).toBe("Note not found");
    });
  });

  describe("pagination", () => {
    it("pages through notes with limit and cursor", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      for (const title of ["one", "two", "three", "four", "five"]) {
        await createNote(browser, { title });
      }

      const first = await listNotes(browser, "?limit=2");
      const second = await listNotes(browser, `?limit=2&cursor=${first.nextCursor}`);
      const third = await listNotes(browser, `?limit=2&cursor=${second.nextCursor}`);

      expect(first.items.map((note) => note.title)).toEqual(["five", "four"]);
      expect(second.items.map((note) => note.title)).toEqual(["three", "two"]);
      expect(third.items.map((note) => note.title)).toEqual(["one"]);
      expect(third.nextCursor).toBeNull();
    });

    it("returns 20 notes per page by default", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      for (let index = 0; index < 21; index++) {
        await createNote(browser, { title: `note ${index}` });
      }

      const page = await listNotes(browser);

      expect(page.items).toHaveLength(20);
      expect(page.nextCursor).not.toBeNull();
    });

    it.each([
      ["?limit=0", "query.limit"],
      ["?limit=101", "query.limit"],
      ["?limit=abc", "query.limit"],
      ["?cursor=not-a-uuid", "query.cursor"],
    ])("rejects %s", async (query, path) => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const error = await expectError(
        await browser.request(`/api/notes${query}`),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({ issues: [expect.objectContaining({ path })] });
    });
  });

  describe("per-user isolation", () => {
    it("never shows or changes another user's notes", async () => {
      const alice = await signInAsNewUser(t, { email: "alice@example.com" });
      const bob = await signInAsNewUser(t, { email: "bob@example.com" });
      const alicesNote = await createNote(alice.browser, { title: "Alice's secret" });
      const path = `/api/notes/${alicesNote.id}`;

      expect((await listNotes(bob.browser)).items).toEqual([]);
      await expectError(await bob.browser.request(path), 404, "NOT_FOUND");
      await expectError(
        await bob.browser.requestJson(path, "PATCH", { title: "Hacked" }),
        404,
        "NOT_FOUND",
      );
      await expectError(await bob.browser.request(path, { method: "DELETE" }), 404, "NOT_FOUND");

      const stillThere = await alice.browser.request(path);
      expect(await stillThere.json()).toEqual(alicesNote);
    });
  });

  describe("seed", () => {
    it("gives the demo user demo notes, without duplicates when re-run", async () => {
      await seed(t.db);
      await seed(t.db);
      const browser = t.browser();
      await browser.requestJson("/api/auth/sign-in/email", "POST", {
        email: demoUser.email,
        password: demoUser.password,
      });

      const page = await listNotes(browser);

      expect(page.items.length).toBeGreaterThan(0);
      expect(new Set(page.items.map((note) => note.id)).size).toBe(page.items.length);
      expect(page.items[0]?.title).toBe("Welcome to your notes");
    });
  });

  describe("validation", () => {
    it.each([
      [{}, "json.title"],
      [{ title: "   " }, "json.title"],
      [{ title: "x".repeat(201) }, "json.title"],
      [{ title: "ok", body: "x".repeat(10_001) }, "json.body"],
      [{ title: 42 }, "json.title"],
    ])("rejects creating %j", async (input, path) => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const error = await expectError(
        await browser.requestJson("/api/notes", "POST", input),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({ issues: [expect.objectContaining({ path })] });
      expect((await listNotes(browser)).items).toEqual([]);
    });

    it("rejects an update with no fields", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const created = await createNote(browser, { title: "Keep" });

      const error = await expectError(
        await browser.requestJson(`/api/notes/${created.id}`, "PATCH", {}),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({
        issues: [{ path: "json", message: "Provide a title or a body" }],
      });
    });

    it("rejects an id that is not a uuid", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const error = await expectError(
        await browser.request("/api/notes/123"),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({ issues: [expect.objectContaining({ path: "param.id" })] });
    });
  });
});
