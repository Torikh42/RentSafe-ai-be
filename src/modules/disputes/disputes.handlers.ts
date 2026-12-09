import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import { CloudinaryService } from "@/services/cloudinary.service";
import type {
  getDisputeDetailRoute,
  listMyDisputesRoute,
  openDisputeRoute,
  postDisputeMessageRoute,
  uploadDisputeEvidenceRoute,
} from "./disputes.routes";
import {
  getDisputeDetail,
  listMyDisputes,
  openDispute,
  postDisputeMessage,
  uploadDisputeEvidence,
} from "./disputes.service";

export const openDisputeHandler: RouteHandler<
  typeof openDisputeRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { contractId, reason, inspectionId } = c.req.valid("json");
  const data = await openDispute(getDb(c.env), {
    userId: user.id,
    contractId,
    reason,
    inspectionId,
  });
  return c.json({ message: "Dispute opened", data }, 201 as const);
};

export const listMyDisputesHandler: RouteHandler<
  typeof listMyDisputesRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { status } = c.req.valid("query");
  const data = await listMyDisputes(getDb(c.env), user.id, user.role, status);
  return c.json({ message: "Disputes retrieved", data }, 200 as const);
};

export const getDisputeDetailHandler: RouteHandler<
  typeof getDisputeDetailRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const data = await getDisputeDetail(getDb(c.env), id, user.id, user.role);
  return c.json({ message: "Dispute detail retrieved", data }, 200 as const);
};

export const postDisputeMessageHandler: RouteHandler<
  typeof postDisputeMessageRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const { message } = c.req.valid("json");
  const data = await postDisputeMessage(getDb(c.env), id, user.id, message);
  return c.json({ message: "Message posted", data }, 201 as const);
};

export const uploadDisputeEvidenceHandler: RouteHandler<
  typeof uploadDisputeEvidenceRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const { file, evidenceType, description } = c.req.valid("form");
  const cloudinary = new CloudinaryService(
    c.env.CLOUDINARY_CLOUD_NAME,
    c.env.CLOUDINARY_API_KEY,
    c.env.CLOUDINARY_API_SECRET,
  );

  const data = await uploadDisputeEvidence(getDb(c.env), cloudinary, {
    disputeId: id,
    userId: user.id,
    file,
    evidenceType,
    description,
  });
  return c.json({ message: "Evidence uploaded", data }, 201 as const);
};
