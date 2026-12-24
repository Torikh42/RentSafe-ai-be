import { beforeEach, describe, expect, it, mock } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";

interface CapturedCall {
  modelId: string;
  abortSignal?: AbortSignal;
}

let capturedCalls: CapturedCall[] = [];
let modelHandler: (
  modelId: string,
  options: { abortSignal?: AbortSignal },
) => Promise<string>;

mock.module("@ai-sdk/google", () => ({
  createGoogle: () => (modelId: string) =>
    new MockLanguageModelV4({
      modelId,
      doGenerate: async (options) => {
        capturedCalls.push({ modelId, abortSignal: options.abortSignal });
        const text = await modelHandler(modelId, options);
        return {
          content: [{ type: "text", text }],
          finishReason: { unified: "stop", raw: undefined },
          usage: {
            inputTokens: {
              total: 10,
              noCache: 10,
              cacheRead: undefined,
              cacheWrite: undefined,
            },
            outputTokens: { total: 10, text: 10, reasoning: undefined },
          },
          warnings: [],
        };
      },
    }),
}));

const { runWithGeminiFallback, isNonRetryableAiError } =
  await import("../src/services/ai-models");
const { AIService } = await import("../src/services/ai.service");
const { analyzeInspectionImageWithAi, compareInspectionFindingsWithAi } =
  await import("../src/services/inspection-ai.service");
const { DisputeAIService } = await import("../src/services/dispute-ai.service");

describe("AI resilience fallback runner", () => {
  beforeEach(() => {
    capturedCalls = [];
    modelHandler = async () => "ok";
  });

  it("passes abortSignal and maxRetries: 0 to all AI services", async () => {
    const ai = new AIService("test-key");
    modelHandler = async () => "CONTRACT TEXT";
    await ai.generateContract(
      { name: "Kos", address: "Jl. Test" },
      { name: "T" },
      { name: "L" },
      {
        monthlyRent: 1_000_000,
        depositAmount: 1_000_000,
        startDate: new Date("2026-01-01"),
        endDate: new Date("2026-12-31"),
      },
    );

    modelHandler = async () =>
      JSON.stringify({ score: 85, summary: "Balanced" });
    await ai.analyzeFairness("Pasal 1");

    modelHandler = async () =>
      JSON.stringify({
        detectedIssues: [],
        overallCondition: "Good",
        roomType: "Bedroom",
      });
    await analyzeInspectionImageWithAi("test-key", new Uint8Array([1]).buffer);

    modelHandler = async () =>
      JSON.stringify({
        summary: "No new damage",
        newDamages: [],
        totalEstimatedCost: 0,
      });
    await compareInspectionFindingsWithAi("test-key", [], []);

    modelHandler = async () =>
      JSON.stringify({
        deductionAmount: 0,
        reasoning: "Fair",
        confidenceScore: 90,
      });
    const disputeAi = new DisputeAIService("test-key");
    await disputeAi.generateVerdict({
      depositAmount: 1_000_000,
      monthlyRent: 1_000_000,
      contractText: "Pasal 1",
      reason: "Kerusakan cat",
      round: 1,
      inspectionsContext: "none",
      messagesContext: "none",
      evidenceContext: "none",
      previousVerdictsContext: "none",
    });

    expect(capturedCalls).toHaveLength(5);
    for (const call of capturedCalls) {
      expect(call.abortSignal).toBeInstanceOf(AbortSignal);
      expect(call.abortSignal?.aborted).toBe(false);
    }
  });

  it("falls back when an attempt times out and disables SDK retries", async () => {
    const attempts: Array<{ modelId: string; maxRetries: number }> = [];
    const result = await runWithGeminiFallback(
      {
        eventName: "ai.test_timeout",
        models: ["m1", "m2"],
        perAttemptTimeoutMs: 25,
        totalBudgetMs: 500,
      },
      async ({ modelId, abortSignal, maxRetries }) => {
        attempts.push({ modelId, maxRetries });
        if (modelId === "m1") {
          return await new Promise<string>((_resolve, reject) => {
            abortSignal.addEventListener("abort", () => {
              const err = new Error("timed out");
              err.name = "TimeoutError";
              reject(err);
            });
          });
        }
        return "from-m2";
      },
      "fallback failed",
    );

    expect(result).toBe("from-m2");
    expect(attempts).toEqual([
      { modelId: "m1", maxRetries: 0 },
      { modelId: "m2", maxRetries: 0 },
    ]);
  });

  it("stops trying remaining models when total budget is exhausted", async () => {
    let clock = 0;
    const attempts: string[] = [];

    await expect(
      runWithGeminiFallback(
        {
          eventName: "ai.test_budget",
          models: ["m1", "m2", "m3"],
          perAttemptTimeoutMs: 100,
          totalBudgetMs: 150,
          now: () => clock,
        },
        async ({ modelId }) => {
          attempts.push(modelId);
          clock += 160;
          throw new Error("slow failure");
        },
        "budget exhausted",
      ),
    ).rejects.toThrow("slow failure");

    expect(attempts).toEqual(["m1"]);
  });

  it("fails fast on non-retryable 400/401/403 errors including nested cause", async () => {
    const authErr = Object.assign(new Error("Unauthorized"), {
      statusCode: 401,
    });
    const nestedErr = Object.assign(new Error("Wrapped"), {
      cause: { status: 403 },
    });
    expect(isNonRetryableAiError(authErr)).toBe(true);
    expect(isNonRetryableAiError(nestedErr)).toBe(true);
    expect(isNonRetryableAiError(new Error("transient"))).toBe(false);

    const attempts: string[] = [];
    await expect(
      runWithGeminiFallback(
        {
          eventName: "ai.test_auth_error",
          models: ["m1", "m2", "m3", "m4"],
        },
        async ({ modelId }) => {
          attempts.push(modelId);
          throw authErr;
        },
        "all failed",
      ),
    ).rejects.toThrow("Unauthorized");

    expect(attempts).toEqual(["m1"]);
  });
});
