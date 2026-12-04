export type Facts = {
  nodeVersion: string;
  requiredNodeVersion: string;
  nodeEngines: string;
  pnpmVersion: string | null;
  requiredPnpmVersion: string;
  docker: "running" | "stopped" | "missing";
  envFileExists: boolean;
  /** Remote cache team from `turbo link` (.turbo/config.json) or TURBO_TEAM, null when unlinked. */
  remoteCacheTeam: string | null;
  /** Byte length of TURBO_REMOTE_CACHE_SIGNATURE_KEY in the shell environment, 0 when unset. */
  signatureKeyBytes: number;
};

export type CheckResult = {
  name: string;
  ok: boolean;
  message: string;
  fix?: string;
  /** A failed warning check is reported but does not fail the run. */
  warning?: boolean;
};

export const runChecks = (facts: Facts): CheckResult[] => [
  checkNode(facts),
  checkPnpm(facts),
  checkDocker(facts),
  checkEnvFile(facts),
  checkRemoteCache(facts),
  checkSignatureKey(facts),
];

// turbo.json enables futureFlags.longerSignatureKey, so turbo rejects keys under 32 bytes.
const minSignatureKeyBytes = 32;

const checkSignatureKey = ({ signatureKeyBytes }: Facts): CheckResult => {
  const fix =
    "Export TURBO_REMOTE_CACHE_SIGNATURE_KEY in your shell profile with the team's key (see docs/ci.md)";
  if (signatureKeyBytes === 0) {
    return {
      name: "signature-key",
      ok: false,
      warning: true,
      message:
        "TURBO_REMOTE_CACHE_SIGNATURE_KEY is not set (remote cache artifacts can't be signed or verified)",
      fix,
    };
  }
  if (signatureKeyBytes < minSignatureKeyBytes) {
    return {
      name: "signature-key",
      ok: false,
      warning: true,
      message: `TURBO_REMOTE_CACHE_SIGNATURE_KEY is ${signatureKeyBytes} bytes; turbo needs at least ${minSignatureKeyBytes} bytes`,
      fix,
    };
  }
  return { name: "signature-key", ok: true, message: "Remote cache signature key is set" };
};

export type Summary = { failures: number; warnings: number; exitCode: 0 | 1 };

export const summarize = (results: CheckResult[]): Summary => {
  const failed = results.filter((result) => !result.ok);
  const warnings = failed.filter((result) => result.warning).length;
  const failures = failed.length - warnings;
  return { failures, warnings, exitCode: failures === 0 ? 0 : 1 };
};

const checkRemoteCache = ({ remoteCacheTeam }: Facts): CheckResult =>
  remoteCacheTeam
    ? { name: "remote-cache", ok: true, message: `Linked to remote cache team ${remoteCacheTeam}` }
    : {
        name: "remote-cache",
        ok: false,
        warning: true,
        message:
          "Repo is not linked to the Turborepo remote cache (tasks only use the local cache)",
        fix: "Run `pnpm exec turbo login`, then `pnpm exec turbo link` and pick the team's Vercel scope",
      };

const checkDocker = ({ docker }: Facts): CheckResult => {
  switch (docker) {
    case "missing":
      return {
        name: "docker",
        ok: false,
        message: "Docker is not installed",
        fix: "Install Docker Desktop (or OrbStack/Colima with the docker CLI): https://docs.docker.com/get-docker/",
      };
    case "stopped":
      return {
        name: "docker",
        ok: false,
        message: "Docker is installed but the daemon is not running",
        fix: "Start Docker Desktop (or your Docker engine), then run `pnpm run doctor` again",
      };
    default:
      return { name: "docker", ok: true, message: "Docker is running" };
  }
};

const checkEnvFile = ({ envFileExists }: Facts): CheckResult =>
  envFileExists
    ? { name: "env", ok: true, message: ".env exists" }
    : {
        name: "env",
        ok: false,
        message: ".env is missing",
        fix: "Run `cp .env.example .env` and adjust the values",
      };

const checkPnpm = ({ pnpmVersion, requiredPnpmVersion }: Facts): CheckResult => {
  if (pnpmVersion === null) {
    return {
      name: "pnpm",
      ok: false,
      message: "pnpm is not installed",
      fix: `Run \`npm install -g pnpm@${requiredPnpmVersion}\``,
    };
  }
  if (pnpmVersion !== requiredPnpmVersion) {
    return {
      name: "pnpm",
      ok: false,
      message: `pnpm ${pnpmVersion} differs from packageManager (pnpm@${requiredPnpmVersion})`,
      fix: `Run \`npm install -g pnpm@${requiredPnpmVersion}\` (or \`corepack enable\` where Corepack exists)`,
    };
  }
  return { name: "pnpm", ok: true, message: `pnpm ${pnpmVersion}` };
};

const parseVersion = (version: string): number[] =>
  version
    .replace(/^v/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);

const compareVersions = (a: string, b: string): number => {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

// Supports the space-separated comparator ranges used in `engines`, e.g. ">=26.14.0 <27".
const satisfies = (version: string, range: string): boolean =>
  range
    .trim()
    .split(/\s+/)
    .every((comparator) => {
      const match = /^(>=|<=|>|<|=)?(.+)$/.exec(comparator);
      if (!match) return false;
      const [, operator = "=", target = ""] = match;
      const diff = compareVersions(version, target);
      switch (operator) {
        case ">=":
          return diff >= 0;
        case "<=":
          return diff <= 0;
        case ">":
          return diff > 0;
        case "<":
          return diff < 0;
        default:
          return diff === 0;
      }
    });

const checkNode = (facts: Facts): CheckResult =>
  satisfies(facts.nodeVersion, facts.nodeEngines)
    ? { name: "node", ok: true, message: `Node ${facts.nodeVersion}` }
    : {
        name: "node",
        ok: false,
        message: `Node ${facts.nodeVersion} does not satisfy ${facts.nodeEngines}`,
        fix: `Run \`nvm use\` (or \`fnm use\`) to switch to Node ${facts.requiredNodeVersion} from .nvmrc`,
      };
