import { describe, expect, it } from "vitest";
import { type Facts, runChecks, summarize } from "./checks.ts";

const healthy: Facts = {
  nodeVersion: "26.14.0",
  requiredNodeVersion: "26.14.0",
  nodeEngines: ">=26.14.0 <27",
  pnpmVersion: "12.25.1",
  requiredPnpmVersion: "12.25.1",
  docker: "running",
  envFileExists: true,
  remoteCacheTeam: "my-team",
  signatureKeyBytes: 64,
};

const check = (facts: Partial<Facts>, name: string) => {
  const result = runChecks({ ...healthy, ...facts }).find((r) => r.name === name);
  if (!result) throw new Error(`no ${name} check`);
  return result;
};

describe("runChecks", () => {
  it("passes every check on a healthy machine", () => {
    expect(runChecks(healthy).every((r) => r.ok)).toBe(true);
  });

  it("fails Node outside the engines range and says how to switch", () => {
    const result = check({ nodeVersion: "24.11.1" }, "node");
    expect(result.ok).toBe(false);
    expect(result.fix).toContain("nvm use");
    expect(result.fix).toContain("26.14.0");
  });

  it("accepts a newer Node inside the engines range", () => {
    expect(check({ nodeVersion: "26.15.2" }, "node").ok).toBe(true);
  });

  it("rejects the next major and an older minor", () => {
    expect(check({ nodeVersion: "27.0.0" }, "node").ok).toBe(false);
    expect(check({ nodeVersion: "26.13.9" }, "node").ok).toBe(false);
  });

  it("fails when pnpm is missing and says how to install the pinned version", () => {
    const result = check({ pnpmVersion: null }, "pnpm");
    expect(result.ok).toBe(false);
    expect(result.fix).toContain("npm install -g pnpm@12.25.1");
  });

  it("fails when pnpm differs from packageManager", () => {
    const result = check({ pnpmVersion: "11.2.0" }, "pnpm");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("11.2.0");
    expect(result.fix).toContain("12.25.1");
  });

  it("tells the user to install Docker when it is missing", () => {
    const result = check({ docker: "missing" }, "docker");
    expect(result.ok).toBe(false);
    expect(result.fix).toMatch(/install docker/i);
  });

  it("tells the user to start Docker when the daemon is not running", () => {
    const result = check({ docker: "stopped" }, "docker");
    expect(result.ok).toBe(false);
    expect(result.fix).toMatch(/start docker/i);
  });

  it("says `pnpm run doctor` when it asks to run it again (plain `pnpm doctor` is pnpm's built-in)", () => {
    const result = check({ docker: "stopped" }, "docker");
    expect(result.fix).toContain("`pnpm run doctor`");
    expect(result.fix).not.toMatch(/pnpm doctor/);
  });

  it("tells the user to create .env from the example", () => {
    const result = check({ envFileExists: false }, "env");
    expect(result.ok).toBe(false);
    expect(result.fix).toContain("cp .env.example .env");
  });

  it("warns, without failing, when the repo is not linked to the remote cache", () => {
    const result = check({ remoteCacheTeam: null }, "remote-cache");
    expect(result.ok).toBe(false);
    expect(result.warning).toBe(true);
    expect(result.fix).toContain("turbo login");
    expect(result.fix).toContain("turbo link");
  });

  it("names the linked remote cache team", () => {
    const result = check({}, "remote-cache");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("my-team");
  });

  it("warns when the signature key is shorter than the 32 bytes turbo requires", () => {
    const result = check({ signatureKeyBytes: 16 }, "signature-key");
    expect(result.ok).toBe(false);
    expect(result.warning).toBe(true);
    expect(result.message).toContain("32 bytes");
  });

  it("warns, without failing, when the signature key is missing", () => {
    const result = check({ signatureKeyBytes: 0 }, "signature-key");
    expect(result.ok).toBe(false);
    expect(result.warning).toBe(true);
    expect(result.fix).toContain("TURBO_REMOTE_CACHE_SIGNATURE_KEY");
  });
});

describe("summarize", () => {
  it("passes when only warnings fail", () => {
    const summary = summarize(
      runChecks({ ...healthy, remoteCacheTeam: null, signatureKeyBytes: 0 }),
    );
    expect(summary).toEqual({ failures: 0, warnings: 2, exitCode: 0 });
  });

  it("fails when a required check fails", () => {
    const summary = summarize(
      runChecks({ ...healthy, envFileExists: false, signatureKeyBytes: 0 }),
    );
    expect(summary).toEqual({ failures: 1, warnings: 1, exitCode: 1 });
  });
});
