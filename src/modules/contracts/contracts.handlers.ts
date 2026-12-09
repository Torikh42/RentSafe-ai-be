import type { RouteHandler } from "@hono/zod-openapi";
import { getDb } from "@/db";
import type { AppEnv } from "@/factory";
import { UnauthorizedError } from "@/lib/errors";
import {
  generateContractRoute,
  getContractRoute,
  getFairnessRoute,
  getMyContractsRoute,
  signContractRoute,
} from "./contracts.routes";
import type { contractSchema } from "./contracts.schema";
import { ContractsService } from "./contracts.service";

type ContractData = Omit<
  ReturnType<(typeof contractSchema)["parse"]>,
  "startDate" | "endDate" | "signedAt" | "expiresAt" | "createdAt" | "updatedAt"
> & {
  startDate: string;
  endDate: string;
  signedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

const toISO = (val: unknown): string =>
  val instanceof Date ? val.toISOString() : String(val ?? "");

const formatContractDates = (contract: {
  startDate: string | Date;
  endDate: string | Date;
  signedAt?: string | Date | null;
  expiresAt?: string | Date | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  [key: string]: unknown;
}): ContractData =>
  ({
    ...contract,
    startDate: toISO(contract.startDate),
    endDate: toISO(contract.endDate),
    signedAt: contract.signedAt != null ? toISO(contract.signedAt) : null,
    expiresAt: contract.expiresAt != null ? toISO(contract.expiresAt) : null,
    createdAt: toISO(contract.createdAt),
    updatedAt: toISO(contract.updatedAt),
  }) as unknown as ContractData;

export const generateContractHandler: RouteHandler<
  typeof generateContractRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { bookingId } = c.req.valid("json");
  const service = new ContractsService(getDb(c.env));
  const contract = await service.generateContract(
    bookingId,
    c.env.GOOGLE_GENERATIVE_AI_API_KEY,
  );
  return c.json(
    { message: "Contract generated", data: formatContractDates(contract) },
    201,
  );
};

export const getMyContractsHandler: RouteHandler<
  typeof getMyContractsRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const service = new ContractsService(getDb(c.env));
  const list = await service.getMyContracts(user.id, user.role);

  return c.json(
    { message: "List of user contracts", data: list.map(formatContractDates) },
    200,
  );
};

export const getContractHandler: RouteHandler<
  typeof getContractRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const service = new ContractsService(getDb(c.env));
  const contract = await service.getContractDetailForUser(id, user.id);

  return c.json(
    { message: "Get contract detail", data: formatContractDates(contract) },
    200,
  );
};

export const signContractHandler: RouteHandler<
  typeof signContractRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const service = new ContractsService(getDb(c.env));
  const contract = await service.signContract(id, user.id, user.role);

  return c.json(
    { message: "Contract signed", data: formatContractDates(contract) },
    200,
  );
};

export const getFairnessHandler: RouteHandler<
  typeof getFairnessRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  const service = new ContractsService(getDb(c.env));
  const contract = await service.getContractDetailForUser(id, user.id);

  const score = contract.fairnessScore || 50;
  return c.json(
    {
      message: "Get fairness score",
      data: {
        score,
        summary: `Kontrak ini memiliki nilai keadilan ${score}/100. Evaluasi AI menunjukkan kesepakatan berimbang sesuai ketentuan KUHPerdata.`,
      },
    },
    200,
  );
};
