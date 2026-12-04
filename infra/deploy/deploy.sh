#!/bin/bash
# Deploys an image tag that is already in ECR to one environment:
#
#   infra/deploy/deploy.sh <staging|production> <image-tag>
#
# Runs in GitHub Actions with the OIDC deploy role (no AWS keys, no SSH), or by an operator
# with equivalent credentials. It checks both images exist, finds the environment's instance
# by its Project/Environment tags, and sends ONE SSM Run Command carrying remote-deploy.sh,
# infra/compose.production.yaml and the release's env. On the instance that script pulls,
# runs the migrate container (stopping if it fails), then starts the stack. This script
# waits for the command and exits non-zero unless it succeeded.
#
# Region, stack prefix and the environment's domain come from infra/cdk/cdk.json.
# Env: TLS_EMAIL (required, Let's Encrypt account), TLS_DOMAIN (default: the environment's
# domain in cdk.json; set it empty to serve plain HTTP), DEPLOY_TIMEOUT (seconds, default 1800),
# POLL_INTERVAL (seconds, default 5).
set -euo pipefail

usage() { echo "usage: $0 <staging|production> <image-tag>" >&2; exit 2; }
fail() { echo "deploy: $*" >&2; exit 1; }

[ $# -eq 2 ] || usage
environment="$1"
tag="$2"
case "$environment" in staging | production) ;; *) usage ;; esac
[[ "$tag" =~ ^[A-Za-z0-9._-]+$ ]] || fail "invalid image tag: $tag"
[ -n "${TLS_EMAIL:-}" ] || fail "TLS_EMAIL is not set (Let's Encrypt account email)"

here="$(cd "$(dirname "$0")" && pwd)"
infra="$(cd "$here/.." && pwd)"
cdk_json="$infra/cdk/cdk.json"
region="$(jq -er '.context.region' "$cdk_json")"
prefix="$(jq -er '.context.stackPrefix' "$cdk_json")"
domain="$(jq -er --arg env "$environment" '.context.environments[$env].domain' "$cdk_json")"
tls_domain="${TLS_DOMAIN-$domain}"
timeout="${DEPLOY_TIMEOUT:-1800}"
interval="${POLL_INTERVAL:-5}"

account="$(aws sts get-caller-identity --query Account --output text)"
registry="$account.dkr.ecr.$region.amazonaws.com"

for image in api web; do
  count="$(aws ecr batch-get-image --region "$region" --repository-name "$prefix/$image" \
    --image-ids "imageTag=$tag" --query 'length(images)' --output text 2>/dev/null)" || count=0
  case "$count" in '' | 0 | None) fail "$prefix/$image:$tag is not in ECR (did the build job run?)" ;; esac
done

instances="$(aws ec2 describe-instances --region "$region" \
  --filters "Name=tag:Project,Values=$prefix" "Name=tag:Environment,Values=$environment" \
  "Name=instance-state-name,Values=running" \
  --query 'Reservations[].Instances[].InstanceId' --output text)"
read -r -a instance_ids <<< "$instances"
[ "${#instance_ids[@]}" -eq 1 ] \
  || fail "expected one running instance tagged Project=$prefix Environment=$environment, found ${#instance_ids[@]}"
instance="${instance_ids[0]}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir "$work/bundle"
cp "$here/remote-deploy.sh" "$work/bundle/remote-deploy.sh"
cp "$infra/compose.production.yaml" "$work/bundle/compose.yaml"
cat > "$work/bundle/deploy.env" << EOF
REGISTRY=$registry
API_IMAGE=$registry/$prefix/api:$tag
WEB_IMAGE=$registry/$prefix/web:$tag
IMAGE_TAG=$tag
APP_ENV=$environment
AWS_REGION=$region
STACK_PREFIX=$prefix
TLS_DOMAIN=$tls_domain
TLS_EMAIL=$TLS_EMAIL
EOF
payload="$(COPYFILE_DISABLE=1 tar -czf - -C "$work/bundle" . | base64 | tr -d '\n')"

jq -n --arg payload "$payload" '{
  commands: [
    "set -eu",
    "work=$(mktemp -d)",
    "trap '\''rm -rf \"$work\"'\'' EXIT",
    ("echo " + $payload + " | base64 -d | tar -xzf - -C \"$work\" 2>/dev/null"),
    "bash \"$work/remote-deploy.sh\""
  ],
  executionTimeout: ["1800"]
}' > "$work/parameters.json"

echo "deploy: sending $tag to $environment ($instance)"
command_id="$(aws ssm send-command --region "$region" --document-name AWS-RunShellScript \
  --instance-ids "$instance" --comment "deploy $tag to $environment" \
  --parameters "file://$work/parameters.json" --query Command.CommandId --output text)"

invocation() {
  aws ssm get-command-invocation --region "$region" --command-id "$command_id" \
    --instance-id "$instance" --query "$1" --output text
}
started="$(date +%s)"
while :; do
  # Right after sending, the invocation may not exist yet: treat that as pending.
  status="$(invocation Status 2>/dev/null || echo Pending)"
  case "$status" in Pending | InProgress | Delayed | "") ;; *) break ;; esac
  if [ $(($(date +%s) - started)) -ge "$timeout" ]; then
    fail "gave up waiting after ${timeout}s; command $command_id is still $status"
  fi
  sleep "$interval"
done

# Run Command keeps the last 24,000 characters of each stream; full container logs are in
# CloudWatch (/<prefix>/<env>/containers).
invocation StandardOutputContent
if [ "$status" != "Success" ]; then
  invocation StandardErrorContent >&2 || true
  fail "command $command_id on $instance ended with status $status"
fi
echo "deploy: $environment is running $tag"
