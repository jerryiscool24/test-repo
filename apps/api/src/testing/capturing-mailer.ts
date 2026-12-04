import type { EmailMessage, Mailer } from "@/mailer/mailer";

export type CapturingMailer = Mailer & {
  /** Every email sent so far, oldest first. */
  readonly sent: EmailMessage[];
};

/** Test mailer: keeps emails in memory so tests can read links out of them. */
export const createCapturingMailer = (): CapturingMailer => {
  const sent: EmailMessage[] = [];
  return {
    sent,
    send: async (message) => {
      sent.push(message);
    },
  };
};
