import { describe, expect, it } from "vitest";
import { decodeEvmAddress, encodeEvmAddress } from "../src/erc7930.js";

const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const MAINNET_VECTOR = "0x00010000010114d8da6bf26964af9d7eed9e03e53415d37aa96045"; // example in EIP-7930

describe("ERC-7930 EVM addresses", () => {
  it("matches the EIP's mainnet example both ways", () => {
    expect(encodeEvmAddress(1, VITALIK)).toBe(MAINNET_VECTOR);
    expect(decodeEvmAddress(MAINNET_VECTOR)).toEqual({ chainId: 1, address: VITALIK });
  });

  it("round-trips a Sepolia address (3-byte chain reference)", () => {
    const encoded = encodeEvmAddress(11155111, VITALIK);
    expect(encoded.slice(0, 18)).toBe("0x0001000003aa36a7");
    expect(decodeEvmAddress(encoded)).toEqual({ chainId: 11155111, address: VITALIK });
  });

  it("rejects another version, a non-eip155 chain type, a missing chain id and bad lengths", () => {
    expect(() => decodeEvmAddress(`0x0002${MAINNET_VECTOR.slice(6)}`)).toThrow(/version/);
    expect(() => decodeEvmAddress(`0x00010001${MAINNET_VECTOR.slice(10)}`)).toThrow(/eip155/);
    expect(() => decodeEvmAddress(`0x000100000014${VITALIK.slice(2)}`)).toThrow(/chain reference/);
    expect(() => decodeEvmAddress(MAINNET_VECTOR.slice(0, -2))).toThrow(/length/);
    expect(() => decodeEvmAddress(`${MAINNET_VECTOR}00`)).toThrow(/length/);
  });

  it("rejects a chain id that is not a positive integer", () => {
    expect(() => encodeEvmAddress(0, VITALIK)).toThrow();
  });
});
