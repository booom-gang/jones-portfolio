import { createClient } from "npm:@supabase/supabase-js@2";
import bcrypt from "npm:bcryptjs@2.4.3";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client
} from "npm:@aws-sdk/client-s3";
import { getSignedUrl } from "npm:@aws-sdk/s3-request-presigner";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const encodedSecretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
let secretKeys: Record<string, unknown> = {};
if (encodedSecretKeys) {
  try {
    secretKeys = JSON.parse(encodedSecretKeys);
  } catch {
    throw new Error("SUPABASE_SECRET_KEYS is not valid JSON.");
  }
}
const serviceRoleKey = (typeof secretKeys.default === "string" && secretKeys.default)
  || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("SUPABASE_URL and an Edge Function secret key are required.");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});
const assetBucket = "portfolio-assets";
const maxPdfBytes = 10 * 1024 * 1024;
const maxImageBytes = 25 * 1024 * 1024;
const maxVideoBytes = 250 * 1024 * 1024;
const maxApkBytes = 100 * 1024 * 1024;
const videoMimeTypes = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const imageMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const allowedOrigins = new Set([
  "https://booom-gang.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173"
]);

class ApiError extends Error {
  status: number;
  details: unknown[];

  constructor(status: number, message: string, details: unknown[] = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function headersFor(request: Request): Headers {
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Password, Range, apikey",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin"
  });
  const origin = request.headers.get("origin");
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

function json(request: Request, value: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = headersFor(request);
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (extraHeaders) new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return new Response(JSON.stringify(value), { status, headers });
}

function noContent(request: Request, status = 204): Response {
  return new Response(null, { status, headers: headersFor(request) });
}

function throwDatabaseError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "A JSON object is required.");
    }
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "The request body must be valid JSON.");
  }
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validId(value: string): boolean {
  return /^[a-f0-9]{24}$/i.test(value);
}

function safeFileName(value: unknown): string {
  const base = String(value || "upload")
    .replace(/\.[^.]+$/, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return base || "upload";
}

function settingsFromRow(row: Record<string, unknown> | null): Record<string, unknown> | null {
  return row?.data as Record<string, unknown> | null || null;
}

function serviceToApi(row: Record<string, unknown>): Record<string, unknown> {
  return {
    _id: row.id,
    title: row.title,
    outcome: row.outcome,
    icon: row.icon,
    order: row.order_index,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    __v: 0
  };
}

function projectToApi(row: Record<string, unknown>): Record<string, unknown> {
  return {
    _id: row.id,
    slug: row.slug,
    title: row.title,
    problem: row.problem,
    whatIDid: row.what_i_did,
    result: row.result,
    pdfFileId: row.pdf_file_id,
    thumbnailFileId: row.thumbnail_file_id,
    pageCount: row.page_count,
    fileSize: row.file_size,
    visible: row.visible,
    order: row.order_index,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    __v: 0
  };
}

function testimonialToApi(row: Record<string, unknown>): Record<string, unknown> {
  return {
    _id: row.id,
    quote: row.quote,
    name: row.name,
    role: row.role,
    approved: row.approved,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    __v: 0
  };
}

function messageToApi(row: Record<string, unknown>): Record<string, unknown> {
  return {
    _id: row.id,
    name: row.name,
    email: row.email,
    message: row.message,
    read: row.read,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    __v: 0
  };
}

function getR2Client(): S3Client {
  const endpoint = Deno.env.get("R2_ENDPOINT");
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
  if (!endpoint || !accessKeyId || !secretAccessKey || !Deno.env.get("R2_BUCKET")) {
    throw new ApiError(503, "Large-file storage is not configured.");
  }
  return new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey }
  });
}

async function adminAccount(): Promise<Record<string, unknown>> {
  const { data, error } = await supabase
    .from("admin_credentials")
    .select("*")
    .eq("id", "main")
    .maybeSingle();
  throwDatabaseError(error);
  if (!data) throw new ApiError(503, "Admin access is not configured.");
  return data as Record<string, unknown>;
}

async function authorizeAdmin(request: Request): Promise<Record<string, unknown>> {
  const password = request.headers.get("x-admin-password");
  if (!password || password.length > 200) {
    throw new ApiError(401, "Enter the admin password to continue.");
  }
  const admin = await adminAccount();
  const lockUntil = admin.lock_until ? new Date(String(admin.lock_until)) : null;
  if (lockUntil && lockUntil > new Date()) {
    throw new ApiError(423, "Too many unsuccessful attempts. Try again in 15 minutes.");
  }
  const valid = await bcrypt.compare(password, String(admin.password_hash));
  if (!valid) {
    const attempts = lockUntil ? 0 : Number(admin.failed_login_attempts || 0);
    const nextAttempts = attempts + 1;
    const now = new Date();
    const { error } = await supabase.from("admin_credentials").update({
      failed_login_attempts: nextAttempts,
      lock_until: nextAttempts >= 5 ? new Date(now.getTime() + 15 * 60 * 1000).toISOString() : null,
      updated_at: now.toISOString()
    }).eq("id", "main");
    throwDatabaseError(error);
    if (nextAttempts >= 5) {
      throw new ApiError(423, "Too many unsuccessful attempts. Try again in 15 minutes.");
    }
    throw new ApiError(401, "Admin password is incorrect.");
  }
  const { error } = await supabase.from("admin_credentials").update({
    failed_login_attempts: 0,
    lock_until: null,
    last_login_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }).eq("id", "main");
  throwDatabaseError(error);
  return admin;
}

async function r2UploadUrl(key: string, contentType: string, size: number): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: Deno.env.get("R2_BUCKET"),
    Key: key,
    ContentType: contentType,
    ContentLength: size
  });
  return await getSignedUrl(getR2Client(), command, { expiresIn: 900 });
}

async function fileRow(id: string): Promise<Record<string, unknown> | null> {
  if (!validId(id)) return null;
  const { data, error } = await supabase.from("stored_files").select("*").eq("id", id.toLowerCase()).maybeSingle();
  throwDatabaseError(error);
  return data as Record<string, unknown> | null;
}

