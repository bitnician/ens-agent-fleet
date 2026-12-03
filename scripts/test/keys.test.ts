import { describe, expect, it } from "vitest";
import { agentKeyVars } from "../lib/keys.js";

describe("agentKeyVars", () => {
  it("derives .env names from the label", () => {
    expect(agentKeyVars("agent-a")).toEqual({ identity: "AGENT_A_IDENTITY_KEY", endpoint: "AGENT_A_ENDPOINT_KEY" });
  });
});
