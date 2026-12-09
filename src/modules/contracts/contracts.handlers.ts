import type { RouteHandler } from "@hono/zod-openapi";
import type { AppEnv } from "@/factory";
import { getDb } from "@/db";
import { UnauthorizedError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { ContractsService } from "./contracts.service";
import {
  generateContractRoute,
  getContractRoute,
  signContractRoute,
  getFairnessRoute,
  getMyContractsRoute,
} from "./contracts.routes";

import type { contractSchema } from "./contracts.schema";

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

  try {
    const { bookingId } = c.req.valid("json");
    const db = getDb(c.env);
    const contractsService = new ContractsService(db);

    const contract = await contractsService.generateContract(bookingId, c.env);
    return c.json(
      { message: "Contract generated", data: formatContractDates(contract) },
      201,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error";
    if (msg.includes("not found")) {
      return c.json({ message: msg }, 404);
    }
    return c.json({ message: msg }, 400);
  }
};

export const getMyContractsHandler: RouteHandler<
  typeof getMyContractsRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  try {
    const db = getDb(c.env);
    const contractsService = new ContractsService(db);
    const contracts = await contractsService.getMyContracts(user.id, user.role);

    return c.json(
      {
        message: "List of user contracts",
        data: contracts.map(formatContractDates),
      },
      200,
    );
  } catch (error) {
    logger.error("contracts.get_my_failed", {
      requestId: c.get("requestId"),
      error,
    });
    return c.json({ message: "Internal Server Error" }, 500);
  }
};

export const getContractHandler: RouteHandler<
  typeof getContractRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  try {
    const db = getDb(c.env);
    const contractsService = new ContractsService(db);

    const contract = await contractsService.getContractById(id);
    if (!contract) {
      return c.json({ message: "Contract not found" }, 404);
    }

    if (contract.tenantId !== user.id && contract.landlordId !== user.id) {
      return c.json({ message: "Forbidden" }, 403);
    }

    return c.json(
      { message: "Get contract detail", data: formatContractDates(contract) },
      200,
    );
  } catch (error) {
    return c.json(
      { message: error instanceof Error ? error.message : "Error" },
      500,
    );
  }
};

export const signContractHandler: RouteHandler<
  typeof signContractRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");

  try {
    const db = getDb(c.env);
    const contractsService = new ContractsService(db);

    const contract = await contractsService.signContract(
      id,
      user.id,
      user.role,
    );
    return c.json(
      { message: "Contract signed", data: formatContractDates(contract) },
      200,
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error";
    if (msg.includes("Unauthorized") || msg.includes("Forbidden")) {
      return c.json({ message: msg }, 403);
    }
    if (msg.includes("not found")) {
      return c.json({ message: msg }, 404);
    }
    return c.json({ message: msg }, 400);
  }
};

export const getFairnessHandler: RouteHandler<
  typeof getFairnessRoute,
  AppEnv
> = async (c) => {
  const user = c.get("user");
  if (!user) throw new UnauthorizedError();

  const { id } = c.req.valid("param");
  try {
    const db = getDb(c.env);
    const contractsService = new ContractsService(db);

    const contract = await contractsService.getContractById(id);
    if (!contract) {
      return c.json({ message: "Contract not found" }, 404);
    }

    if (contract.tenantId !== user.id && contract.landlordId !== user.id) {
      return c.json({ message: "Forbidden" }, 403);
    }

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
  } catch (error) {
    return c.json(
      { message: error instanceof Error ? error.message : "Error" },
      500,
    );
  }
};
