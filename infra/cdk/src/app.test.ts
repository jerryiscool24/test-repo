import { describe, expect, it } from "vitest";
import { createInfraApp } from "./app.ts";
import { testContext as context, synthTemplates as synth } from "./test-support.ts";

describe("infra app", () => {
  it("names every stack with the prefix and deploys them to the context region", () => {
    const { shared, staging, production } = createInfraApp({ context });

    expect(shared.stackName).toBe("acme-shared");
    expect(staging.stackName).toBe("acme-staging");
    expect(production.stackName).toBe("acme-production");
    for (const stack of [shared, staging, production]) {
      expect(stack.region).toBe("eu-central-1");
    }
  });

  it("refuses to synthesize without a region", () => {
    const { region: _omitted, ...withoutRegion } = context;
    expect(() => createInfraApp({ context: withoutRegion })).toThrow(/region/);
  });
});

describe("environment database", () => {
  it("keeps 7 days of automated backups in every environment", () => {
    const { staging, production } = synth();
    for (const template of [staging, production]) {
      template.hasResourceProperties("AWS::RDS::DBInstance", {
        BackupRetentionPeriod: 7,
        Engine: "postgres",
        PubliclyAccessible: false,
      });
    }
  });

  it("protects production from deletion and runs it multi-AZ", () => {
    synth().production.hasResourceProperties("AWS::RDS::DBInstance", {
      DeletionProtection: true,
      MultiAZ: true,
      DBInstanceClass: "db.t4g.small",
    });
  });

  it("runs staging single-AZ on a small Graviton instance", () => {
    synth().staging.hasResourceProperties("AWS::RDS::DBInstance", {
      DeletionProtection: false,
      MultiAZ: false,
      DBInstanceClass: "db.t4g.micro",
    });
  });

  it("accepts Postgres connections only from the app instance's security group", () => {
    const { staging } = synth();
    const ingress = staging.findResources("AWS::EC2::SecurityGroupIngress", {
      Properties: { FromPort: 5432 },
    });
    const rules = Object.values(ingress);
    expect(rules).toHaveLength(1);
    const sourceGroup = rules[0]?.Properties.SourceSecurityGroupId["Fn::GetAtt"][0];
    const instances = staging.findResources("AWS::EC2::Instance");
    const instanceProps = Object.values(instances)[0]?.Properties;
    const instanceGroups =
      instanceProps.SecurityGroupIds ?? instanceProps.NetworkInterfaces[0].GroupSet;
    expect(instanceGroups).toContainEqual({ "Fn::GetAtt": [sourceGroup, "GroupId"] });

    const dbGroups = staging.findResources("AWS::EC2::SecurityGroup", {
      Properties: { GroupDescription: "Postgres, reachable from the app instance only" },
    });
    expect(Object.keys(dbGroups)).toHaveLength(1);
    for (const group of Object.values(dbGroups)) {
      expect(group.Properties.SecurityGroupIngress).toBeUndefined();
    }
  });

  it("places the database in private subnets", () => {
    const { staging } = synth();
    const subnetGroup = Object.values(staging.findResources("AWS::RDS::DBSubnetGroup"))[0];
    const subnetIds: { Ref: string }[] = subnetGroup?.Properties.SubnetIds;
    const subnets = staging.findResources("AWS::EC2::Subnet");
    expect(subnetIds.length).toBeGreaterThanOrEqual(2);
    for (const { Ref } of subnetIds) {
      expect(subnets[Ref]?.Properties.MapPublicIpOnLaunch).toBe(false);
    }
  });
});
