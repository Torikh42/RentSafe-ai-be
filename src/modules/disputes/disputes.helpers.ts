import type {
  disputeEvidence,
  disputeMessages,
  disputeVerdicts,
  disputes,
} from "@/db/schema";

const toIso = (d: Date | string) => (d instanceof Date ? d.toISOString() : d);
const toOptIso = (d: Date | string | null | undefined) => (d ? toIso(d) : null);

export function serializeDispute(d: typeof disputes.$inferSelect) {
  return {
    id: d.id,
    contractId: d.contractId,
    escrowId: d.escrowId,
    inspectionId: d.inspectionId ?? null,
    initiatedBy: d.initiatedBy,
    reason: d.reason,
    status: d.status,
    mediationRound: d.mediationRound,
    acceptedByTenant: d.acceptedByTenant,
    acceptedByLandlord: d.acceptedByLandlord,
    escalatedAt: toOptIso(d.escalatedAt),
    resolvedAt: toOptIso(d.resolvedAt),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
  };
}

export function serializeMessage(m: typeof disputeMessages.$inferSelect) {
  return { ...m, createdAt: toIso(m.createdAt) };
}

export function serializeEvidence(e: typeof disputeEvidence.$inferSelect) {
  return {
    ...e,
    description: e.description ?? null,
    createdAt: toIso(e.createdAt),
  };
}

export function serializeVerdict(v: typeof disputeVerdicts.$inferSelect) {
  return {
    ...v,
    issuedByUserId: v.issuedByUserId ?? null,
    createdAt: toIso(v.createdAt),
  };
}

export function isDisputeParticipant(
  userId: string,
  contract: { tenantId: string; landlordId: string },
) {
  return contract.tenantId === userId || contract.landlordId === userId;
}
