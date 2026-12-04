import { CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import { Repository, TagMutability } from "aws-cdk-lib/aws-ecr";
import {
  OidcProviderNative,
  OpenIdConnectPrincipal,
  PolicyStatement,
  Role,
} from "aws-cdk-lib/aws-iam";
import { ConfigurationSet, EmailIdentity, Identity, SuppressionReasons } from "aws-cdk-lib/aws-ses";
import { Topic } from "aws-cdk-lib/aws-sns";
import { EmailSubscription } from "aws-cdk-lib/aws-sns-subscriptions";
import type { Construct } from "constructs";
import type { InfraConfig } from "./config.ts";

/** Container images built by CI, one ECR repository each. */
export const imageNames = ["api", "web"] as const;
export type ImageName = (typeof imageNames)[number];

export interface SharedStackProps extends StackProps {
  config: InfraConfig;
}

/** Resources used by every environment. */
export class SharedStack extends Stack {
  readonly repositories: Record<ImageName, Repository>;
  /** Every CloudWatch alarm notifies this topic. */
  readonly alarmTopic: Topic;
  readonly emailIdentity: EmailIdentity;
  readonly emailConfigurationSet: ConfigurationSet;
  /** Assumed by GitHub Actions through OIDC to push images and deploy. */
  readonly deployRole: Role;

  constructor(scope: Construct, id: string, props: SharedStackProps) {
    super(scope, id, props);
    const { config } = props;

    const repositoryEntries = imageNames.map((name) => {
      const repository = new Repository(this, `Repository-${name}`, {
        repositoryName: `${config.stackPrefix}/${name}`,
        // Images are tagged with the git SHA and never overwritten, so production
        // deploys exactly the image proven in staging.
        imageTagMutability: TagMutability.IMMUTABLE,
        imageScanOnPush: true,
        lifecycleRules: [
          { description: "Keep the last 50 images for rollback", maxImageCount: 50 },
        ],
      });
      return [name, repository] as const;
    });
    this.repositories = Object.fromEntries(repositoryEntries) as Record<ImageName, Repository>;

    this.alarmTopic = new Topic(this, "AlarmTopic", {
      topicName: `${config.stackPrefix}-alarms`,
      displayName: `${config.stackPrefix} alarms`,
      enforceSSL: true,
    });
    if (config.alarmEmail) {
      this.alarmTopic.addSubscription(new EmailSubscription(config.alarmEmail));
    }

    // SES sending. New accounts start in the SES sandbox: request production access
    // and publish the DKIM records below before sending to real users.
    this.emailConfigurationSet = new ConfigurationSet(this, "EmailConfigurationSet", {
      configurationSetName: config.stackPrefix,
      reputationMetrics: true,
      suppressionReasons: SuppressionReasons.BOUNCES_AND_COMPLAINTS,
      maxDeliveryDuration: Duration.hours(12),
    });
    this.emailIdentity = new EmailIdentity(this, "EmailIdentity", {
      identity: Identity.domain(config.sesDomain),
      configurationSet: this.emailConfigurationSet,
    });
    const dkimRecords = [
      [this.emailIdentity.dkimDnsTokenName1, this.emailIdentity.dkimDnsTokenValue1],
      [this.emailIdentity.dkimDnsTokenName2, this.emailIdentity.dkimDnsTokenValue2],
      [this.emailIdentity.dkimDnsTokenName3, this.emailIdentity.dkimDnsTokenValue3],
    ] as const;
    dkimRecords.forEach(([name, value], index) => {
      new CfnOutput(this, `DkimRecord${index + 1}`, {
        description: `SES DKIM CNAME record ${index + 1} for ${config.sesDomain}`,
        value: `${name} CNAME ${value}`,
      });
    });

    this.deployRole = this.createDeployRole(config);
  }

  /**
   * GitHub Actions deploy role. Only this repository's main branch and its `staging` and
   * `production` GitHub Environments can assume it, with short-lived OIDC credentials.
   */
  private createDeployRole(config: InfraConfig) {
    const githubIssuer = "token.actions.githubusercontent.com";
    const provider = new OidcProviderNative(this, "GithubOidcProvider", {
      url: `https://${githubIssuer}`,
      clientIds: ["sts.amazonaws.com"],
    });
    const role = new Role(this, "DeployRole", {
      roleName: `${config.stackPrefix}-github-deploy`,
      description: `GitHub Actions deploys for ${config.githubRepo}`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new OpenIdConnectPrincipal(provider, {
        StringEquals: { [`${githubIssuer}:aud`]: "sts.amazonaws.com" },
        "ForAnyValue:StringEquals": {
          [`${githubIssuer}:sub`]: [
            `repo:${config.githubRepo}:ref:refs/heads/main`,
            `repo:${config.githubRepo}:environment:staging`,
            `repo:${config.githubRepo}:environment:production`,
          ],
        },
      }),
    });

    for (const repository of Object.values(this.repositories)) {
      repository.grantPullPush(role);
    }

    // Deploys run `docker compose pull && up` on the instances through SSM Run Command.
    role.addToPolicy(
      new PolicyStatement({
        sid: "RunCommandOnProjectInstances",
        actions: ["ssm:SendCommand"],
        resources: [this.formatArn({ service: "ec2", resource: "instance", resourceName: "*" })],
        conditions: { StringEquals: { "ssm:resourceTag/Project": config.stackPrefix } },
      }),
    );
    role.addToPolicy(
      new PolicyStatement({
        sid: "RunShellScriptDocument",
        actions: ["ssm:SendCommand"],
        resources: [
          this.formatArn({
            service: "ssm",
            account: "",
            resource: "document",
            resourceName: "AWS-RunShellScript",
          }),
        ],
      }),
    );
    role.addToPolicy(
      new PolicyStatement({
        sid: "FollowCommandsAndFindInstances",
        actions: [
          "ssm:GetCommandInvocation",
          "ssm:ListCommandInvocations",
          "ec2:DescribeInstances",
        ],
        resources: ["*"],
      }),
    );

    new CfnOutput(this, "DeployRoleArn", {
      description: "Role GitHub Actions assumes through OIDC",
      value: role.roleArn,
    });
    return role;
  }
}
