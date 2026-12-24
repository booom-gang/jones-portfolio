import { Router } from "express";
import bcrypt from "bcrypt";
import { body } from "express-validator";
import mongoose from "mongoose";
import multer from "multer";
import { Admin, AppUpdate, Message, Project, Service, Settings, StoredFile, Testimonial } from "../models.js";
import { validateAdminLogin } from "../auth.js";
import { requireAdmin, requireSameOrigin } from "../middleware.js";
import {
  cleanupPendingFiles,
  confirmPresignedVideoUpload,
  createPresignedVideoUpload,
  deleteFileIfUnreferenced,
  getFileObject,
  getR2StorageUsage,
  markFilesAttached,
  releaseFileReservations,
  reserveFilesForAttachment,
  saveBuffer
} from "../storage.js";
import { sendValidationErrors, validContactNumber, validHttpsLink, validVideoUrl, validateTextArray } from "../validation.js";
import { HttpError } from "../errors.js";
import { maxUploadBytes, prepareUpload, safeFileName } from "../uploads.js";
import { createInitialSettings } from "../defaults.js";

const router = Router();
const maxVideoBytes = 250 * 1024 * 1024;
const videoMimeTypes = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 1 }
});

router.use(requireSameOrigin);

function assertBody(isValid, message) {
  if (!isValid) throw new HttpError(400, message);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validSettings(value) {
  if (!isPlainObject(value) || !isPlainObject(value.availability)
      || !isPlainObject(value.communication) || !isPlainObject(value.offer)) return false;
  const textFields = ["name", "positioning", "email", "linkedin", "booking", "seoTitle", "seoDescription", "ndaText", "about"];
  if (!textFields.every((field) => typeof value[field] === "string")) return false;
  if (!["phone", "whatsapp"].every((field) => value[field] === undefined || validContactNumber(value[field]))) return false;
  if (!value.email.startsWith("[") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)) return false;
  if (!validHttpsLink(value.linkedin) || !validHttpsLink(value.booking)) return false;
  if (!["hours", "overlap"].every((field) => typeof value.availability[field] === "string")) return false;
  if (!["daily", "weekly", "responseTime"].every((field) => typeof value.communication[field] === "string")) return false;
  if (!["title", "price", "slots", "text"].every((field) => typeof value.offer[field] === "string")) return false;
  if (!["hours", "overlap"].every((field) => value.availability[field].length <= 200)) return false;
  if (!["daily", "weekly", "responseTime"].every((field) => value.communication[field].length <= 500)) return false;
  const offerLimits = { title: 120, price: 120, slots: 240, text: 1000 };
  if (!Object.entries(offerLimits).every(([field, limit]) => value.offer[field].length <= limit)) return false;
  if (!validVideoUrl(value.videoEmbedUrl || "")) return false;
  if (value.videoFileId != null && !mongoose.isValidObjectId(value.videoFileId)) return false;
  if (!validateTextArray(value.onboardingSteps, 500)
      || !validateTextArray(value.confidentiality, 500)
      || !validateTextArray(value.tools, 100)
      || !validateTextArray(value.offer.includes, 300)) return false;
  const requiredLimits = { name: 120, positioning: 500, email: 254, seoTitle: 200, seoDescription: 320, ndaText: 500, about: 1500 };
  const optionalLimits = { linkedin: 500, booking: 500, phone: 32, whatsapp: 32 };
  return typeof value.videoEmbedUrl === "string" && value.videoEmbedUrl.length <= 500
    && Object.entries(requiredLimits).every(([key, limit]) => value[key].trim().length > 0 && value[key].length <= limit)
    && Object.entries(optionalLimits).every(([key, limit]) => value[key] === undefined || value[key].length <= limit);
}

function validService(value) {
  return isPlainObject(value)
    && typeof value.title === "string" && value.title.trim().length > 0 && value.title.length <= 120
    && typeof value.outcome === "string" && value.outcome.trim().length > 0 && value.outcome.length <= 300
    && ["mail", "calendar", "plane", "notes", "search", "folder"].includes(value.icon)
    && Number.isInteger(Number(value.order)) && Number(value.order) >= 0;
}

