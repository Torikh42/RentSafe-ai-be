import { createGoogle } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { logger } from "@/lib/logger";
import {
  AI_TEXT_TIMEOUT_MS,
  AI_VISION_TIMEOUT_MS,
  runWithGeminiFallback,
} from "./ai-models";

export const AiAnalysisResultSchema = z.object({
  detectedIssues: z.array(
    z.object({
      description: z.string(),
      severity: z.enum(["low", "medium", "high"]),
      estimatedRepairCost: z.number().optional(),
    }),
  ),
  overallCondition: z.string(),
  roomType: z.string(),
});

export type AiAnalysisResult = z.infer<typeof AiAnalysisResultSchema>;

export const ComparisonReportSchema = z.object({
  summary: z.string(),
  newDamages: z.array(
    z.object({
      description: z.string(),
      severity: z.enum(["low", "medium", "high"]),
      estimatedRepairCost: z.number(),
    }),
  ),
  totalEstimatedCost: z.number(),
});

export type ComparisonReport = z.infer<typeof ComparisonReportSchema>;

export async function analyzeInspectionImageWithAi(
  geminiApiKey: string,
  imageBuffer: ArrayBuffer,
): Promise<AiAnalysisResult> {
  const googleClient = createGoogle({ apiKey: geminiApiKey });
  const uint8Array = new Uint8Array(imageBuffer);

  try {
    return await runWithGeminiFallback(
      {
        eventName: "ai.inspection_fallback",
        perAttemptTimeoutMs: AI_VISION_TIMEOUT_MS,
      },
      async ({ modelId, abortSignal, maxRetries }) => {
        const result = await generateText({
          model: googleClient(modelId),
          output: Output.object({ schema: AiAnalysisResultSchema }),
          abortSignal,
          maxRetries,
          messages: [
            {
              role: "user" as const,
              content: [
                {
                  type: "text",
                  text: "Analyze this property inspection image. Identify the room type, describe its overall condition, and list any detected damages or issues with severity and estimated repair cost.",
                },
                { type: "image", image: uint8Array },
              ],
            },
          ],
        });
        return result.output;
      },
      "Failed to analyze image with any available AI model.",
    );
  } catch (error) {
    logger.error("ai.inspection_all_failed", { error });
    throw error;
  }
}

export async function compareInspectionFindingsWithAi(
  geminiApiKey: string,
  baselineAnalyses: unknown[],
  checkoutAnalyses: unknown[],
): Promise<ComparisonReport> {
  const googleClient = createGoogle({ apiKey: geminiApiKey });
  const promptText = `
    You are an AI arbitrator for a rental platform. You need to compare the "Check-in" (baseline) inspection and the "Check-out" inspection.

    Check-in Baseline Findings:
    ${JSON.stringify(baselineAnalyses, null, 2)}

    Check-out Current Findings:
    ${JSON.stringify(checkoutAnalyses, null, 2)}

    Identify ONLY NEW material damages that appear in the Check-out findings but were NOT present in the Check-in baseline.
    Ignore normal wear-and-tear.
    Provide a summary, a list of new damages, and calculate the total estimated repair cost for the NEW damages only.
  `;

  try {
    return await runWithGeminiFallback(
      {
        eventName: "ai.inspection_compare_fallback",
        perAttemptTimeoutMs: AI_TEXT_TIMEOUT_MS,
      },
      async ({ modelId, abortSignal, maxRetries }) => {
        const result = await generateText({
          model: googleClient(modelId),
          output: Output.object({ schema: ComparisonReportSchema }),
          abortSignal,
          maxRetries,
          messages: [{ role: "user", content: promptText }],
        });
        return result.output;
      },
      "Failed to compare inspections with AI",
    );
  } catch (error) {
    logger.error("ai.inspection_compare_failed", { error });
    throw new Error("Failed to compare inspections with AI");
  }
}
