/** One outgoing email. `text` is required so every email reads well in any client. */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

/**
 * Sends email. The app depends on this interface only; adapters decide how mail
 * leaves the process: SMTP (Mailpit locally) or Amazon SES, chosen by MAIL_TRANSPORT
 * in create-mailer.ts. Tests use the capturing mailer in src/testing.
 */
export type Mailer = {
  send: (message: EmailMessage) => Promise<void>;
};
