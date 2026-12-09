import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import type {
  acceptVerdictRoute,
  adminResolveDisputeRoute,
  mediateDisputeRoute,
  rejectVerdictRoute,
} from "./disputes.mediation.routes";
import {
  acceptVerdict,
  adminResolveDispute,
  mediateDispute,
  rejectVerdict,
} from "./disputes.mediation.service";

export const mediateDisputeHandler: RouteHandler<
  typeof mediateDisputeRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const data = await mediateDispute(
    getDb(c.env),
    c.env.GOOGLE_GENERATIVE_AI_API_KEY,
    id,
    user.id,
    user.role,
  );

  return c.json({ message: "AI verdict generated", data }, 200 as const);
};

export const acceptVerdictHandler: RouteHandler<
  typeof acceptVerdictRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const result = await acceptVerdict(getDb(c.env), id, user.id);

  return c.json(
    {
      message: result.bothAccepted
        ? "Verdict accepted by both parties; escrow settled"
        : "Verdict accepted; waiting for the other party",
      data: result.dispute,
    },
    200 as const,
  );
};

export const rejectVerdictHandler: RouteHandler<
  typeof rejectVerdictRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const result = await rejectVerdict(getDb(c.env), id, user.id);

  return c.json(
    {
      message: result.shouldEscalate
        ? "Round 2 verdict rejected; dispute escalated to admin"
        : "Round 1 verdict rejected; dispute moved to Round 2 mediation",
      data: result.dispute,
    },
    200 as const,
  );
};

export const adminResolveDisputeHandler: RouteHandler<
  typeof adminResolveDisputeRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const { deductionAmount, reasoning } = c.req.valid("json");
  const data = await adminResolveDispute(
    getDb(c.env),
    id,
    user.id,
    user.role,
    deductionAmount,
    reasoning,
  );

  return c.json(
    {
      message: "Dispute resolved by admin and escrow settled",
      data,
    },
    200 as const,
  );
};
