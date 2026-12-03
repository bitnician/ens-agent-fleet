import { describe, expect, it } from "vitest";
import { agentKeyVars } from "../lib/keys.js";

describe("agentKeyVars", () => {
  it("derives .env names from the label", () => {
    expect(agentKeyVars("agent-a")).toEqual({ identity: "AGENT_A_IDENTITY_KEY", endpoint: "AGENT_A_ENDPOINT_KEY" });
  });

  it("gives a nested agent and a look-alike flat label different names", () => {
    expect(agentKeyVars("child.agent-a").identity).toBe("CHILD__AGENT_A_IDENTITY_KEY");
    expect(agentKeyVars("child-agent-a").identity).toBe("CHILD_AGENT_A_IDENTITY_KEY");
  });
});
