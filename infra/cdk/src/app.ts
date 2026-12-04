import { App, type AppProps } from "aws-cdk-lib";
import { readInfraConfig } from "./config.ts";
import { EnvironmentStack } from "./environment-stack.ts";
import { SharedStack } from "./shared-stack.ts";

/**
 * Builds the whole CDK app: one shared stack plus one stack per environment.
 *
 * Stacks are pinned to a region but not to an account, so `cdk synth` needs no
 * AWS credentials and performs no context lookups. The account comes from the
 * credentials used at `cdk deploy` time.
 */
export function createInfraApp(props: AppProps = {}) {
  const app = new App(props);
  const config = readInfraConfig(app.node);
  const env = { region: config.region };

  const shared = new SharedStack(app, "Shared", {
    stackName: `${config.stackPrefix}-shared`,
    env,
    config,
  });
  const staging = new EnvironmentStack(app, "Staging", {
    stackName: `${config.stackPrefix}-staging`,
    env,
    config,
    environment: "staging",
    shared,
  });
  const production = new EnvironmentStack(app, "Production", {
    stackName: `${config.stackPrefix}-production`,
    env,
    config,
    environment: "production",
    shared,
  });

  return { app, config, shared, staging, production };
}
