/**
 * Client-side image compression before uploading chat attachments.
 * Shrinks large screenshots/photos (typically 800KB-4MB -> 120-250KB) to
 * dramatically cut upload latency while keeping text readable.
 * Gracefully returns the original File when Canvas/Image APIs are unavailable
 * (e.g. jsdom/Vitest), for non-images, GIFs/SVGs, or already small files.
 */

const MIN_COMPRESS_BYTES = 150 * 1024; // Skip files already <= 150 KB
const MAX_DIMENSION = 1600;
const QUALITY = 0.82;

export async function compressImageForUpload(file: File): Promise<File> {
  if (
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.type === "image/svg+xml" ||
    file.size <= MIN_COMPRESS_BYTES
  ) {
    return file;
  }

  if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return file;
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl!;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return file;

    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outputType = file.type === "image/png" ? "image/webp" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), outputType, QUALITY);
      } catch {
        resolve(null);
      }
    });

    if (!blob || blob.size >= file.size * 0.92) {
      return file;
    }

    const ext = outputType === "image/webp" ? ".webp" : ".jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}${ext}`, {
      type: outputType,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
