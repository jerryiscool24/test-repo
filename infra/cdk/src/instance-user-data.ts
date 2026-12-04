import { UserData } from "aws-cdk-lib/aws-ec2";

/** Docker Compose v2 plugin, pinned by version and checksum (github.com/docker/compose/releases). */
const composeVersion = "v5.8.1";
const composeSha256 = "e169103deb35aa6633a78eca0a2a0658275d573dd689a33c839c71badfa00cce";

/** Name of the log line the health-check metric filter counts as a failure. */
export const healthCheckFailure = "FAIL";

export interface InstanceUserDataProps {
  region: string;
  healthCheckLogGroup: string;
}

/**
 * First-boot setup for the Amazon Linux 2023 app server: Docker, the Compose plugin and a
 * once-a-minute health check of the API through Nginx. Each result is written to the
 * health-check log group, where a metric filter turns failures into an alarm. Deploys
 * (compose pull + up) arrive later through SSM Run Command.
 */
export function instanceUserData({ region, healthCheckLogGroup }: InstanceUserDataProps) {
  const userData = UserData.forLinux();
  userData.addCommands(
    "set -euo pipefail",
    "dnf install -y docker",
    "systemctl enable --now docker",
    "usermod -aG docker ec2-user",
    "mkdir -p /usr/local/lib/docker/cli-plugins",
    `curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-compose https://github.com/docker/compose/releases/download/${composeVersion}/docker-compose-linux-aarch64`,
    `echo "${composeSha256}  /usr/local/lib/docker/cli-plugins/docker-compose" | sha256sum -c -`,
    "chmod +x /usr/local/lib/docker/cli-plugins/docker-compose",
    "mkdir -p /opt/app",

    "cat > /usr/local/bin/app-health-check <<'EOF'",
    "#!/bin/bash",
    "# Checks the API through Nginx and records OK or FAIL in CloudWatch Logs.",
    "token=$(curl -fsS -X PUT -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' http://169.254.169.254/latest/api/token)",
    'instance=$(curl -fsS -H "X-aws-ec2-metadata-token: $token" http://169.254.169.254/latest/meta-data/instance-id)',
    `status=${healthCheckFailure}`,
    "curl -fsSk -L --max-time 5 http://localhost/api/health > /dev/null && status=OK",
    `aws logs create-log-stream --region ${region} --log-group-name ${healthCheckLogGroup} --log-stream-name "$instance" 2>/dev/null || true`,
    `aws logs put-log-events --region ${region} --log-group-name ${healthCheckLogGroup} --log-stream-name "$instance" --log-events "timestamp=$(date +%s%3N),message=$status" > /dev/null`,
    "EOF",
    "chmod +x /usr/local/bin/app-health-check",

    "cat > /etc/systemd/system/app-health-check.service <<'EOF'",
    "[Unit]",
    "Description=Check the app health endpoint",
    "[Service]",
    "Type=oneshot",
    "ExecStart=/usr/local/bin/app-health-check",
    "EOF",
    "cat > /etc/systemd/system/app-health-check.timer <<'EOF'",
    "[Unit]",
    "Description=Check the app health endpoint every minute",
    "[Timer]",
    "OnBootSec=2min",
    "OnUnitActiveSec=1min",
    "[Install]",
    "WantedBy=timers.target",
    "EOF",
    "systemctl daemon-reload",
    "systemctl enable --now app-health-check.timer",
  );
  return userData;
}
