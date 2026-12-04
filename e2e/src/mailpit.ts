import { expect } from "@playwright/test";
import { stack } from "./stack.ts";

// Reads mail through Mailpit's HTTP API (https://mailpit.axllent.org/docs/api-v1/).

type MessageSummary = { ID: string; Subject: string };
type Message = { Text: string };

const mailpit = async <T>(path: string): Promise<T> => {
  const response = await fetch(new URL(path, stack.mailpitUrl));
  if (!response.ok) throw new Error(`Mailpit answered ${response.status} for ${path}`);
  return (await response.json()) as T;
};

/** Waits for the newest email to `to` with this subject and returns its plain-text body. */
export const waitForEmail = async ({ to, subject }: { to: string; subject: string }) => {
  const query = new URLSearchParams({ query: `to:"${to}" subject:"${subject}"` });
  let found: MessageSummary | undefined;
  await expect
    .poll(
      async () => {
        const result = await mailpit<{ messages: MessageSummary[] }>(`/api/v1/search?${query}`);
        // Newest first.
        found = result.messages[0];
        return found;
      },
      { message: `email "${subject}" to ${to}`, timeout: 15_000 },
    )
    .toBeDefined();
  if (!found) throw new Error("unreachable");
  const message = await mailpit<Message>(`/api/v1/message/${found.ID}`);
  return message.Text;
};

/** The first http(s) link in an email body. */
export const firstLink = (text: string) => {
  const link = /https?:\/\/\S+/.exec(text)?.[0];
  if (!link) throw new Error(`No link in email:\n${text}`);
  return link;
};
