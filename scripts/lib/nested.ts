// Creating an agent, attaching a child registry first when it is the first nested agent under its parent. Nothing is
// saved until the agent exists: a child registry recorded without its agent would hide a half-done setup, where the
// nested name has no resolver of its own and inherits the parent's (writable by the parent agent's endpoint key).
import type { Address } from "viem";

export async function createUnder<A>(opts: {
  /** Registry to create the agent in, or the registry the child registry hangs under when one is needed. */
  registry: Address;
  needsSubregistry: boolean;
  attach: () => Promise<Address>;
  create: (registry: Address) => Promise<A>;
  save: (result: { agent: A; attached: Address | undefined }) => void;
}): Promise<{ agent: A; attached: Address | undefined }> {
  const attached = opts.needsSubregistry ? await opts.attach() : undefined;
  const agent = await opts.create(attached ?? opts.registry);
  const result = { agent, attached };
  opts.save(result);
  return result;
}
