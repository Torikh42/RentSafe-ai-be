import { beforeEach, describe, expect, it, mock } from "bun:test";
import { MockLanguageModelV4 } from "ai/test";

let modelBehavior: (modelId: string) => MockLanguageModelV4;

mock.module("@ai-sdk/google", () => ({
  createGoogle: () => (modelId: string) => modelBehavior(modelId),
}));

const { AIService } = await import("../src/services/ai.service");
const { InspectionsService } =
  await import("../src/services/inspections.service");
const { CloudinaryService } =
  await import("../src/services/cloudinary.service");

const mockUsage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

function makeTextModel(modelId: string, text: string) {
  return new MockLanguageModelV4({
    modelId,
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage: mockUsage,
      warnings: [],
    }),
  });
}

describe("AI SDK v7 Services Seam", () => {
  beforeEach(() => {
    modelBehavior = (modelId) => makeTextModel(modelId, "default");
  });

  it("generates contract text and falls back across models when primary fails", async () => {
    const attemptedModels: string[] = [];
    modelBehavior = (modelId) => {
      attemptedModels.push(modelId);
      if (modelId === "gemini-3.1-flash-lite") {
        return new MockLanguageModelV4({
          modelId,
          doGenerate: async () => {
            throw new Error("quota exceeded");
          },
        });
      }
      return makeTextModel(modelId, "SURAT PERJANJIAN SEWA MENYEWA");
    };

    const service = new AIService("test-key");
    const contract = await service.generateContract(
      { name: "Kos Melati", address: "Jl. Margonda Raya No. 10" },
      { name: "Budi" },
      { name: "Pak Andi" },
      {
        monthlyRent: 1500000,
        depositAmount: 1500000,
        startDate: new Date("2026-01-01"),
        endDate: new Date("2026-12-31"),
      },
    );

    expect(contract).toBe("SURAT PERJANJIAN SEWA MENYEWA");
    expect(attemptedModels).toEqual([
      "gemini-3.1-flash-lite",
      "gemini-3-flash",
    ]);
  });

  it("analyzes contract fairness via generateText + Output.object", async () => {
    modelBehavior = (modelId) =>
      makeTextModel(
        modelId,
        JSON.stringify({
          score: 88,
          summary: "Balanced obligations for both tenant and landlord.",
        }),
      );

    const service = new AIService("test-key");
    const result = await service.analyzeFairness("Pasal 1...");
    expect(result).toEqual({
      score: 88,
      summary: "Balanced obligations for both tenant and landlord.",
    });
  });

  it("analyzes inspection image via generateText + Output.object", async () => {
    modelBehavior = (modelId) =>
      makeTextModel(
        modelId,
        JSON.stringify({
          detectedIssues: [
            {
              description: "Scratch on wall",
              severity: "low",
              estimatedRepairCost: 100000,
            },
          ],
          overallCondition: "Good",
          roomType: "Bedroom",
        }),
      );

    const cloudinary = new CloudinaryService({
      cloudName: "c",
      apiKey: "k",
      apiSecret: "s",
    });
    const fakeDb = {} as ConstructorParameters<typeof InspectionsService>[2];
    const inspectionsService = new InspectionsService(
      cloudinary,
      "test-key",
      fakeDb,
    );

    const result = await inspectionsService.analyzeImageCondition(
      new Uint8Array([1, 2, 3]).buffer,
    );

    expect(result.roomType).toBe("Bedroom");
    expect(result.overallCondition).toBe("Good");
    expect(result.detectedIssues).toHaveLength(1);
    expect(result.detectedIssues[0].severity).toBe("low");
  });

  it("compares baseline and checkout inspections via generateText + Output.object", async () => {
    modelBehavior = (modelId) =>
      makeTextModel(
        modelId,
        JSON.stringify({
          summary: "One new broken window latch detected.",
          newDamages: [
            {
              description: "Broken window latch",
              severity: "medium",
              estimatedRepairCost: 250000,
            },
          ],
          totalEstimatedCost: 250000,
        }),
      );

    let savedComparisonReport: string | null = null;
    const preInspection = {
      id: "pre-1",
      propertyId: "prop-1",
      landlordId: "landlord-1",
      type: "pre" as const,
      referenceInspectionId: null,
      comparisonReport: null,
      summary: "Baseline",
      status: "completed" as const,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    };
    const postInspection = {
      id: "post-1",
      propertyId: "prop-1",
      landlordId: "landlord-1",
      type: "post" as const,
      referenceInspectionId: null as string | null,
      comparisonReport: null as string | null,
      summary: "Checkout",
      status: "completed" as const,
      createdAt: new Date("2026-06-01T00:00:00Z"),
    };

    let inspectionFindCount = 0;
    const fakeDb = {
      query: {
        inspections: {
          findFirst: async () => {
            inspectionFindCount += 1;
            if (inspectionFindCount === 1) return postInspection;
            if (inspectionFindCount === 2) return preInspection;
            return {
              ...postInspection,
              referenceInspectionId: preInspection.id,
              comparisonReport: savedComparisonReport,
            };
          },
        },
        inspectionImages: {
          findMany: async () => [
            {
              id: "img-1",
              inspectionId: "post-1",
              url: "https://example.com/1.jpg",
              aiAnalysis: JSON.stringify({
                detectedIssues: [
                  { description: "Broken window latch", severity: "medium" },
                ],
                overallCondition: "Fair",
                roomType: "Bedroom",
              }),
            },
          ],
        },
      },
      update: () => ({
        set: (values: { comparisonReport?: string }) => ({
          where: async () => {
            savedComparisonReport = values.comparisonReport ?? null;
          },
        }),
      }),
    } as unknown as ConstructorParameters<typeof InspectionsService>[2];

    const cloudinary = new CloudinaryService({
      cloudName: "c",
      apiKey: "k",
      apiSecret: "s",
    });
    const inspectionsService = new InspectionsService(
      cloudinary,
      "test-key",
      fakeDb,
    );

    const compared = await inspectionsService.compareInspections("post-1");
    expect(compared?.referenceInspectionId).toBe("pre-1");
    expect(compared?.comparisonReport).toEqual({
      summary: "One new broken window latch detected.",
      newDamages: [
        {
          description: "Broken window latch",
          severity: "medium",
          estimatedRepairCost: 250000,
        },
      ],
      totalEstimatedCost: 250000,
    });
  });
});
