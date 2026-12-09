import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { Admin, Project, Service, Settings, StoredFile } from "./models.js";
import { defaultProjects, defaultServices, defaultSettings } from "./defaults.js";
import { ensureInitialAdmin } from "./auth.js";
import {
  assertStorageEnvironment,
  deleteFileIfUnreferenced,
  getFileObject,
  markFilesAttached,
  saveBuffer
} from "./storage.js";
import { prepareUpload } from "./uploads.js";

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
  const prepared = await prepareUpload(buffer, path.basename(fullPath));
  if (prepared.metadata.kind !== kind) {
    throw new Error(`${path.basename(fullPath)} is not a valid ${kind} file.`);
  }
  const fileId = await saveBuffer(
    prepared.buffer,
    prepared.filename,
    prepared.metadata,
    prepared.thumbnailBuffer
  );
  return {
    fileId,
    pageCount: prepared.metadata.pageCount,
    fileSize: prepared.buffer.length
  };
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
        await Promise.all([
          deleteFileIfUnreferenced(pdf?.fileId),
          deleteFileIfUnreferenced(thumbnail?.fileId)
        ]);
        throw error;
      }
    }
    await markFilesAttached([project.pdfFileId, project.thumbnailFileId]);
    console.log(`Seeded project: ${project.title}`);
  }
}

function configureDryRun() {
  const testUri = process.env.SEED_TEST_MONGODB_URI;
  const testEndpoint = process.env.SEED_TEST_R2_ENDPOINT;
  const testAccessKeyId = process.env.SEED_TEST_R2_ACCESS_KEY_ID;
  const testSecretAccessKey = process.env.SEED_TEST_R2_SECRET_ACCESS_KEY;
  const testBucket = process.env.R2_TEST_BUCKET;
  const missing = [
    !testUri && "SEED_TEST_MONGODB_URI",
    !testBucket && "R2_TEST_BUCKET",
    !testEndpoint && "SEED_TEST_R2_ENDPOINT",
    !testAccessKeyId && "SEED_TEST_R2_ACCESS_KEY_ID",
    !testSecretAccessKey && "SEED_TEST_R2_SECRET_ACCESS_KEY"
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(`Dry run requires test-only configuration: ${missing.join(", ")}.`);
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(new URL(testUri).pathname.replace(/^\/+/, ""));
  } catch {
    throw new Error("SEED_TEST_MONGODB_URI must be a valid MongoDB connection URL.");
  }
  if (!/test/i.test(databaseName) || !/\btest\b/i.test(testBucket)) {
    throw new Error("Dry-run database and bucket names must both clearly contain 'test'.");
  }

  process.env.MONGODB_URI = testUri;
  process.env.R2_ENDPOINT = testEndpoint;
  process.env.R2_ACCESS_KEY_ID = testAccessKeyId;
  process.env.R2_SECRET_ACCESS_KEY = testSecretAccessKey;
  process.env.R2_BUCKET = testBucket;
}

async function dryRunSeed() {
  configureDryRun();
  assertStorageEnvironment();

  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  if (await Project.countDocuments() || await StoredFile.countDocuments()) {
    throw new Error("Dry run requires an empty test database (no projects or file records).");
  }

  const checks = [];
  try {
    for (const project of defaultProjects) {
      for (const [fileName, kind] of [[project.sourceFile, "pdf"], [project.thumbnailFile, "image"]]) {
        const fullPath = path.join(seedDirectory, fileName);
        const original = await fs.readFile(fullPath);
        const prepared = await prepareUpload(original, path.basename(fileName));
        if (prepared.metadata.kind !== kind) {
          throw new Error(`${fileName} is not a valid ${kind} file.`);
        }
        const id = await saveBuffer(
          prepared.buffer,
          prepared.filename,
          prepared.metadata,
          prepared.thumbnailBuffer
        );
        checks.push({ id });
        const record = await StoredFile.findById(id).lean();
        if (!record || record.status !== "pending" || !record.uploadComplete
            || record.length !== prepared.buffer.length
            || record.metadata.mimeType !== prepared.metadata.mimeType
            || record.metadata.pageCount !== prepared.metadata.pageCount) {
          throw new Error(`R2 dry-run metadata verification failed for ${fileName}.`);
        }
        const storedObject = await getFileObject(record.key);
        const storedHash = createHash("sha256");
        for await (const chunk of storedObject.Body) storedHash.update(chunk);
        const expectedHash = createHash("sha256").update(prepared.buffer).digest("hex");
        if (storedHash.digest("hex") !== expectedHash) {
          throw new Error(`R2 dry-run content verification failed for ${fileName}.`);
        }
        if (record.thumbnailKey) {
          const thumbnail = await getFileObject(record.thumbnailKey);
          const thumbnailBytes = [];
          for await (const chunk of thumbnail.Body) thumbnailBytes.push(chunk);
          const savedThumbnail = Buffer.concat(thumbnailBytes);
          const expectedThumbnailHash = createHash("sha256").update(prepared.thumbnailBuffer).digest("hex");
          const savedThumbnailHash = createHash("sha256").update(savedThumbnail).digest("hex");
          if (savedThumbnail.length !== record.thumbnailLength || savedThumbnailHash !== expectedThumbnailHash) {
            throw new Error(`R2 dry-run thumbnail verification failed for ${fileName}.`);
          }
        }
      }
    }
    console.log(`Dry run verified ${checks.length} source files and their R2/MongoDB round trips.`);
  } finally {
    for (const check of checks) {
      await deleteFileIfUnreferenced(check.id);
    }
  }
}

async function seed() {
  const dryRun = process.argv.includes("--dry-run");
  if (dryRun) {
    return dryRunSeed();
  }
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
