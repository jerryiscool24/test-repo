// Rewrites a fresh copy of the template into a named project. Pure file edits with Node
// built-ins only, so it runs before `pnpm install`. The CLI is init.ts.
//
// Markers the template uses in its files (always removed; the lines between them are kept
// unless the option says otherwise). Comment openers: `//`, `#`, `<!--`, `{/*`.
//   example:start / example:end    the lines between belong to the example feature; removed
//                                  with --no-example
//   no-example: <line>             replaced by <line> with --no-example, dropped otherwise
//   template:start / template:end  the lines between are about the template itself; removed
//                                  always
// `{{templateUrl}}` in a no-example line becomes the template repository's URL.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

export const templateName = "boilerplate";
export const templateRepo = "jerryiscool24/boilerplate";

export type InitOptions = {
  /** Project name: lowercase letters, digits and single hyphens, e.g. `acme-app`. */
  name: string;
  /** GitHub `owner/name` of the new repository. */
  repo: string;
  removeExample: boolean;
};

const namePattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Why `name` can't be used, or null. It ends up in npm scopes, Compose, ECR, CloudFormation and S3. */
export const nameProblem = (name: string): string | null => {
  if (!namePattern.test(name)) {
    return `"${name}" must be lowercase letters, digits and single hyphens, starting with a letter`;
  }
  if (name.length < 3 || name.length > 32) return `"${name}" must be 3 to 32 characters long`;
  if (name.includes(templateName)) return `"${name}" must not contain "${templateName}"`;
  return null;
};

export const repoPattern = /^[\w.-]+\/[\w.-]+$/;

/** `owner/name` from a GitHub remote URL (https or ssh), or null. */
export const repoFromRemoteUrl = (url: string): string | null =>
  /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1] ?? null;

/** `acme-app` -> `Acme App`. */
export const titleOf = (name: string) =>
  name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

// Template tooling: removed from every project.
const templatePaths = ["scripts/init", ".github/workflows/template.yml"];

// The example feature (notes with attachments). Its wiring into shared files is marked with
// example:start/end in those files.
const examplePaths = [
  "apps/api/src/modules/notes",
  "apps/api/src/modules/attachments",
  "apps/web/src/features/notes",
  "apps/web/src/features/attachments",
  "apps/web/src/routes/_authenticated/notes",
  "packages/shared/src/notes.ts",
  "packages/shared/src/attachments.ts",
  "packages/db/src/schema/notes.ts",
  "packages/db/src/schema/note-attachments.ts",
  "packages/db/migrations/0002_notes.sql",
  "packages/db/migrations/0003_note_attachments.sql",
  "packages/db/migrations/meta/0002_snapshot.json",
  "packages/db/migrations/meta/0003_snapshot.json",
];
const exampleMigrationTags = ["0002_notes", "0003_note_attachments"];
// JSON has no comments, so example lines in JSON files are listed here.
const exampleJsonLines: Record<string, RegExp> = {
  "packages/shared/package.json": /^\s*"\.\/(notes|attachments)": /,
};
// The generated route tree can't carry markers (the generator rewrites it); entries for the
// removed routes are cut out the way the generator would leave them out.
const routeTree = "apps/web/src/route-tree.gen.ts";
const exampleRoutes = /AuthenticatedNotes|\/notes\b/;

const skippedDirs = new Set([
  ".git",
  "node_modules",
  ".turbo",
  ".tsbuild",
  "dist",
  "cdk.out",
  "playwright-report",
  "test-results",
]);

const filesUnder = (root: string, dir = root): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return skippedDirs.has(entry.name) ? [] : filesUnder(root, path);
    return entry.isFile() ? [relative(root, path)] : [];
  });

const comment = String.raw`(?:\/\/|#|<!--|\{\/\*)`;
const blockMarker = new RegExp(String.raw`^\s*${comment}\s*(example|template):(start|end)\b`);
const swapMarker = new RegExp(
  String.raw`^(\s*)${comment}\s*no-example:\s?(.*?)\s*(?:-->|\*\/\})?\s*$`,
);

