import { ulid } from "ulid";
import type { DbClient } from "@/db";
import {
  DisputeAIService,
  clampVerdictAmounts,
} from "@/services/dispute-ai.service";
import { LedgerPayoutService } from "@/services/payout.service";
import { executeEscrowSettlement } from "@/services/settlement.service";
import {
  DisputeForbiddenError,
  DisputeNotFoundError,
  DisputeValidationError,
  DisputeVerdictNotFoundError,
} from "./disputes.errors";
import {
  isDisputeParticipant,
  serializeDispute,
  serializeVerdict,
} from "./disputes.helpers";
import {
  findDisputeThreadData,
  findLatestVerdict,
  findPropertyInspections,
  insertVerdict,
  loadDisputeBundle,
  updateDisputeState,
} from "./disputes.repository";

export async function mediateDispute(
  db: DbClient,
  geminiApiKey: string,
  disputeId: string,
  userId: string,
  userRole: string,
) {
  const ctx = await loadDisputeBundle(db, disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract } = ctx;
  if (!isDisputeParticipant(userId, contract) && userRole !== "admin") {
    throw new DisputeForbiddenError();
  }
  if (dispute.status !== "open" && dispute.status !== "mediating") {
    throw new DisputeValidationError(
      `Cannot mediate dispute in status '${dispute.status}'`,
    );
  }
  if (dispute.mediationRound >= 2) {
    throw new DisputeValidationError(
      "Maximum 2 AI mediation rounds reached; escalate to admin",
    );
  }

  const [{ messages, evidence, verdicts }, propertyInspections] =
    await Promise.all([
      findDisputeThreadData(db, disputeId),
      findPropertyInspections(db, contract.propertyId),
    ]);

  const nextRound = dispute.mediationRound + 1;
  const aiService = new DisputeAIService(geminiApiKey);
  const verdict = await aiService.generateVerdict({
    depositAmount: contract.depositAmount,
    monthlyRent: contract.monthlyRent,
    contractText: contract.contractText,
    reason: dispute.reason,
    round: nextRound,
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
  });

  const savedVerdict = await insertVerdict(db, {
    id: ulid(),
    disputeId,
    round: nextRound,
    issuedBy: "ai",
    issuedByUserId: null,
    deductionAmount: verdict.deductionAmount,
    refundAmount: verdict.refundAmount,
    reasoning: verdict.reasoning,
    confidenceScore: verdict.confidenceScore,
  });

  await updateDisputeState(db, disputeId, {
    mediationRound: nextRound,
    status: "verdict_given",
    acceptedByTenant: false,
    acceptedByLandlord: false,
    updatedAt: new Date(),
  });

  return serializeVerdict(savedVerdict);
}

export async function acceptVerdict(
  db: DbClient,
  disputeId: string,
  userId: string,
) {
  const ctx = await loadDisputeBundle(db, disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract, escrow } = ctx;
  if (!isDisputeParticipant(userId, contract)) {
    throw new DisputeForbiddenError();
  }
  if (dispute.status !== "verdict_given") {
    throw new DisputeValidationError(
      `No active verdict to accept (status: ${dispute.status})`,
    );
  }

  const isTenant = userId === contract.tenantId;
  const acceptedByTenant = isTenant ? true : dispute.acceptedByTenant;
  const acceptedByLandlord = !isTenant ? true : dispute.acceptedByLandlord;
  const bothAccepted = acceptedByTenant && acceptedByLandlord;
  const now = new Date();

  if (bothAccepted) {
    const latestVerdict = await findLatestVerdict(db, disputeId);
    if (!latestVerdict) throw new DisputeVerdictNotFoundError();

    await executeEscrowSettlement(db, new LedgerPayoutService(), {
      escrowId: escrow.id,
      deductionAmount: latestVerdict.deductionAmount,
    });
  }

  const updated = await updateDisputeState(db, disputeId, {
    acceptedByTenant,
    acceptedByLandlord,
    status: bothAccepted ? "closed" : "verdict_given",
    resolvedAt: bothAccepted ? now : null,
    updatedAt: now,
  });

  return { bothAccepted, dispute: serializeDispute(updated) };
}

export async function rejectVerdict(
  db: DbClient,
  disputeId: string,
  userId: string,
) {
  const ctx = await loadDisputeBundle(db, disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract } = ctx;
  if (!isDisputeParticipant(userId, contract)) {
    throw new DisputeForbiddenError();
  }
  if (dispute.status !== "verdict_given") {
    throw new DisputeValidationError(
      `Cannot reject verdict in status '${dispute.status}'`,
    );
  }

  const shouldEscalate = dispute.mediationRound >= 2;
  const now = new Date();
  const updated = await updateDisputeState(db, disputeId, {
    status: shouldEscalate ? "escalated" : "mediating",
    acceptedByTenant: false,
    acceptedByLandlord: false,
    escalatedAt: shouldEscalate ? now : null,
    updatedAt: now,
  });

  return { shouldEscalate, dispute: serializeDispute(updated) };
}

export async function adminResolveDispute(
  db: DbClient,
  disputeId: string,
  userId: string,
  userRole: string,
  rawDeduction: number,
  reasoning: string,
) {
  if (userRole !== "admin") {
    throw new DisputeForbiddenError("Forbidden: admin role required");
  }

  const ctx = await loadDisputeBundle(db, disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract, escrow } = ctx;
  if (dispute.status !== "escalated") {
    throw new DisputeValidationError(
      `Dispute must be escalated (current: ${dispute.status})`,
    );
  }
  if (rawDeduction < 0 || rawDeduction > contract.depositAmount) {
    throw new DisputeValidationError(
      `Deduction amount must be between 0 and ${contract.depositAmount}`,
    );
  }

  const { deductionAmount, refundAmount } = clampVerdictAmounts(
    rawDeduction,
    contract.depositAmount,
  );

  await executeEscrowSettlement(db, new LedgerPayoutService(), {
    escrowId: escrow.id,
    deductionAmount,
  });

  const now = new Date();
  await insertVerdict(db, {
    id: ulid(),
    disputeId,
    round: dispute.mediationRound + 1,
    issuedBy: "admin",
    issuedByUserId: userId,
    deductionAmount,
    refundAmount,
    reasoning: reasoning.trim(),
    confidenceScore: 100,
  });

  const updated = await updateDisputeState(db, disputeId, {
    status: "closed",
    resolvedAt: now,
    updatedAt: now,
  });

  return serializeDispute(updated);
}
