import { RemovalPolicy } from "aws-cdk-lib";
import { InstanceClass, InstanceSize, InstanceType } from "aws-cdk-lib/aws-ec2";
import type { EnvironmentName } from "./config.ts";

export interface EnvironmentSettings {
  instanceType: InstanceType;
  databaseInstanceType: InstanceType;
  databaseStorageGiB: number;
  databaseMaxStorageGiB: number;
  databaseMultiAz: boolean;
  databaseDeletionProtection: boolean;
  /** What happens to the database when the stack is deleted. Buckets are always retained. */
  databaseRemovalPolicy: RemovalPolicy;
}

/** Sizing per environment. All instances are Graviton (arm64). */
export const environmentSettings: Record<EnvironmentName, EnvironmentSettings> = {
  staging: {
    instanceType: InstanceType.of(InstanceClass.T4G, InstanceSize.SMALL),
    databaseInstanceType: InstanceType.of(InstanceClass.T4G, InstanceSize.MICRO),
    databaseStorageGiB: 20,
    databaseMaxStorageGiB: 50,
    databaseMultiAz: false,
    databaseDeletionProtection: false,
    databaseRemovalPolicy: RemovalPolicy.SNAPSHOT,
  },
  production: {
    instanceType: InstanceType.of(InstanceClass.T4G, InstanceSize.MEDIUM),
    databaseInstanceType: InstanceType.of(InstanceClass.T4G, InstanceSize.SMALL),
    databaseStorageGiB: 20,
    databaseMaxStorageGiB: 200,
    databaseMultiAz: true,
    databaseDeletionProtection: true,
    databaseRemovalPolicy: RemovalPolicy.RETAIN,
  },
};
