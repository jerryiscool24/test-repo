import { randomUUID } from "node:crypto";
// example:start
import { readFile } from "node:fs/promises";
// example:end
import { expect, test } from "@playwright/test";
import { firstLink, waitForEmail } from "../src/mailpit.ts";

// example:start
// The example feature end to end, as a user sees it: sign up, verify the address from the
// email, log in, write/edit/delete a note with an attachment, log out.
// example:end
// no-example: // A user's first visit end to end, as they see it: sign up, verify the address from
// no-example: // the email, log in, log out.

// example:start
const journey = "a new user signs up, manages a note with an attachment and logs out";
// example:end
// no-example: const journey = "a new user signs up, verifies the address, logs in and logs out";

test(journey, async ({ page, browser }) => {
  // A fresh address per run, so the suite can run again against the same stack.
  const email = `e2e-${randomUUID()}@example.test`;
  const password = "e2e-password-123";

  await test.step("sign up", async () => {
    await page.goto("/sign-up");
    await page.getByLabel("Name").fill("E2E User");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page.getByText("Check your inbox")).toBeVisible();
    await expect(page.getByText(`We sent a verification link to ${email}`)).toBeVisible();
  });

  await test.step("verify the address from the email", async () => {
    const body = await waitForEmail({ to: email, subject: "Verify your email address" });
    // Opened like a link clicked in a mail client: a separate browser session.
    const mailClient = await browser.newContext();
    const tab = await mailClient.newPage();
    await tab.goto(firstLink(body));
    await expect(tab.getByText("Email verified")).toBeVisible();
    await mailClient.close();
  });

  await test.step("log in", async () => {
    await page.getByRole("link", { name: "Back to log in" }).click();
    // The page we leave has an Email field too: wait for the login form before typing.
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Your account")).toBeVisible();
    await expect(page.getByRole("link", { name: email })).toBeVisible();
  });

  // example:start
  await test.step("create a note", async () => {
    await page.getByRole("link", { name: "Notes" }).click();
    await expect(page.getByText("No notes yet.")).toBeVisible();
    await page.getByRole("link", { name: "New note" }).click();
    await page.getByLabel("Title").fill("Shopping list");
    await page.getByLabel("Body").fill("Milk\nBread");
    await page.getByRole("button", { name: "Create note" }).click();
    await expect(page.getByText("Note created")).toBeVisible();
    await expect(page.getByText("Shopping list")).toBeVisible();
    await expect(page.getByText("Milk")).toBeVisible();
  });

  await test.step("edit the note", async () => {
    await page.getByRole("link", { name: "Edit" }).click();
    await expect(page.getByLabel("Title")).toHaveValue("Shopping list");
    await page.getByLabel("Title").fill("Weekend shopping list");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Note saved")).toBeVisible();
    await expect(page.getByText("Weekend shopping list")).toBeVisible();
  });

  const fileContent = `Attached by the end-to-end test ${randomUUID()}\n`;

  await test.step("attach a file", async () => {
    await expect(page.getByText("No attachments yet.")).toBeVisible();
    await page.getByLabel("Choose a file to attach").setInputFiles({
      name: "receipt.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(fileContent),
    });
    await expect(page.getByText("Attached receipt.txt")).toBeVisible();
    await expect(
      page.getByRole("main").getByRole("listitem").filter({ hasText: "receipt.txt" }),
    ).toBeVisible();
  });

  await test.step("download the file", async () => {
    const downloading = page.waitForEvent("download");
    await page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ hasText: "receipt.txt" })
      .getByRole("button", { name: "Download" })
      .click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe("receipt.txt");
    expect(await readFile(await download.path(), "utf8")).toBe(fileContent);
  });

  await test.step("delete the note", async () => {
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Note deleted")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
    await expect(page.getByText("No notes yet.")).toBeVisible();
  });
  // example:end

  await test.step("log out", async () => {
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    // example:start
    // Signed-out users can't get back to their notes.
    await page.goto("/notes");
    // example:end
    // no-example: // Signed-out users can't get back to their account page.
    // no-example: await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  });
});