async function signFileUrl(file: Record<string, unknown>, variant: boolean, expiresIn: number): Promise<string> {
  const metadata = file.metadata as Record<string, unknown>;
  if (variant && metadata.kind !== "image") throw new ApiError(404, "File not found.");
  const thumbnailKey = variant ? file.thumbnail_key : null;
  const key = String(thumbnailKey || file.object_key);
  if (file.storage_provider === "supabase") {
    const { data, error } = await supabase.storage.from(assetBucket).createSignedUrl(key, expiresIn);
    throwDatabaseError(error);
    if (!data?.signedUrl) throw new Error("Supabase did not return a signed file URL.");
    return data.signedUrl;
  }
  return await getSignedUrl(getR2Client(), new GetObjectCommand({
    Bucket: Deno.env.get("R2_BUCKET"),
    Key: key
  }), { expiresIn });
}

async function isFileReferenced(id: string): Promise<boolean> {
  const [settingsResult, projectResult, updateResult] = await Promise.all([
    supabase.from("settings").select("data").eq("key", "main").maybeSingle(),
    supabase.from("projects").select("id").or(`pdf_file_id.eq.${id},thumbnail_file_id.eq.${id}`).limit(1),
    supabase.from("app_updates").select("version_code").eq("apk_file_id", id).limit(1)
  ]);
  throwDatabaseError(settingsResult.error);
  throwDatabaseError(projectResult.error);
  throwDatabaseError(updateResult.error);
  const settings = settingsFromRow(settingsResult.data as Record<string, unknown> | null);
  return settings?.headshotFileId === id || settings?.videoFileId === id
    || Boolean(projectResult.data?.length) || Boolean(updateResult.data?.length);
}

async function deleteFileObject(file: Record<string, unknown>): Promise<void> {
  const keys = [file.object_key, file.thumbnail_key].filter((key): key is string => typeof key === "string" && key.length > 0);
  if (file.storage_provider === "supabase") {
    const { error } = await supabase.storage.from(assetBucket).remove(keys);
    throwDatabaseError(error);
    return;
  }
  const client = getR2Client();
  for (const key of keys) {
    await client.send(new DeleteObjectCommand({ Bucket: Deno.env.get("R2_BUCKET"), Key: key }));
  }
}

async function deleteUnreferencedFile(id: string): Promise<{ deleted: boolean; referenced: boolean }> {
  const file = await fileRow(id);
  if (!file) return { deleted: false, referenced: false };
  if (await isFileReferenced(id)) return { deleted: false, referenced: true };
  await deleteFileObject(file);
  const { error } = await supabase.from("stored_files").delete().eq("id", id);
  throwDatabaseError(error);
  return { deleted: true, referenced: false };
}

