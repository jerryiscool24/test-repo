# SSM Parameter Store for runtime configuration and secrets

Deployed containers read their configuration from SSM Parameter Store when they start. The API loads every parameter under its environment's path `/<stackPrefix>/<environment>/` (`apps/api/src/config/runtime-env.ts`) and uses the last path segment as the variable name. Secrets are SecureString parameters that an operator sets once; CDK creates the non-secret settings. Images contain no secrets, so they are safe to store in ECR and to share between staging and production, and nothing secret passes through GitHub Actions.

## Considered options

- **Secrets Manager**: has built-in rotation, but charges per secret per month, and the app's secrets (auth secret, connection string, Sentry DSN) don't need rotation. Standard SSM parameters cost nothing extra. RDS still keeps its generated master password in Secrets Manager, and operators copy it into `DATABASE_URL`.
- **Baking values into images or into the compose `.env` that CI writes**: secrets would end up in image layers or pass through CI logs. Rejected.
- **GitHub secrets injected at deploy time**: puts production secrets in CI. Rejected.

## Consequences

- Each environment's server role can read only its own path, so a compromised staging server can't read production secrets.
- A new required API variable must be added to `infra/cdk/src/ssm-parameters.ts` before it is deployed, and set as a SecureString if it is secret.
- Variables already in the container's environment win over SSM. Locally there is no `SSM_PARAMETER_PATH`, so the env file is used as is.
