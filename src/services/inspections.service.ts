import { and, desc, eq, inArray } from "drizzle-orm";
import type { DbClient } from "@/db";
import { inspectionImages, inspections } from "@/db/schema";
import { CloudinaryService } from "./cloudinary.service";
import {
  type AiAnalysisResult,
  analyzeInspectionImageWithAi,
  compareInspectionFindingsWithAi,
} from "./inspection-ai.service";

export class InspectionsService {
  constructor(
    private cloudinary: CloudinaryService,
    private geminiApiKey: string,
    private db: DbClient,
  ) {}

  async uploadToCloudinary(
    file: File,
    folder: string = "inspections",
    propertyId?: string,
  ): Promise<string> {
    const timestamp = Date.now();
    const cleanName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const publicId = propertyId
      ? `${propertyId}/${timestamp}-${cleanName}`
      : `${timestamp}-${cleanName}`;

    const buffer = await file.arrayBuffer();
    return this.cloudinary.upload(buffer, folder, publicId);
  }

  async analyzeImageCondition(
    imageBuffer: ArrayBuffer,
  ): Promise<AiAnalysisResult> {
    return analyzeInspectionImageWithAi(this.geminiApiKey, imageBuffer);
  }

  async saveInspection(data: {
    propertyId: string;
    contractId?: string;
    landlordId: string;
    type: "pre" | "post";
    images: { url: string; aiAnalysis: AiAnalysisResult }[];
  }) {
    const inspectionId = crypto.randomUUID();
    let overallSummary = "No images analyzed.";
    if (data.images.length > 0) {
      const issueCount = data.images.reduce(
        (acc, img) => acc + img.aiAnalysis.detectedIssues.length,
        0,
      );
      overallSummary = `Inspection completed with ${issueCount} detected issue(s).`;
    }

    await this.db.insert(inspections).values({
      id: inspectionId,
      propertyId: data.propertyId,
      contractId: data.contractId ?? null,
      landlordId: data.landlordId,
      type: data.type,
      summary: overallSummary,
      status: "completed",
    });

    if (data.images.length > 0) {
      await this.db.insert(inspectionImages).values(
        data.images.map((img) => ({
          id: crypto.randomUUID(),
          inspectionId,
          url: img.url,
          aiAnalysis: JSON.stringify(img.aiAnalysis),
        })),
      );
    }

    return this.getInspection(inspectionId);
  }

  async getInspection(inspectionId: string) {
    const inspection = await this.db.query.inspections.findFirst({
      where: eq(inspections.id, inspectionId),
    });
    if (!inspection) return null;

    const images = await this.db.query.inspectionImages.findMany({
      where: eq(inspectionImages.inspectionId, inspectionId),
    });

    return {
      ...inspection,
      comparisonReport: inspection.comparisonReport
        ? JSON.parse(inspection.comparisonReport)
        : null,
      createdAt: inspection.createdAt.toISOString(),
      images: images.map((img) => ({
        id: img.id,
        url: img.url,
        aiAnalysis: img.aiAnalysis
          ? (JSON.parse(img.aiAnalysis) as AiAnalysisResult)
          : null,
      })),
    };
  }

  async getInspectionsByProperty(propertyId: string) {
    const propertyInspections = await this.db.query.inspections.findMany({
      where: eq(inspections.propertyId, propertyId),
    });
    if (propertyInspections.length === 0) return [];

    const inspectionIds = propertyInspections.map((insp) => insp.id);
    const allImages = await this.db.query.inspectionImages.findMany({
      where: inArray(inspectionImages.inspectionId, inspectionIds),
    });

    const imagesByInspection = allImages.reduce(
      (acc, img) => {
        if (!acc[img.inspectionId]) acc[img.inspectionId] = [];
        acc[img.inspectionId].push(img);
        return acc;
      },
      {} as Record<string, typeof allImages>,
    );

    return propertyInspections.map((insp) => ({
      ...insp,
      comparisonReport: insp.comparisonReport
        ? JSON.parse(insp.comparisonReport)
        : null,
      createdAt: insp.createdAt.toISOString(),
      images: (imagesByInspection[insp.id] || []).map((img) => ({
        id: img.id,
        url: img.url,
        aiAnalysis: img.aiAnalysis
          ? (JSON.parse(img.aiAnalysis) as AiAnalysisResult)
          : null,
      })),
    }));
  }

  async compareInspections(postInspectionId: string) {
    const postInspection = await this.getInspection(postInspectionId);
    if (!postInspection) throw new Error("Check-out inspection not found");
    if (postInspection.type !== "post") {
      throw new Error("Inspection must be a check-out (post) type");
    }
    if (postInspection.comparisonReport) return postInspection;

    const preInspection = await this.db.query.inspections.findFirst({
      where: and(
        eq(inspections.propertyId, postInspection.propertyId),
        eq(inspections.type, "pre"),
      ),
      orderBy: [desc(inspections.createdAt)],
    });
    if (!preInspection) {
      throw new Error("No baseline check-in found for this property");
    }

    const preImages = await this.db.query.inspectionImages.findMany({
      where: eq(inspectionImages.inspectionId, preInspection.id),
    });

    const comparisonReport = await compareInspectionFindingsWithAi(
      this.geminiApiKey,
      preImages.map((img) =>
        img.aiAnalysis ? JSON.parse(img.aiAnalysis) : {},
      ),
      postInspection.images.map((img) => img.aiAnalysis),
    );

    await this.db
      .update(inspections)
      .set({
        referenceInspectionId: preInspection.id,
        comparisonReport: JSON.stringify(comparisonReport),
      })
      .where(eq(inspections.id, postInspection.id));

    return this.getInspection(postInspection.id);
  }
}