function signedSupabaseUploadUrl(signedUrl: string): string {
  if (/^https:\/\//i.test(signedUrl)) return signedUrl;
  return `${supabaseUrl}/storage/v1${signedUrl.startsWith("/") ? signedUrl : `/${signedUrl}`}`;
}

function validFileBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "application/pdf") {
    return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  }
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  }
  if (mimeType === "image/webp") {
    return bytes.length >= 12
      && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF"
      && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

async function createSmallFileUpload(body: Record<string, unknown>, request: Request): Promise<Response> {
  const filename = typeof body.filename === "string" ? body.filename : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
  const size = Number(body.size);
  const thumbnailSize = Number(body.thumbnailSize);
  const allowed = mimeType === "application/pdf" || imageMimeTypes.has(mimeType);
  const limit = mimeType === "application/pdf" ? maxPdfBytes : maxImageBytes;
  if (!filename || filename.length > 200 || !allowed || !Number.isInteger(size) || size < 1 || size > limit) {
    throw new ApiError(400, "Choose a PDF up to 10 MB or a JPG, PNG, or WebP image up to 25 MB.");
  }
  const kind = mimeType === "application/pdf" ? "pdf" : "image";
  if (kind === "image" && (!Number.isInteger(thumbnailSize) || thumbnailSize < 1 || thumbnailSize > 5 * 1024 * 1024)) {
    throw new ApiError(400, "The image preview could not be prepared. Choose another image.");
  }
  const extension = mimeType === "application/pdf" ? ".pdf"
    : mimeType === "image/jpeg" ? ".jpg"
    : mimeType === "image/png" ? ".png" : ".webp";
  const id = newId();
  const key = `files/${id}/original`;
  const thumbnailKey = kind === "image" ? `files/${id}/thumbnail` : null;
  const cleanName = `${safeFileName(filename)}${extension}`;
  const metadata = { kind, mimeType, pageCount: null, originalName: safeFileName(filename) };
  const now = new Date().toISOString();
  const { error: insertError } = await supabase.from("stored_files").insert({
    id,
    object_key: key,
    filename: cleanName,
    length: size,
    thumbnail_key: thumbnailKey,
    thumbnail_length: kind === "image" ? thumbnailSize : 0,
    storage_provider: "supabase",
    status: "pending",
    upload_complete: false,
    metadata,
    created_at: now,
    updated_at: now
  });
  throwDatabaseError(insertError);
  const { data, error } = await supabase.storage.from(assetBucket).createSignedUploadUrl(key, { upsert: false });
  if (error || !data?.signedUrl) {
    await supabase.from("stored_files").delete().eq("id", id);
    throw new Error(error?.message || "A signed upload URL could not be created.");
  }
  const thumbnailUpload = thumbnailKey
    ? await supabase.storage.from(assetBucket).createSignedUploadUrl(thumbnailKey, { upsert: false })
    : null;
  if (thumbnailUpload?.error || (thumbnailKey && !thumbnailUpload?.data?.signedUrl)) {
    await supabase.from("stored_files").delete().eq("id", id);
    throw new Error(thumbnailUpload?.error?.message || "A signed preview upload URL could not be created.");
  }
  const anonymousKey = Deno.env.get("SUPABASE_ANON_KEY");
  return json(request, {
    file: { id, name: cleanName, kind, mimeType, pageCount: null, size, status: "pending" },
    uploadUrl: signedSupabaseUploadUrl(data.signedUrl),
    ...(thumbnailUpload?.data?.signedUrl ? { thumbnailUploadUrl: signedSupabaseUploadUrl(thumbnailUpload.data.signedUrl) } : {}),
    method: "POST",
    headers: {
      "Content-Type": mimeType,
      "x-upsert": "false",
      ...(anonymousKey ? { apikey: anonymousKey } : {})
    }
  }, 201);
}

async function confirmSmallFileUpload(id: string, request: Request): Promise<Response> {
  const file = await fileRow(id);
  if (!file || file.storage_provider !== "supabase" || file.upload_complete) {
    throw new ApiError(404, "Pending file upload not found.");
  }
  const { data, error } = await supabase.storage.from(assetBucket).download(String(file.object_key));
  if (error || !data) throw new ApiError(404, "The uploaded file could not be found.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  const metadata = file.metadata as Record<string, unknown>;
  const mimeType = String(metadata.mimeType);
  const limit = mimeType === "application/pdf" ? maxPdfBytes : maxImageBytes;
  const invalidMain = bytes.length !== Number(file.length) || bytes.length < 1 || bytes.length > limit || !validFileBytes(bytes, mimeType);
  let thumbnailBytes: Uint8Array | null = null;
  if (file.thumbnail_key) {
    const { data: thumbnail, error: thumbnailError } = await supabase.storage.from(assetBucket).download(String(file.thumbnail_key));
    if (thumbnailError || !thumbnail) throw new ApiError(404, "The uploaded image preview could not be found.");
    thumbnailBytes = new Uint8Array(await thumbnail.arrayBuffer());
  }
  const invalidThumbnail = Boolean(file.thumbnail_key)
    && (!thumbnailBytes || thumbnailBytes.length !== Number(file.thumbnail_length)
      || thumbnailBytes.length < 1 || thumbnailBytes.length > 5 * 1024 * 1024
      || !validFileBytes(thumbnailBytes, "image/webp"));
  if (invalidMain || invalidThumbnail) {
    await supabase.storage.from(assetBucket).remove([String(file.object_key), ...(file.thumbnail_key ? [String(file.thumbnail_key)] : [])]);
    await supabase.from("stored_files").delete().eq("id", id);
    throw new ApiError(422, "The uploaded file did not match the selected PDF or image format.");
  }
  const now = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase.from("stored_files")
    .update({ upload_complete: true, updated_at: now }).eq("id", id).select("*").single();
  throwDatabaseError(updateError);
  return json(request, {
    file: {
      id: updated.id,
      name: updated.filename,
      kind: metadata.kind,
      mimeType,
      pageCount: metadata.pageCount,
      size: updated.length,
      status: updated.status
    }
  });
}

async function createR2Upload(
  filename: string,
  mimeType: string,
  size: number,
  kind: "video" | "apk",
  request: Request
): Promise<Response> {
  const id = newId();
  const extension = kind === "apk"
    ? ".apk"
    : mimeType === "video/mp4" ? ".mp4"
    : mimeType === "video/webm" ? ".webm" : ".mov";
  const cleanName = `${safeFileName(filename)}${extension}`;
  const key = id;
  const now = new Date().toISOString();
  const metadata = {
    kind,
    mimeType,
    originalName: safeFileName(filename),
    pageCount: null
  };
  const { error } = await supabase.from("stored_files").insert({
    id,
    object_key: key,
    filename: cleanName,
    length: size,
    thumbnail_key: null,
    thumbnail_length: 0,
    storage_provider: "r2",
    status: "pending",
    upload_complete: false,
    metadata,
    created_at: now,
    updated_at: now
  });
  throwDatabaseError(error);
  return json(request, {
    file: { id, name: cleanName, kind, mimeType, size, status: "pending" },
    uploadUrl: await r2UploadUrl(key, mimeType, size),
    headers: { "Content-Type": mimeType }
  }, 201);
}

async function confirmR2Upload(id: string): Promise<Record<string, unknown>> {
  const file = await fileRow(id);
  if (!file || file.storage_provider !== "r2" || file.upload_complete) {
    throw new ApiError(404, "Pending upload not found.");
  }
  const response = await getR2Client().send(new HeadObjectCommand({
    Bucket: Deno.env.get("R2_BUCKET"),
    Key: String(file.object_key)
  }));
  if (Number(response.ContentLength) !== Number(file.length)) {
    throw new ApiError(422, "The uploaded file size did not match the upload request.");
  }
  const { data, error } = await supabase.from("stored_files").update({
    upload_complete: true,
    updated_at: new Date().toISOString()
  }).eq("id", id).select("*").single();
  throwDatabaseError(error);
  return data as Record<string, unknown>;
}

function validContactNumber(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 32) return false;
  if (!value || (value.startsWith("[") && value.endsWith("]"))) return true;
  const digits = value.replace(/\D/g, "");
  return /^\+?[\d\s().-]+$/.test(value) && digits.length >= 7 && digits.length <= 15;
}

function validHttpsLink(value: unknown): boolean {
  if (typeof value !== "string" || value === "" || value.startsWith("[")) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function validSettings(value: Record<string, unknown>): boolean {
  const requiredText = ["name", "positioning", "email", "seoTitle", "seoDescription", "ndaText", "about"];
  const requiredLimits: Record<string, number> = {
    name: 120, positioning: 500, email: 254, seoTitle: 200, seoDescription: 320, ndaText: 500, about: 1500
  };
  if (!requiredText.every((key) => typeof value[key] === "string"
      && String(value[key]).trim().length > 0
      && String(value[key]).length <= requiredLimits[key])) return false;
  if (!String(value.email).startsWith("[") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value.email))) return false;
  if (!["phone", "whatsapp"].every((key) => value[key] === undefined || validContactNumber(value[key]))) return false;
  if (!["phone", "whatsapp"].every((key) => value[key] === undefined || String(value[key]).length <= 32)) return false;
  if (!validHttpsLink(value.linkedin) || !validHttpsLink(value.booking)) return false;
  const availability = value.availability as Record<string, unknown> | null;
  const communication = value.communication as Record<string, unknown> | null;
  const offer = value.offer as Record<string, unknown> | null;
  if (!availability || !communication || !offer) return false;
  if (!["hours", "overlap"].every((key) => typeof availability[key] === "string" && String(availability[key]).length <= 200)) return false;
  if (!["daily", "weekly", "responseTime"].every((key) => typeof communication[key] === "string" && String(communication[key]).length <= 500)) return false;
  const offerLimits: Record<string, number> = { title: 120, price: 120, slots: 240, text: 1000 };
  if (!Object.entries(offerLimits).every(([key, limit]) => typeof offer[key] === "string" && String(offer[key]).length <= limit)) return false;
  if (!Array.isArray(offer.includes) || !validateTextArray(offer.includes, 300)) return false;
  if (!validateTextArray(value.onboardingSteps, 500)
      || !validateTextArray(value.confidentiality, 500)
      || !validateTextArray(value.tools, 100)) return false;
  if (typeof value.videoEmbedUrl !== "string" || value.videoEmbedUrl.length > 500 || !validVideoUrl(value.videoEmbedUrl)) return false;
  const optionalLimits: Record<string, number> = { linkedin: 500, booking: 500 };
  if (!Object.entries(optionalLimits).every(([key, limit]) => typeof value[key] === "string" && String(value[key]).length <= limit)) return false;
  return true;
}

