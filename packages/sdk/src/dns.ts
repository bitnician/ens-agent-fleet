// DNS wire-format names, as ENSv2 resolvers take them (`setText(bytes name, ...)`).
import { bytesToHex, type Hex } from "viem";
import { normalize, packetToBytes } from "viem/ens";

/** Normalizes an ENS name (ENSIP-15) and returns its DNS wire encoding. */
export function dnsEncode(name: string): Hex {
  return bytesToHex(packetToBytes(normalize(name)));
}
