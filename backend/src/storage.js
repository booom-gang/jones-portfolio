import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import mongoose from "mongoose";
import { StoredFile } from "./models.js";

const requiredR2Settings = ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"];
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

export async function saveBuffer(buffer, filename, metadata) {
  const fileId = new mongoose.Types.ObjectId();
  const key = fileId.toHexString();
  const bucket = getBucketName();

  await getClient().send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentLength: buffer.length,
    ContentType: metadata.mimeType
  }));

  try {
    await StoredFile.create({
      _id: fileId,
      key,
      filename,
      length: buffer.length,
      metadata
    });
  } catch (databaseError) {
    try {
      await getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    } catch (cleanupError) {
      throw new AggregateError(
        [databaseError, cleanupError],
        "R2 stored the file, but its metadata save and cleanup both failed."
      );
    }
    throw databaseError;
  }

  return fileId;
}

export async function deleteFile(id) {
  if (!id) return;
  const file = await StoredFile.findById(id).lean();
  if (!file) return;

  await getClient().send(new DeleteObjectCommand({
    Bucket: getBucketName(),
    Key: file.key
  }));
  await StoredFile.deleteOne({ _id: file._id });
}

export async function fileStream(key) {
  const response = await getClient().send(new GetObjectCommand({
    Bucket: getBucketName(),
    Key: key
  }));
  if (!response.Body || typeof response.Body.pipe !== "function") {
    throw new Error("R2 did not return a readable file stream.");
  }
  return response.Body;
}
