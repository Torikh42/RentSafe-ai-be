import type { RouteHandler } from "@hono/zod-openapi";
import { asc, desc, eq } from "drizzle-orm";
import { ulid } from "ulid";
import { getDb } from "@/db";
import {
  disputeEvidence,
  disputeMessages,
  disputeVerdicts,
  disputes,
  inspections,
} from "@/db/schema";
import type { AppEnv } from "@/factory";
import { logger } from "@/lib/logger";
import {
  DisputeAIService,
  clampVerdictAmounts,
} from "@/services/dispute-ai.service";
import { LedgerPayoutService } from "@/services/payout.service";
import {
  SettlementError,
  executeEscrowSettlement,
} from "@/services/settlement.service";
import {
  isDisputeParticipant,
  loadDisputeWithContractAndEscrow,
  serializeDispute,
  serializeVerdict,
} from "./disputes.helpers";
import type {
  acceptVerdictRoute,
  adminResolveDisputeRoute,
  mediateDisputeRoute,
  rejectVerdictRoute,
} from "./disputes.mediation.routes";

export const mediateDisputeHandler: RouteHandler<
  typeof mediateDisputeRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { id } = c.req.valid("param");
    const db = getDb(c.env);
    const ctx = await loadDisputeWithContractAndEscrow(db, id);
    if (!ctx) return c.json({ message: "Dispute not found" }, 404 as const);

    const { dispute, contract } = ctx;
    if (!isDisputeParticipant(user.id, contract) && user.role !== "admin") {
      return c.json({ message: "Forbidden" }, 403 as const);
    }

    if (dispute.status !== "open" && dispute.status !== "mediating") {
      return c.json(
        { message: `Cannot mediate dispute in status '${dispute.status}'` },
        400 as const,
      );
    }
    if (dispute.mediationRound >= 2) {
      return c.json(
        { message: "Maximum 2 AI mediation rounds reached; escalate to admin" },
        400 as const,
      );
    }

    const [messages, evidence, prevVerdicts, propertyInspections] =
      await Promise.all([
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
        db
          .select()
          .from(inspections)
          .where(eq(inspections.propertyId, contract.propertyId))
          .orderBy(desc(inspections.createdAt)),
      ]);

    const nextRound = dispute.mediationRound + 1;
    const aiService = new DisputeAIService(c.env.GOOGLE_GENERATIVE_AI_API_KEY);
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
      previousVerdictsContext: JSON.stringify(prevVerdicts),
    });

    const [savedVerdict] = await db
      .insert(disputeVerdicts)
      .values({
        id: ulid(),
        disputeId: id,
        round: nextRound,
        issuedBy: "ai",
        issuedByUserId: null,
        deductionAmount: verdict.deductionAmount,
        refundAmount: verdict.refundAmount,
        reasoning: verdict.reasoning,
        confidenceScore: verdict.confidenceScore,
      })
      .returning();

    await db
      .update(disputes)
      .set({
        mediationRound: nextRound,
        status: "verdict_given",
        acceptedByTenant: false,
        acceptedByLandlord: false,
        updatedAt: new Date(),
      })
      .where(eq(disputes.id, id));

    return c.json(
      { message: "AI verdict generated", data: serializeVerdict(savedVerdict) },
      200 as const,
    );
  } catch (err) {
    logger.error("disputes.mediate_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const acceptVerdictHandler: RouteHandler<
  typeof acceptVerdictRoute,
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
    if (!isDisputeParticipant(user.id, contract)) {
      return c.json({ message: "Forbidden" }, 403 as const);
    }
    if (dispute.status !== "verdict_given") {
      return c.json(
        { message: `No active verdict to accept (status: ${dispute.status})` },
        400 as const,
      );
    }

    const isTenant = user.id === contract.tenantId;
    const acceptedByTenant = isTenant ? true : dispute.acceptedByTenant;
    const acceptedByLandlord = !isTenant ? true : dispute.acceptedByLandlord;
    const bothAccepted = acceptedByTenant && acceptedByLandlord;
    const now = new Date();

    if (bothAccepted) {
      const [latestVerdict] = await db
        .select()
        .from(disputeVerdicts)
        .where(eq(disputeVerdicts.disputeId, id))
        .orderBy(desc(disputeVerdicts.round))
        .limit(1);

      if (!latestVerdict) {
        return c.json({ message: "Verdict record not found" }, 404 as const);
      }

      await executeEscrowSettlement(db, new LedgerPayoutService(), {
        escrowId: escrow.id,
        deductionAmount: latestVerdict.deductionAmount,
      });
    }

    const [updated] = await db
      .update(disputes)
      .set({
        acceptedByTenant,
        acceptedByLandlord,
        status: bothAccepted ? "closed" : "verdict_given",
        resolvedAt: bothAccepted ? now : null,
        updatedAt: now,
      })
      .where(eq(disputes.id, id))
      .returning();

    return c.json(
      {
        message: bothAccepted
          ? "Verdict accepted by both parties; escrow settled"
          : "Verdict accepted; waiting for the other party",
        data: serializeDispute(updated),
      },
      200 as const,
    );
  } catch (err) {
    if (err instanceof SettlementError) {
      return c.json({ message: err.message }, err.status);
    }
    logger.error("disputes.accept_verdict_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const rejectVerdictHandler: RouteHandler<
  typeof rejectVerdictRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { id } = c.req.valid("param");
    const db = getDb(c.env);
    const ctx = await loadDisputeWithContractAndEscrow(db, id);
    if (!ctx) return c.json({ message: "Dispute not found" }, 404 as const);

    const { dispute, contract } = ctx;
    if (!isDisputeParticipant(user.id, contract)) {
      return c.json({ message: "Forbidden" }, 403 as const);
    }
    if (dispute.status !== "verdict_given") {
      return c.json(
        { message: `Cannot reject verdict in status '${dispute.status}'` },
        400 as const,
      );
    }

    const shouldEscalate = dispute.mediationRound >= 2;
    const now = new Date();
    const [updated] = await db
      .update(disputes)
      .set({
        status: shouldEscalate ? "escalated" : "mediating",
        acceptedByTenant: false,
        acceptedByLandlord: false,
        escalatedAt: shouldEscalate ? now : null,
        updatedAt: now,
      })
      .where(eq(disputes.id, id))
      .returning();

    return c.json(
      {
        message: shouldEscalate
          ? "Round 2 verdict rejected; dispute escalated to admin"
          : "Round 1 verdict rejected; dispute moved to Round 2 mediation",
        data: serializeDispute(updated),
      },
      200 as const,
    );
  } catch (err) {
    logger.error("disputes.reject_verdict_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const adminResolveDisputeHandler: RouteHandler<
  typeof adminResolveDisputeRoute,
  AppEnv
> = async (c) => {
  try {
    const user = c.var.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);
    if (user.role !== "admin") {
      return c.json(
        { message: "Forbidden: admin role required" },
        403 as const,
      );
    }

    const { id } = c.req.valid("param");
    const { deductionAmount: rawDeduction, reasoning } = c.req.valid("json");
    const db = getDb(c.env);
    const ctx = await loadDisputeWithContractAndEscrow(db, id);
    if (!ctx) return c.json({ message: "Dispute not found" }, 404 as const);

    const { dispute, contract, escrow } = ctx;
    if (dispute.status !== "escalated") {
      return c.json(
        { message: `Dispute must be escalated (current: ${dispute.status})` },
        400 as const,
      );
    }
    if (rawDeduction < 0 || rawDeduction > contract.depositAmount) {
      return c.json(
        {
          message: `Deduction amount must be between 0 and ${contract.depositAmount}`,
        },
        400 as const,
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
    await db.insert(disputeVerdicts).values({
      id: ulid(),
      disputeId: id,
      round: dispute.mediationRound + 1,
      issuedBy: "admin",
      issuedByUserId: user.id,
      deductionAmount,
      refundAmount,
      reasoning: reasoning.trim(),
      confidenceScore: 100,
    });

    const [updated] = await db
      .update(disputes)
      .set({
        status: "closed",
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(disputes.id, id))
      .returning();

    return c.json(
      {
        message: "Dispute resolved by admin and escrow settled",
        data: serializeDispute(updated),
      },
      200 as const,
    );
  } catch (err) {
    if (err instanceof SettlementError) {
      return c.json({ message: err.message }, err.status);
    }
    logger.error("disputes.admin_resolve_failed", {
      requestId: c.get("requestId"),
      error: err,
    });
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};
