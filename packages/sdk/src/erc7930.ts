// ERC-7930 interoperable addresses, EVM (eip155) only: the encoding of the `agent-signer` text record.
// Layout: version (2 bytes) | chain type (2) | chain ref length (1) | chain ref | address length (1) | address
import { type Address, concatHex, getAddress, type Hex, hexToBigInt, isHex, numberToHex, size, sliceHex } from "viem";

const VERSION = "0x0001";
const CHAIN_TYPE_EIP155 = "0x0000";

export function encodeEvmAddress(chainId: number, address: Address): Hex {
  if (!Number.isSafeInteger(chainId) || chainId <= 0) throw new Error("ERC-7930: chain id must be a positive integer");
  const digits = chainId.toString(16);
  const ref = `0x${digits.length % 2 ? `0${digits}` : digits}` as Hex; // minimal big-endian bytes
  return concatHex([
    VERSION,
    CHAIN_TYPE_EIP155,
    numberToHex(size(ref), { size: 1 }),
    ref,
    numberToHex(20, { size: 1 }),
    getAddress(address).toLowerCase() as Hex,
  ]);
}

/** Decodes an EVM interoperable address. A chain reference is required: a signer is bound to one chain. */
export function decodeEvmAddress(value: string): { chainId: number; address: Address } {
  if (!isHex(value) || value.length % 2) throw new Error("ERC-7930: not hex");
  const hex = value.toLowerCase() as Hex;
  if (size(hex) < 6) throw new Error("ERC-7930: bad length");
  if (sliceHex(hex, 0, 2) !== VERSION) throw new Error("ERC-7930: unsupported version");
  if (sliceHex(hex, 2, 4) !== CHAIN_TYPE_EIP155) throw new Error("ERC-7930: not an eip155 address");
  const refLen = Number(hexToBigInt(sliceHex(hex, 4, 5)));
  if (refLen === 0) throw new Error("ERC-7930: chain reference required");
  if (size(hex) !== 6 + refLen + 20) throw new Error("ERC-7930: bad length");
  if (Number(hexToBigInt(sliceHex(hex, 5 + refLen, 6 + refLen))) !== 20) throw new Error("ERC-7930: bad length");
  const chainId = hexToBigInt(sliceHex(hex, 5, 5 + refLen));
  if (chainId > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ERC-7930: chain id too large");
  return { chainId: Number(chainId), address: getAddress(sliceHex(hex, 6 + refLen)) };
}
