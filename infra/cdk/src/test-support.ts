import { Template } from "aws-cdk-lib/assertions";
import cdkJson from "../cdk.json" with { type: "json" };
import { createInfraApp } from "./app.ts";

/**
 * Test context. Feature flags come from cdk.json so tests synthesize exactly what
 * `cdk synth` does; project values are replaced so assertions don't depend on them.
 */
export const testContext = {
  ...cdkJson.context,
  region: "eu-central-1",
  stackPrefix: "acme",
  githubRepo: "acme-org/acme",
  alarmEmail: "ops@acme.test",
  sesDomain: "acme.test",
  environments: {
    staging: { domain: "staging.acme.test" },
    production: { domain: "acme.test" },
  },
};

export function synthTemplates(context: Record<string, unknown> = testContext) {
  const { shared, staging, production } = createInfraApp({ context });
  return {
    shared: Template.fromStack(shared),
    staging: Template.fromStack(staging),
    production: Template.fromStack(production),
  };
}

export interface PolicyStatement {
  Effect: string;
  Action: string | string[];
  Resource: unknown;
  Condition?: unknown;
}

export const actionsOf = (statement: PolicyStatement) =>
  Array.isArray(statement.Action) ? statement.Action : [statement.Action];

export function statementsAllowing(statements: PolicyStatement[], actionPrefix: string) {
  return statements.filter((statement) =>
    actionsOf(statement).some((action) => action.startsWith(actionPrefix)),
  );
}

/** Statements of every inline policy attached to the role with this logical ID. */
export function roleStatements(template: Template, roleId: string): PolicyStatement[] {
  return Object.values(template.findResources("AWS::IAM::Policy"))
    .filter((policy) =>
      policy.Properties.Roles.some((role: { Ref: string }) => role.Ref === roleId),
    )
    .flatMap((policy) => policy.Properties.PolicyDocument.Statement);
}
