import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import type { Mailer } from "@/mailer/mailer";

export type SesMailerConfig = {
  from: string;
  /** Defaults to the AWS SDK's region resolution (AWS_REGION, instance metadata). */
  region?: string | undefined;
  /** SES configuration set for delivery, bounce and complaint events. */
  configurationSet?: string | undefined;
};

/**
 * Sends through Amazon SES (v2 API). Credentials come from the AWS SDK's default chain:
 * the EC2 instance role in production.
 */
export const createSesMailer = (config: SesMailerConfig): Mailer => {
  const client = new SESv2Client(config.region ? { region: config.region } : {});

  return {
    send: async ({ to, subject, text, html }) => {
      await client.send(
        new SendEmailCommand({
          FromEmailAddress: config.from,
          Destination: { ToAddresses: [to] },
          ConfigurationSetName: config.configurationSet,
          Content: {
            Simple: {
              Subject: { Data: subject, Charset: "UTF-8" },
              Body: {
                Text: { Data: text, Charset: "UTF-8" },
                ...(html ? { Html: { Data: html, Charset: "UTF-8" } } : {}),
              },
            },
          },
        }),
      );
    },
  };
};
