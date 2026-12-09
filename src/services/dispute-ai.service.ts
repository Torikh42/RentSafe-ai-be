import { generateText, Output } from "ai";
import { createGoogle } from "@ai-sdk/google";
import { z } from "zod";
import { GEMINI_MODELS } from "./ai-models";

const VerdictSchema = z.object({
  deductionAmount: z.number(),
  reasoning: z.string(),
  confidenceScore: z.number().min(0).max(100),
});

export interface DisputeVerdictInput {
  depositAmount: number;
  monthlyRent: number;
  contractText: string | null;
  reason: string;
  round: number;
  inspectionsContext: string;
  messagesContext: string;
  evidenceContext: string;
  previousVerdictsContext: string;
}

export interface DisputeVerdictOutput {
  deductionAmount: number;
  refundAmount: number;
  reasoning: string;
  confidenceScore: number;
}

/**
 * Server-side clamping ensures AI arithmetic never produces negative values
 * or exceeds the Contract's held Deposit (ADR-0002).
 */
export function clampVerdictAmounts(
  rawDeduction: number,
  depositAmount: number,
): { deductionAmount: number; refundAmount: number } {
  const safeDeposit = Math.max(0, Math.round(depositAmount));
  const clampedDeduction = Number.isFinite(rawDeduction)
    ? Math.max(0, Math.min(safeDeposit, Math.round(rawDeduction)))
    : 0;
  return {
    deductionAmount: clampedDeduction,
    refundAmount: safeDeposit - clampedDeduction,
  };
}

/**
 * Neutral AI arbitrator for bounded 2-round rental Deposit Disputes.
 */
export class DisputeAIService {
  private google: ReturnType<typeof createGoogle>;

  constructor(apiKey: string) {
    this.google = createGoogle({ apiKey });
  }

  async generateVerdict(
    input: DisputeVerdictInput,
  ): Promise<DisputeVerdictOutput> {
    const prompt = `
      You are a neutral Indonesian rental dispute arbiter acting under KUHPerdata principles.
      Determine a fair Deposit deduction (in IDR) for the Landlord vs refund for the Tenant.

      Rules:
      - Only the security Deposit (${input.depositAmount} IDR) is allocated; monthly rent (${input.monthlyRent} IDR) is excluded.
      - Normal wear and tear is NOT deductible. Only verifiable new material damage or unpaid agreed obligations qualify.
      - deductionAmount MUST be an integer between 0 and ${input.depositAmount}.
      - Provide concise, balanced reasoning in Indonesian or English matching the dispute context, plus confidenceScore (0-100).

      Mediation Round: ${input.round} of 2
      Dispute Reason: ${input.reason}
      Contract Summary: ${(input.contractText ?? "Standard rental contract").slice(0, 2000)}
      Inspections: ${input.inspectionsContext}
      Party Messages: ${input.messagesContext}
      Submitted Evidence: ${input.evidenceContext}
      Previous Verdicts: ${input.previousVerdictsContext}
    `;

    let lastError: unknown = null;
    for (const modelId of GEMINI_MODELS) {
      try {
        const result = await generateText({
          model: this.google(modelId),
          output: Output.object({ schema: VerdictSchema }),
          prompt,
        });

        const { deductionAmount, refundAmount } = clampVerdictAmounts(
          result.output.deductionAmount,
          input.depositAmount,
        );
        const confidenceScore = Math.max(
          0,
          Math.min(100, Math.round(result.output.confidenceScore)),
        );

        return {
          deductionAmount,
          refundAmount,
          reasoning: result.output.reasoning,
          confidenceScore,
        };
      } catch (error) {
        console.warn(
          `Dispute verdict generation with ${modelId} failed, trying fallback...`,
          error,
        );
        lastError = error;
      }
    }

    throw (
      lastError ||
      new Error(
        "Failed to generate dispute verdict with any available AI model.",
      )
    );
  }
}
