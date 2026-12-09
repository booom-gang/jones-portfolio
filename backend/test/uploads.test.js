import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { fileTypeFromBuffer } from "file-type";
import { prepareUpload } from "../src/uploads.js";

test("image uploads become bounded WebP files with a small preview", async () => {
  const source = await sharp({
    create: {
      width: 2000,
      height: 1000,
      channels: 3,
      background: { r: 12, g: 90, b: 80 }
    }
  }).png().toBuffer();

  const prepared = await prepareUpload(source, "headshot.png");
  const mainImage = await sharp(prepared.buffer).metadata();
  const previewImage = await sharp(prepared.thumbnailBuffer).metadata();

  assert.equal(prepared.metadata.kind, "image");
  assert.equal(prepared.metadata.mimeType, "image/webp");
  assert.equal((await fileTypeFromBuffer(prepared.buffer)).mime, "image/webp");
  assert.equal(mainImage.width, 1600);
  assert.ok(previewImage.width <= 480);
  assert.ok(previewImage.height <= 320);
  assert.equal(mainImage.exif, undefined);
});

test("images larger than 10 MB are accepted under the 25 MB image limit", async () => {
  const width = 2800;
  const height = 2800;
  const source = await sharp(randomBytes(width * height * 3), {
    raw: { width, height, channels: 3 }
  }).png({ compressionLevel: 0 }).toBuffer();

  assert.ok(source.length > 10 * 1024 * 1024);
  const prepared = await prepareUpload(source, "large-thumbnail.png");
  assert.equal(prepared.metadata.kind, "image");
});

test("images above 25 MB are rejected before processing", async () => {
  const validPng = await sharp({
    create: { width: 1, height: 1, channels: 3, background: "#ffffff" }
  }).png().toBuffer();
  const source = Buffer.alloc(25 * 1024 * 1024 + 1);
  validPng.copy(source);

  await assert.rejects(prepareUpload(source, "oversized.png"), { status: 413 });
});

test("SVG uploads are rejected", async () => {
  await assert.rejects(
    prepareUpload(Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"), "avatar.svg"),
    { status: 415 }
  );
});

test("a signature-valid PDF is accepted when page counting fails", async () => {
  const prepared = await prepareUpload(Buffer.from("%PDF-1.4\nnot a valid PDF"), "sample.pdf");
  assert.equal(prepared.metadata.kind, "pdf");
  assert.equal(prepared.metadata.mimeType, "application/pdf");
  assert.equal(prepared.metadata.pageCount, null);
});