function validateTextArray(value: unknown, maxLength: number, maxItems = 40): boolean {
  return Array.isArray(value) && value.length <= maxItems
    && value.every((item) => typeof item === "string" && item.trim().length <= maxLength);
}

function validVideoUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const path = url.pathname.split("/").filter(Boolean);
    if (["www.youtube.com", "youtube.com"].includes(url.hostname)) {
      return (url.pathname === "/watch" && Boolean(url.searchParams.get("v")))
        || (["embed", "shorts"].includes(path[0]) && Boolean(path[1]));
    }
    if (url.hostname === "www.youtube-nocookie.com") return path[0] === "embed" && Boolean(path[1]);
    if (url.hostname === "player.vimeo.com") return path[0] === "video" && /^\d+$/.test(path[1] || "");
    if (["www.loom.com", "loom.com"].includes(url.hostname)) return ["embed", "share"].includes(path[0]) && Boolean(path[1]);
    return false;
  } catch {
    return false;
  }
}

function validService(value: Record<string, unknown>): boolean {
  return typeof value.title === "string" && value.title.trim().length > 0 && value.title.length <= 120
    && typeof value.outcome === "string" && value.outcome.trim().length > 0 && value.outcome.length <= 300
    && ["mail", "calendar", "plane", "notes", "search", "folder"].includes(String(value.icon))
    && Number.isInteger(Number(value.order)) && Number(value.order) >= 0;
}

function validProject(value: Record<string, unknown>): boolean {
  return typeof value.slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug) && value.slug.length <= 180
    && typeof value.title === "string" && value.title.trim().length > 0 && value.title.length <= 160
    && ["problem", "whatIDid", "result"].every((key) => typeof value[key] === "string" && String(value[key]).trim().length > 0 && String(value[key]).length <= 300)
    && typeof value.visible === "boolean"
    && Number.isInteger(Number(value.order)) && Number(value.order) >= 0;
}

function validTestimonial(value: Record<string, unknown>): boolean {
  return typeof value.quote === "string" && value.quote.trim().length > 0 && value.quote.length <= 1200
    && typeof value.name === "string" && value.name.trim().length > 0 && value.name.length <= 120
    && typeof value.role === "string" && value.role.trim().length > 0 && value.role.length <= 160
    && typeof value.approved === "boolean";
}

function validateOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins.has(origin)) throw new ApiError(403, "This request was not accepted.");
}

async function consumeRateLimit(request: Request, bucket: string, maximum: number): Promise<void> {
  const forwarded = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0].trim()
    || "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(forwarded));
  const keyHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const { data, error } = await supabase.rpc("consume_api_rate_limit", {
    p_bucket: bucket,
    p_key_hash: keyHash,
    p_max_requests: maximum,
    p_window_seconds: 900
  });
  throwDatabaseError(error);
  if (data !== true) throw new ApiError(429, bucket === "contact"
    ? "Too many messages were sent. Please try again later."
    : "Too many sign-in attempts. Try again later.");
}

async function publicContent(): Promise<Record<string, unknown>> {
  const [settingsResult, servicesResult, projectsResult, testimonialsResult, updateResult] = await Promise.all([
    supabase.from("settings").select("data").eq("key", "main").maybeSingle(),
    supabase.from("services").select("*").order("order_index").order("id"),
    supabase.from("projects").select("*").eq("visible", true).not("pdf_file_id", "is", null).order("order_index").order("id"),
    supabase.from("testimonials").select("*").eq("approved", true).order("created_at", { ascending: false }),
    supabase.from("app_updates").select("*").order("version_code", { ascending: false }).limit(1).maybeSingle()
  ]);
  for (const result of [settingsResult, servicesResult, projectsResult, testimonialsResult, updateResult]) {
    throwDatabaseError(result.error);
  }
  const settings = settingsFromRow(settingsResult.data as Record<string, unknown> | null);
  if (!settings) throw new ApiError(503, "Portfolio setup is incomplete. Sign in at /admin to add your site settings.");
  const update = updateResult.data as Record<string, unknown> | null;
  return {
    settings,
    services: (servicesResult.data || []).map((row) => serviceToApi(row as Record<string, unknown>)),
    projects: (projectsResult.data || []).map((row) => {
      const project = projectToApi(row as Record<string, unknown>);
      return {
        ...project,
        pdfUrl: `/api/files/${project.pdfFileId}`,
        thumbnailUrl: project.thumbnailFileId ? `/api/files/${project.thumbnailFileId}?variant=thumbnail` : null
      };
    }),
    testimonials: (testimonialsResult.data || []).map((row) => testimonialToApi(row as Record<string, unknown>)),
    appUpdate: update ? {
      versionCode: update.version_code,
      versionName: update.version_name,
      apkUrl: update.apk_url || (update.apk_file_id ? `/api/files/${update.apk_file_id}` : ""),
      releaseNotes: update.release_notes,
      forceUpdate: update.force_update
    } : null
  };
}

async function publicAppVersion(): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from("app_updates")
    .select("*").order("version_code", { ascending: false }).limit(1).maybeSingle();
  throwDatabaseError(error);
  if (!data) return { versionCode: 0, versionName: "1.0.0", apkUrl: "", releaseNotes: "", forceUpdate: false };
  return {
    versionCode: data.version_code,
    versionName: data.version_name,
    apkUrl: data.apk_url || (data.apk_file_id ? `/api/files/${data.apk_file_id}` : ""),
    releaseNotes: data.release_notes,
    forceUpdate: data.force_update
  };
}

