import type { DbClient } from "@/db";
import type { CloudinaryService } from "@/services/cloudinary.service";
import { InspectionsService } from "@/services/inspections.service";
import {
  InspectionContractNotFoundError,
  InspectionForbiddenError,
  InspectionNotFoundError,
  InspectionPropertyNotFoundError,
  InspectionValidationError,
} from "./inspections.errors";
import {
  findActiveTenantContract,
  findApprovedTenantBooking,
  findContractById,
  findInspectionById,
  findPropertyById,
} from "./inspections.repository";

export async function analyzeAndSaveInspection(
  db: DbClient,
  cloudinary: CloudinaryService,
  geminiApiKey: string,
  input: {
    userId: string;
    propertyId: string;
    contractId?: string;
    type: "pre" | "post";
    files: File[];
  },
) {
  const property = await findPropertyById(db, input.propertyId);
  if (!property) throw new InspectionPropertyNotFoundError();

  if (property.landlordId !== input.userId) {
    throw new InspectionForbiddenError(
      "Forbidden - only the property owner (landlord) can perform inspections",
    );
  }

  if (input.contractId) {
    const contract = await findContractById(db, input.contractId);
    if (!contract) throw new InspectionContractNotFoundError();
    if (
      contract.propertyId !== input.propertyId ||
      contract.landlordId !== input.userId
    ) {
      throw new InspectionForbiddenError(
        "Forbidden - contract does not match property or landlord",
      );
    }
  }

  const coreService = new InspectionsService(cloudinary, geminiApiKey, db);
  const imagesData = await Promise.all(
    input.files.map(async (file) => {
      const arrayBuffer = await file.arrayBuffer();
      const [aiAnalysis, url] = await Promise.all([
        coreService.analyzeImageCondition(arrayBuffer),
        coreService.uploadToCloudinary(file, "inspections", input.propertyId),
      ]);
      return { url, aiAnalysis };
    }),
  );

  return coreService.saveInspection({
    propertyId: input.propertyId,
    contractId: input.contractId,
    landlordId: input.userId,
    type: input.type,
    images: imagesData,
  });
}

export async function listPropertyInspections(
  db: DbClient,
  cloudinary: CloudinaryService,
  geminiApiKey: string,
  propertyId: string,
  userId: string,
) {
  const property = await findPropertyById(db, propertyId);
  if (!property) throw new InspectionPropertyNotFoundError();

  const isLandlord = property.landlordId === userId;
  let isTenant = false;
  if (!isLandlord) {
    const contract = await findActiveTenantContract(db, propertyId, userId);
    if (contract) {
      isTenant = true;
    } else {
      const booking = await findApprovedTenantBooking(db, propertyId, userId);
      isTenant = Boolean(booking);
    }
  }

  const coreService = new InspectionsService(cloudinary, geminiApiKey, db);
  const list = await coreService.getInspectionsByProperty(propertyId);
  if (isLandlord || isTenant) return list;

  return list.map((insp) => ({
    id: insp.id,
    propertyId: insp.propertyId,
    landlordId: insp.landlordId,
    type: insp.type,
    status: insp.status,
    createdAt: insp.createdAt,
    referenceInspectionId: null,
    comparisonReport: null,
    summary: null,
    images: [],
  }));
}

export async function comparePropertyInspections(
  db: DbClient,
  cloudinary: CloudinaryService,
  geminiApiKey: string,
  inspectionId: string,
  userId: string,
) {
  const inspection = await findInspectionById(db, inspectionId);
  if (!inspection) throw new InspectionNotFoundError();

  const property = await findPropertyById(db, inspection.propertyId);
  if (!property) {
    throw new InspectionPropertyNotFoundError(
      "Property associated with inspection not found",
    );
  }
  if (property.landlordId !== userId) {
    throw new InspectionForbiddenError(
      "Forbidden - only the property owner (landlord) can compare inspections",
    );
  }

  const coreService = new InspectionsService(cloudinary, geminiApiKey, db);
  try {
    const result = await coreService.compareInspections(inspectionId);
    if (!result) throw new InspectionNotFoundError();
    return result;
  } catch (err) {
    if (err instanceof Error && err.message.includes("not found")) {
      throw new InspectionNotFoundError(err.message);
    }
    if (err instanceof Error && err.message.includes("must be a check-out")) {
      throw new InspectionValidationError(err.message);
    }
    throw err;
  }
}
