import "dotenv/config";
import {
  GetObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import mongoose from "mongoose";
import {
  Admin,
  AppUpdate,
  Message,
  Project,
  Service,
  Settings,
  StoredFile,
  Testimonial
} from "../src/models.js";

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, "");
const serviceRoleKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucketName = "portfolio-assets";
const supabaseSmallFileLimit = 25 * 1024 * 1024;
const latestGithubApkUrl = "https://github.com/booom-gang/jones-portfolio/releases/latest/download/app-debug.apk";
const applyChanges = process.argv.includes("--apply");
const requiredEnvironment = [
  "MONGODB_URI",
  "R2_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "SUPABASE_URL"
];
const missingEnvironment = requiredEnvironment.filter((key) => !process.env[key]);

if (missingEnvironment.length) {
  throw new Error(`Missing required environment variables: ${missingEnvironment.join(", ")}.`);
}

if (!supabaseUrl || new URL(supabaseUrl).protocol !== "https:") {
  throw new Error("SUPABASE_URL must be a valid HTTPS URL.");
}
if (!serviceRoleKey) {
  throw new Error("Set SUPABASE_SECRET_KEY (recommended) or SUPABASE_SERVICE_ROLE_KEY in backend/.env.");
}

const supabaseHeaders = {
  apikey: serviceRoleKey,
  ...(serviceRoleKey.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${serviceRoleKey}` }),
  "Content-Type": "application/json"
};
const r2 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
  }
});

function objectId(value) {
  return value == null ? null : String(value).toLowerCase();
}

function jsonValue(value) {
  return JSON.parse(JSON.stringify(value));
}

async function requestSupabase(path, options = {}) {
  const response = await fetch(`${supabaseUrl}${path}`, {
    ...options,
    headers: {
      ...supabaseHeaders,
      ...options.headers
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase request failed (${response.status}): ${detail.slice(0, 1000)}`);
  }
  return response;
}

async function insertRows(table, rows, conflictColumn) {
  if (rows.length === 0) return;
  const query = `?on_conflict=${encodeURIComponent(conflictColumn)}`;
  await requestSupabase(`/rest/v1/${table}${query}`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows)
  });
}

