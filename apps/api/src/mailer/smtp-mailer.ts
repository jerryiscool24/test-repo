import { createTransport } from "nodemailer";
import type { Mailer } from "@/mailer/mailer";

export type SmtpMailerConfig = {
  from: string;
  host: string;
  port: number;
  /** TLS from the first byte (port 465). False uses STARTTLS when the server offers it. */
  secure: boolean;
  user?: string;
  password?: string;
};

/** Sends through any SMTP server. Locally that's Mailpit (UI on MAILPIT_UI_PORT). */
export const createSmtpMailer = (config: SmtpMailerConfig): Mailer => {
  const transport = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.user ? { auth: { user: config.user, pass: config.password ?? "" } } : {}),
  });

  return {
    send: async (message) => {
      await transport.sendMail({ from: config.from, ...message });
    },
  };
};
