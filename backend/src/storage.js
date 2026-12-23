import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import mongoose from "mongoose";
import { AppRelease, Project, Settings, StoredFile } from "./models.js";
import { HttpError } from "./errors.js";

const requiredR2Settings = ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"];
const pendingFileLifetimeMs = 24 * 60 * 60 * 1000;
const fileOperationLockMs = 5 * 60 * 1000;
const r2FreeTierBytes = 10_000_000_000;
let client;

export function assertStorageEnvironment(environment = process.env) {
  const missing = requiredR2Settings.filter((key) => !environment[key]);
  if (missing.length) {
    throw new Error(`Missing required R2 environment variables: ${missing.join(", ")}.`);
  }
  let endpoint;
  try {
    endpoint = new URL(environment.R2_ENDPOINT);
  } catch {
    throw new Error("R2_ENDPOINT must be a valid HTTPS URL.");
  }
  if (endpoint.protocol !== "https:") {
    throw new Error("R2_ENDPOINT must be a valid HTTPS URL.");
  }
}

function getClient() {
  if (!client) {
    assertStorageEnvironment();
    client = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
      }
    });
  }
  return client;
}

function getBucketName() {
  assertStorageEnvironment();
  return process.env.R2_BUCKET;
}

async function deleteObject(key) {
  if (!key) return;
  await getClient().send(new DeleteObjectCommand({
    Bucket: getBucketName(),
    Key: key
  }));
}

export async function saveBuffer(buffer, filename, metadata, thumbnailBuffer = null) {
  const fileId = new mongoose.Types.ObjectId();
  const key = fileId.toHexString();
  const thumbnailKey = thumbnailBuffer ? `${key}-thumbnail` : null;
  const bucket = getBucketName();
  const uploadedKeys = [];

  try {
    await getClient().send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentLength: buffer.length,
      ContentType: metadata.mimeType
    }));
    uploadedKeys.push(key);

    if (thumbnailBuffer) {
      await getClient().send(new PutObjectCommand({
        Bucket: bucket,
        Key: thumbnailKey,
        Body: thumbnailBuffer,
        ContentLength: thumbnailBuffer.length,
        ContentType: "image/webp"
      }));
      uploadedKeys.push(thumbnailKey);
    }

    await StoredFile.create({
      _id: fileId,
      key,
      filename,
      length: buffer.length,
      thumbnailKey,
      thumbnailLength: thumbnailBuffer?.length || 0,
      metadata,
      status: "pending",
      uploadComplete: true
    });
    return fileId;
  } catch (error) {
    const cleanupErrors = [];
    for (const uploadedKey of uploadedKeys.reverse()) {
      try {
        await deleteObject(uploadedKey);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    if (cleanupErrors.length) {
      throw new AggregateError(
        [error, ...cleanupErrors],
        "The upload failed and one or more R2 objects could not be cleaned up."
      );
    }
    throw error;
  }
}

export async function saveAppRelease(buffer, release) {
  const key = `app-releases/${release.versionCode}/${new mongoose.Types.ObjectId().toHexString()}.apk`;
  const filename = `jones-portfolio-v${release.versionName}.apk`;
  await getClient().send(new PutObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    Body: buffer,
    ContentLength: buffer.length,
    ContentType: "application/vnd.android.package-archive",
    ContentDisposition: `attachment; filename="${filename}"`
  }));

  try {
    return await AppRelease.create({
      ...release,
      key,
      length: buffer.length
    });
  } catch (error) {
    try {
      await deleteObject(key);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "App release save failed and its uploaded APK could not be cleaned up."
      );
    }
    throw error;
  }
}

export async function createPresignedVideoUpload({ filename, mimeType, length }) {
  const fileId = new mongoose.Types.ObjectId();
  const key = fileId.toHexString();
  const bucket = getBucketName();
  await StoredFile.create({
    _id: fileId,
    key,
    filename,
    length,
    metadata: {
      kind: "video",
      mimeType,
      pageCount: null,
      originalName: filename
    },
    status: "pending",
    uploadComplete: false
  });

  try {
    const uploadUrl = await getSignedUrl(
      getClient(),
      new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mimeType }),
      { expiresIn: 15 * 60 }
    );
    return { fileId, key, uploadUrl };
  } catch (error) {
    await StoredFile.deleteOne({ _id: fileId });
    throw error;
  }
}

