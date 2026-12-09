import type { RouteHandler } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { getAuth } from "@/auth";
import { getDb } from "@/db";
import { contracts, escrows, inspections } from "@/db/schema";
import type { AppEnv } from "@/factory";
import { LedgerPayoutService } from "@/services/payout.service";
import {
  SettlementError,
  executeEscrowSettlement,
} from "@/services/settlement.service";
import type {
  acceptSettlementRoute,
  proposeSettlementRoute,
} from "./escrows.routes";

export const proposeSettlementHandler: RouteHandler<
  typeof proposeSettlementRoute,
  AppEnv
> = async (c) => {
  try {
    const auth = getAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const user = session?.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { escrowId } = c.req.valid("param");
    const { deductionAmount, reason, inspectionId } = c.req.valid("json");
    const db = getDb(c.env);

    const [row] = await db
      .select({ escrow: escrows, contract: contracts })
      .from(escrows)
      .innerJoin(contracts, eq(escrows.contractId, contracts.id))
      .where(eq(escrows.id, escrowId))
      .limit(1);

    if (!row) return c.json({ message: "Escrow not found" }, 404 as const);
    const { escrow, contract } = row;

    if (contract.landlordId !== user.id) {
      return c.json(
        { message: "Forbidden: only the landlord can propose settlement" },
        403 as const,
      );
    }

    if (escrow.status !== "held") {
      return c.json(
        { message: `Escrow must be held (current: ${escrow.status})` },
        409 as const,
      );
    }

    if (
      escrow.settlementStatus === "disputed" ||
      escrow.settlementStatus === "settled"
    ) {
      return c.json(
        {
          message: `Cannot propose settlement when status is '${escrow.settlementStatus}'`,
        },
        409 as const,
      );
    }

    if (deductionAmount < 0 || deductionAmount > contract.depositAmount) {
      return c.json(
        {
          message: `Deduction amount must be between 0 and ${contract.depositAmount}`,
        },
        400 as const,
      );
    }

    if (inspectionId) {
      const inspection = await db.query.inspections.findFirst({
        where: eq(inspections.id, inspectionId),
      });
      if (!inspection) {
        return c.json({ message: "Inspection not found" }, 404 as const);
      }
      if (inspection.propertyId !== contract.propertyId) {
        return c.json(
          { message: "Inspection does not belong to this contract property" },
          400 as const,
        );
      }
    }

    const refundAmount = contract.depositAmount - deductionAmount;
    const now = new Date();

    await db
      .update(escrows)
      .set({
        settlementStatus: "proposed",
        proposedDeductionAmount: deductionAmount,
        proposedRefundAmount: refundAmount,
        proposedReason: reason.trim(),
        proposedInspectionId: inspectionId ?? null,
        proposedAt: now,
        updatedAt: now,
      })
      .where(eq(escrows.id, escrowId));

    return c.json(
      {
        message: "Settlement proposal submitted",
        data: {
          escrowId,
          settlementStatus: "proposed" as const,
          proposedDeductionAmount: deductionAmount,
          proposedRefundAmount: refundAmount,
          proposedReason: reason.trim(),
          proposedInspectionId: inspectionId ?? null,
          proposedAt: now.toISOString(),
        },
      },
      200 as const,
    );
  } catch (err) {
    console.error("[proposeSettlementHandler] ERROR:", err);
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};

export const acceptSettlementHandler: RouteHandler<
  typeof acceptSettlementRoute,
  AppEnv
> = async (c) => {
  try {
    const auth = getAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const user = session?.user;
    if (!user) return c.json({ message: "Unauthorized" }, 401 as const);

    const { escrowId } = c.req.valid("param");
    const db = getDb(c.env);

    const [row] = await db
      .select({ escrow: escrows, contract: contracts })
      .from(escrows)
      .innerJoin(contracts, eq(escrows.contractId, contracts.id))
      .where(eq(escrows.id, escrowId))
      .limit(1);

    if (!row) return c.json({ message: "Escrow not found" }, 404 as const);
    const { escrow, contract } = row;

    if (contract.tenantId !== user.id) {
      return c.json(
        { message: "Forbidden: only the tenant can accept settlement" },
        403 as const,
      );
    }

    if (escrow.settlementStatus !== "proposed") {
      return c.json(
        {
          message: `Settlement is not awaiting acceptance (current: ${escrow.settlementStatus})`,
        },
        400 as const,
      );
    }

    const result = await executeEscrowSettlement(
      db,
      new LedgerPayoutService(),
      {
        escrowId,
        deductionAmount: escrow.proposedDeductionAmount ?? 0,
      },
    );

    return c.json(
      {
        message: "Settlement accepted and executed",
        data: {
          escrowId: result.escrow.id,
          contractId: result.escrow.contractId,
          status: result.escrow.status,
          settlementStatus: result.escrow.settlementStatus,
          settledDeductionAmount: result.escrow.settledDeductionAmount,
          settledRefundAmount: result.escrow.settledRefundAmount,
          releasedAt: result.escrow.releasedAt,
        },
      },
      200 as const,
    );
  } catch (err) {
    if (err instanceof SettlementError) {
      return c.json({ message: err.message }, err.status);
    }
    console.error("[acceptSettlementHandler] ERROR:", err);
    return c.json({ message: "Internal Server Error" }, 500 as const);
  }
};