function validProject(value) {
  return isPlainObject(value)
    && typeof value.slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.slug) && value.slug.length <= 180
    && typeof value.title === "string" && value.title.trim().length > 0 && value.title.length <= 160
    && ["problem", "whatIDid", "result"].every((key) => typeof value[key] === "string" && value[key].trim().length > 0 && value[key].length <= 300)
    && typeof value.visible === "boolean"
    && Number.isInteger(Number(value.order)) && Number(value.order) >= 0;
}

async function removeIfUnreferenced(ids) {
  for (const id of new Set(ids.filter(Boolean).map(String))) {
    if (mongoose.isValidObjectId(id)) await deleteFileIfUnreferenced(id);
  }
}

router.post(
  "/login",
  body("password").isString().isLength({ min: 1, max: 200 }),
  sendValidationErrors,
  async (req, res) => {
    const result = await validateAdminLogin(req.body.password);
    if (!result.ok) {
      return res.status(result.locked ? 423 : 401).json({
        error: result.locked
          ? "Too many unsuccessful attempts. Try again in 15 minutes."
          : "Password is incorrect."
      });
    }
    return res.json({ admin: { email: result.admin.email } });
  }
);

router.use(requireAdmin);

router.get("/settings", async (_req, res) => {
  const settings = await Settings.findOne({ key: "main" }).lean();
  return res.json({
    settings: settings || createInitialSettings(),
    configured: Boolean(settings)
  });
});

router.put(
  "/settings",
  body().custom((value) => validSettings(value) || Promise.reject(new Error("Settings are incomplete or contain invalid values."))),
  sendValidationErrors,
  async (req, res) => {
    const { key: _key, _id: _id, __v: _version, createdAt: _createdAt, updatedAt: _updatedAt, ...fields } = req.body;
  const current = (await Settings.findOne({ key: "main" })) || new Settings({ key: "main" });

    const previousFiles = [current.headshotFileId, current.videoFileId];
    if (fields.headshotFileId) {
      assertBody(mongoose.isValidObjectId(fields.headshotFileId), "Headshot file ID is invalid.");
      fields.headshotFileId = new mongoose.Types.ObjectId(fields.headshotFileId);
      const file = await StoredFile.findById(fields.headshotFileId).lean();
      assertBody(file?.metadata?.kind === "image" && file.uploadComplete, "Headshot must be a fully uploaded image.");
    } else {
      fields.headshotFileId = null;
    }
    if (fields.videoFileId) {
      assertBody(mongoose.isValidObjectId(fields.videoFileId), "Intro video file ID is invalid.");
      fields.videoFileId = new mongoose.Types.ObjectId(fields.videoFileId);
      const file = await StoredFile.findById(fields.videoFileId).lean();
      assertBody(file?.metadata?.kind === "video" && file.uploadComplete, "Intro video must be fully uploaded and confirmed.");
    } else {
      fields.videoFileId = null;
    }
    const fileIds = [fields.headshotFileId, fields.videoFileId];
    const lease = await reserveFilesForAttachment(fileIds);
    try {
      Object.assign(current, fields);
      await current.save();
      await markFilesAttached(fileIds, lease);
    } catch (databaseError) {
      try {
        await releaseFileReservations(fileIds, lease);
      } catch (cleanupError) {
        throw new AggregateError([databaseError, cleanupError], "Settings save failed and file reservation cleanup was incomplete.");
      }
      throw databaseError;
    }
    await removeIfUnreferenced(previousFiles);
    return res.json({ settings: current });
  }
);

router.get("/services", async (_req, res) => {
  const services = await Service.find().sort({ order: 1, _id: 1 }).lean();
  return res.json({ services });
});

router.post(
  "/services",
  body().custom((value) => validService(value) || Promise.reject(new Error("Service title, outcome, icon, or order is invalid."))),
  sendValidationErrors,
  async (req, res) => res.status(201).json({ service: await Service.create(req.body) })
);

router.put("/services/reorder", async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.every(mongoose.isValidObjectId)) {
    return res.status(400).json({ error: "Provide a list of valid service IDs." });
  }
  await Promise.all(ids.map((id, order) => Service.updateOne({ _id: id }, { $set: { order } })));
  return res.json({ services: await Service.find().sort({ order: 1, _id: 1 }).lean() });
});

