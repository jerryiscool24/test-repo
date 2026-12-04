import {
  attachmentPageSchema,
  attachmentSchema,
  downloadLinkSchema,
  uploadTicketSchema,
} from "@boilerplate/shared/attachments";
import { errorResponseSchema } from "@boilerplate/shared/errors";
import { noteSchema } from "@boilerplate/shared/notes";
import { beforeAll, describe, expect, it } from "vitest";
import type { TestBrowser } from "@/testing/test-app";
import { useTestApp } from "@/testing/test-app";
import { ensureTestBucket } from "@/testing/test-storage";
import { signInAsNewUser } from "@/testing/test-users";

const createNote = async (browser: TestBrowser, title = "With files") => {
  const response = await browser.requestJson("/api/notes", "POST", { title });
  expect(response.status).toBe(201);
  return noteSchema.parse(await response.json());
};

const requestUpload = async (
  browser: TestBrowser,
  noteId: string,
  file: { contentType?: string; size: number },
) => {
  const response = await browser.requestJson(
    `/api/notes/${noteId}/attachments/uploads`,
    "POST",
    file,
  );
  expect(response.status).toBe(201);
  return uploadTicketSchema.parse(await response.json());
};

/** The full client flow: ticket, PUT to storage, confirm. Returns the recorded attachment. */
const attachFile = async (
  browser: TestBrowser,
  noteId: string,
  file: { fileName: string; contentType: string; content: string },
) => {
  const ticket = await requestUpload(browser, noteId, {
    contentType: file.contentType,
    size: Buffer.byteLength(file.content),
  });
  const upload = await fetch(ticket.uploadUrl, {
    method: "PUT",
    headers: ticket.headers,
    body: file.content,
  });
  expect(upload.status).toBe(200);
  const response = await browser.requestJson(`/api/notes/${noteId}/attachments`, "POST", {
    attachmentId: ticket.attachmentId,
    fileName: file.fileName,
  });
  expect(response.status).toBe(201);
  return attachmentSchema.parse(await response.json());
};

const listAttachments = async (browser: TestBrowser, noteId: string) => {
  const response = await browser.request(`/api/notes/${noteId}/attachments`);
  expect(response.status).toBe(200);
  return attachmentPageSchema.parse(await response.json());
};

const MISSING_ID = "00000000-0000-7000-8000-000000000001";

const requestDownload = async (browser: TestBrowser, noteId: string, attachmentId: string) => {
  const response = await browser.request(
    `/api/notes/${noteId}/attachments/${attachmentId}/download`,
  );
  expect(response.status).toBe(200);
  return downloadLinkSchema.parse(await response.json());
};

const expectError = async (response: Response, status: number, code: string) => {
  expect(response.status).toBe(status);
  const body = errorResponseSchema.parse(await response.json());
  expect(body.error.code).toBe(code);
  return body.error;
};

