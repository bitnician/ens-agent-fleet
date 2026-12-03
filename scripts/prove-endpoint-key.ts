// Acts as an agent's endpoint key on chain to prove least privilege (criteria 3-5). Each forbidden write is simulated
// (decoded error shown), then sent with fixed gas so a reverted tx hash is on record.
// Usage: pnpm -C scripts prove-endpoint-key --label agent-a --endpoint <url> --other agent-b [--revoked] [--rpc-url <url>]
import { dnsEncode, permissionedResolverAbi, TEXT_KEYS, userRegistryAbi } from "@fleet/sdk";
import { type AdminClients, send } from "@fleet/sdk/admin";
import { type Abi, BaseError, ContractFunctionRevertedError, formatEther, labelhash, parseEther } from "viem";
import { connect, scriptArgs } from "./lib/clients.js";
import { agentAccount } from "./lib/keys.js";
import { readProject } from "./lib/project.js";

const args = scriptArgs({
  label: { type: "string" },
  endpoint: { type: "string" },
  other: { type: "string" },
  revoked: { type: "boolean" },
});
if (!args.label || !args.endpoint)
  throw new Error("usage: prove-endpoint-key --label <l> --endpoint <url> [--other <l>]");
const { label, endpoint } = args;

const { clients, live, txLink, clientsFor } = await connect(args["rpc-url"]);
const { company, agents = {} } = readProject(live);
const agent = agents[label];
if (!company || !agent) throw new Error(`no company or no agent ${label} in the project file`);
const key = agentAccount(label, "endpoint");
if (key.address !== agent.endpointKey)
  throw new Error(`${label}'s endpoint key in .env does not match the project file`);
const asKey = clientsFor(key);

const balance = await clients.publicClient.getBalance({ address: key.address });
if (balance < parseEther("0.005")) {
  const { account, chain } = clients.walletClient;
  if (!account) throw new Error("deployer wallet has no account");
  const hash = await clients.walletClient.sendTransaction({
    account,
    chain,
    to: key.address,
    value: parseEther("0.01"),
  });
  await clients.publicClient.waitForTransactionReceipt({ hash });
  console.log(`funded ${key.address} with 0.01 ETH (had ${formatEther(balance)})\n  ${txLink(hash)}`);
}

type Write = { address: `0x${string}`; abi: Abi; functionName: string; args: readonly unknown[] };
/** Simulates (must revert), then sends with fixed gas and checks the receipt reverted. */
async function forbidden(what: string, call: Write, c: AdminClients = asKey) {
  const reason = await c.publicClient.simulateContract({ ...call, account: key }).then(
    () => undefined,
    (e: unknown) => {
      const revert = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : undefined;
      return revert instanceof ContractFunctionRevertedError ? (revert.data?.errorName ?? revert.signature) : String(e);
    },
  );
  if (!reason) throw new Error(`FAIL: ${what} would succeed`);
  if (reason !== "EACUnauthorizedAccountRoles") throw new Error(`FAIL: ${what} reverted for another reason: ${reason}`);
  const hash = await c.walletClient.writeContract({
    ...call,
    account: key,
    chain: c.walletClient.chain,
    gas: 300_000n,
  } as never);
  const { status } = await c.publicClient.waitForTransactionReceipt({ hash });
  if (status !== "reverted") throw new Error(`FAIL: ${what} did not revert on chain`);
  console.log(`reverted as expected: ${what}\n  ${reason}\n  ${txLink(hash)}`);
}

const resolver = { address: agent.resolver, abi: permissionedResolverAbi as Abi };
const dns = dnsEncode(agent.name);
const setEndpoint = { ...resolver, functionName: "setText", args: [dns, TEXT_KEYS.ENDPOINT_MCP, endpoint] };

if (args.revoked) {
  await forbidden(`revoked key writes ${label}'s endpoint`, setEndpoint);
} else {
  const { hash } = await send(asKey, setEndpoint as never);
  console.log(`endpoint key set ${label} agent-endpoint[mcp] = ${endpoint}\n  ${txLink(hash)}`);
  await forbidden(`${label} key sets its own addr`, {
    ...resolver,
    functionName: "setAddress",
    args: [dns, 60n, key.address],
  });
  await forbidden(`${label} key replaces its own agent-signer`, {
    ...resolver,
    functionName: "setText",
    args: [dns, TEXT_KEYS.SIGNER, "0x00"],
  });
  await forbidden(`${label} key changes its own resolver in its registry`, {
    address: agent.registry ?? company.registry,
    abi: userRegistryAbi as Abi,
    functionName: "setResolver",
    args: [BigInt(labelhash(agent.name.split(".")[0])), key.address],
  });
  const other = args.other ? agents[args.other] : undefined;
  if (other) {
    await forbidden(`${label} key writes ${args.other}'s endpoint`, {
      address: other.resolver,
      abi: permissionedResolverAbi as Abi,
      functionName: "setText",
      args: [dnsEncode(other.name), TEXT_KEYS.ENDPOINT_MCP, "https://evil.invalid/mcp"],
    });
  }
}
