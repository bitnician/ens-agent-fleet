// Test fixture: a registered `<label>.eth` with its company UserRegistry, on a fork.
import type { Address } from "viem";
import { deployCompanyRegistry, registerCompany } from "../src/admin/index.js";
import type { Fork } from "./fork.js";

export async function setupCompany(fork: Fork, company: Address) {
  const clients = { publicClient: fork.publicClient, walletClient: await fork.actor(company) };
  const label = `fleet${Date.now()}`;
  const { registry } = await deployCompanyRegistry(clients, { deployments: fork.deployments });
  const { name } = await registerCompany(clients, {
    deployments: fork.deployments,
    label,
    registry,
    waitForCommitment: async (seconds) => {
      await fork.testClient.increaseTime({ seconds: Number(seconds) + 1 });
      await fork.testClient.mine({ blocks: 1 });
    },
  });
  return { clients, registry, name };
}
