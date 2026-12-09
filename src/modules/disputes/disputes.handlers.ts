import type { RouteHandler } from "@hono/zod-openapi";
import { and, asc, desc, eq, ne, or } from "drizzle-orm";
import { ulid } from "ulid";
import { getDb } from "@/db";
import {
  contracts,
  disputeEvidence,
  disputeMessages,
  disputeVerdicts,
  disputes,
  escrows,
  inspections,
} from "@/db/schema";
import type { AppEnv } from "@/factory";
import { logger } from "@/lib/logger";
import { CloudinaryService } from "@/services/cloudinary.service";
import {
  isDisputeParticipant,
  loadDisputeWithContractAndEscrow,
  serializeDispute,
  serializeEvidence,
  serializeMessage,
  serializeVerdict,
} from "./disputes.helpers";
import type {
  getDisputeDetailRoute,
  listMyDisputesRoute,
  openDisputeRoute,
  postDisputeMessageRoute,
  uploadDisputeEvidenceRoute,
} from "./disputes.routes";

const ALLOWED_EVIDENCE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export const openDisputeHandler: RouteHandler<
  typeof openDisputeRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { contractId, reason, inspectionId } = c.req.valid("json");
    const db = getDb(c.env);

    const contract = await db.query.contracts.findFirst({
      where: eq(contracts.id, contractId),
    });
    if (!contract)
      return c.json({ message: "Contract not found" }, 404 as const);

    if (!isDisputeParticipant(user.id, contract)) {
      return c.json({ message: "Forbidden" }, 403 as const);
    }

    const escrow = await db.query.escrows.findFirst({
      where: and(
        eq(escrows.contractId, contractId),
        eq(escrows.status, "held"),
      ),
    });
    if (!escrow) {
      return c.json(
        { message: "No held escrow found for this contract" },
        400 as const,
      );
    }

    const existingOpen = await db.query.disputes.findFirst({
      where: and(
        eq(disputes.escrowId, escrow.id),
        ne(disputes.status, "closed"),
      ),
    });
    if (existingOpen) {
      return c.json(
        { message: "An active dispute already exists for this escrow" },
        409 as const,
      );
    }

    if (inspectionId) {
      const inspection = await db.query.inspections.findFirst({
        where: eq(inspections.id, inspectionId),
      });
      if (!inspection || inspection.propertyId !== contract.propertyId) {
        return c.json(
          { message: "Invalid inspection for this contract" },
          400 as const,
        );
      }
    }

    const now = new Date();
    const disputeId = ulid();
    const [created] = await db
      .insert(disputes)
      .values({
        id: disputeId,
        contractId,
        escrowId: escrow.id,
        inspectionId: inspectionId ?? null,
        initiatedBy: user.id,
        reason: reason.trim(),
        status: "open",
        mediationRound: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await db
      .update(escrows)
      .set({ settlementStatus: "disputed", updatedAt: now })
      .where(eq(escrows.id, escrow.id));

    return c.json(
      { message: "Dispute opened", data: serializeDispute(created) },
      201 as const,
    );
  } catch (err) {
    logger.error("disputes.open_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const listMyDisputesHandler: RouteHandler<
  typeof listMyDisputesRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { status } = c.req.valid("query");
    const db = getDb(c.env);

    const rows =
      user.role === "admin"
        ? await db
            .select({ dispute: disputes })
            .from(disputes)
            .where(status ? eq(disputes.status, status) : undefined)
            .orderBy(desc(disputes.updatedAt))
        : await db
            .select({ dispute: disputes })
            .from(disputes)
            .innerJoin(contracts, eq(disputes.contractId, contracts.id))
            .where(
              and(
                or(
                  eq(contracts.tenantId, user.id),
                  eq(contracts.landlordId, user.id),
                ),
                status ? eq(disputes.status, status) : undefined,
              ),
            )
            .orderBy(desc(disputes.updatedAt));

    return c.json(
      {
        message: "Disputes retrieved",
        data: rows.map((r) => serializeDispute(r.dispute)),
      },
      200 as const,
    );
  } catch (err) {
    logger.error("disputes.list_my_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const getDisputeDetailHandler: RouteHandler<
  typeof getDisputeDetailRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { id } = c.req.valid("param");
    const db = getDb(c.env);
    const ctx = await loadDisputeWithContractAndEscrow(db, id);
    if (!ctx) return c.json({ message: "Dispute not found" }, 404 as const);

    const { dispute, contract, escrow } = ctx;
    if (!isDisputeParticipant(user.id, contract) && user.role !== "admin") {
      return c.json({ message: "Forbidden" }, 403 as const);
    }

    const [messages, evidence, verdicts] = await Promise.all([
      db
        .select()
        .from(disputeMessages)
        .where(eq(disputeMessages.disputeId, id))
        .orderBy(asc(disputeMessages.createdAt)),
      db
        .select()
        .from(disputeEvidence)
        .where(eq(disputeEvidence.disputeId, id))
        .orderBy(asc(disputeEvidence.createdAt)),
      db
        .select()
        .from(disputeVerdicts)
        .where(eq(disputeVerdicts.disputeId, id))
        .orderBy(asc(disputeVerdicts.round)),
    ]);

    return c.json(
      {
        message: "Dispute detail retrieved",
        data: {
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
        },
      },
      200 as const,
    );
  } catch (err) {
    logger.error("disputes.get_detail_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const postDisputeMessageHandler: RouteHandler<
  typeof postDisputeMessageRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { id } = c.req.valid("param");
    const { message } = c.req.valid("json");
    const db = getDb(c.env);
    const ctx = await loadDisputeWithContractAndEscrow(db, id);
    if (!ctx) return c.json({ message: "Dispute not found" }, 404 as const);

    const { dispute, contract } = ctx;
    if (!isDisputeParticipant(user.id, contract)) {
      return c.json({ message: "Forbidden" }, 403 as const);
    }
    if (dispute.status !== "open" && dispute.status !== "mediating") {
      return c.json(
        { message: `Cannot post messages in status '${dispute.status}'` },
        400 as const,
      );
    }

    const [created] = await db
      .insert(disputeMessages)
      .values({
        id: ulid(),
        disputeId: id,
        userId: user.id,
        round: dispute.mediationRound + 1,
        message: message.trim(),
      })
      .returning();

    return c.json(
      { message: "Message posted", data: serializeMessage(created) },
      201 as const,
    );
  } catch (err) {
    logger.error("disputes.post_message_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const uploadDisputeEvidenceHandler: RouteHandler<
  typeof uploadDisputeEvidenceRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { id } = c.req.valid("param");
    const { file, evidenceType, description } = c.req.valid("form");
    if (!ALLOWED_EVIDENCE_MIME.has(file.type)) {
      return c.json(
        { message: "Unsupported file type. Allowed: jpg, png, webp, pdf" },
        400 as const,
      );
    }
    if (file.size > MAX_EVIDENCE_BYTES) {
      return c.json({ message: "File exceeds 5MB limit" }, 400 as const);
    }

    const db = getDb(c.env);
    const ctx = await loadDisputeWithContractAndEscrow(db, id);
    if (!ctx) return c.json({ message: "Dispute not found" }, 404 as const);

    const { dispute, contract } = ctx;
    if (!isDisputeParticipant(user.id, contract)) {
      return c.json({ message: "Forbidden" }, 403 as const);
    }
    if (dispute.status !== "open" && dispute.status !== "mediating") {
      return c.json(
        { message: `Cannot upload evidence in status '${dispute.status}'` },
        400 as const,
      );
    }

    const cloudinary = new CloudinaryService(
      c.env.CLOUDINARY_CLOUD_NAME,
      c.env.CLOUDINARY_API_KEY,
      c.env.CLOUDINARY_API_SECRET,
    );
    const buffer = await file.arrayBuffer();
    const url = await cloudinary.upload(
      buffer,
      "disputes",
      `${id}/${Date.now()}-${file.name}`,
    );

    const [created] = await db
      .insert(disputeEvidence)
      .values({
        id: ulid(),
        disputeId: id,
        submittedBy: user.id,
        round: dispute.mediationRound + 1,
        evidenceType,
        url,
        description: description?.trim() ?? null,
      })
      .returning();

    return c.json(
      { message: "Evidence uploaded", data: serializeEvidence(created) },
      201 as const,
    );
  } catch (err) {
    logger.error("disputes.upload_evidence_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};
