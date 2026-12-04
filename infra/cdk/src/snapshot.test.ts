import { describe, expect, it } from "vitest";
import cdkJson from "../cdk.json" with { type: "json" };
import { synthTemplates } from "./test-support.ts";

// Guards against unintended infrastructure changes. After an intended change, review the
// diff and update with `pnpm --filter @boilerplate/infra test -u`.
describe("synthesized templates (cdk.json context)", () => {
  const templates = synthTemplates(cdkJson.context);

  it.each(["shared", "staging", "production"] as const)("%s stack matches its snapshot", (name) => {
    expect(templates[name].toJSON()).toMatchSnapshot();
  });
});
