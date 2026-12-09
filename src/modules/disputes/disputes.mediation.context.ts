import type { DbClient } from "@/db";
import {
  findDisputeThreadData,
  findPropertyInspections,
} from "./disputes.repository";

interface BuildMediationPayloadInput {
  db: DbClient;
  disputeId: string;
  propertyId: string;
  depositAmount: number;
  monthlyRent: number;
  contractText: string | null;
  reason: string;
  nextRound: number;
}

/**
 * Load dispute thread history + property inspections and serialize AI mediation context.
 */
export async function buildMediationVerdictInput(
  input: BuildMediationPayloadInput,
) {
  const [{ messages, evidence, verdicts }, propertyInspections] =
    await Promise.all([
      findDisputeThreadData(input.db, input.disputeId),
      findPropertyInspections(input.db, input.propertyId),
    ]);

  return {
    depositAmount: input.depositAmount,
    monthlyRent: input.monthlyRent,
    contractText: input.contractText,
    reason: input.reason,
    round: input.nextRound,
    inspectionsContext: JSON.stringify(
      propertyInspections.slice(0, 4).map((i) => ({
        id: i.id,
        type: i.type,
        contractId: i.contractId,
        summary: i.summary,
        comparisonReport: i.comparisonReport,
      })),
    ),
    messagesContext: JSON.stringify(
      messages.map((m) => ({
        userId: m.userId,
        round: m.round,
        message: m.message,
      })),
    ),
    evidenceContext: JSON.stringify(
      evidence.map((e) => ({
        type: e.evidenceType,
        url: e.url,
        description: e.description,
      })),
    ),
    previousVerdictsContext: JSON.stringify(verdicts),
  };
}
