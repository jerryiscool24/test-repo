import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// example:start
// Enforces the layering every feature module follows (see modules/notes):
// example:end
// no-example: // Enforces the layering every feature module follows:
//   <name>-routes.ts   HTTP only: validation, status codes; calls the service
//   <name>-service.ts  business rules; no Hono, so it can't depend on HTTP
//   <name>-repo.ts     Drizzle only; imported by its own module's service and nothing else

const srcDir = fileURLToPath(new URL("..", import.meta.url));

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });

const importsOf = (file: string): string[] =>
  [...readFileSync(file, "utf8").matchAll(/^\s*(?:import|export)\b[^;]*?from\s+"([^"]+)"/gms)].map(
    (match) => match[1] ?? "",
  );

/** Resolves `@/` and relative specifiers to a path under src (without extension). */
const resolveLocal = (file: string, specifier: string): string | undefined => {
  if (specifier.startsWith("@/")) return join(srcDir, specifier.slice(2));
  if (specifier.startsWith(".")) return join(dirname(file), specifier);
  return undefined;
};

const files = sourceFiles(srcDir);
const display = (file: string) => relative(srcDir, file);

describe("feature module layers", () => {
  it("reads the imports of a module (guards against a vacuous pass)", () => {
    expect(importsOf(join(srcDir, "modules/health/health-routes.ts"))).toContain(
      "@/modules/health/health-service",
    );
  });

  it("repos are imported only by the service of their own module", () => {
    const violations = files.flatMap((file) =>
      importsOf(file)
        .map((specifier) => resolveLocal(file, specifier)?.replace(/\.ts$/, ""))
        .filter((target): target is string => target?.endsWith("-repo") ?? false)
        .filter((repo) => {
          const service = repo.replace(/-repo$/, "-service");
          return file.replace(/\.ts$/, "") !== service;
        })
        .map((repo) => `${display(file)} imports ${display(repo)}`),
    );

    expect(violations).toEqual([]);
  });

  it("services don't import Hono", () => {
    const violations = files
      .filter((file) => basename(file).endsWith("-service.ts"))
      .flatMap((file) =>
        importsOf(file)
          .filter((specifier) => specifier === "hono" || specifier.startsWith("hono/"))
          .map((specifier) => `${display(file)} imports ${specifier}`),
      );

    expect(violations).toEqual([]);
  });

  it("repos import only Drizzle and the db package", () => {
    const violations = files
      .filter((file) => basename(file).endsWith("-repo.ts"))
      .flatMap((file) =>
        importsOf(file)
          .filter(
            (specifier) =>
              !(
                specifier === "drizzle-orm" ||
                specifier.startsWith("drizzle-orm/") ||
                specifier.startsWith("@boilerplate/db/")
              ),
          )
          .map((specifier) => `${display(file)} imports ${specifier}`),
      );

    expect(violations).toEqual([]);
  });
});
