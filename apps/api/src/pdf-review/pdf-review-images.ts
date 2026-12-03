import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { pdfReviewError } from "./pdf-review-document.js";

const folder = "kazhen/pdf-question-images";

export async function uploadPdfQuestionImage(dataUrl: string) {
  const picture = Buffer.from(dataUrl.slice("data:image/jpeg;base64,".length), "base64");
  if (picture.length < 4 || picture[0] !== 0xff || picture[1] !== 0xd8 || picture.at(-2) !== 0xff || picture.at(-1) !== 0xd9) {
    throw pdfReviewError("IMAGE_INVALID", "Choose a valid JPEG crop from the PDF.");
  }
  const publicId = `${folder}/${randomUUID()}`;
  try {
    await cloudinary.uploader.upload(dataUrl, {
      public_id: publicId, resource_type: "image", type: "authenticated", format: "jpg", overwrite: false, timeout: 20_000,
    });
    return publicId;
  } catch {
    await deletePdfQuestionImage(publicId);
    throw pdfReviewError("IMAGE_STORAGE", "The cropped image could not be saved.", 502);
  }
}

export async function deletePdfQuestionImage(publicId: string) {
  const options = { resource_type: "image", type: "authenticated", timeout: 10_000 } as const;
  await cloudinary.uploader.destroy(publicId, options).catch(() => undefined);
}

export async function readPdfQuestionImage(publicId: string) {
  if (!/^kazhen\/pdf-question-images\/[a-f0-9-]{36}$/u.test(publicId)) {
    throw pdfReviewError("IMAGE_INVALID", "Question image not found.", 404);
  }
  try {
    const url = cloudinary.url(publicId, { secure: true, sign_url: true, type: "authenticated", resource_type: "image", format: "jpg" });
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "error" });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error("Image origin rejected the request");
    }
    return Buffer.from(await response.arrayBuffer());
  } catch {
    throw pdfReviewError("IMAGE_STORAGE", "The question image is temporarily unavailable.", 502);
  }
}