router.put(
  "/services/:id",
  body().custom((value) => validService(value) || Promise.reject(new Error("Service title, outcome, icon, or order is invalid."))),
  sendValidationErrors,
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Service not found." });
    const service = await Service.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    return service ? res.json({ service }) : res.status(404).json({ error: "Service not found." });
  }
);

router.delete("/services/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Service not found." });
  const result = await Service.findByIdAndDelete(req.params.id);
  return result ? res.json({ message: "Service deleted." }) : res.status(404).json({ error: "Service not found." });
});

router.get("/projects", async (_req, res) => {
  const projects = await Project.find().sort({ order: 1, _id: 1 }).lean();
  return res.json({ projects });
});

router.post(
  "/projects",
  body().custom((value) => validProject(value) || Promise.reject(new Error("Project fields are invalid."))),
  sendValidationErrors,
  async (req, res) => {
    const project = await saveProject(null, req.body);
    return res.status(201).json({ project });
  }
);

router.put(
  "/projects/reorder",
  async (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids) || !ids.every(mongoose.isValidObjectId)) {
      return res.status(400).json({ error: "Provide a list of valid project IDs." });
    }
    await Promise.all(ids.map((id, order) => Project.updateOne({ _id: id }, { $set: { order } })));
    return res.json({ projects: await Project.find().sort({ order: 1, _id: 1 }).lean() });
  }
);

router.put(
  "/projects/:id",
  body().custom((value) => validProject(value) || Promise.reject(new Error("Project fields are invalid."))),
  sendValidationErrors,
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Project not found." });
    const project = await saveProject(req.params.id, req.body);
    return project ? res.json({ project }) : res.status(404).json({ error: "Project not found." });
  }
);

router.delete("/projects/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Project not found." });
  const project = await Project.findByIdAndDelete(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found." });
  await removeIfUnreferenced([project.pdfFileId, project.thumbnailFileId]);
  return res.json({ message: "Project deleted." });
});

async function saveProject(id, data) {
  const current = id ? await Project.findById(id) : new Project();
  if (!current) return null;
  const oldFiles = [current.pdfFileId, current.thumbnailFileId];
  const fields = { ...data };
  for (const field of ["pdfFileId", "thumbnailFileId"]) {
    if (!fields[field]) {
      fields[field] = null;
      continue;
    }
    if (!mongoose.isValidObjectId(fields[field])) {
      throw new HttpError(400, `The uploaded ${field === "pdfFileId" ? "PDF" : "thumbnail"} is invalid.`);
    }
    fields[field] = new mongoose.Types.ObjectId(fields[field]);
  }
  if (fields.visible && (!fields.pdfFileId || !fields.thumbnailFileId)) {
    throw new HttpError(400, "A visible project needs a PDF and a thumbnail.");
  }
  let pageCount = null;
  let fileSize = null;
  if (fields.pdfFileId) {
    const pdf = await StoredFile.findById(fields.pdfFileId).lean();
    assertBody(pdf?.metadata?.kind === "pdf" && pdf.uploadComplete, "The project file must be a validated PDF upload.");
    pageCount = pdf.metadata.pageCount;
    fileSize = pdf.length;
  }
  if (fields.thumbnailFileId) {
    const thumbnail = await StoredFile.findById(fields.thumbnailFileId).lean();
    assertBody(thumbnail?.metadata?.kind === "image" && thumbnail.uploadComplete, "The project thumbnail must be a validated image upload.");
  }
  const fileIds = [fields.pdfFileId, fields.thumbnailFileId];
  const lease = await reserveFilesForAttachment(fileIds);
  try {
    Object.assign(current, fields, { pageCount, fileSize });
    await current.save();
    await markFilesAttached(fileIds, lease);
  } catch (databaseError) {
    try {
      await releaseFileReservations(fileIds, lease);
    } catch (cleanupError) {
      throw new AggregateError([databaseError, cleanupError], "Project save failed and file reservation cleanup was incomplete.");
    }
    throw databaseError;
  }
  await removeIfUnreferenced(oldFiles);
  return current;
}

