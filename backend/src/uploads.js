import { fileTypeFromBuffer } from "file-type";
import pdfParse from "pdf-parse";
import sharp from "sharp";
import { HttpError } from "./errors.js";

export const maxPdfBytes = 10 * 1024 * 1024;
export const maxImageBytes = 25 * 1024 * 1024;
export const maxUploadBytes = Math.max(maxPdfBytes, maxImageBytes);
const pdfCountTimeoutMs = 5000;
const imageMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

async function countPdfPages(buffer) {
  let timeout;
  try {
    const parsed = await Promise.race([
      pdfParse(buffer),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("PDF page count timed out.")), pdfCountTimeoutMs);
      })
    ]);
    return Number.isInteger(parsed.numpages) && parsed.numpages > 0 ? parsed.numpages : null;
  } catch {
    console.warn("PDF page count could not be determined; accepting the validated PDF.");
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function prepareUpload(buffer, originalName) {
  const detected = await fileTypeFromBuffer(buffer);
  if (detected?.mime === "application/pdf" && buffer.length <= maxPdfBytes) {
    return {
      buffer,
      thumbnailBuffer: null,
      filename: `${safeFileName(originalName)}.pdf`,
      metadata: {
        kind: "pdf",
        mimeType: "application/pdf",
        pageCount: await countPdfPages(buffer),
        originalName: safeFileName(originalName)
      }
    };
  }

  if (imageMimeTypes.has(detected?.mime)) {
    if (buffer.length > maxImageBytes) {
      throw new HttpError(413, "Images must be no larger than 25 MB.");
    }
    try {
      const source = sharp(buffer, { limitInputPixels: 40_000_000, failOn: "error" }).rotate();
      const [image, thumbnail] = await Promise.all([
        source.clone().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(),
        source.clone().resize({ width: 480, height: 320, fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer()
      ]);
      const detectedImage = await fileTypeFromBuffer(image);
      if (detectedImage?.mime !== "image/webp") {
        throw new Error("Image conversion did not produce WebP.");
      }
      return {
        buffer: image,
        thumbnailBuffer: thumbnail,
        filename: `${safeFileName(originalName)}.webp`,
        metadata: {
          kind: "image",
          mimeType: "image/webp",
          pageCount: null,
          originalName: safeFileName(originalName)
        }
      };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(422, "The image could not be decoded and converted. Use a valid JPG, PNG, or WebP image.");
    }
  }

  if (detected?.mime === "image/svg+xml" || /\.svg$/i.test(originalName)) {
    throw new HttpError(415, "SVG files are not accepted. Use JPG, PNG, or WebP.");
  }
  if (detected?.mime === "application/pdf") {
    throw new HttpError(413, "PDFs must be no larger than 10 MB.");
  }
  throw new HttpError(415, "Only genuine PDF, JPG, PNG, or WebP files are accepted.");
}

export function safeFileName(value) {
  const base = String(value || "upload")
    .replace(/\.[^.]+$/, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return base || "upload";
}
