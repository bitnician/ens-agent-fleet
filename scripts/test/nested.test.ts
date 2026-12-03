import { describe, expect, it, vi } from "vitest";
import { createUnder } from "../lib/nested.js";

const CHILD_REGISTRY = "0x00000000000000000000000000000000000000c2" as const;
const COMPANY_REGISTRY = "0x00000000000000000000000000000000000000a1" as const;

describe("createUnder", () => {
  it("attaches a child registry, creates the agent in it, then saves both at once", async () => {
    const save = vi.fn();
    const attach = vi.fn(async () => CHILD_REGISTRY);
    const create = vi.fn(async (registry: string) => ({ registry }));
    const out = await createUnder({ registry: COMPANY_REGISTRY, needsSubregistry: true, attach, create, save });
    expect(create).toHaveBeenCalledWith(CHILD_REGISTRY);
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith({ agent: { registry: CHILD_REGISTRY }, attached: CHILD_REGISTRY });
    expect(out.agent).toEqual({ registry: CHILD_REGISTRY });
  });

  it("saves nothing when the agent cannot be created after attaching", async () => {
    const save = vi.fn();
    const create = vi.fn(async () => {
      throw new Error("register reverted");
    });
    const run = createUnder({
      registry: COMPANY_REGISTRY,
      needsSubregistry: true,
      attach: async () => CHILD_REGISTRY,
      create,
      save,
    });
    await expect(run).rejects.toThrow(/register reverted/);
    expect(save).not.toHaveBeenCalled();
  });

  it("uses the given registry and attaches nothing when no child registry is needed", async () => {
    const save = vi.fn();
    const attach = vi.fn(async () => CHILD_REGISTRY);
    await createUnder({ registry: COMPANY_REGISTRY, needsSubregistry: false, attach, create: async (r) => r, save });
    expect(attach).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith({ agent: COMPANY_REGISTRY, attached: undefined });
  });
});
