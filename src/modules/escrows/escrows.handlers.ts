import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import type {
  getEscrowByIdRoute,
  getMyEscrowsRoute,
  initiatePaymentRoute,
} from "./escrows.routes";
import {
  getEscrowDetail,
  getUserEscrows,
  initiateEscrowPayment,
} from "./escrows.service";

export const initiatePaymentHandler: RouteHandler<
  typeof initiatePaymentRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { contractId } = c.req.valid("param");
  const data = await initiateEscrowPayment(
    getDb(c.env),
    {
      serverKey: c.env.MIDTRANS_SERVER_KEY,
      isProduction: c.env.MIDTRANS_IS_PRODUCTION,
    },
    user.id,
    contractId,
  );
  return c.json(data, 200 as const);
};

export const getMyEscrowsHandler: RouteHandler<
  typeof getMyEscrowsRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const list = await getUserEscrows(getDb(c.env), user.id);
  const serialized = list.map((e) => ({
    ...e,
    createdAt:
      e.createdAt instanceof Date ? e.createdAt.toISOString() : e.createdAt,
    updatedAt:
      e.updatedAt instanceof Date ? e.updatedAt.toISOString() : e.updatedAt,
    releasedAt:
      e.releasedAt instanceof Date ? e.releasedAt.toISOString() : e.releasedAt,
  }));

  return c.json(serialized, 200 as const);
};

export const getEscrowByIdHandler: RouteHandler<
  typeof getEscrowByIdRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { escrowId } = c.req.valid("param");
  const data = await getEscrowDetail(
    getDb(c.env),
    escrowId,
    user.id,
    user.role,
  );
  return c.json(data, 200 as const);
};