router.post("/files", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose one PDF or image to upload." });
  const prepared = await prepareUpload(req.file.buffer, req.file.originalname);
  const id = await saveBuffer(
    prepared.buffer,
    prepared.filename,
    prepared.metadata,
    prepared.thumbnailBuffer
  );
  return res.status(201).json({
    file: {
      id: String(id),
      name: prepared.filename,
      kind: prepared.metadata.kind,
      mimeType: prepared.metadata.mimeType,
      pageCount: prepared.metadata.pageCount,
      size: prepared.buffer.length,
      status: "pending"
    }
  });
});

router.post("/videos/presign", async (req, res) => {
  const { filename, mimeType, size } = req.body || {};
  if (typeof filename !== "string" || filename.length > 200 || !videoMimeTypes.has(mimeType)
      || !Number.isInteger(size) || size < 1 || size > maxVideoBytes) {
    return res.status(400).json({ error: "Choose an MP4, WebM, or MOV video up to 250 MB." });
  }
  const extension = { "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov" }[mimeType];
  const cleanName = `${safeFileName(filename)}${extension}`;
  const uploadDetails = await createPresignedVideoUpload({ filename: cleanName, mimeType, length: size });
  return res.status(201).json({
    file: { id: String(uploadDetails.fileId), name: cleanName, kind: "video", mimeType, size, status: "pending" },
    uploadUrl: uploadDetails.uploadUrl,
    headers: { "Content-Type": mimeType }
  });
});

router.post("/videos/:id/confirm", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Pending video upload not found." });
  const file = await confirmPresignedVideoUpload(req.params.id);
  return file
    ? res.json({ file: { id: String(file._id), name: file.filename, size: file.length, status: file.status } })
    : res.status(404).json({ error: "Pending video upload not found or already confirmed." });
});

router.get("/storage", async (_req, res) => {
  return res.json({ storage: await getR2StorageUsage() });
});

router.post("/files/cleanup", async (_req, res) => {
  return res.json({ cleanup: await cleanupPendingFiles() });
});

router.delete("/files/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "File not found." });
  const deletion = await deleteFileIfUnreferenced(req.params.id);
  if (deletion.referenced) return res.status(409).json({ error: "This file is still in use." });
  if (deletion.locked) return res.status(409).json({ error: "This file is currently being attached or removed. Try again shortly." });
  if (!deletion.deleted) return res.status(404).json({ error: "File not found." });
  return res.json({ message: "Unused file deleted.", bytesFreed: deletion.bytes });
});

router.get("/files/:id/content", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "File not found." });
  const file = await StoredFile.findById(req.params.id).lean();
  if (!file?.uploadComplete) return res.status(404).json({ error: "File not found." });

  const mimeType = file.metadata?.mimeType;
  if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    return res.status(415).json({ error: "This file type cannot be previewed." });
  }
  const thumbnailVariant = req.query.variant === "thumbnail";
  if (thumbnailVariant && file.metadata.kind !== "image") {
    return res.status(404).json({ error: "File not found." });
  }
  const useGeneratedThumbnail = thumbnailVariant && Boolean(file.thumbnailKey);
  const objectKey = useGeneratedThumbnail ? file.thumbnailKey : file.key;
  const contentType = useGeneratedThumbnail ? "image/webp" : mimeType;
  const expectedLength = useGeneratedThumbnail ? file.thumbnailLength : file.length;
  let object;
  try {
    object = await getFileObject(objectKey, req.get("range"));
  } catch (error) {
    if (error?.name === "InvalidRange" || error?.Code === "InvalidRange") {
      res.set({ "Accept-Ranges": "bytes", "Content-Range": `bytes */${expectedLength}` });
      return res.status(416).end();
    }
    return next(error);
  }

  res.set({
    "Content-Type": contentType,
    "Content-Length": String(object.ContentLength ?? expectedLength),
    "Content-Disposition": "inline",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
    "Accept-Ranges": object.AcceptRanges || "bytes"
  });
  if (object.ContentRange) res.set("Content-Range", object.ContentRange);
  res.status(object.$metadata?.httpStatusCode === 206 ? 206 : 200);
  object.Body.on("error", next);
  return object.Body.pipe(res);
});

router.get("/testimonials", async (_req, res) => {
  const testimonials = await Testimonial.find().sort({ createdAt: -1 }).lean();
  return res.json({ testimonials });
});

