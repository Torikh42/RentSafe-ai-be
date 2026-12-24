import { describe, expect, it } from "bun:test";
import {
  constantTimeEqual,
  verifySignature,
} from "../src/services/midtrans.service";

const TEST_CONFIG = {
  serverKey: "SB-Mid-server-test-key",
  isProduction: false,
};

// Independent SHA-512("ESC-123" + "200" + "1500000.00" + "SB-Mid-server-test-key")
async function sha512Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-512",
    new TextEncoder().encode(input),
  );
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

describe("Midtrans signature verification", () => {
  it("compares strings in constant time with strict equality", () => {
    expect(constantTimeEqual("abcdef", "abcdef")).toBe(true);
    expect(constantTimeEqual("abcdef", "abcdeg")).toBe(false);
    expect(constantTimeEqual("abcdef", "abcde")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
    expect(constantTimeEqual("ABCDEF", "abcdef")).toBe(false);
  });

  it("accepts a matching SHA-512 signature and rejects tampered or malformed digests", async () => {
    const valid = await sha512Hex("ESC-1232001500000.00SB-Mid-server-test-key");
    const tampered = valid.slice(0, -1) + (valid.endsWith("0") ? "1" : "0");

    expect(
      await verifySignature(TEST_CONFIG, "ESC-123", "200", "1500000.00", valid),
    ).toBe(true);
    expect(
      await verifySignature(
        TEST_CONFIG,
        "ESC-123",
        "200",
        "1500000.00",
        tampered,
      ),
    ).toBe(false);
    expect(
      await verifySignature(TEST_CONFIG, "ESC-123", "200", "1500000.00", ""),
    ).toBe(false);
    expect(
      await verifySignature(
        TEST_CONFIG,
        "ESC-123",
        "200",
        "1500000.00",
        valid.slice(0, 64),
      ),
    ).toBe(false);
    expect(
      await verifySignature(
        TEST_CONFIG,
        "ESC-123",
        "200",
        "1500000.00",
        valid.toUpperCase(),
      ),
    ).toBe(false);
  });
});
