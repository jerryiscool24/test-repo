# AWS CDK in TypeScript for infrastructure

All AWS infrastructure is a CDK app in `infra/cdk`, a workspace of the monorepo. It uses the same language as the apps, goes through the same PRs, and is linted and typechecked by the same tools. CI tests it too: assertion tests, a snapshot of every stack, and `cdk synth`. Staging and production come from the same code with different settings (`infra/cdk/src/environment-settings.ts`), so they can't drift apart. The region and stack prefix are set in one place (`infra/cdk/cdk.json`).

## Considered options

- **Terraform / OpenTofu**: mature and cloud-neutral, but it means another language (HCL), plus state storage and locking to operate, and no shared types with the rest of the repo. The project targets AWS only.
- **Creating resources by hand in the AWS console**: not reproducible or reviewable. Rejected.

## Consequences

- One AWS account holds both environments, separated by naming and IAM: each environment's server role can read only its own SSM path and bucket. Separate accounts are a documented upgrade path ([docs/upgrade-paths.md](../upgrade-paths.md)).
- Stacks are pinned to a region but not to an account, so `cdk synth` and the tests need no AWS credentials.
- Infrastructure is deployed by hand (`cdk deploy`), not by the pipeline. Infrastructure changes are rare, and someone should read `cdk diff` before each one. The pipeline deploys application images only.
