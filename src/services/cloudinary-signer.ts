/**
 * Sanitize Cloudinary public ID into a URL-safe identifier.
 */
export function sanitizeCloudinaryPublicId(publicId: string): string {
  return publicId
    .toLowerCase()
    .replace(/[^a-z0-9_.\-/]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[./]+|[./]+$/g, "");
}

/**
 * Generate SHA-1 signature for Cloudinary Upload API requests.
 */
export async function generateCloudinarySignature(
  params: Record<string, string>,
  apiSecret: string,
): Promise<string> {
  const sortedKeys = Object.keys(params).sort();
  const queryParts = sortedKeys.map((key) => `${key}=${params[key]}`);
  const queryString = queryParts.join("&") + apiSecret;

  const encoder = new TextEncoder();
  const data = encoder.encode(queryString);
  const hashBuffer = await crypto.subtle.digest("SHA-1", data);

  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
