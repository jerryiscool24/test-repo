import type { ApiEnv } from "@/env";
import type { Mailer } from "@/mailer/mailer";
import { createSesMailer } from "@/mailer/ses-mailer";
import { createSmtpMailer } from "@/mailer/smtp-mailer";

/** Picks the mailer adapter from MAIL_TRANSPORT: `smtp` (default, Mailpit locally) or `ses`. */
export const createMailer = (config: ApiEnv["mail"]): Mailer =>
  config.transport === "ses" ? createSesMailer(config) : createSmtpMailer(config);
