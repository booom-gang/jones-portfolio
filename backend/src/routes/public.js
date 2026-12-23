import { Router } from "express";
import { body } from "express-validator";
import nodemailer from "nodemailer";
import mongoose from "mongoose";
import { AppRelease, Message, Project, Service, Settings, StoredFile, Testimonial } from "../models.js";
import { getFileObject } from "../storage.js";
import { sendValidationErrors } from "../validation.js";

const router = Router();

router.get("/app-version", async (req, res) => {
  const release = await AppRelease.findOne().sort({ versionCode: -1 }).lean();
  res.set("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  if (!release) {
    return res.json({
      versionCode: 0,
      versionName: "",
      apkUrl: "",
      releaseNotes: "",
      forceUpdate: false
    });
  }

  const publicApiUrl = (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  return res.json({
    versionCode: release.versionCode,
    versionName: release.versionName,
    apkUrl: `${publicApiUrl}/api/app-updates/${release.versionCode}`,
    releaseNotes: release.releaseNotes,
    forceUpdate: release.forceUpdate
  });
});

router.get("/app-updates/:versionCode", async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.versionCode)) {
    return res.status(404).json({ error: "App update not found." });
  }
  const versionCode = Number(req.params.versionCode);
  if (!Number.isSafeInteger(versionCode)) {
    return res.status(404).json({ error: "App update not found." });
  }

  const release = await AppRelease.findOne({ versionCode }).lean();
  if (!release) return res.status(404).json({ error: "App update not found." });

  let object;
  try {
    object = await getFileObject(release.key, req.get("range"));
  } catch (error) {
    if (error?.name === "InvalidRange" || error?.Code === "InvalidRange") {
      res.set({ "Accept-Ranges": "bytes", "Content-Range": `bytes */${release.length}` });
      return res.status(416).end();
    }
    return next(error);
  }
  res.set({
    "Accept-Ranges": object.AcceptRanges || "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "Content-Disposition": `attachment; filename="jones-portfolio-v${release.versionName}.apk"`,
    "Content-Length": String(object.ContentLength ?? release.length),
    "Content-Type": "application/vnd.android.package-archive",
    "X-Content-Type-Options": "nosniff"
  });
  if (object.ContentRange) res.set("Content-Range", object.ContentRange);
  res.status(object.$metadata?.httpStatusCode === 206 ? 206 : 200);
  object.Body.on("error", next);
  return object.Body.pipe(res);
});

router.get("/content", async (_req, res) => {
  const [settings, services, projects, testimonials] = await Promise.all([
    Settings.findOne({ key: "main" }).lean(),
    Service.find().sort({ order: 1, _id: 1 }).lean(),
    Project.find({ visible: true, pdfFileId: { $ne: null } }).sort({ order: 1, _id: 1 }).lean(),
    Testimonial.find({ approved: true }).sort({ createdAt: -1 }).lean()
  ]);
  if (!settings) {
    return res.status(503).json({ error: "Portfolio setup is incomplete. Sign in at /admin to add your site settings." });
  }
  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  return res.json({
    settings,
    services,
    projects: projects.map((project) => ({
      ...project,
      pdfUrl: `/api/files/${project.pdfFileId}`,
      thumbnailUrl: project.thumbnailFileId ? `/api/files/${project.thumbnailFileId}?variant=thumbnail` : null
    })),
    testimonials
  });
});

router.get("/files/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: "File not found." });
  }
  const id = new mongoose.Types.ObjectId(req.params.id);
  const projectFilter = { $or: [{ pdfFileId: id }, { thumbnailFileId: id }] };
  projectFilter.visible = true;
  const [project, settings, file] = await Promise.all([
    Project.findOne(projectFilter).lean(),
    Settings.findOne({ $or: [{ headshotFileId: id }, { videoFileId: id }] }).lean(),
    StoredFile.findById(id).lean()
  ]);
  if (!file || (!project && !settings) || !file.uploadComplete || file.status !== "attached") {
    return res.status(404).json({ error: "File not found." });
  }

  const mimeType = file.metadata?.mimeType;
  if (!["application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"].includes(mimeType)) {
    return res.status(415).json({ error: "This file type cannot be served." });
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
  const filename = String(file.filename || "portfolio-file").replace(/[\r\n"\\]/g, "_");
  const isPubliclyReferenced = Boolean(project?.visible || settings);
  res.set({
    "Content-Type": contentType,
    "Content-Length": String(object.ContentLength ?? expectedLength),
    "Content-Disposition": `inline; filename="${filename}"`,
    "Cache-Control": isPubliclyReferenced ? "public, max-age=31536000, immutable" : "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
    "Accept-Ranges": object.AcceptRanges || "bytes"
  });
  if (object.ContentRange) res.set("Content-Range", object.ContentRange);
  res.status(object.$metadata?.httpStatusCode === 206 ? 206 : 200);
  object.Body.on("error", next);
  return object.Body.pipe(res);
});

router.post(
  "/contact",
  [
    body("name").trim().isLength({ min: 1, max: 120 }),
    body("email").trim().isEmail().normalizeEmail().isLength({ max: 254 }),
    body("message").trim().isLength({ min: 1, max: 5000 }),
    body("companyWebsite").optional().isString().isLength({ max: 500 })
  ],
  sendValidationErrors,
  async (req, res) => {
    if (req.body.companyWebsite) {
      return res.status(400).json({ error: "This message could not be accepted." });
    }

    const message = await Message.create({
      name: req.body.name,
      email: req.body.email,
      message: req.body.message
    });

    const smtpValues = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "CONTACT_TO"];
    const configured = smtpValues.filter((key) => process.env[key]);
    if (configured.length > 0 && configured.length < smtpValues.length) {
      return res.status(503).json({
        error: "Your message was saved, but email notifications are incompletely configured. Please use the direct email link for urgent matters.",
        messageSaved: true
      });
    }
    if (configured.length === smtpValues.length) {
      try {
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT || 587),
          secure: process.env.SMTP_SECURE === "true",
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        });
        await transporter.sendMail({
          from: process.env.SMTP_USER,
          to: process.env.CONTACT_TO,
          replyTo: req.body.email,
          subject: `Portfolio enquiry from ${req.body.name}`,
          text: req.body.message
        });
      } catch (error) {
        console.error("Contact message email notification failed:", error.message);
        return res.status(201).json({
          message: "Your message was saved, but the email alert could not be sent. Please email directly if your request is urgent.",
          messageSaved: true
        });
      }
    }

    return res.status(201).json({ message: "Thank you. Your message has been received." });
  }
);

export default router;
