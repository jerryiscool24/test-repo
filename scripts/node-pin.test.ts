import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(`${repoRoot}${path}`, "utf8");

const pinnedNode = read(".nvmrc").trim();
const dockerfiles = readdirSync(`${repoRoot}docker`).filter((name) => name.endsWith("Dockerfile"));

describe("Docker images use the Node version pinned in .nvmrc", () => {
  it("has at least one Dockerfile", () => {
    expect(dockerfiles.length).toBeGreaterThan(0);
  });

  it.each(dockerfiles)("%s defaults NODE_VERSION to the .nvmrc pin", (name) => {
    const match = /^ARG NODE_VERSION=(\S+)$/m.exec(read(`docker/${name}`));
    expect(match?.[1]).toBe(pinnedNode);
  });
});