async function contact(request: Request): Promise<Response> {
  await consumeRateLimit(request, "contact", 5);
  const body = await readJson(request);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (body.companyWebsite) throw new ApiError(400, "This message could not be accepted.");
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || !message || message.length > 5000) {
    throw new ApiError(400, "Enter a valid name, email address, and message.");
  }
  const { error } = await supabase.from("messages").insert({
    id: newId(),
    name,
    email,
    message
  });
  throwDatabaseError(error);
  const mailSettings = ["RESEND_API_KEY", "CONTACT_FROM", "CONTACT_TO"];
  const configured = mailSettings.filter((key) => Deno.env.get(key));
  if (configured.length > 0 && configured.length < mailSettings.length) {
    return json(request, {
      error: "Your message was saved, but email notifications are incompletely configured. Please use the direct email link for urgent matters.",
      messageSaved: true
    }, 503);
  }
  if (configured.length === mailSettings.length) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: Deno.env.get("CONTACT_FROM"),
          to: Deno.env.get("CONTACT_TO"),
          reply_to: email,
          subject: `Portfolio enquiry from ${name}`,
          text: message
        })
      });
      if (response.ok) return json(request, { message: "Thank you. Your message has been received." }, 201);
      console.error("Contact message email notification failed:", response.status);
    } catch (error) {
      console.error("Contact message email notification failed:", error instanceof Error ? error.message : "Network error");
    }
    return json(request, {
      message: "Your message was saved, but the email alert could not be sent. Please email directly if your request is urgent.",
      messageSaved: true
    }, 201);
  }
  return json(request, { message: "Thank you. Your message has been received." }, 201);
}

async function serveFile(request: Request, id: string, isAdmin: boolean): Promise<Response> {
  const file = await fileRow(id);
  if (!file || !file.upload_complete || file.status !== "attached") {
    throw new ApiError(404, "File not found.");
  }
  const metadata = file.metadata as Record<string, unknown>;
  const allowedTypes = [
    "application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4",
    "video/webm", "video/quicktime", "application/vnd.android.package-archive",
    "application/octet-stream"
  ];
  if (!allowedTypes.includes(String(metadata.mimeType))) throw new ApiError(415, "This file type cannot be served.");
  const variant = new URL(request.url).searchParams.get("variant") === "thumbnail";
  if (variant && metadata.kind !== "image") throw new ApiError(404, "File not found.");
  if (!isAdmin && !(await isFileReferenced(id))) throw new ApiError(404, "File not found.");
  const location = await signFileUrl(file, variant, isAdmin ? 300 : 86_400);
  const headers = headersFor(request);
  headers.set("Location", location);
  headers.set("Cache-Control", isAdmin ? "private, no-store" : "public, max-age=300");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(null, {
    status: 302,
    headers
  });
}

