# Upgrade paths

These are deliberately not built. The base setup (one AWS account, one instance per environment, Nginx with Certbot, Vercel Remote Cache) is the cheapest thing that works for a small team; each item below is a contained change for when a project outgrows it. The reasoning behind the base setup is in [ADR-0004](adr/0004-cdk-for-infrastructure.md), [ADR-0005](adr/0005-same-origin-nginx-with-certbot.md) and [ADR-0010](adr/0010-vercel-remote-cache-with-oidc.md).

## Separate AWS accounts per environment

Today one account holds staging and production, separated by naming and IAM (each server role can read only its own SSM path and bucket).

Use AWS Organizations with a staging and a production account (plus optionally a shared "tooling" account for ECR). Bootstrap each account with `cdk bootstrap --trust <tooling-account>`, give each environment stack an explicit `env.account` in `infra/cdk/src/app.ts`, and replace cross-stack references to the shared stack with ECR repository policies granting the environment accounts pull access and an SNS topic per account. Create an OIDC provider and deploy role in each account so production credentials can only be obtained by the `production` GitHub Environment.

In GitHub, move `AWS_DEPLOY_ROLE_ARN` from a repository variable to an environment variable on the `staging` and `production` GitHub Environments (the deploy job runs in the environment, so it picks up that environment's role), and give the images job in `.github/workflows/main.yml` the tooling account's role.

## Load balancer and ACM certificates

Add an Application Load Balancer in the public subnets with an ACM certificate (DNS-validated, ideally through a Route 53 hosted zone) and move the instance to private subnets with egress (NAT gateway or VPC endpoints for ECR, S3, SSM and CloudWatch Logs). TLS then ends at the ALB, so Certbot is removed from the production compose file, and the health-check alarm can use the target group's `UnHealthyHostCount`. This is also the step toward an Auto Scaling group and more than one instance.

Things to change with it:

- Nginx then only serves its plain-HTTP site, so send the HSTS header from it unconditionally (today `infra/nginx/snippets/security-headers.conf` sends it only over HTTPS).
- The API must still see the real client IP: Better Auth's rate limiting reads `X-Forwarded-For` from the right and skips only the addresses in `advanced.ipAddress.trustedProxies` (`apps/api/src/auth/auth.ts`). Use Nginx's realip module (`set_real_ip_from` the VPC range) so `$remote_addr` is the client again, or add the load balancer's range to the trusted proxies.
- More than one instance means deploys run on every instance (`infra/deploy/deploy.sh` expects exactly one) and migrations must run once, not per instance.

## CloudFront

Put CloudFront in front of the ALB (or the instance) with an ACM certificate in `us-east-1`: cache the web app's static assets at the edge and forward `/api/*` uncached, with cookies and the `Origin` header passed through. Optionally serve the web build from an S3 origin with Origin Access Control instead of Nginx, and add AWS WAF on the distribution. Keep a single origin for the browser, so cookies stay first-party.

## Self-hosted Turborepo remote cache

Any server that implements Turborepo's Remote Cache API (see https://turborepo.dev/docs/core-concepts/remote-caching) can replace Vercel, for example on the project's own AWS account. Point turbo at it with `remoteCache.apiUrl` in `turbo.json` (or `TURBO_API`), and in `.github/actions/setup/action.yml` replace the Vercel sign-in step with `TURBO_TOKEN` and `TURBO_TEAM` for that server. Developers set the same variables instead of running `turbo login` and `turbo link`. Artifact signing works the same, with the same `TURBO_REMOTE_CACHE_SIGNATURE_KEY`. A stored `TURBO_TOKEN` is a long-lived secret, which the OIDC setup avoids.
