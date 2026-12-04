#!/bin/bash
# Runs ON the app server, as root, through SSM Run Command (sent by infra/deploy/deploy.sh).
# The deploy command unpacks this script next to two files:
#   compose.yaml  infra/compose.production.yaml from the deployed commit
#   deploy.env    API_IMAGE, WEB_IMAGE, IMAGE_TAG, APP_ENV, AWS_REGION, REGISTRY, ...
#
# Steps: log in to ECR, install the files into $APP_DIR, pull the images, run the migration
# container, and only if it succeeds start the stack and wait until it is healthy.
# If the pull or the migration fails, the previous compose file and env are restored and the
# running containers are left untouched. If the new stack does not become healthy, the
# previous files are restored and the previous version is started again.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/app}"
HEALTH_URL="${HEALTH_URL:-http://localhost/api/health}"
HEALTH_RETRIES="${HEALTH_RETRIES:-30}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-5}"
bundle="$(cd "$(dirname "$0")" && pwd)"

log() { echo "deploy: $*"; }
fail() { echo "deploy: $*" >&2; exit 1; }

for file in compose.yaml deploy.env; do
  [ -f "$bundle/$file" ] || fail "missing $file next to remote-deploy.sh"
done

# Only simple KEY=value lines are accepted, so the file can be sourced and read by compose.
set -a
# shellcheck disable=SC1091
. "$bundle/deploy.env"
set +a
for name in REGISTRY API_IMAGE WEB_IMAGE IMAGE_TAG APP_ENV AWS_REGION; do
  [ -n "${!name:-}" ] || fail "$name is not set in deploy.env"
done

log "deploying $IMAGE_TAG to $APP_ENV"

# The browser uploads attachments straight to the environment's bucket (presigned PUTs), so
# Nginx's CSP must allow its origin. CDK writes the bucket and region to this environment's
# SSM path, which only this instance's role can read.
ssm_path="/${STACK_PREFIX:-boilerplate}/$APP_ENV"
ssm_value() {
  aws ssm get-parameter --region "$AWS_REGION" --name "$ssm_path/$1" \
    --query Parameter.Value --output text || true
}
if [ -z "${CSP_CONNECT_SRC:-}" ]; then
  bucket="$(ssm_value S3_BUCKET)"
  bucket_region="$(ssm_value S3_REGION)"
  if [ -z "$bucket" ] || [ "$bucket" = "None" ] || [ -z "$bucket_region" ] || [ "$bucket_region" = "None" ]; then
    fail "could not read $ssm_path/S3_BUCKET and $ssm_path/S3_REGION from SSM"
  fi
  CSP_CONNECT_SRC="https://$bucket.s3.$bucket_region.amazonaws.com"
  echo "CSP_CONNECT_SRC=$CSP_CONNECT_SRC" >> "$bundle/deploy.env"
fi

aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$REGISTRY"

mkdir -p "$APP_DIR"
cd "$APP_DIR"

# Keep the running version's files so a failed pull or migration can put them back.
for file in compose.yaml .env; do
  if [ -f "$file" ]; then cp "$file" "$file.previous"; else rm -f "$file.previous"; fi
done
restore_previous() {
  for file in compose.yaml .env; do
    if [ -f "$file.previous" ]; then mv "$file.previous" "$file"; else rm -f "$file"; fi
  done
}
cp "$bundle/compose.yaml" compose.yaml
cp "$bundle/deploy.env" .env

if ! docker compose pull --quiet; then
  restore_previous
  fail "pulling the images failed; nothing was changed"
fi

log "running migrations"
if ! docker compose run --rm migrate; then
  restore_previous
  fail "migration failed; the running version was left untouched"
fi

start_stack() { docker compose up --detach --wait --wait-timeout 300 --remove-orphans; }

log "starting the stack"
if ! start_stack; then
  if [ -f .env.previous ]; then
    previous_tag="$(sed -n 's/^IMAGE_TAG=//p' .env.previous)"
    restore_previous
    log "restarting ${previous_tag:-the previous version}"
    start_stack || echo "deploy: the previous version did not become healthy either" >&2
  fi
  fail "the stack did not become healthy (docker compose ps / logs in CloudWatch)"
fi

attempt=1
until curl --fail --silent --show-error --location --insecure --output /dev/null "$HEALTH_URL"; do
  if [ "$attempt" -ge "$HEALTH_RETRIES" ]; then
    fail "$HEALTH_URL did not answer after $attempt attempts"
  fi
  attempt=$((attempt + 1))
  sleep "$HEALTH_INTERVAL"
done

echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $IMAGE_TAG" >> deploy-history
# Unused images older than ten days. Recent ones stay for quick rollbacks.
docker image prune --all --force --filter until=240h > /dev/null || true
log "$APP_ENV is running $IMAGE_TAG"