Deno.serve(async (request: Request): Promise<Response> => {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return noContent(request);
  try {
    validateOrigin(request);
    const url = new URL(request.url);
    let path = url.pathname.replace(/^\/functions\/v1\/api/, "") || "/";
    if (path.startsWith("/api/")) path = path.slice(4);
    if (path === "/health" && method === "GET") return json(request, { status: "ok", commit: null });
    if (path === "/content" && method === "GET") {
      return json(request, await publicContent(), 200, { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" });
    }
    if (path === "/app-version" && method === "GET") return json(request, await publicAppVersion());
    if (path === "/contact" && method === "POST") return await contact(request);

    const fileMatch = path.match(/^\/files\/([a-f0-9]{24})$/i);
    if (fileMatch && method === "GET") return await serveFile(request, fileMatch[1], false);

    const login = path === "/admin/login" && method === "POST";
    if (login) {
      await consumeRateLimit(request, "admin-login", 5);
      const body = await readJson(request);
      if (typeof body.password !== "string" || body.password.length < 1 || body.password.length > 200) {
        throw new ApiError(400, "Enter the admin password to continue.");
      }
      const credentials = new Headers(request.headers);
      credentials.set("X-Admin-Password", body.password);
      const admin = await authorizeAdmin(new Request(request.url, { method: "GET", headers: credentials }));
      return json(request, { admin: { email: admin.email } });
    }

    if (path.startsWith("/admin/")) await authorizeAdmin(request);
    return await handleAdmin(request, path, method);
  } catch (error) {
    if (error instanceof ApiError) {
      return json(request, {
        error: error.message,
        ...(error.details.length ? { details: error.details } : {})
      }, error.status);
    }
    console.error("Supabase API request failed:", error instanceof Error ? error.message : "Unknown error");
    return json(request, { error: "The request could not be completed. Please try again." }, 500);
  }
});

async function handleAdmin(request: Request, path: string, method: string): Promise<Response> {
  if (!path.startsWith("/admin/")) return json(request, { error: "API route not found." }, 404);

  if (path === "/admin/settings" && method === "GET") {
    const { data, error } = await supabase.from("settings").select("data").eq("key", "main").maybeSingle();
    throwDatabaseError(error);
    if (!data?.data) throw new ApiError(503, "Portfolio settings have not been migrated.");
    return json(request, { settings: data.data, configured: true });
  }

  if (path === "/admin/settings" && method === "PUT") {
    const body = await readJson(request);
    if (!validSettings(body)) throw new ApiError(400, "Settings are incomplete or contain invalid values.");
    const { data: currentRow, error: currentError } = await supabase.from("settings")
      .select("data,created_at").eq("key", "main").maybeSingle();
    throwDatabaseError(currentError);
    const current = settingsFromRow(currentRow as Record<string, unknown> | null) || {};
    for (const [field, expectedKind] of [["headshotFileId", "image"], ["videoFileId", "video"]] as const) {
      const fileId = body[field];
      if (fileId == null || fileId === "") {
        body[field] = null;
        continue;
      }
      if (typeof fileId !== "string" || !validId(fileId)) throw new ApiError(400, `${field} is invalid.`);
      const file = await fileRow(fileId);
      if (!file || !file.upload_complete || (file.metadata as Record<string, unknown>).kind !== expectedKind) {
        throw new ApiError(400, `${field} must reference a completed ${expectedKind} upload.`);
      }
    }
    const now = new Date().toISOString();
    const clean = { ...body };
    for (const field of ["_id", "__v", "createdAt", "updatedAt", "key"]) delete clean[field];
    const settings = {
      ...current,
      ...clean,
      _id: current._id || newId(),
      key: "main",
      createdAt: current.createdAt || now,
      updatedAt: now,
      __v: 0
    };
    const { error } = await supabase.from("settings").upsert({
      key: "main",
      data: settings,
      created_at: currentRow?.created_at || now,
      updated_at: now
    }, { onConflict: "key" });
    throwDatabaseError(error);
    const nextFiles = [settings.headshotFileId, settings.videoFileId].filter((id): id is string => typeof id === "string");
    if (nextFiles.length) {
      const { error: attachError } = await supabase.from("stored_files")
        .update({ status: "attached", updated_at: now }).in("id", nextFiles);
      throwDatabaseError(attachError);
    }
    const oldFiles = [current.headshotFileId, current.videoFileId].filter((id): id is string => typeof id === "string");
    for (const id of oldFiles) await deleteUnreferencedFile(id);
    return json(request, { settings });
  }

  if (path === "/admin/services" && method === "GET") {
    const { data, error } = await supabase.from("services").select("*").order("order_index").order("id");
    throwDatabaseError(error);
    return json(request, { services: (data || []).map((row) => serviceToApi(row)) });
  }

  if (path === "/admin/services" && method === "POST") {
    const body = await readJson(request);
    if (!validService(body)) throw new ApiError(400, "Service title, outcome, icon, or order is invalid.");
    const now = new Date().toISOString();
    const { data, error } = await supabase.from("services").insert({
      id: newId(),
      title: String(body.title).trim(),
      outcome: String(body.outcome).trim(),
      icon: body.icon,
      order_index: Number(body.order),
      created_at: now,
      updated_at: now
    }).select("*").single();
    throwDatabaseError(error);
    return json(request, { service: serviceToApi(data) }, 201);
  }

  if (path === "/admin/services/reorder" && method === "PUT") {
    const body = await readJson(request);
    if (!Array.isArray(body.ids) || !body.ids.every((id) => typeof id === "string" && validId(id))) {
      throw new ApiError(400, "Provide a list of valid service IDs.");
    }
    await Promise.all(body.ids.map(async (id, order) => {
      const { error } = await supabase.from("services")
        .update({ order_index: order, updated_at: new Date().toISOString() }).eq("id", id);
      throwDatabaseError(error);
    }));
    const { data, error } = await supabase.from("services").select("*").order("order_index").order("id");
    throwDatabaseError(error);
    return json(request, { services: (data || []).map((row) => serviceToApi(row)) });
  }

  const serviceMatch = path.match(/^\/admin\/services\/([a-f0-9]{24})$/i);
  if (serviceMatch && method === "PUT") {
    const body = await readJson(request);
    if (!validService(body)) throw new ApiError(400, "Service title, outcome, icon, or order is invalid.");
    const { data, error } = await supabase.from("services").update({
      title: String(body.title).trim(),
      outcome: String(body.outcome).trim(),
      icon: body.icon,
      order_index: Number(body.order),
      updated_at: new Date().toISOString()
    }).eq("id", serviceMatch[1].toLowerCase()).select("*").maybeSingle();
    throwDatabaseError(error);
    return data ? json(request, { service: serviceToApi(data) }) : json(request, { error: "Service not found." }, 404);
  }
  if (serviceMatch && method === "DELETE") {
    const { data, error } = await supabase.from("services").delete()
      .eq("id", serviceMatch[1].toLowerCase()).select("id").maybeSingle();
    throwDatabaseError(error);
    return data ? json(request, { message: "Service deleted." }) : json(request, { error: "Service not found." }, 404);
  }

  if (path === "/admin/projects" && method === "GET") {
    const { data, error } = await supabase.from("projects").select("*").order("order_index").order("id");
    throwDatabaseError(error);
    return json(request, { projects: (data || []).map((row) => projectToApi(row)) });
  }
  if (path === "/admin/projects" && method === "POST") {
    const body = await readJson(request);
    if (!validProject(body)) throw new ApiError(400, "Project fields are invalid.");
    const saved = await saveProject(null, body);
    return json(request, { project: saved }, 201);
  }
  if (path === "/admin/projects/reorder" && method === "PUT") {
    const body = await readJson(request);
    if (!Array.isArray(body.ids) || !body.ids.every((id) => typeof id === "string" && validId(id))) {
      throw new ApiError(400, "Provide a list of valid project IDs.");
    }
    await Promise.all(body.ids.map(async (id, order) => {
      const { error } = await supabase.from("projects")
        .update({ order_index: order, updated_at: new Date().toISOString() }).eq("id", id);
      throwDatabaseError(error);
    }));
    const { data, error } = await supabase.from("projects").select("*").order("order_index").order("id");
    throwDatabaseError(error);
    return json(request, { projects: (data || []).map((row) => projectToApi(row)) });
  }
  const projectMatch = path.match(/^\/admin\/projects\/([a-f0-9]{24})$/i);
  if (projectMatch && method === "PUT") {
    const body = await readJson(request);
    if (!validProject(body)) throw new ApiError(400, "Project fields are invalid.");
    const saved = await saveProject(projectMatch[1].toLowerCase(), body);
    return saved ? json(request, { project: saved }) : json(request, { error: "Project not found." }, 404);
  }
  if (projectMatch && method === "DELETE") {
    const id = projectMatch[1].toLowerCase();
    const { data, error } = await supabase.from("projects").delete().eq("id", id).select("*").maybeSingle();
    throwDatabaseError(error);
    if (!data) return json(request, { error: "Project not found." }, 404);
    for (const fileId of [data.pdf_file_id, data.thumbnail_file_id]) {
      if (fileId) await deleteUnreferencedFile(fileId);
    }
    return json(request, { message: "Project deleted." });
  }

  if (path === "/admin/testimonials" && method === "GET") {
    const { data, error } = await supabase.from("testimonials").select("*").order("created_at", { ascending: false });
    throwDatabaseError(error);
    return json(request, { testimonials: (data || []).map((row) => testimonialToApi(row)) });
  }
  if (path === "/admin/testimonials" && method === "POST") {
    const body = await readJson(request);
    if (!validTestimonial(body)) throw new ApiError(400, "Testimonial fields are invalid.");
    const now = new Date().toISOString();
    const { data, error } = await supabase.from("testimonials").insert({
      id: newId(), quote: body.quote, name: body.name, role: body.role, approved: body.approved,
      created_at: now, updated_at: now
    }).select("*").single();
    throwDatabaseError(error);
    return json(request, { testimonial: testimonialToApi(data) }, 201);
  }
  const testimonialMatch = path.match(/^\/admin\/testimonials\/([a-f0-9]{24})$/i);
  if (testimonialMatch && method === "PUT") {
    const body = await readJson(request);
    if (!validTestimonial(body)) throw new ApiError(400, "Testimonial fields are invalid.");
    const { data, error } = await supabase.from("testimonials").update({
      quote: body.quote, name: body.name, role: body.role, approved: body.approved,
      updated_at: new Date().toISOString()
    }).eq("id", testimonialMatch[1].toLowerCase()).select("*").maybeSingle();
    throwDatabaseError(error);
    return data ? json(request, { testimonial: testimonialToApi(data) }) : json(request, { error: "Testimonial not found." }, 404);
  }
  if (testimonialMatch && method === "DELETE") {
    const { data, error } = await supabase.from("testimonials").delete()
      .eq("id", testimonialMatch[1].toLowerCase()).select("id").maybeSingle();
    throwDatabaseError(error);
    return data ? json(request, { message: "Testimonial deleted." }) : json(request, { error: "Testimonial not found." }, 404);
  }

  if (path === "/admin/files/presign" && method === "POST") {
    return await createSmallFileUpload(await readJson(request), request);
  }
  const fileConfirmMatch = path.match(/^\/admin\/files\/([a-f0-9]{24})\/confirm$/i);
  if (fileConfirmMatch && method === "POST") return await confirmSmallFileUpload(fileConfirmMatch[1].toLowerCase(), request);
  if (path === "/admin/videos/presign" && method === "POST") {
    const body = await readJson(request);
    const filename = typeof body.filename === "string" ? body.filename : "";
    const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
    const size = Number(body.size);
    if (!filename || filename.length > 200 || !videoMimeTypes.has(mimeType)
        || !Number.isInteger(size) || size < 1 || size > maxVideoBytes) {
      throw new ApiError(400, "Choose an MP4, WebM, or MOV video up to 250 MB.");
    }
    return await createR2Upload(filename, mimeType, size, "video", request);
  }
  const videoConfirmMatch = path.match(/^\/admin\/videos\/([a-f0-9]{24})\/confirm$/i);
  if (videoConfirmMatch && method === "POST") {
    const file = await confirmR2Upload(videoConfirmMatch[1].toLowerCase());
    return json(request, {
      file: { id: file.id, name: file.filename, size: file.length, status: file.status }
    });
  }
  if (path === "/admin/storage" && method === "GET") {
    const { data, error } = await supabase.from("stored_files").select("length,thumbnail_length,storage_provider");
    throwDatabaseError(error);
    const files = data || [];
    const usedBytes = files.reduce((total, file) => total + Number(file.length || 0) + Number(file.thumbnail_length || 0), 0);
    const r2Bytes = files.filter((file) => file.storage_provider === "r2")
      .reduce((total, file) => total + Number(file.length || 0) + Number(file.thumbnail_length || 0), 0);
    const freeTierLimitBytes = 10_000_000_000;
    return json(request, {
      storage: {
        usedBytes,
        fileCount: files.length,
        freeTierLimitBytes,
        percentUsed: Math.min(100, (r2Bytes / freeTierLimitBytes) * 100),
        r2Bytes,
        supabaseBytes: usedBytes - r2Bytes
      }
    });
  }
  if (path === "/admin/files/cleanup" && method === "POST") {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase.from("stored_files")
      .select("id,length,thumbnail_length").eq("status", "pending").lt("created_at", cutoff);
    throwDatabaseError(error);
    const result = { scanned: data?.length || 0, deletedCount: 0, deletedBytes: 0, retainedCount: 0 };
    for (const file of data || []) {
      const deletion = await deleteUnreferencedFile(file.id);
      if (deletion.deleted) {
        result.deletedCount += 1;
        result.deletedBytes += Number(file.length) + Number(file.thumbnail_length || 0);
      } else {
        result.retainedCount += 1;
      }
    }
    return json(request, { cleanup: result });
  }
  const deleteFileMatch = path.match(/^\/admin\/files\/([a-f0-9]{24})$/i);
  if (deleteFileMatch && method === "DELETE") {
    const id = deleteFileMatch[1].toLowerCase();
    const file = await fileRow(id);
    if (!file) return json(request, { error: "File not found." }, 404);
    if (await isFileReferenced(id)) return json(request, { error: "This file is still in use." }, 409);
    const bytesFreed = Number(file.length) + Number(file.thumbnail_length || 0);
    await deleteFileObject(file);
    const { error } = await supabase.from("stored_files").delete().eq("id", id);
    throwDatabaseError(error);
    return json(request, { message: "Unused file deleted.", bytesFreed });
  }

  if (path === "/admin/messages" && method === "GET") {
    const { data, error } = await supabase.from("messages").select("*").order("created_at", { ascending: false });
    throwDatabaseError(error);
    return json(request, { messages: (data || []).map((row) => messageToApi(row)) });
  }
  const messageMatch = path.match(/^\/admin\/messages\/([a-f0-9]{24})$/i);
  if (messageMatch && method === "PATCH") {
    const body = await readJson(request);
    if (typeof body.read !== "boolean") throw new ApiError(400, "Message read status is invalid.");
    const { data, error } = await supabase.from("messages").update({
      read: body.read,
      updated_at: new Date().toISOString()
    }).eq("id", messageMatch[1].toLowerCase()).select("*").maybeSingle();
    throwDatabaseError(error);
    return data ? json(request, { message: messageToApi(data) }) : json(request, { error: "Message not found." }, 404);
  }
  if (messageMatch && method === "DELETE") {
    const { data, error } = await supabase.from("messages").delete()
      .eq("id", messageMatch[1].toLowerCase()).select("id").maybeSingle();
    throwDatabaseError(error);
    return data ? json(request, { message: "Message deleted." }) : json(request, { error: "Message not found." }, 404);
  }

  if (path === "/admin/app-updates/presign" && method === "POST") {
    const body = await readJson(request);
    const filename = typeof body.filename === "string" ? body.filename : "";
    const mimeType = "application/vnd.android.package-archive";
    const size = Number(body.size);
    if (!filename || filename.length > 200 || !Number.isInteger(size) || size < 1 || size > maxApkBytes) {
      throw new ApiError(400, "Choose a valid APK up to 100 MB.");
    }
    return await createR2Upload(filename, mimeType, size, "apk", request);
  }
  if (path === "/admin/app-updates" && method === "POST") {
    const body = await readJson(request);
    const versionCode = Number(body.versionCode);
    const versionName = typeof body.versionName === "string" ? body.versionName.trim() : "";
    const releaseNotes = typeof body.releaseNotes === "string" ? body.releaseNotes.trim() : "";
    if (!Number.isSafeInteger(versionCode) || versionCode < 1
        || !/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$/.test(versionName)
        || releaseNotes.length > 2000 || (body.forceUpdate !== undefined && typeof body.forceUpdate !== "boolean")) {
      throw new ApiError(400, "Release metadata is invalid.");
    }
    let apkFileId = typeof body.apkFileId === "string" ? body.apkFileId.toLowerCase() : null;
    let apkUrl = typeof body.apkUrl === "string" ? body.apkUrl.trim() : "";
    if (apkFileId) {
      if (!validId(apkFileId)) throw new ApiError(400, "The APK file ID is invalid.");
      const file = await fileRow(apkFileId);
      if (!file || file.storage_provider !== "r2" || (file.metadata as Record<string, unknown>).kind !== "apk") {
        throw new ApiError(400, "The APK upload is invalid.");
      }
      if (!file.upload_complete) await confirmR2Upload(apkFileId);
      const { error: attachError } = await supabase.from("stored_files")
        .update({ status: "attached", updated_at: new Date().toISOString() }).eq("id", apkFileId);
      throwDatabaseError(attachError);
      apkUrl = `/api/files/${apkFileId}`;
    }
    const { data, error } = await supabase.from("app_updates").upsert({
      version_code: versionCode,
      version_name: versionName,
      release_notes: releaseNotes,
      force_update: body.forceUpdate === true,
      ...(apkFileId ? { apk_file_id: apkFileId } : {}),
      ...(apkUrl ? { apk_url: apkUrl } : {}),
      updated_at: new Date().toISOString()
    }, { onConflict: "version_code" }).select("*").single();
    throwDatabaseError(error);
    return json(request, {
      update: {
        versionCode: data.version_code,
        versionName: data.version_name,
        releaseNotes: data.release_notes,
        forceUpdate: data.force_update,
        apkFileId: data.apk_file_id,
        apkUrl: data.apk_url
      }
    }, 201);
  }

  const privateFileMatch = path.match(/^\/admin\/files\/([a-f0-9]{24})\/content$/i);
  if (privateFileMatch && method === "GET") return await serveFile(request, privateFileMatch[1], true);

  if (path === "/admin/password" && method === "PUT") {
    const body = await readJson(request);
    if (typeof body.currentPassword !== "string" || typeof body.newPassword !== "string"
        || body.newPassword.length < 12 || body.newPassword.length > 200) {
      throw new ApiError(400, "Enter the current password and a new password of at least 12 characters.");
    }
    const admin = await adminAccount();
    if (!await bcrypt.compare(body.currentPassword, String(admin.password_hash))) {
      throw new ApiError(401, "Current password is incorrect.");
    }
    const { error } = await supabase.from("admin_credentials").update({
      password_hash: await bcrypt.hash(body.newPassword, 12),
      failed_login_attempts: 0,
      lock_until: null,
      updated_at: new Date().toISOString()
    }).eq("id", "main");
    throwDatabaseError(error);
    return json(request, { message: "Password updated. Sign in again with the new password." });
  }

  return json(request, { error: "API route not found." }, 404);
}

async function saveProject(id: string | null, body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const currentResult = id
    ? await supabase.from("projects").select("*").eq("id", id).maybeSingle()
    : { data: null, error: null };
  throwDatabaseError(currentResult.error);
  if (id && !currentResult.data) return null;
  const current = currentResult.data as Record<string, unknown> | null;
  const fileFields = ["pdfFileId", "thumbnailFileId"] as const;
  const nextFileIds: (string | null)[] = [];
  for (const field of fileFields) {
    const fileId = body[field];
    if (fileId == null || fileId === "") {
      nextFileIds.push(null);
      continue;
    }
    if (typeof fileId !== "string" || !validId(fileId)) throw new ApiError(400, `The uploaded ${field} is invalid.`);
    const file = await fileRow(fileId);
    const expectedKind = field === "pdfFileId" ? "pdf" : "image";
    if (!file || !file.upload_complete || (file.metadata as Record<string, unknown>).kind !== expectedKind) {
      throw new ApiError(400, `The project ${field} must reference a completed ${expectedKind} upload.`);
    }
    nextFileIds.push(fileId.toLowerCase());
  }
  if (body.visible && (!nextFileIds[0] || !nextFileIds[1])) {
    throw new ApiError(400, "A visible project needs a PDF and a thumbnail.");
  }
  const pdfFile = nextFileIds[0] ? await fileRow(nextFileIds[0]) : null;
  const now = new Date().toISOString();
  const row = {
    id: current?.id || newId(),
    slug: String(body.slug).trim(),
    title: String(body.title).trim(),
    problem: String(body.problem).trim(),
    what_i_did: String(body.whatIDid).trim(),
    result: String(body.result).trim(),
    pdf_file_id: nextFileIds[0],
    thumbnail_file_id: nextFileIds[1],
    page_count: (pdfFile?.metadata as Record<string, unknown> | undefined)?.pageCount || null,
    file_size: pdfFile?.length || null,
    visible: body.visible,
    order_index: Number(body.order),
    created_at: current?.created_at || now,
    updated_at: now
  };
  const { data, error } = await supabase.from("projects").upsert(row, { onConflict: "id" }).select("*").single();
  throwDatabaseError(error);
  const attachIds = nextFileIds.filter((fileId): fileId is string => Boolean(fileId));
  if (attachIds.length) {
    const { error: attachError } = await supabase.from("stored_files")
      .update({ status: "attached", updated_at: now }).in("id", attachIds);
    throwDatabaseError(attachError);
  }
  for (const oldId of [current?.pdf_file_id, current?.thumbnail_file_id]) {
    if (typeof oldId === "string" && !attachIds.includes(oldId)) await deleteUnreferencedFile(oldId);
  }
  return projectToApi(data);
}