describe("note attachments API", () => {
  const t = useTestApp();
  beforeAll(ensureTestBucket);

  describe("upload URLs", () => {
    it("issues a presigned PUT URL that storage accepts the file at", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const content = "hello attachments";

      const ticket = await requestUpload(browser, note.id, {
        contentType: "text/plain",
        size: content.length,
      });

      expect(ticket.method).toBe("PUT");
      expect(Date.parse(ticket.expiresAt)).toBeGreaterThan(Date.now());
      const upload = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: ticket.headers,
        body: content,
      });
      expect(upload.status).toBe(200);
    });

    it("signs the URL for the declared size and content type only", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const ticket = await requestUpload(browser, note.id, {
        contentType: "text/plain",
        size: 5,
      });

      const tooBig = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: ticket.headers,
        body: "much more than five bytes",
      });
      const otherType = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "content-type": "text/html" },
        body: "12345",
      });

      expect(tooBig.status).toBe(403);
      expect(otherType.status).toBe(403);
    });
  });

  describe("recording uploads", () => {
    it("records a confirmed upload and lists it on the note", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      const attachment = await attachFile(browser, note.id, {
        fileName: "report.csv",
        contentType: "text/csv",
        content: "a,b\n1,2\n",
      });

      expect(attachment).toMatchObject({
        noteId: note.id,
        fileName: "report.csv",
        contentType: "text/csv",
        size: 8,
      });
      expect(await listAttachments(browser, note.id)).toEqual({
        items: [attachment],
        nextCursor: null,
      });
    });

    it("lists attachments newest first", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      for (const fileName of ["first.txt", "second.txt"]) {
        await attachFile(browser, note.id, { fileName, contentType: "text/plain", content: "x" });
      }

      const list = await listAttachments(browser, note.id);

      expect(list.items.map((item) => item.fileName)).toEqual(["second.txt", "first.txt"]);
    });

    it("pages through attachments with the shared cursor convention", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      for (const fileName of ["1.txt", "2.txt", "3.txt"]) {
        await attachFile(browser, note.id, { fileName, contentType: "text/plain", content: "x" });
      }
      const page = async (query: string) => {
        const response = await browser.request(`/api/notes/${note.id}/attachments?${query}`);
        expect(response.status).toBe(200);
        return attachmentPageSchema.parse(await response.json());
      };

      const first = await page("limit=2");
      const second = await page(`limit=2&cursor=${first.nextCursor}`);

      expect(first.items.map((item) => item.fileName)).toEqual(["3.txt", "2.txt"]);
      expect(first.nextCursor).toBe(first.items[1]?.id);
      expect(second.items.map((item) => item.fileName)).toEqual(["1.txt"]);
      expect(second.nextCursor).toBeNull();
    });

    it("lists nothing for a note without attachments", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      expect(await listAttachments(browser, note.id)).toEqual({ items: [], nextCursor: null });
    });

    it("refuses to record an upload that never reached storage", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const ticket = await requestUpload(browser, note.id, { size: 3 });

      const response = await browser.requestJson(`/api/notes/${note.id}/attachments`, "POST", {
        attachmentId: ticket.attachmentId,
        fileName: "ghost.txt",
      });

      const error = await expectError(response, 409, "CONFLICT");
      expect(error.message).toBe("The file has not been uploaded");
      expect(await listAttachments(browser, note.id)).toEqual({ items: [], nextCursor: null });
    });

    it("records an upload only once", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const attachment = await attachFile(browser, note.id, {
        fileName: "once.txt",
        contentType: "text/plain",
        content: "once",
      });

      const again = await browser.requestJson(`/api/notes/${note.id}/attachments`, "POST", {
        attachmentId: attachment.id,
        fileName: "twice.txt",
      });

      await expectError(again, 409, "CONFLICT");
      expect(await listAttachments(browser, note.id)).toEqual({
        items: [attachment],
        nextCursor: null,
      });
    });
  });

  describe("download URLs", () => {
    it("issues a presigned GET URL that downloads the file under its name", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const attachment = await attachFile(browser, note.id, {
        fileName: "Résumé 2026.txt",
        contentType: "text/plain",
        content: "hire me",
      });

      const link = await requestDownload(browser, note.id, attachment.id);

      expect(Date.parse(link.expiresAt)).toBeGreaterThan(Date.now());
      const download = await fetch(link.url);
      expect(download.status).toBe(200);
      expect(await download.text()).toBe("hire me");
      expect(download.headers.get("content-type")).toBe("text/plain");
      expect(download.headers.get("content-disposition")).toBe(
        `attachment; filename="R_sum_ 2026.txt"; filename*=UTF-8''R%C3%A9sum%C3%A9%202026.txt`,
      );
    });

    it("answers a missing attachment with 404", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      const response = await browser.request(
        `/api/notes/${note.id}/attachments/${MISSING_ID}/download`,
      );

      const error = await expectError(response, 404, "NOT_FOUND");
      expect(error.message).toBe("Attachment not found");
    });
  });

  describe("deleting the note", () => {
    it("deletes the note's stored files with it", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const attachment = await attachFile(browser, note.id, {
        fileName: "notes.txt",
        contentType: "text/plain",
        content: "gone soon",
      });
      // Signed before the delete and still within its lifetime afterwards.
      const link = await requestDownload(browser, note.id, attachment.id);

      const response = await browser.request(`/api/notes/${note.id}`, { method: "DELETE" });

      expect(response.status).toBe(204);
      expect((await fetch(link.url)).status).toBe(404);
    });

    it("deletes files that were uploaded but never confirmed", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);
      const ticket = await requestUpload(browser, note.id, { contentType: "text/plain", size: 2 });
      await fetch(ticket.uploadUrl, { method: "PUT", headers: ticket.headers, body: "hi" });
      const key = `notes/${note.id}/attachments/${ticket.attachmentId}`;
      expect(await t.deps.storage.head(key)).toBeDefined();

      await browser.request(`/api/notes/${note.id}`, { method: "DELETE" });

      expect(await t.deps.storage.head(key)).toBeUndefined();
    });

    it("leaves the files of other notes alone", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const doomed = await createNote(browser, "Doomed");
      const kept = await createNote(browser, "Kept");
      await attachFile(browser, doomed.id, {
        fileName: "a.txt",
        contentType: "text/plain",
        content: "a",
      });
      const keptFile = await attachFile(browser, kept.id, {
        fileName: "b.txt",
        contentType: "text/plain",
        content: "b",
      });

      await browser.request(`/api/notes/${doomed.id}`, { method: "DELETE" });

      const download = await fetch((await requestDownload(browser, kept.id, keptFile.id)).url);
      expect(await download.text()).toBe("b");
    });
  });

  describe("ownership", () => {
    it("never issues URLs for or lists another user's attachments", async () => {
      const alice = await signInAsNewUser(t, { email: "alice@example.com" });
      const bob = await signInAsNewUser(t, { email: "bob@example.com" });
      const note = await createNote(alice.browser, "Alice's note");
      const attachment = await attachFile(alice.browser, note.id, {
        fileName: "secret.txt",
        contentType: "text/plain",
        content: "secret",
      });
      const base = `/api/notes/${note.id}/attachments`;

      const responses = [
        await bob.browser.request(base),
        await bob.browser.requestJson(`${base}/uploads`, "POST", { size: 1 }),
        await bob.browser.requestJson(base, "POST", {
          attachmentId: attachment.id,
          fileName: "stolen.txt",
        }),
        await bob.browser.request(`${base}/${attachment.id}/download`),
      ];

      for (const response of responses) {
        const error = await expectError(response, 404, "NOT_FOUND");
        expect(error.message).toBe("Note not found");
      }
      expect(await listAttachments(alice.browser, note.id)).toEqual({
        items: [attachment],
        nextCursor: null,
      });
    });

    it("can't claim another user's upload for one's own note", async () => {
      const alice = await signInAsNewUser(t, { email: "alice@example.com" });
      const bob = await signInAsNewUser(t, { email: "bob@example.com" });
      const alicesNote = await createNote(alice.browser);
      const bobsNote = await createNote(bob.browser);
      const attachment = await attachFile(alice.browser, alicesNote.id, {
        fileName: "secret.txt",
        contentType: "text/plain",
        content: "secret",
      });

      const response = await bob.browser.requestJson(
        `/api/notes/${bobsNote.id}/attachments`,
        "POST",
        {
          attachmentId: attachment.id,
          fileName: "stolen.txt",
        },
      );

      await expectError(response, 409, "CONFLICT");
      expect(await listAttachments(bob.browser, bobsNote.id)).toEqual({
        items: [],
        nextCursor: null,
      });
    });

    it("answers a missing note with 404", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const response = await browser.requestJson(
        `/api/notes/${MISSING_ID}/attachments/uploads`,
        "POST",
        { size: 1 },
      );

      await expectError(response, 404, "NOT_FOUND");
    });
  });

  describe("anonymous requests", () => {
    it.each([
      ["GET", `/api/notes/${MISSING_ID}/attachments`],
      ["POST", `/api/notes/${MISSING_ID}/attachments/uploads`],
      ["POST", `/api/notes/${MISSING_ID}/attachments`],
      ["GET", `/api/notes/${MISSING_ID}/attachments/${MISSING_ID}/download`],
    ])("rejects %s %s with 401", async (method, path) => {
      const browser = t.browser();
      const response =
        method === "POST"
          ? await browser.requestJson(path, method, { fileName: "x.txt", size: 1 })
          : await browser.request(path);

      await expectError(response, 401, "UNAUTHORIZED");
    });
  });

  describe("validation", () => {
    it.each([
      [{}, "json.size"],
      [{ size: 0 }, "json.size"],
      [{ size: 25 * 1024 * 1024 + 1 }, "json.size"],
      [{ size: 1.5 }, "json.size"],
      [{ contentType: "not a type", size: 1 }, "json.contentType"],
    ])("rejects an upload request of %j", async (input, path) => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      const error = await expectError(
        await browser.requestJson(`/api/notes/${note.id}/attachments/uploads`, "POST", input),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({ issues: [expect.objectContaining({ path })] });
    });

    it("requests an upload URL without a file name (sent once, at confirmation)", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      const response = await browser.requestJson(
        `/api/notes/${note.id}/attachments/uploads`,
        "POST",
        { size: 1 },
      );

      expect(response.status).toBe(201);
    });

    it("defaults an unknown content type to application/octet-stream", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      const ticket = await requestUpload(browser, note.id, {
        contentType: "",
        size: 1,
      });

      expect(ticket.headers).toEqual({ "content-type": "application/octet-stream" });
    });

    it.each([
      [{ fileName: "x.txt" }, "json.attachmentId"],
      [{ attachmentId: "nope", fileName: "x.txt" }, "json.attachmentId"],
      [{ attachmentId: MISSING_ID }, "json.fileName"],
      [{ attachmentId: MISSING_ID, fileName: "   " }, "json.fileName"],
      [{ attachmentId: MISSING_ID, fileName: "x".repeat(256) }, "json.fileName"],
    ])("rejects a confirmation of %j", async (input, path) => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
      const note = await createNote(browser);

      const error = await expectError(
        await browser.requestJson(`/api/notes/${note.id}/attachments`, "POST", input),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({ issues: [expect.objectContaining({ path })] });
    });

    it("rejects ids that are not uuids", async () => {
      const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });

      const error = await expectError(
        await browser.request("/api/notes/123/attachments/456/download"),
        400,
        "VALIDATION_ERROR",
      );

      expect(error.details).toEqual({
        issues: [
          expect.objectContaining({ path: "param.noteId" }),
          expect.objectContaining({ path: "param.attachmentId" }),
        ],
      });
    });
  });
});

describe("deleting a note when storage fails", () => {
  const t = useTestApp({
    deps: ({ storage }) => ({
      storage: {
        ...storage,
        deletePrefix: () => Promise.reject(new Error("storage is down")),
      },
    }),
  });

  it("still deletes the note and logs the files it left behind", async () => {
    const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
    const note = await createNote(browser);

    const response = await browser.request(`/api/notes/${note.id}`, { method: "DELETE" });

    expect(response.status).toBe(204);
    await expectError(await browser.request(`/api/notes/${note.id}`), 404, "NOT_FOUND");
    expect(t.logs).toContainEqual(
      expect.objectContaining({
        level: "error",
        msg: "could not delete a deleted note's files",
        noteId: note.id,
      }),
    );
  });
});
