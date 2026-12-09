import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { fileTypeFromBuffer } from "file-type";
import { Admin, Project, Service, Settings } from "./models.js";
import { defaultProjects, defaultServices, defaultSettings } from "./defaults.js";
import { ensureInitialAdmin } from "./auth.js";
import { assertStorageEnvironment, deleteFile, saveBuffer } from "./storage.js";

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seedDirectory = path.join(backendDirectory, "seed-files");

async function seedSettings() {
  await Settings.updateOne(
    { key: "main" },
    { $setOnInsert: defaultSettings },
    { upsert: true, runValidators: true }
  );
}

async function seedServices() {
  for (const service of defaultServices) {
    await Service.updateOne(
      { title: service.title },
      { $setOnInsert: service },
      { upsert: true, runValidators: true }
    );
  }
}

async function uploadSeedFile(relativePath, kind) {
  const fullPath = path.join(seedDirectory, relativePath);
  const buffer = await fs.readFile(fullPath);
  const detected = await fileTypeFromBuffer(buffer);
  if (kind === "pdf" && (detected?.mime !== "application/pdf" || buffer.length > 10 * 1024 * 1024)) {
    throw new Error(`${path.basename(fullPath)} must be a genuine PDF no larger than 10 MB.`);
  }
  if (kind === "image" && (!["image/webp", "image/jpeg", "image/png"].includes(detected?.mime) || buffer.length > 1024 * 1024)) {
    throw new Error(`${path.basename(fullPath)} must be a genuine JPG, PNG, or WebP no larger than 1 MB.`);
  }
  let pageCount = null;
  const mimeType = detected.mime;
  if (kind === "pdf") {
    const pdf = await import("pdf-parse");
    const parse = pdf.default || pdf;
    const parsed = await parse(buffer);
    pageCount = parsed.numpages;
  }
  const fileId = await saveBuffer(buffer, path.basename(fullPath), {
    kind,
    mimeType,
    pageCount,
    originalName: path.basename(fullPath)
  });
  return { fileId, pageCount, fileSize: buffer.length };
}

async function seedProjects() {
  for (const seed of defaultProjects) {
    let project = await Project.findOne({ slug: seed.slug });
    if (!project) {
      let pdf;
      let thumbnail;
      try {
        pdf = await uploadSeedFile(seed.sourceFile, "pdf");
        thumbnail = await uploadSeedFile(seed.thumbnailFile, "image");
        project = await Project.create({
          ...seed,
          pdfFileId: pdf.fileId,
          thumbnailFileId: thumbnail.fileId,
          pageCount: pdf.pageCount,
          fileSize: pdf.fileSize,
          visible: true
        });
      } catch (error) {
        await Promise.all([deleteFile(pdf?.fileId), deleteFile(thumbnail?.fileId)]);
        throw error;
      }
    }
    console.log(`Seeded project: ${project.title}`);
  }
}

async function seed() {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    throw new Error("Set MONGODB_URI and JWT_SECRET before running the seed script.");
  }
  assertStorageEnvironment();
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  await ensureInitialAdmin();
  await seedSettings();
  await seedServices();
  await seedProjects();
  const adminCount = await Admin.countDocuments();
  if (adminCount !== 1) {
    throw new Error("The database must contain exactly one admin account after seeding.");
  }
  console.log("Seed complete. No testimonial records were added.");
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
