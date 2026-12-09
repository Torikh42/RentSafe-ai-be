import { ulid } from "ulid";
import type { DbClient } from "@/db";
import type { CloudinaryService } from "@/services/cloudinary.service";
import {
  DisputeConflictError,
  DisputeContractNotFoundError,
  DisputeForbiddenError,
  DisputeNotFoundError,
  DisputeValidationError,
} from "./disputes.errors";
import {
  isDisputeParticipant,
  serializeDispute,
  serializeEvidence,
  serializeMessage,
  serializeVerdict,
} from "./disputes.helpers";
import {
  type DisputeStatusFilter,
  createDisputeRecord,
  findActiveDisputeByEscrow,
  findContractById,
  findDisputeThreadData,
  findDisputesByRole,
  findHeldEscrowByContract,
  findInspectionById,
  insertEvidence,
  insertMessage,
  loadDisputeBundle,
} from "./disputes.repository";

const ALLOWED_EVIDENCE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export async function openDispute(
  db: DbClient,
  input: {
    userId: string;
    contractId: string;
    reason: string;
    inspectionId?: string;
  },
) {
  const contract = await findContractById(db, input.contractId);
  if (!contract) throw new DisputeContractNotFoundError();
  if (!isDisputeParticipant(input.userId, contract)) {
    throw new DisputeForbiddenError();
  }

  const escrow = await findHeldEscrowByContract(db, input.contractId);
  if (!escrow) {
    throw new DisputeValidationError("No held escrow found for this contract");
  }

  const existingOpen = await findActiveDisputeByEscrow(db, escrow.id);
  if (existingOpen) {
    throw new DisputeConflictError(
      "An active dispute already exists for this escrow",
    );
  }

  if (input.inspectionId) {
    const inspection = await findInspectionById(db, input.inspectionId);
    if (!inspection || inspection.propertyId !== contract.propertyId) {
      throw new DisputeValidationError("Invalid inspection for this contract");
    }
  }

  const created = await createDisputeRecord(db, {
    id: ulid(),
    contractId: input.contractId,
    escrowId: escrow.id,
    inspectionId: input.inspectionId ?? null,
    initiatedBy: input.userId,
    reason: input.reason.trim(),
    now: new Date(),
  });
  return serializeDispute(created);
}

export async function listMyDisputes(
  db: DbClient,
  userId: string,
  role: string,
  status?: DisputeStatusFilter,
) {
  const rows = await findDisputesByRole(db, userId, role, status);
  return rows.map((r) => serializeDispute(r.dispute));
}

export async function getDisputeDetail(
  db: DbClient,
  disputeId: string,
  userId: string,
  userRole: string,
) {
  const ctx = await loadDisputeBundle(db, disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract, escrow } = ctx;
  if (!isDisputeParticipant(userId, contract) && userRole !== "admin") {
    throw new DisputeForbiddenError();
  }

  const { messages, evidence, verdicts } = await findDisputeThreadData(
    db,
    disputeId,
  );

  return {
    ...serializeDispute(dispute),
    contract: {
      id: contract.id,
      propertyId: contract.propertyId,
      tenantId: contract.tenantId,
      landlordId: contract.landlordId,
      depositAmount: contract.depositAmount,
      monthlyRent: contract.monthlyRent,
      status: contract.status,
    },
    escrow: {
      id: escrow.id,
      status: escrow.status,
      settlementStatus: escrow.settlementStatus,
      settledDeductionAmount: escrow.settledDeductionAmount ?? null,
      settledRefundAmount: escrow.settledRefundAmount ?? null,
    },
    messages: messages.map(serializeMessage),
    evidence: evidence.map(serializeEvidence),
    verdicts: verdicts.map(serializeVerdict),
  };
}

export async function postDisputeMessage(
  db: DbClient,
  disputeId: string,
  userId: string,
  message: string,
) {
  const ctx = await loadDisputeBundle(db, disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract } = ctx;
  if (!isDisputeParticipant(userId, contract)) {
    throw new DisputeForbiddenError();
  }
  if (dispute.status !== "open" && dispute.status !== "mediating") {
    throw new DisputeValidationError(
      `Cannot post messages in status '${dispute.status}'`,
    );
  }

  const created = await insertMessage(db, {
    id: ulid(),
    disputeId,
    userId,
    round: dispute.mediationRound + 1,
    message: message.trim(),
  });
  return serializeMessage(created);
}

export async function uploadDisputeEvidence(
  db: DbClient,
  cloudinary: CloudinaryService,
  input: {
    disputeId: string;
    userId: string;
    file: File;
    evidenceType: "photo" | "document";
    description?: string;
  },
) {
  if (!ALLOWED_EVIDENCE_MIME.has(input.file.type)) {
    throw new DisputeValidationError(
      "Unsupported file type. Allowed: jpg, png, webp, pdf",
    );
  }
  if (input.file.size > MAX_EVIDENCE_BYTES) {
    throw new DisputeValidationError("File exceeds 5MB limit");
  }

  const ctx = await loadDisputeBundle(db, input.disputeId);
  if (!ctx) throw new DisputeNotFoundError();

  const { dispute, contract } = ctx;
  if (!isDisputeParticipant(input.userId, contract)) {
    throw new DisputeForbiddenError();
  }
  if (dispute.status !== "open" && dispute.status !== "mediating") {
    throw new DisputeValidationError(
      `Cannot upload evidence in status '${dispute.status}'`,
    );
  }

  const buffer = await input.file.arrayBuffer();
  const url = await cloudinary.upload(
    buffer,
    "disputes",
    `${input.disputeId}/${Date.now()}-${input.file.name}`,
  );

  const created = await insertEvidence(db, {
    id: ulid(),
    disputeId: input.disputeId,
    submittedBy: input.userId,
    round: dispute.mediationRound + 1,
    evidenceType: input.evidenceType,
    url,
    description: input.description?.trim() ?? null,
  });
  return serializeEvidence(created);
}
