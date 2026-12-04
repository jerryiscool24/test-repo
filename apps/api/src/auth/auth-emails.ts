import type { EmailMessage } from "@/mailer/mailer";

type Recipient = { name: string; email: string };

export const verificationEmail = (user: Recipient, url: string): EmailMessage => ({
  to: user.email,
  subject: "Verify your email address",
  text: [
    `Hi ${user.name},`,
    "",
    "Confirm your email address by opening this link:",
    url,
    "",
    "If you didn't create an account, you can ignore this email.",
  ].join("\n"),
});

export const resetPasswordEmail = (user: Recipient, url: string): EmailMessage => ({
  to: user.email,
  subject: "Reset your password",
  text: [
    `Hi ${user.name},`,
    "",
    "Choose a new password by opening this link (valid for one hour):",
    url,
    "",
    "If you didn't ask to reset your password, you can ignore this email.",
  ].join("\n"),
});