export async function confirmPresignedVideoUpload(id) {
  const file = await StoredFile.findOne({
    _id: id,
    "metadata.kind": "video",
    status: "pending",
    uploadComplete: false
  });
  if (!file) return null;

  let head;
  try {
    head = await getClient().send(new HeadObjectCommand({
      Bucket: getBucketName(),
      Key: file.key
    }));
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404 || error?.name === "NotFound" || error?.name === "NoSuchKey") {
      throw new HttpError(422, "The video upload was not found in storage. Upload it again and confirm.");
    }
    throw error;
  }
  if (head.ContentLength !== file.length || head.ContentType !== file.metadata.mimeType) {
    await deleteFileIfUnreferenced(file._id);
    throw new HttpError(422, "The uploaded video does not match its confirmed size and type.");
  }

  file.uploadComplete = true;
  try {
    await file.save();
  } catch (databaseError) {
    try {
      await deleteFileIfUnreferenced(file._id);
    } catch (cleanupError) {
      throw new AggregateError(
        [databaseError, cleanupError],
        "Video confirmation failed in MongoDB and its R2 object could not be cleaned up."
      );
    }
    throw databaseError;
  }
  return file;
}

export async function reserveFilesForAttachment(ids) {
  const validIds = [...new Set(ids.filter(Boolean).map(String))]
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  if (!validIds.length) return null;

  const lease = new Date(Date.now() + fileOperationLockMs);
  const reserved = [];
  for (const id of validIds) {
    const file = await StoredFile.findOneAndUpdate(
      {
        _id: id,
        uploadComplete: true,
        $or: [
          { operationLockUntil: null },
          { operationLockUntil: { $exists: false } },
          { operationLockUntil: { $lte: new Date() } }
        ]
      },
      { $set: { operationLockUntil: lease } },
      { new: true }
    ).select("_id");
    if (!file) {
      await StoredFile.updateMany(
        { _id: { $in: reserved }, operationLockUntil: lease },
        { $unset: { operationLockUntil: "" } }
      );
      throw new HttpError(409, "A file is being cleaned up or is not ready to attach. Upload it again.");
    }
    reserved.push(id);
  }
  return lease;
}

export async function markFilesAttached(ids, lease = null) {
  const validIds = [...new Set(ids.filter(Boolean).map(String))]
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  if (!validIds.length) return;
  const filter = { _id: { $in: validIds }, uploadComplete: true };
  if (lease) {
    filter.operationLockUntil = lease;
  } else {
    filter.$or = [
      { operationLockUntil: null },
      { operationLockUntil: { $exists: false } },
      { operationLockUntil: { $lte: new Date() } }
    ];
  }
  const result = await StoredFile.updateMany(
    filter,
    { $set: { status: "attached" }, $unset: { operationLockUntil: "" } }
  );
  if (lease && result.matchedCount !== validIds.length) {
    throw new HttpError(409, "File attachment could not be completed. Please retry.");
  }
}

export async function releaseFileReservations(ids, lease) {
  if (!lease) return;
  for (const id of new Set(ids.filter(Boolean).map(String))) {
    if (!mongoose.isValidObjectId(id)) continue;
    const file = await StoredFile.findOne({ _id: id, operationLockUntil: lease }).lean();
    if (!file) continue;
    if (await isFileReferenced(file._id)) {
      await StoredFile.updateOne(
        { _id: file._id, operationLockUntil: lease },
        { $set: { status: "attached" }, $unset: { operationLockUntil: "" } }
      );
    } else {
      await StoredFile.updateOne(
        { _id: file._id, operationLockUntil: lease },
        { $set: { status: "pending" }, $unset: { operationLockUntil: "" } }
      );
      await deleteFileIfUnreferenced(file._id);
    }
  }
}

export async function isFileReferenced(id) {
  const objectId = new mongoose.Types.ObjectId(id);
  const [project, settings] = await Promise.all([
    Project.exists({ $or: [{ pdfFileId: objectId }, { thumbnailFileId: objectId }] }),
    Settings.exists({ $or: [{ headshotFileId: objectId }, { videoFileId: objectId }] })
  ]);
  return Boolean(project || settings);
}

