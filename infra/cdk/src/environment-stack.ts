import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps, Tags } from "aws-cdk-lib";
import {
  AmazonLinuxCpuType,
  CfnEIP,
  Instance,
  MachineImage,
  Peer,
  Port,
  SecurityGroup,
  SubnetType,
  Vpc,
} from "aws-cdk-lib/aws-ec2";
import { Effect, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import {
  Credentials,
  DatabaseInstance,
  DatabaseInstanceEngine,
  PostgresEngineVersion,
} from "aws-cdk-lib/aws-rds";
import { BlockPublicAccess, Bucket, BucketEncryption, HttpMethods } from "aws-cdk-lib/aws-s3";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";
import type { EnvironmentName, InfraConfig } from "./config.ts";
import { addEnvironmentAlarms } from "./environment-alarms.ts";
import { environmentSettings } from "./environment-settings.ts";
import { instanceUserData } from "./instance-user-data.ts";
import { imageNames, type SharedStack } from "./shared-stack.ts";
import { type PlainParameterName, parameterPath, secretParameterNames } from "./ssm-parameters.ts";

export interface EnvironmentStackProps extends StackProps {
  config: InfraConfig;
  environment: EnvironmentName;
  shared: SharedStack;
}

/** One deployed environment (staging or production): server, database, bucket and secret path. */
export class EnvironmentStack extends Stack {
  readonly instance: Instance;
  readonly database: DatabaseInstance;
  readonly bucket: Bucket;
  readonly containerLogGroup: LogGroup;
  readonly healthCheckLogGroup: LogGroup;

  constructor(scope: Construct, id: string, props: EnvironmentStackProps) {
    super(scope, id, props);
    const { config, environment, shared } = props;
    const settings = environmentSettings[environment];
    const namePrefix = `${config.stackPrefix}-${environment}`;
    const ssmPath = parameterPath(config, environment);
    const domain = config.environments[environment].domain;

    // Public subnets for the app server, isolated private subnets for the database.
    // No NAT gateway: the server has a public IP and the database needs no internet.
    const vpc = new Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        { name: "public", subnetType: SubnetType.PUBLIC, cidrMask: 24 },
        { name: "private", subnetType: SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
    });

    const instanceSecurityGroup = new SecurityGroup(this, "InstanceSecurityGroup", {
      vpc,
      description: "App server: HTTP and HTTPS from anywhere, no SSH",
      allowAllOutbound: true,
    });
    instanceSecurityGroup.addIngressRule(Peer.anyIpv4(), Port.tcp(80), "HTTP (Certbot, redirect)");
    instanceSecurityGroup.addIngressRule(Peer.anyIpv4(), Port.tcp(443), "HTTPS");

    const databaseSecurityGroup = new SecurityGroup(this, "DatabaseSecurityGroup", {
      vpc,
      description: "Postgres, reachable from the app instance only",
      allowAllOutbound: false,
    });
    databaseSecurityGroup.addIngressRule(
      instanceSecurityGroup,
      Port.tcp(5432),
      "Postgres from the app instance",
    );

    // Private bucket: browsers reach objects only through presigned URLs.
    this.bucket = new Bucket(this, "Bucket", {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
      cors: [
        {
          allowedOrigins: [`https://${domain}`],
          allowedMethods: [HttpMethods.GET, HttpMethods.PUT],
          allowedHeaders: ["*"],
          maxAge: 3000,
        },
      ],
      lifecycleRules: [{ abortIncompleteMultipartUploadAfter: Duration.days(7) }],
    });

    this.containerLogGroup = new LogGroup(this, "ContainerLogs", {
      logGroupName: `/${config.stackPrefix}/${environment}/containers`,
      retention: RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    this.healthCheckLogGroup = new LogGroup(this, "HealthCheckLogs", {
      logGroupName: `/${config.stackPrefix}/${environment}/health-check`,
      retention: RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const role = new Role(this, "InstanceRole", {
      assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
      description: `${namePrefix} app server`,
    });
    this.grantInstanceAccess(role, { ssmPath, shared });

    this.instance = new Instance(this, "Instance", {
      vpc,
      vpcSubnets: { subnetType: SubnetType.PUBLIC },
      instanceType: settings.instanceType,
      machineImage: MachineImage.latestAmazonLinux2023({ cpuType: AmazonLinuxCpuType.ARM_64 }),
      securityGroup: instanceSecurityGroup,
      role,
      userData: instanceUserData({
        region: this.region,
        healthCheckLogGroup: this.healthCheckLogGroup.logGroupName,
      }),
      userDataCausesReplacement: false,
      requireImdsv2: true,
      associatePublicIpAddress: true,
    });

    // The deploy role may only run commands on instances tagged with the project.
    Tags.of(this.instance).add("Project", config.stackPrefix);
    Tags.of(this.instance).add("Environment", environment);

    // A stable public address for the environment's DNS record.
    const address = new CfnEIP(this, "InstanceAddress", {
      instanceId: this.instance.instanceId,
      tags: [{ key: "Name", value: namePrefix }],
    });

    this.database = new DatabaseInstance(this, "Database", {
      vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_ISOLATED },
      securityGroups: [databaseSecurityGroup],
      engine: DatabaseInstanceEngine.postgres({ version: PostgresEngineVersion.VER_18 }),
      instanceType: settings.databaseInstanceType,
      allocatedStorage: settings.databaseStorageGiB,
      maxAllocatedStorage: settings.databaseMaxStorageGiB,
      multiAz: settings.databaseMultiAz,
      deletionProtection: settings.databaseDeletionProtection,
      removalPolicy: settings.databaseRemovalPolicy,
      backupRetention: Duration.days(7),
      storageEncrypted: true,
      publiclyAccessible: false,
      databaseName: "app",
      // Master password generated into Secrets Manager. Build the app's DATABASE_URL
      // from it and store that under the environment's SSM path (see infra/README.md).
      credentials: Credentials.fromGeneratedSecret("app", {
        secretName: `${config.stackPrefix}/${environment}/database-master`,
      }),
    });

    addEnvironmentAlarms(this, {
      namePrefix,
      metricNamespace: `${config.stackPrefix}/${environment}`,
      instance: this.instance,
      database: this.database,
      healthCheckLogGroup: this.healthCheckLogGroup,
      topic: shared.alarmTopic,
    });

    const plainParameters: Record<PlainParameterName, string> = {
      APP_URL: `https://${domain}`,
      S3_BUCKET: this.bucket.bucketName,
      S3_REGION: this.region,
      MAIL_FROM: `no-reply@${config.sesDomain}`,
      SES_CONFIGURATION_SET: shared.emailConfigurationSet.configurationSetName,
      SES_REGION: this.region,
      // The API mails through SES in deployed environments (SMTP/Mailpit is local only).
      MAIL_TRANSPORT: "ses",
    };
    for (const [name, value] of Object.entries(plainParameters)) {
      new StringParameter(this, `Parameter-${name}`, {
        parameterName: `${ssmPath}/${name}`,
        stringValue: value,
        description: `${namePrefix} ${name} (managed by CDK)`,
      });
    }

    new CfnOutput(this, "PublicIp", {
      description: `Point ${domain} (A record) here`,
      value: address.attrPublicIp,
    });
    new CfnOutput(this, "InstanceId", {
      description: "Target for SSM Run Command deploys",
      value: this.instance.instanceId,
    });
    new CfnOutput(this, "DatabaseEndpoint", { value: this.database.dbInstanceEndpointAddress });
    new CfnOutput(this, "SecretParameters", {
      description: "Set these once as SecureString parameters (names only, values never in code)",
      value: secretParameterNames.map((name) => `${ssmPath}/${name}`).join(", "),
    });
  }

  /** Least privilege: this environment's SSM path, bucket and log groups; ECR pull; Run Command. */
  private grantInstanceAccess(
    role: Role,
    { ssmPath, shared }: { ssmPath: string; shared: SharedStack },
  ) {
    role.addToPolicy(
      new PolicyStatement({
        sid: "ReadOwnParameters",
        actions: ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"],
        resources: [
          this.formatArn({ service: "ssm", resource: "parameter", resourceName: ssmPath.slice(1) }),
          this.formatArn({
            service: "ssm",
            resource: "parameter",
            resourceName: `${ssmPath.slice(1)}/*`,
          }),
        ],
      }),
    );
    // SecureString values use the AWS managed key aws/ssm; allow decrypting through SSM only.
    role.addToPolicy(
      new PolicyStatement({
        sid: "DecryptParametersThroughSsm",
        actions: ["kms:Decrypt"],
        resources: ["*"],
        conditions: { StringEquals: { "kms:ViaService": `ssm.${this.region}.amazonaws.com` } },
      }),
    );

    this.bucket.grantReadWrite(role);
    this.containerLogGroup.grantWrite(role);
    this.healthCheckLogGroup.grantWrite(role);
    for (const name of imageNames) {
      shared.repositories[name].grantPull(role);
    }
    shared.emailIdentity.grantSendEmail(role);

    // What the SSM agent needs for Run Command. AmazonSSMManagedInstanceCore is not used
    // because it also allows reading every SSM parameter in the account.
    role.addToPolicy(
      new PolicyStatement({
        sid: "SsmAgentRunCommand",
        effect: Effect.ALLOW,
        actions: [
          "ssm:UpdateInstanceInformation",
          "ssmmessages:CreateControlChannel",
          "ssmmessages:CreateDataChannel",
          "ssmmessages:OpenControlChannel",
          "ssmmessages:OpenDataChannel",
          "ec2messages:AcknowledgeMessage",
          "ec2messages:DeleteMessage",
          "ec2messages:FailMessage",
          "ec2messages:GetEndpoint",
          "ec2messages:GetMessages",
          "ec2messages:SendReply",
        ],
        resources: ["*"],
      }),
    );
  }
}
