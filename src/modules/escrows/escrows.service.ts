import { ulid } from "ulid";
import type { DbClient } from "@/db";
import { createSnapTransaction } from "@/services/midtrans.service";
import {
  EscrowContractNotFoundError,
  EscrowForbiddenError,
  EscrowNotFoundError,
  EscrowValidationError,
} from "./escrows.errors";
import {
  findContractIdsForUser,
  findContractWithTenantForPayment,
  findEscrowDetailWithContract,
  findEscrowsByContractIds,
  findPendingEscrowByContract,
  insertPendingEscrow,
} from "./escrows.repository";

export async function initiateEscrowPayment(
  db: DbClient,
  midtransConfig: { serverKey: string; isProduction: boolean },
  userId: string,
  contractId: string,
) {
  const row = await findContractWithTenantForPayment(db, contractId);
  if (!row) throw new EscrowContractNotFoundError();

  const { contract, tenant } = row;
  if (contract.tenantId !== userId) {
    throw new EscrowForbiddenError(
      "Hanya tenant yang dapat melakukan pembayaran",
    );
  }
  if (contract.status !== "pending_payment") {
    throw new EscrowValidationError("Kontrak belum siap untuk pembayaran");
  }

  const existing = await findPendingEscrowByContract(db, contractId);
  if (existing && existing.paymentUrl) {
    return { token: existing.snapToken || "", paymentUrl: existing.paymentUrl };
  }

  const grossAmount = contract.depositAmount + contract.monthlyRent;
  const orderId = `ESC-${ulid()}`;
  const midtransRes = await createSnapTransaction(midtransConfig, {
    orderId,
    grossAmount,
    customerDetails: {
      firstName: tenant.name || "Tenant",
      email: tenant.email,
    },
    itemDetails: [
      {
        id: "DEPOSIT",
        price: contract.depositAmount,
        quantity: 1,
        name: "Deposit Keamanan",
      },
      {
        id: "RENT_1",
        price: contract.monthlyRent,
        quantity: 1,
        name: "Sewa Bulan Pertama",
      },
    ],
  });

  await insertPendingEscrow(db, {
    id: ulid(),
    contractId,
    amount: grossAmount,
    fee: 0,
    midtransOrderId: orderId,
    paymentUrl: midtransRes.redirectUrl,
    snapToken: midtransRes.token,
  });

  return { token: midtransRes.token, paymentUrl: midtransRes.redirectUrl };
}

export async function getUserEscrows(db: DbClient, userId: string) {
  const contractIds = await findContractIdsForUser(db, userId);
  if (contractIds.length === 0) return [];
  return findEscrowsByContractIds(db, contractIds);
}

export async function getEscrowDetail(
  db: DbClient,
  escrowId: string,
  userId: string,
  userRole: string,
) {
  const result = await findEscrowDetailWithContract(db, escrowId);
  if (!result || !result.escrow || !result.contract) {
    throw new EscrowNotFoundError("Not Found");
  }

  if (
    result.contract.tenantId !== userId &&
    result.contract.landlordId !== userId &&
    userRole !== "admin"
  ) {
    throw new EscrowForbiddenError("Forbidden");
  }

  return { ...result.escrow, contract: result.contract };
}