export async function deleteFileIfUnreferenced(id, { pendingBefore = null } = {}) {
  if (!id) return { deleted: false, referenced: false, bytes: 0 };
  const now = new Date();
  const lockUntil = new Date(now.getTime() + fileOperationLockMs);
  const filter = {
    _id: id,
    $or: [
      { operationLockUntil: null },
      { operationLockUntil: { $exists: false } },
      { operationLockUntil: { $lte: now } }
    ]
  };
  if (pendingBefore) {
    filter.status = "pending";
    filter.createdAt = { $lte: pendingBefore };
  }
  const file = await StoredFile.findOneAndUpdate(
    filter,
    { $set: { operationLockUntil: lockUntil } },
    { new: true }
  ).lean();
  if (!file) {
    return {
      deleted: false,
      referenced: false,
      locked: Boolean(await StoredFile.exists({ _id: id })),
      bytes: 0
    };
  }

  let deleted = false;
  try {
    if (await isFileReferenced(file._id)) {
      if (file.status !== "attached") {
        await StoredFile.updateOne(
          { _id: file._id, operationLockUntil: lockUntil },
          { $set: { status: "attached" }, $unset: { operationLockUntil: "" } }
        );
      } else {
        await StoredFile.updateOne(
          { _id: file._id, operationLockUntil: lockUntil },
          { $unset: { operationLockUntil: "" } }
        );
      }
      return { deleted: false, referenced: true, locked: false, bytes: 0 };
    }

    await deleteObject(file.key);
    await deleteObject(file.thumbnailKey);
    const result = await StoredFile.deleteOne({ _id: file._id, operationLockUntil: lockUntil });
    deleted = result.deletedCount === 1;
    return {
      deleted,
      referenced: false,
      locked: false,
      bytes: deleted ? file.length + (file.thumbnailLength || 0) : 0
    };
  } finally {
    if (!deleted) {
      await StoredFile.updateOne(
        { _id: file._id, operationLockUntil: lockUntil },
        { $unset: { operationLockUntil: "" } }
      );
    }
  }
}

export async function cleanupPendingFiles(now = new Date()) {
  const cutoff = new Date(now.getTime() - pendingFileLifetimeMs);
  const pendingFiles = await StoredFile.find({
    status: "pending",
    createdAt: { $lte: cutoff }
  }).select("_id").lean();

  const result = { scanned: pendingFiles.length, deletedCount: 0, deletedBytes: 0, retainedCount: 0 };
  for (const file of pendingFiles) {
    const deletion = await deleteFileIfUnreferenced(file._id, { pendingBefore: cutoff });
    if (deletion.deleted) {
      result.deletedCount += 1;
      result.deletedBytes += deletion.bytes;
    } else {
      result.retainedCount += 1;
    }
  }
  return result;
}

export async function reconcileFileStatuses() {
  await StoredFile.updateMany(
    { status: { $exists: false } },
    { $set: { status: "pending", uploadComplete: true } }
  );
  const [projects, settings] = await Promise.all([
    Project.find().select("pdfFileId thumbnailFileId").lean(),
    Settings.findOne({ key: "main" }).select("headshotFileId videoFileId").lean()
  ]);
  const referencedIds = projects.flatMap((project) => [project.pdfFileId, project.thumbnailFileId]);
  if (settings) referencedIds.push(settings.headshotFileId, settings.videoFileId);
  const normalizedIds = [...new Set(referencedIds.filter(Boolean).map(String))]
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  await StoredFile.updateMany(
    {
      status: "attached",
      _id: { $nin: normalizedIds },
      $or: [
        { operationLockUntil: null },
        { operationLockUntil: { $exists: false } },
        { operationLockUntil: { $lte: new Date() } }
      ]
    },
    { $set: { status: "pending" } }
  );
  await markFilesAttached(referencedIds);
}

export async function getR2StorageUsage() {
  const [[fileResult], [releaseResult]] = await Promise.all([
    StoredFile.aggregate([
      {
        $group: {
          _id: null,
          usedBytes: {
            $sum: { $add: ["$length", { $ifNull: ["$thumbnailLength", 0] }] }
          },
          fileCount: { $sum: 1 }
        }
      }
    ]),
    AppRelease.aggregate([
      {
        $group: {
          _id: null,
          usedBytes: { $sum: "$length" },
          fileCount: { $sum: 1 }
        }
      }
    ])
  ]);
  const usedBytes = (fileResult?.usedBytes || 0) + (releaseResult?.usedBytes || 0);
  const fileCount = (fileResult?.fileCount || 0) + (releaseResult?.fileCount || 0);
  return {
    usedBytes,
    fileCount,
    freeTierLimitBytes: r2FreeTierBytes,
    percentUsed: Math.min(100, (usedBytes / r2FreeTierBytes) * 100)
  };
}

export async function getFileObject(key, range) {
  const response = await getClient().send(new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ...(range ? { Range: range } : {})
  }));
  if (!response.Body || typeof response.Body.pipe !== "function") {
    throw new Error("R2 did not return a readable file stream.");
  }
  return response;
}