async function objectToBuffer(object) {
  const chunks = [];
  for await (const chunk of object.Body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function copyR2ObjectToSupabase(key, contentType) {
  const object = await r2.send(new GetObjectCommand({
    Bucket: process.env.R2_BUCKET,
    Key: key
  }));
  const body = await objectToBuffer(object);
  if (body.length > supabaseSmallFileLimit) {
    throw new Error(`File ${key} exceeds the 25 MiB Supabase asset bucket limit.`);
  }
  const storagePath = key.split("/").map(encodeURIComponent).join("/");
  await requestSupabase(`/storage/v1/object/${bucketName}/${storagePath}`, {
    method: "POST",
    headers: {
      "Content-Type": contentType || "application/octet-stream",
      "x-upsert": "true"
    },
    body
  });
}

async function loadMigrationRows() {
  const [
    settings,
    services,
    projects,
    testimonials,
    messages,
    files,
    appUpdates,
    admins
  ] = await Promise.all([
    Settings.find().lean(),
    Service.find().sort({ order: 1, _id: 1 }).lean(),
    Project.find().sort({ order: 1, _id: 1 }).lean(),
    Testimonial.find().sort({ createdAt: 1, _id: 1 }).lean(),
    Message.find().sort({ createdAt: 1, _id: 1 }).lean(),
    StoredFile.find().sort({ createdAt: 1, _id: 1 }).lean(),
    AppUpdate.find().sort({ versionCode: 1 }).lean(),
    Admin.find().limit(2).lean()
  ]);

  if (admins.length > 1) {
    throw new Error("The MongoDB database contains more than one admin account; migration stopped.");
  }

  const storedFileIds = new Set(files.map((file) => objectId(file._id)));
  const latestAppVersionCode = Math.max(0, ...appUpdates.map((item) => item.versionCode));
  const fileRows = files.map((file) => {
    const useSupabase = ["pdf", "image"].includes(file.metadata?.kind)
      && file.length <= supabaseSmallFileLimit;
    return {
      id: objectId(file._id),
      object_key: useSupabase ? `files/${objectId(file._id)}/original` : file.key,
      filename: file.filename,
      length: file.length,
      thumbnail_key: useSupabase && file.thumbnailKey
        ? `files/${objectId(file._id)}/thumbnail`
        : file.thumbnailKey || null,
      thumbnail_length: file.thumbnailLength || 0,
      storage_provider: useSupabase ? "supabase" : "r2",
      status: file.status,
      upload_complete: file.uploadComplete,
      operation_lock_until: file.operationLockUntil || null,
      metadata: jsonValue(file.metadata),
      created_at: file.createdAt,
      updated_at: file.updatedAt
    };
  });

  return {
    settings: settings.map((item) => ({
      key: item.key,
      data: jsonValue(item),
      created_at: item.createdAt,
      updated_at: item.updatedAt
    })),
    services: services.map((item) => ({
      id: objectId(item._id),
      title: item.title,
      outcome: item.outcome,
      icon: item.icon,
      order_index: item.order,
      created_at: item.createdAt,
      updated_at: item.updatedAt
    })),
    projects: projects.map((item) => ({
      id: objectId(item._id),
      slug: item.slug,
      title: item.title,
      problem: item.problem,
      what_i_did: item.whatIDid,
      result: item.result,
      pdf_file_id: objectId(item.pdfFileId),
      thumbnail_file_id: objectId(item.thumbnailFileId),
      page_count: item.pageCount,
      file_size: item.fileSize,
      visible: item.visible,
      order_index: item.order,
      created_at: item.createdAt,
      updated_at: item.updatedAt
    })),
    testimonials: testimonials.map((item) => ({
      id: objectId(item._id),
      quote: item.quote,
      name: item.name,
      role: item.role,
      approved: item.approved,
      created_at: item.createdAt,
      updated_at: item.updatedAt
    })),
    messages: messages.map((item) => ({
      id: objectId(item._id),
      name: item.name,
      email: item.email,
      message: item.message,
      read: item.read,
      created_at: item.createdAt,
      updated_at: item.updatedAt
    })),
    files,
    fileRows,
    appUpdates: appUpdates.map((item) => {
      const apkFileId = objectId(item.apkFileId);
      const hasStoredApk = apkFileId && storedFileIds.has(apkFileId);
      const absoluteApkUrl = /^https?:\/\//i.test(item.apkUrl || "") ? item.apkUrl : "";
      return {
        version_code: item.versionCode,
        version_name: item.versionName,
        release_notes: item.releaseNotes,
        force_update: item.forceUpdate,
        apk_file_id: hasStoredApk ? apkFileId : null,
        apk_url: absoluteApkUrl || (hasStoredApk ? item.apkUrl : (
          item.versionCode === latestAppVersionCode ? latestGithubApkUrl : ""
        )),
        created_at: item.createdAt,
        updated_at: item.updatedAt
      };
    }),
    admin: admins[0] ? [{
      id: "main",
      email: admins[0].email,
      password_hash: admins[0].passwordHash,
      failed_login_attempts: admins[0].failedLoginAttempts || 0,
      lock_until: admins[0].lockUntil || null,
      last_login_at: admins[0].lastLoginAt || null,
      updated_at: admins[0].updatedAt
    }] : []
  };
}

async function migrate() {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  try {
    const schemaCheck = await requestSupabase("/rest/v1/settings?select=key&limit=1");
    await schemaCheck.arrayBuffer();
    const rows = await loadMigrationRows();
    const assetFiles = rows.fileRows.filter((file) => file.storage_provider === "supabase");
    const retainedR2Files = rows.fileRows.filter((file) => file.storage_provider === "r2");
    const counts = {
      settings: rows.settings.length,
      services: rows.services.length,
      projects: rows.projects.length,
      testimonials: rows.testimonials.length,
      messages: rows.messages.length,
      files: rows.files.length,
      smallFilesToCopy: assetFiles.length,
      largeFilesKeptInR2: retainedR2Files.length,
      appUpdates: rows.appUpdates.length,
      appUpdatesWithoutStoredFile: rows.appUpdates.filter((update) => !update.apk_file_id).length,
      admin: rows.admin.length
    };
    console.log(`${applyChanges ? "Applying" : "Dry run"} migration: ${JSON.stringify(counts, null, 2)}`);
    if (!applyChanges) {
      console.log("No data was changed. Run with --apply only after applying the Supabase SQL migration.");
      return;
    }

    for (const [index, file] of rows.files.entries()) {
      const target = rows.fileRows[index];
      if (target.storage_provider !== "supabase") continue;
      await copyR2ObjectToSupabase(file.key, file.metadata?.mimeType);
      if (file.thumbnailKey) {
        await copyR2ObjectToSupabase(file.thumbnailKey, "image/webp");
      }
    }

    await insertRows("stored_files", rows.fileRows, "id");
    await insertRows("settings", rows.settings, "key");
    await insertRows("services", rows.services, "id");
    await insertRows("projects", rows.projects, "id");
    await insertRows("testimonials", rows.testimonials, "id");
    await insertRows("messages", rows.messages, "id");
    await insertRows("app_updates", rows.appUpdates, "version_code");
    await insertRows("admin_credentials", rows.admin, "id");
    console.log("Supabase import finished. MongoDB and R2 were not modified.");
  } finally {
    await mongoose.disconnect();
  }
}

migrate().catch((error) => {
  console.error("Supabase migration failed:", error.message);
  process.exitCode = 1;
});
