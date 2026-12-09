import { ulid } from "ulid";
import type { DbClient } from "@/db";
import type { contracts } from "@/db/schema";
import { AIService } from "@/services/ai.service";
import {
  ContractBookingNotFoundError,
  ContractForbiddenError,
  ContractNotFoundError,
} from "./contracts.errors";
import {
  findBookingBundleForContract,
  findContractById,
  findContractsForLandlord,
  findContractsForTenant,
  insertGeneratedContract,
  updateContractSignature,
  updateGeneratedContract,
} from "./contracts.repository";

export class ContractsService {
  constructor(private db: DbClient) {}

  async generateContract(bookingId: string, aiApiKey: string) {
    const data = await findBookingBundleForContract(this.db, bookingId);
    if (!data) {
      throw new ContractBookingNotFoundError();
    }

    const { booking, property, tenant, landlord } = data;
    const aiService = new AIService(aiApiKey);
    const terms = {
      monthlyRent: property.price,
      depositAmount: property.price,
      startDate: booking.startDate,
      endDate: booking.endDate,
    };

    const contractText = await aiService.generateContract(
      property,
      tenant,
      landlord,
      terms,
    );
    const fairness = await aiService.analyzeFairness(contractText);

    if (data.contract) {
      return updateGeneratedContract(
        this.db,
        data.contract.id,
        contractText,
        fairness.score,
      );
    }

    return insertGeneratedContract(this.db, {
      id: `contract_${ulid()}`,
      propertyId: booking.propertyId,
      tenantId: booking.userId,
      landlordId: property.landlordId,
      bookingId: booking.id,
      startDate: booking.startDate,
      endDate: booking.endDate,
      depositAmount: property.price,
      monthlyRent: property.price,
      contractText,
      fairnessScore: fairness.score,
    });
  }

  async getMyContracts(userId: string, role: string) {
    if (role === "landlord") {
      return findContractsForLandlord(this.db, userId);
    }
    return findContractsForTenant(this.db, userId);
  }

  async getContractById(id: string) {
    return findContractById(this.db, id);
  }

  async getContractDetailForUser(id: string, userId: string) {
    const contract = await findContractById(this.db, id);
    if (!contract) throw new ContractNotFoundError();

    if (contract.tenantId !== userId && contract.landlordId !== userId) {
      throw new ContractForbiddenError();
    }
    return contract;
  }

  async signContract(id: string, userId: string, role: string) {
    const contract = await findContractById(this.db, id);
    if (!contract) {
      throw new ContractNotFoundError();
    }

    const updatePayload: Partial<typeof contracts.$inferInsert> = {};

    if (role === "tenant" && contract.tenantId === userId) {
      updatePayload.signedByTenant = true;
    } else if (role === "landlord" && contract.landlordId === userId) {
      updatePayload.signedByLandlord = true;
    } else {
      throw new ContractForbiddenError("Unauthorized to sign this contract");
    }

    const isSignedByTenant =
      updatePayload.signedByTenant || contract.signedByTenant;
    const isSignedByLandlord =
      updatePayload.signedByLandlord || contract.signedByLandlord;

    if (isSignedByTenant && isSignedByLandlord) {
      updatePayload.status = "pending_payment";
      updatePayload.signedAt = new Date();
      updatePayload.expiresAt = contract.endDate;
    }

    updatePayload.updatedAt = new Date();
    return updateContractSignature(this.db, id, updatePayload);
  }
}