/** Applies the example/template markers described at the top of this file. */
export const applyMarkers = (source: string, removeExample: boolean, file = "") => {
  const out: string[] = [];
  let block: string | null = null;
  // After a removed block, a blank line that would double the one before it is dropped too.
  let afterRemovedBlock = false;
  for (const line of source.split("\n")) {
    const marker = blockMarker.exec(line);
    if (marker) {
      const [, kind, edge] = marker;
      if (edge === "start" && block) throw new Error(`${file}: nested ${kind}:start`);
      if (edge === "end" && block !== kind) throw new Error(`${file}: unmatched ${kind}:end`);
      afterRemovedBlock = edge === "end" && (kind === "template" || removeExample);
      block = edge === "start" ? (kind ?? null) : null;
      continue;
    }
    const swap = swapMarker.exec(line);
    if (swap) {
      if (removeExample) out.push(`${swap[1]}${swap[2]}`);
      continue;
    }
    if (block === "template" || (block === "example" && removeExample)) continue;
    const doubledBlank = line.trim() === "" && (out.at(-1)?.trim() ?? "") === "";
    if (afterRemovedBlock && doubledBlank) continue;
    afterRemovedBlock = false;
    out.push(line);
  }
  if (block) throw new Error(`${file}: ${block}:start without ${block}:end`);
  return out.join("\n");
};

const bracketDepth = (line: string) =>
  (line.match(/[{([]/g)?.length ?? 0) - (line.match(/[})\]]/g)?.length ?? 0);

/** Drops every line, and every statement or entry starting on a line, that matches `pattern`. */
export const removeEntries = (source: string, pattern: RegExp) => {
  const lines = source.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    i++;
    if (!pattern.test(line)) {
      out.push(line);
      continue;
    }
    let depth = bracketDepth(line);
    // `const x =` continues on the next line.
    if (line.trimEnd().endsWith("=") && i < lines.length) {
      depth += bracketDepth(lines[i] ?? "");
      i++;
    }
    while (depth > 0 && i < lines.length) {
      depth += bracketDepth(lines[i] ?? "");
      i++;
    }
  }
  return out.join("\n");
};

const removeExampleMigrations = (journal: string) => {
  const parsed = JSON.parse(journal) as { entries: Array<{ tag: string; idx: number }> };
  parsed.entries = parsed.entries.filter((entry) => !exampleMigrationTags.includes(entry.tag));
  // drizzle-kit writes the journal with two-space indentation and no trailing newline.
  return JSON.stringify(parsed, null, 2);
};

const journal = "packages/db/migrations/meta/_journal.json";

/**
 * Rewrites the copy at `root`. Every edit is worked out before anything is written, so a
 * problem (e.g. an unmatched marker) leaves the copy untouched.
 */
export const initProject = (root: string, options: InitOptions) => {
  const removed = [...templatePaths, ...(options.removeExample ? examplePaths : [])];
  const isRemoved = (file: string) =>
    removed.some((path) => file === path || file.startsWith(`${path}/`));

  const title = titleOf(options.name);
  const rename = (text: string) =>
    text
      // Placeholders first, so the repository and URL aren't renamed again by the name rules.
      .replaceAll(templateRepo, "{{repo}}")
      .replaceAll(templateName, options.name)
      .replaceAll("Boilerplate", title)
      .replaceAll("BOILERPLATE", options.name.toUpperCase().replaceAll("-", "_"))
      .replaceAll("{{repo}}", options.repo)
      .replaceAll("{{templateUrl}}", `https://github.com/${templateRepo}`);

  const writes = new Map<string, string>();
  for (const file of filesUnder(root)) {
    if (isRemoved(file)) continue;
    const original = readFileSync(join(root, file));
    if (original.includes(0)) continue; // binary
    let text = applyMarkers(original.toString("utf8"), options.removeExample, file);
    if (file === "package.json") text = removeLines(text, /^\s*"init:project": /);
    if (options.removeExample) {
      const jsonLines = exampleJsonLines[file];
      if (jsonLines) text = removeLines(text, jsonLines);
      if (file === journal) text = removeExampleMigrations(text);
      if (file === routeTree) text = removeEntries(text, exampleRoutes);
    }
    text = rename(text);
    if (file.endsWith("package.json")) JSON.parse(text); // fail loudly, not with broken JSON
    if (text !== original.toString("utf8")) writes.set(file, text);
  }

  for (const path of removed) rmSync(join(root, path), { recursive: true, force: true });
  for (const [file, text] of writes) writeFileSync(join(root, file), text);
  return { changedFiles: [...writes.keys()] };
};

const removeLines = (text: string, pattern: RegExp) =>
  text
    .split("\n")
    .filter((line) => !pattern.test(line))
    .join("\n");
