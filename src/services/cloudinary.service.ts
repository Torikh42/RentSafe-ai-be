import { logger } from "@/lib/logger";
import {
  generateCloudinarySignature,
  sanitizeCloudinaryPublicId,
} from "./cloudinary-signer";

const CLOUDINARY_FETCH_TIMEOUT_MS = 15_000;

interface CloudinaryUploadResponse {
  secure_url: string;
}

interface CloudinaryDestroyResponse {
  result: string;
}

/**
 * Cloudinary service untuk upload dan manage images
 * Menggunakan Cloudinary REST API via fetch (kompatibel dengan Cloudflare Workers)
 */
export class CloudinaryService {
  constructor(
    private cloudName: string,
    private apiKey: string,
    private apiSecret: string,
  ) {}

  /** Helper untuk sanitize public ID */
  sanitizePublicId(publicId: string): string {
    return sanitizeCloudinaryPublicId(publicId);
  }

  private async signAndUpload(
    file: ArrayBuffer,
    paramsToSign: Record<string, string>,
    errorEvent: string,
    failurePrefix: string,
  ): Promise<string> {
    const signature = await generateCloudinarySignature(
      paramsToSign,
      this.apiSecret,
    );

    const formData = new FormData();
    formData.append("file", new Blob([file]));
    formData.append("api_key", this.apiKey);
    formData.append("signature", signature);
    for (const [key, value] of Object.entries(paramsToSign)) {
      formData.append(key, value);
    }

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${this.cloudName}/image/upload`,
        {
          method: "POST",
          body: formData,
          signal: AbortSignal.timeout(CLOUDINARY_FETCH_TIMEOUT_MS),
        },
      );

      if (!response.ok) {
        const errorData = await response.text();
        throw new Error(
          `Cloudinary API error (${response.status}): ${errorData}`,
        );
      }

      const result = (await response.json()) as CloudinaryUploadResponse;
      return result.secure_url;
    } catch (error) {
      logger.error(errorEvent, { error });
      throw new Error(
        `${failurePrefix}: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }

  /**
   * Upload file ke Cloudinary
   */
  async upload(
    file: ArrayBuffer,
    folder: string = "inspections",
    publicId?: string,
  ): Promise<string> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const paramsToSign: Record<string, string> = { timestamp, folder };
    if (publicId) {
      paramsToSign.public_id = sanitizeCloudinaryPublicId(publicId);
    }
    return this.signAndUpload(
      file,
      paramsToSign,
      "cloudinary.upload_failed",
      "Gagal upload ke Cloudinary",
    );
  }

  /**
   * Update/overwrite file di Cloudinary
   */
  async update(file: ArrayBuffer, publicId: string): Promise<string> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const paramsToSign: Record<string, string> = {
      timestamp,
      public_id: sanitizeCloudinaryPublicId(publicId),
      invalidate: "true",
      overwrite: "true",
    };
    return this.signAndUpload(
      file,
      paramsToSign,
      "cloudinary.update_failed",
      "Gagal update di Cloudinary",
    );
  }

  /**
   * Get file information dari Cloudinary
   */
  async getFile(publicId: string): Promise<Record<string, unknown> | null> {
    try {
      const auth = btoa(`${this.apiKey}:${this.apiSecret}`);
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${this.cloudName}/resources/image/upload/${encodeURIComponent(publicId)}`,
        {
          method: "GET",
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(CLOUDINARY_FETCH_TIMEOUT_MS),
        },
      );

      if (!response.ok) {
        if (response.status === 404) return null;
        logger.error("cloudinary.get_file_http_error", {
          status: response.status,
          detail: await response.text(),
        });
        return null;
      }

      return (await response.json()) as Record<string, unknown>;
    } catch (error) {
      logger.error("cloudinary.get_file_failed", { error });
      return null;
    }
  }

  /**
   * Delete file dari Cloudinary
   */
  async deleteFile(publicId: string): Promise<boolean> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const paramsToSign: Record<string, string> = {
      timestamp,
      public_id: publicId,
      invalidate: "true",
    };
    const signature = await generateCloudinarySignature(
      paramsToSign,
      this.apiSecret,
    );

    const formData = new FormData();
    formData.append("api_key", this.apiKey);
    formData.append("timestamp", timestamp);
    formData.append("signature", signature);
    formData.append("public_id", publicId);
    formData.append("invalidate", "true");

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${this.cloudName}/image/destroy`,
        {
          method: "POST",
          body: formData,
          signal: AbortSignal.timeout(CLOUDINARY_FETCH_TIMEOUT_MS),
        },
      );

      if (!response.ok) {
        logger.error("cloudinary.delete_http_error", {
          status: response.status,
          detail: await response.text(),
        });
        return false;
      }

      const result = (await response.json()) as CloudinaryDestroyResponse;
      return result.result === "ok" || result.result === "not found";
    } catch (error) {
      logger.error("cloudinary.delete_failed", { error });
      return false;
    }
  }
}
