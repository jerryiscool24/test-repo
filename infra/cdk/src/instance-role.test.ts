import type { Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import {
  actionsOf,
  type PolicyStatement,
  roleStatements,
  statementsAllowing,
  synthTemplates,
} from "./test-support.ts";

function instanceRoleStatements(template: Template): PolicyStatement[] {
  const roles = template.findResources("AWS::IAM::Role", {
    Properties: {
      AssumeRolePolicyDocument: {
        Statement: [{ Principal: { Service: "ec2.amazonaws.com" } }],
      },
    },
  });
  const [roleId, ...others] = Object.keys(roles);
  expect(others).toHaveLength(0);
  // Managed policies such as AmazonSSMManagedInstanceCore grant ssm:GetParameter on
  // every parameter, which would break the per-environment boundary.
  expect(roles[roleId as string]?.Properties.ManagedPolicyArns).toBeUndefined();
  return roleStatements(template, roleId as string);
}

describe("environment instance role", () => {
  it("reads SSM parameters only under its own environment's path", () => {
    const { staging, production } = synthTemplates();
    for (const [template, own, other] of [
      [staging, "staging", "production"],
      [production, "production", "staging"],
    ] as const) {
      const ssmReads = statementsAllowing(instanceRoleStatements(template), "ssm:GetParameter");
      expect(ssmReads.length).toBeGreaterThan(0);
      for (const statement of ssmReads) {
        const resource = JSON.stringify(statement.Resource);
        expect(resource).toContain(`:parameter/acme/${own}/*`);
        expect(resource).not.toContain(other);
      }
    }
  });

  it("reaches only its own environment's bucket", () => {
    const { staging } = synthTemplates();
    const bucketIds = Object.keys(staging.findResources("AWS::S3::Bucket"));
    expect(bucketIds).toHaveLength(1);
    const s3 = statementsAllowing(instanceRoleStatements(staging), "s3:");
    expect(s3.length).toBeGreaterThan(0);
    for (const statement of s3) {
      const resources = JSON.stringify(statement.Resource);
      expect(resources).toContain(bucketIds[0]);
      expect(resources).not.toContain('"*"');
    }
  });

  it("only gets wildcard resources for actions that cannot be scoped", () => {
    const allowedOnAnyResource = [
      "ecr:GetAuthorizationToken",
      "ssm:UpdateInstanceInformation",
      "ssmmessages:",
      "ec2messages:",
      "kms:Decrypt",
    ];
    const wildcard = instanceRoleStatements(synthTemplates().staging).filter(
      (statement) => statement.Resource === "*",
    );
    for (const action of wildcard.flatMap(actionsOf)) {
      expect(
        allowedOnAnyResource.some((allowed) => action.startsWith(allowed)),
        action,
      ).toBe(true);
    }
  });

  it("decrypts SecureString parameters only through SSM", () => {
    const kms = statementsAllowing(instanceRoleStatements(synthTemplates().staging), "kms:");
    expect(kms).toHaveLength(1);
    expect(kms[0]?.Condition).toEqual({
      StringEquals: { "kms:ViaService": "ssm.eu-central-1.amazonaws.com" },
    });
  });

  it("pulls, but cannot push, images from the shared ECR repositories", () => {
    const statements = instanceRoleStatements(synthTemplates().staging);
    const pulls = statementsAllowing(statements, "ecr:BatchGetImage");
    expect(pulls).toHaveLength(1);
    expect(actionsOf(pulls[0] as PolicyStatement)).toEqual(
      expect.arrayContaining(["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]),
    );
    expect(JSON.stringify(pulls[0]?.Resource)).toContain("Fn::ImportValue");
    expect(statementsAllowing(statements, "ecr:Put")).toHaveLength(0);
    expect(statementsAllowing(statements, "ecr:GetAuthorizationToken")).toHaveLength(1);
  });

  it("writes logs only to its own environment's log groups", () => {
    const { staging } = synthTemplates();
    const logGroups = Object.keys(staging.findResources("AWS::Logs::LogGroup"));
    expect(logGroups.length).toBeGreaterThan(0);
    const writes = statementsAllowing(instanceRoleStatements(staging), "logs:");
    expect(writes.length).toBeGreaterThan(0);
    for (const statement of writes) {
      expect(actionsOf(statement)).toEqual(
        expect.arrayContaining(["logs:CreateLogStream", "logs:PutLogEvents"]),
      );
      const resources = JSON.stringify(statement.Resource);
      expect(logGroups.some((id) => resources.includes(id))).toBe(true);
    }
  });

  it("can be managed through SSM Run Command", () => {
    const actions = instanceRoleStatements(synthTemplates().staging).flatMap(actionsOf);
    expect(actions).toEqual(
      expect.arrayContaining([
        "ssm:UpdateInstanceInformation",
        "ssmmessages:CreateControlChannel",
        "ssmmessages:OpenControlChannel",
        "ec2messages:GetMessages",
        "ec2messages:SendReply",
      ]),
    );
  });
});