function validTestimonial(value) {
  return isPlainObject(value)
    && typeof value.quote === "string" && value.quote.trim().length > 0 && value.quote.length <= 1200
    && typeof value.name === "string" && value.name.trim().length > 0 && value.name.length <= 120
    && typeof value.role === "string" && value.role.trim().length > 0 && value.role.length <= 160
    && typeof value.approved === "boolean";
}

router.post(
  "/testimonials",
  body().custom((value) => validTestimonial(value) || Promise.reject(new Error("Testimonial fields are invalid."))),
  sendValidationErrors,
  async (req, res) => res.status(201).json({ testimonial: await Testimonial.create(req.body) })
);

router.put(
  "/testimonials/:id",
  body().custom((value) => validTestimonial(value) || Promise.reject(new Error("Testimonial fields are invalid."))),
  sendValidationErrors,
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Testimonial not found." });
    const testimonial = await Testimonial.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    return testimonial ? res.json({ testimonial }) : res.status(404).json({ error: "Testimonial not found." });
  }
);

router.delete("/testimonials/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Testimonial not found." });
  const testimonial = await Testimonial.findByIdAndDelete(req.params.id);
  return testimonial ? res.json({ message: "Testimonial deleted." }) : res.status(404).json({ error: "Testimonial not found." });
});

router.get("/messages", async (_req, res) => {
  const messages = await Message.find().sort({ createdAt: -1 }).lean();
  return res.json({ messages });
});

router.patch("/messages/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id) || typeof req.body.read !== "boolean") {
    return res.status(400).json({ error: "Message ID or read status is invalid." });
  }
  const message = await Message.findByIdAndUpdate(req.params.id, { read: req.body.read }, { new: true });
  return message ? res.json({ message }) : res.status(404).json({ error: "Message not found." });
});

router.delete("/messages/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Message not found." });
  const message = await Message.findByIdAndDelete(req.params.id);
  return message ? res.json({ message: "Message deleted." }) : res.status(404).json({ error: "Message not found." });
});

router.put("/password", async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== "string" || typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 200) {
    return res.status(400).json({ error: "Enter the current password and a new password of at least 12 characters." });
  }
  const admin = await Admin.findById(req.admin.sub);
  if (!admin || !(await bcrypt.compare(currentPassword, admin.passwordHash))) {
    return res.status(401).json({ error: "Current password is incorrect." });
  }
  admin.passwordHash = await bcrypt.hash(newPassword, 12);
  await admin.save();
  return res.json({ message: "Password updated. Sign in again with the new password." });
});

const apkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 }
});

router.post("/app-updates", requireAdmin, apkUpload.single("apk"), async (req, res, next) => {
  try {
    const versionCode = Number(req.body.versionCode);
    const versionName = String(req.body.versionName || "").trim();
    const releaseNotes = String(req.body.releaseNotes || "").trim();
    const forceUpdate = String(req.body.forceUpdate) === "true";

    if (!versionCode || !versionName) {
      return res.status(400).json({ error: "versionCode and versionName are required." });
    }

    let apkUrl = String(req.body.apkUrl || "").trim();
    let fileRecord = null;

    if (req.file) {
      const { buffer, originalname } = req.file;
      const key = `apks/app-${versionCode}-${Date.now()}.apk`;
      await saveBuffer(key, buffer, "application/vnd.android.package-archive");
      fileRecord = await StoredFile.create({
        key,
        filename: safeFileName(originalname || `app-v${versionName}.apk`),
        length: buffer.length,
        status: "attached",
        uploadComplete: true,
        metadata: {
          kind: "apk",
          mimeType: "application/vnd.android.package-archive",
          originalName: originalname || `app-v${versionName}.apk`
        }
      });
      apkUrl = `/api/files/${fileRecord._id}`;
    }

    const update = await AppUpdate.findOneAndUpdate(
      { versionCode },
      {
        versionCode,
        versionName,
        releaseNotes,
        forceUpdate,
        ...(fileRecord ? { apkFileId: fileRecord._id, apkUrl } : (apkUrl ? { apkUrl } : {}))
      },
      { upsert: true, new: true }
    );

    return res.status(201).json({ update });
  } catch (error) {
    next(error);
  }
});

export default router;
