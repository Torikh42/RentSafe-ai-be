import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { DbClient } from "@/db";
import type { CloudinaryService } from "@/services/cloudinary.service";
import {
  InspectionContractNotFoundError,
  InspectionForbiddenError,
  InspectionNotFoundError,
  InspectionPropertyNotFoundError,
  InspectionValidationError,
} from "@/modules/inspections/inspections.errors";

let propertyResult: { id: string; landlordId: string } | null = null;
let contractResult: {
  id: string;
  propertyId: string;
  landlordId: string;
} | null = null;
let inspectionResult: { id: string; propertyId: string } | null = null;
let activeTenantContract: { id: string } | null = null;
let approvedBooking: { id: string } | null = null;
let compareBehavior: () => Promise<unknown> = async () => ({
  id: "post-1",
  summary: "ok",
});
let savedInput: Record<string, unknown> | null = null;

mock.module("../src/modules/inspections/inspections.repository", () => ({
  findPropertyById: async () => propertyResult,
  findContractById: async () => contractResult,
  findInspectionById: async () => inspectionResult,
  findActiveTenantContract: async () => activeTenantContract,
  findApprovedTenantBooking: async () => approvedBooking,
}));

mock.module("../src/services/inspections.service", () => ({
  InspectionsService: class {
    async analyzeImageCondition() {
      return {
        detectedIssues: [],
        overallCondition: "Good",
        roomType: "Bedroom",
      };
    }
    async uploadToCloudinary() {
      return "https://res.cloudinary.com/demo/photo.jpg";
    }
    async saveInspection(input: Record<string, unknown>) {
      savedInput = input;
      return { id: "insp-1", ...input };
    }
    async getInspectionsByProperty() {
      return [
        {
          id: "insp-1",
          propertyId: "prop-1",
          landlordId: "landlord-1",
          type: "pre",
          status: "completed",
          createdAt: new Date("2026-01-01"),
          referenceInspectionId: "ref-1",
          comparisonReport: { summary: "secret" },
          summary: "Private report",
          images: [{ id: "img-1", url: "https://example.com/1.jpg" }],
        },
      ];
    }
    async compareInspections() {
      return compareBehavior();
    }
  },
}));

const {
  analyzeAndSaveInspection,
  listPropertyInspections,
  comparePropertyInspections,
} = await import("../src/modules/inspections/inspections.service");

const fakeDb = {} as DbClient;
const fakeCloudinary = {} as CloudinaryService;

describe("Inspections module service seam", () => {
  beforeEach(() => {
    propertyResult = { id: "prop-1", landlordId: "landlord-1" };
    contractResult = {
      id: "ctr-1",
      propertyId: "prop-1",
      landlordId: "landlord-1",
    };
    inspectionResult = { id: "post-1", propertyId: "prop-1" };
    activeTenantContract = null;
    approvedBooking = null;
    savedInput = null;
    compareBehavior = async () => ({ id: "post-1", summary: "compared" });
  });

  it("enforces property ownership and contract pairing on analyzeAndSaveInspection", async () => {
    const file = new File([new Uint8Array([1, 2])], "room.jpg", {
      type: "image/jpeg",
    });

    propertyResult = null;
    await expect(
      analyzeAndSaveInspection(fakeDb, fakeCloudinary, "k", {
        userId: "landlord-1",
        propertyId: "prop-1",
        type: "pre",
        files: [file],
      }),
    ).rejects.toBeInstanceOf(InspectionPropertyNotFoundError);

    propertyResult = { id: "prop-1", landlordId: "landlord-1" };
    await expect(
      analyzeAndSaveInspection(fakeDb, fakeCloudinary, "k", {
        userId: "intruder",
        propertyId: "prop-1",
        type: "pre",
        files: [file],
      }),
    ).rejects.toBeInstanceOf(InspectionForbiddenError);

    contractResult = null;
    await expect(
      analyzeAndSaveInspection(fakeDb, fakeCloudinary, "k", {
        userId: "landlord-1",
        propertyId: "prop-1",
        contractId: "ctr-missing",
        type: "pre",
        files: [file],
      }),
    ).rejects.toBeInstanceOf(InspectionContractNotFoundError);

    contractResult = {
      id: "ctr-other",
      propertyId: "prop-2",
      landlordId: "landlord-1",
    };
    await expect(
      analyzeAndSaveInspection(fakeDb, fakeCloudinary, "k", {
        userId: "landlord-1",
        propertyId: "prop-1",
        contractId: "ctr-other",
        type: "pre",
        files: [file],
      }),
    ).rejects.toBeInstanceOf(InspectionForbiddenError);

    contractResult = {
      id: "ctr-1",
      propertyId: "prop-1",
      landlordId: "landlord-1",
    };
    await analyzeAndSaveInspection(fakeDb, fakeCloudinary, "k", {
      userId: "landlord-1",
      propertyId: "prop-1",
      contractId: "ctr-1",
      type: "pre",
      files: [file],
    });
    expect(savedInput?.landlordId).toBe("landlord-1");
    expect(savedInput?.images).toHaveLength(1);
  });

  it("redacts sensitive inspection details for unrelated users", async () => {
    const asStranger = await listPropertyInspections(
      fakeDb,
      fakeCloudinary,
      "k",
      "prop-1",
      "stranger",
    );
    expect(asStranger[0].images).toEqual([]);
    expect(asStranger[0].summary).toBeNull();
    expect(asStranger[0].comparisonReport).toBeNull();

    approvedBooking = { id: "book-1" };
    const asTenant = await listPropertyInspections(
      fakeDb,
      fakeCloudinary,
      "k",
      "prop-1",
      "tenant-1",
    );
    expect(asTenant[0].images).toHaveLength(1);
    expect(asTenant[0].summary).toBe("Private report");
  });

  it("enforces landlord BOLA and maps comparison errors accurately", async () => {
    await expect(
      comparePropertyInspections(
        fakeDb,
        fakeCloudinary,
        "k",
        "post-1",
        "intruder",
      ),
    ).rejects.toBeInstanceOf(InspectionForbiddenError);

    compareBehavior = async () => {
      throw new Error("Baseline inspection not found");
    };
    await expect(
      comparePropertyInspections(
        fakeDb,
        fakeCloudinary,
        "k",
        "post-1",
        "landlord-1",
      ),
    ).rejects.toBeInstanceOf(InspectionNotFoundError);

    compareBehavior = async () => {
      throw new Error("Inspection must be a check-out report");
    };
    await expect(
      comparePropertyInspections(
        fakeDb,
        fakeCloudinary,
        "k",
        "post-1",
        "landlord-1",
      ),
    ).rejects.toBeInstanceOf(InspectionValidationError);

    compareBehavior = async () => ({ id: "post-1", summary: "compared" });
    expect(
      await comparePropertyInspections(
        fakeDb,
        fakeCloudinary,
        "k",
        "post-1",
        "landlord-1",
      ),
    ).toMatchObject({ id: "post-1", summary: "compared" });
  });
});
