import { Match } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { actionsOf, roleStatements, statementsAllowing, synthTemplates } from "./test-support.ts";

function deployRole() {
  const { shared } = synthTemplates();
  const roles = shared.findResources("AWS::IAM::Role", {
    Properties: {
      AssumeRolePolicyDocument: {
        Statement: [{ Action: "sts:AssumeRoleWithWebIdentity" }],
      },
    },
  });
  const [roleId, ...others] = Object.keys(roles);
  expect(others).toHaveLength(0);
  return {
    shared,
    role: roles[roleId as string],
    statements: roleStatements(shared, roleId as string),
  };
}

describe("shared stack", () => {
  it("creates an immutable ECR repository per image under the stack prefix", () => {
    const { shared } = synthTemplates();
    for (const name of ["acme/api", "acme/web"]) {
      shared.hasResourceProperties("AWS::ECR::Repository", {
        RepositoryName: name,
        ImageTagMutability: "IMMUTABLE",
      });
    }
  });

  it("registers GitHub's OIDC provider natively, without a custom resource", () => {
    const { shared } = synthTemplates();
    shared.resourceCountIs("AWS::IAM::OIDCProvider", 1);
    shared.hasResourceProperties("AWS::IAM::OIDCProvider", {
      Url: "https://token.actions.githubusercontent.com",
      ClientIdList: ["sts.amazonaws.com"],
    });
    shared.resourceCountIs("AWS::Lambda::Function", 0);
  });

  it("lets only this repository's main branch and deploy environments assume the deploy role", () => {
    const { role } = deployRole();
    const [trust] = role?.Properties.AssumeRolePolicyDocument.Statement ?? [];
    expect(trust.Condition).toEqual({
      StringEquals: { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
      "ForAnyValue:StringEquals": {
        "token.actions.githubusercontent.com:sub": [
          "repo:acme-org/acme:ref:refs/heads/main",
          "repo:acme-org/acme:environment:staging",
          "repo:acme-org/acme:environment:production",
        ],
      },
    });
  });

  it("lets the deploy role push images only to the project's repositories", () => {
    const { statements } = deployRole();
    const pushes = statementsAllowing(statements, "ecr:PutImage");
    expect(pushes).toHaveLength(1);
    const resources = JSON.stringify(pushes[0]?.Resource);
    expect(resources).toContain("Repositoryapi");
    expect(resources).toContain("Repositoryweb");
    expect(pushes[0]?.Resource).not.toBe("*");
  });

  it("lets the deploy role run shell commands only on the project's instances", () => {
    const { statements } = deployRole();
    const sends = statementsAllowing(statements, "ssm:SendCommand");
    const onInstances = sends.find((s) => JSON.stringify(s.Resource).includes(":instance/*"));
    expect(onInstances?.Condition).toEqual({
      StringEquals: { "ssm:resourceTag/Project": "acme" },
    });
    const onDocuments = sends.find((s) => JSON.stringify(s.Resource).includes("document/"));
    expect(JSON.stringify(onDocuments?.Resource)).toContain("document/AWS-RunShellScript");
    expect(sends).toHaveLength(2);
  });

  it("gives the deploy role wildcard resources only for read-only lookups and ECR login", () => {
    const { statements } = deployRole();
    const allowed = [
      "ecr:GetAuthorizationToken",
      "ssm:GetCommandInvocation",
      "ssm:ListCommandInvocations",
      "ec2:DescribeInstances",
    ];
    const wildcard = statements.filter((statement) => statement.Resource === "*");
    for (const action of wildcard.flatMap(actionsOf)) {
      expect(allowed, action).toContain(action);
    }
  });

  it("tags each environment's instance so the deploy role can target it", () => {
    const { staging } = synthTemplates();
    staging.hasResourceProperties("AWS::EC2::Instance", {
      Tags: Match.arrayWith([
        { Key: "Environment", Value: "staging" },
        { Key: "Project", Value: "acme" },
      ]),
    });
  });

  it("verifies the SES sending domain and emails alarms to the configured address", () => {
    const { shared } = synthTemplates();
    shared.hasResourceProperties("AWS::SES::EmailIdentity", { EmailIdentity: "acme.test" });
    shared.hasResourceProperties("AWS::SNS::Subscription", {
      Protocol: "email",
      Endpoint: "ops@acme.test",
    });
  });
});
