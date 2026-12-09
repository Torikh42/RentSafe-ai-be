import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import type {
  acceptSettlementRoute,
  proposeSettlementRoute,
} from "./escrows.routes";
import {
  acceptEscrowSettlement,
  proposeEscrowSettlement,
} from "./escrows.settlement.service";

export const proposeSettlementHandler: RouteHandler<
  typeof proposeSettlementRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { escrowId } = c.req.valid("param");
  const { deductionAmount, reason, inspectionId } = c.req.valid("json");

  const data = await proposeEscrowSettlement(getDb(c.env), {
    escrowId,
    userId: user.id,
    deductionAmount,
    reason,
    inspectionId,
  });

  return c.json(
    { message: "Settlement proposal submitted", data },
    200 as const,
  );
};

export const acceptSettlementHandler: RouteHandler<
  typeof acceptSettlementRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { escrowId } = c.req.valid("param");
  const data = await acceptEscrowSettlement(getDb(c.env), {
    escrowId,
    userId: user.id,
  });

  return c.json(
    { message: "Settlement accepted and executed", data },
    200 as const,
  );
};
