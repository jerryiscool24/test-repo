import conventional from "@commitlint/config-conventional";
import type { ParserPreset, Plugin, UserConfig } from "@commitlint/types";
import createPreset from "conventional-changelog-conventionalcommits";

// Commit convention: https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13
export const commitTypes = [
  "feat",
  "fix",
  "refactor",
  "perf",
  "style",
  "test",
  "docs",
  "build",
  "ops",
  "chore",
];

// The one place to add project scopes. A scope is optional in every commit.
export const commitScopes = ["web", "api", "db", "shared", "config", "infra", "docker", "deps"];

// Imperative verbs that happen to end like past tense, gerunds or third person.
const imperativeExceptions = new Set([
  "bleed",
  "breed",
  "embed",
  "exceed",
  "feed",
  "heed",
  "need",
  "proceed",
  "seed",
  "shed",
  "shred",
  "speed",
  "succeed",
  "bring",
  "cling",
  "fling",
  "ping",
  "ring",
  "sing",
  "sling",
  "spring",
  "sting",
  "string",
  "swing",
  "wring",
]);

// A heuristic: catches "added", "adding" and "adds" without a dictionary.
const isImperative = (word: string): boolean => {
  if (imperativeExceptions.has(word)) {
    return true;
  }
  if (word.endsWith("ed") || word.endsWith("ing")) {
    return false;
  }
  return !(word.endsWith("s") && !/(ss|us|is|os|as)$/.test(word));
};

const conventionPlugin: Plugin = {
  rules: {
    "subject-imperative": ({ subject }) => {
      const firstWord = subject?.split(/\s+/)[0]?.toLowerCase();
      if (!firstWord) {
        return [true];
      }
      return [
        isImperative(firstWord),
        `description must use the imperative mood ("add", not "added", "adding" or "adds"); got "${firstWord}"`,
      ];
    },
    "footer-breaking-change": ({ raw }) => {
      const lines = (raw ?? "").split(/\r?\n/).slice(1);
      const malformed = lines.find(
        (line) => /^breaking[\s-]*changes?\b/i.test(line) && !/^BREAKING[ -]CHANGE: \S/.test(line),
      );
      return [
        malformed === undefined,
        `breaking change footer must read "BREAKING CHANGE: <description>"; got "${malformed}"`,
      ];
    },
  },
};

// The preset is ESM-only, which commitlint cannot resolve from a string name under pnpm,
// so its parser options are passed in directly.
const { parser } = createPreset() as { parser: ParserPreset["parserOpts"] };

export const commitlintConfig: UserConfig = {
  parserPreset: { parserOpts: parser },
  plugins: [conventionPlugin],
  rules: {
    ...conventional.rules,
    "type-enum": [2, "always", commitTypes],
    "scope-enum": [2, "always", commitScopes],
    "subject-imperative": [2, "always"],
    "footer-breaking-change": [2, "always"],
  },
};
