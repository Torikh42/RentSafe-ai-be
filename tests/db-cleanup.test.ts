import { describe, expect, it } from "bun:test";
import {
  registerScopedDbClient,
  runWithDbScope,
  type ClosableDbClient,
} from "../src/db/scope";

function makeClient(
  id: string,
  closed: string[],
  failOnEnd = false,
): ClosableDbClient {
  return {
    end: async () => {
      if (failOnEnd) throw new Error(`close failed for ${id}`);
      closed.push(id);
    },
  };
}

describe("Request-scoped DB client cleanup", () => {
  it("closes all registered clients via onClose callback after scope completes", async () => {
    const closed: string[] = [];
    const pendingCloses: Promise<void>[] = [];

    const result = await runWithDbScope(
      async () => {
        registerScopedDbClient(makeClient("c1", closed));
        registerScopedDbClient(makeClient("c2", closed));
        return "ok";
      },
      (p) => {
        pendingCloses.push(p);
      },
    );

    expect(result).toBe("ok");
    await Promise.all(pendingCloses);
    expect(closed).toEqual(["c1", "c2"]);
  });

  it("closes clients even when the scoped function throws or one end() fails", async () => {
    const closed: string[] = [];
    const pendingCloses: Promise<void>[] = [];

    await expect(
      runWithDbScope(
        async () => {
          registerScopedDbClient(makeClient("fail", closed, true));
          registerScopedDbClient(makeClient("ok", closed));
          throw new Error("handler boom");
        },
        (p) => {
          pendingCloses.push(p);
        },
      ),
    ).rejects.toThrow("handler boom");

    await Promise.all(pendingCloses);
    expect(closed).toEqual(["ok"]);
  });

  it("is a safe no-op when called outside any DB scope", () => {
    const closed: string[] = [];
    expect(() =>
      registerScopedDbClient(makeClient("outside", closed)),
    ).not.toThrow();
    expect(closed).toEqual([]);
  });
});
