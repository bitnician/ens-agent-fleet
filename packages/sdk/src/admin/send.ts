// One way to send a contract write: simulate (a revert throws a decoded error, nothing is broadcast), write, wait.
import type {
  Abi,
  Address,
  ContractFunctionArgs,
  ContractFunctionName,
  ContractFunctionReturnType,
  Hash,
  PublicClient,
  WalletClient,
} from "viem";

/** The clients every admin function takes. The wallet client's account signs and pays. */
export type AdminClients = { publicClient: PublicClient; walletClient: WalletClient };

type Mutability = "nonpayable" | "payable";

export type ContractCall<abi extends Abi, fn extends ContractFunctionName<abi, Mutability>> = {
  address: Address;
  abi: abi;
  functionName: fn;
  args: ContractFunctionArgs<abi, Mutability, fn>;
};

export async function send<const abi extends Abi, fn extends ContractFunctionName<abi, Mutability>>(
  { publicClient, walletClient }: AdminClients,
  call: ContractCall<abi, fn>,
): Promise<{ hash: Hash; result: ContractFunctionReturnType<abi, Mutability, fn> }> {
  const account = walletClient.account;
  if (!account) throw new Error("send: the wallet client has no account");
  const simulate = publicClient.simulateContract as (args: unknown) => Promise<{ request: unknown; result: unknown }>;
  const { request, result } = await simulate({ ...call, account });
  const hash = await walletClient.writeContract(request as Parameters<WalletClient["writeContract"]>[0]);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`send: tx ${hash} reverted`);
  return { hash, result: result as ContractFunctionReturnType<abi, Mutability, fn> };
}
