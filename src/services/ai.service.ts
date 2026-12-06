import { generateText, Output } from "ai";
import { createGoogle } from "@ai-sdk/google";
import { z } from "zod";

const FairnessResultSchema = z.object({
  score: z.number().min(0).max(100),
  summary: z.string(),
});

export class AIService {
  private google: ReturnType<typeof createGoogle>;
  private models = [
    "gemini-3.1-flash-lite",
    "gemini-3-flash",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
  ];

  constructor(apiKey: string) {
    this.google = createGoogle({ apiKey });
  }

  async generateContract(
    property: { name: string; address: string },
    tenant: { name: string },
    landlord: { name: string },
    terms: {
      monthlyRent: number;
      depositAmount: number;
      startDate: Date;
      endDate: Date;
    },
  ): Promise<string> {
    const prompt = `
      Create a rental contract in Indonesian compliant with KUHPerdata for:
      Property: ${property.name} at ${property.address}
      Tenant: ${tenant.name}
      Landlord: ${landlord.name}
      Rent: ${terms.monthlyRent} IDR/month
      Deposit: ${terms.depositAmount} IDR
      Start Date: ${terms.startDate.toDateString()}
      End Date: ${terms.endDate.toDateString()}
      
      Output ONLY the contract text in plain text or simple markdown.
    `;

    let lastError: unknown = null;
    for (const modelId of this.models) {
      try {
        const { text } = await generateText({
          model: this.google(modelId),
          prompt,
        });
        return text;
      } catch (error) {
        console.warn(
          `Contract generation with ${modelId} failed, trying fallback...`,
          error,
        );
        lastError = error;
      }
    }
    throw lastError || new Error("Failed to generate contract with AI.");
  }

  async analyzeFairness(
    contractText: string,
  ): Promise<{ score: number; summary: string }> {
    const prompt = `
      Analyze the following rental contract for fairness between landlord and tenant.
      Provide a fairness score from 0 to 100 (where 100 is perfectly balanced, 0 is extremely biased).
      Also provide a 1-2 sentence plain language summary of who it benefits most.
      
      Contract:
      ${contractText}
    `;

    let lastError: unknown = null;
    for (const modelId of this.models) {
      try {
        const result = await generateText({
          model: this.google(modelId),
          output: Output.object({
            schema: FairnessResultSchema,
          }),
          prompt,
        });
        return result.output;
      } catch (error) {
        console.warn(
          `Fairness analysis with ${modelId} failed, trying fallback...`,
          error,
        );
        lastError = error;
      }
    }
    throw (
      lastError || new Error("Failed to analyze contract fairness with AI.")
    );
  }
}
