import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("format-on-edit.ts", import.meta.url));

let projectDir: string;

beforeEach(() => {
  // A throwaway project with its own Biome config, so the test doesn't depend on the repo's style.
  projectDir = mkdtempSync(join(tmpdir(), "format-on-edit-"));
  writeFileSync(
    join(projectDir, "biome.json"),
    JSON.stringify({ formatter: { indentStyle: "space", indentWidth: 2 } }),
  );
});

afterEach(() => {
  rmSync(projectDir, { recursive: true, force: true });
});

function runHook(input: unknown) {
  return spawnSync(process.execPath, [script], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
    encoding: "utf8",
  });
}

function editEvent(filePath: string, toolName = "Edit") {
  return {
    hook_event_name: "PostToolUse",
    tool_name: toolName,
    tool_input: { file_path: filePath },
  };
}

describe("format-on-edit hook", () => {
  it("formats the edited file with Biome", () => {
    const file = join(projectDir, "example.ts");
    writeFileSync(file, "const   answer =  42\nexport { answer }\n");

    const result = runHook(editEvent(file));

    expect(result.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe("const answer = 42;\n\nexport { answer };\n");
  });

  it("formats files written with the Write tool", () => {
    const file = join(projectDir, "data.json");
    writeFileSync(file, '{"a":1,\n"b":   [1,2]}');

    const result = runHook(editEvent(file, "Write"));

    expect(result.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe('{ "a": 1, "b": [1, 2] }\n');
  });

  it("shows lint errors Biome can't fix to Claude with exit code 2", () => {
    const file = join(projectDir, "broken.ts");
    writeFileSync(file, "export function f(x) { if (x == 1) { debugger; } }\n");

    const result = runHook(editEvent(file));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("noDebugger");
  });

  it("leaves files Biome doesn't handle alone", () => {
    const file = join(projectDir, "notes.txt");
    writeFileSync(file, "some   text");

    const result = runHook(editEvent(file));

    expect(result.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe("some   text");
  });

  it("ignores files outside the project", () => {
    const outside = mkdtempSync(join(tmpdir(), "format-on-edit-outside-"));
    const file = join(outside, "example.ts");
    writeFileSync(file, "const   answer =  42\n");

    try {
      const result = runHook(editEvent(file));

      expect(result.status).toBe(0);
      expect(readFileSync(file, "utf8")).toBe("const   answer =  42\n");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("does nothing when the event has no file path", () => {
    const result = runHook({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: {} });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it("does nothing when the input isn't JSON", () => {
    const result = runHook("not json");

    expect(result.status).toBe(0);
  });
});
