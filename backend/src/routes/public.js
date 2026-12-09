import { Router } from "express";
import { body } from "express-validator";
import nodemailer from "nodemailer";
import mongoose from "mongoose";
import { Message, Project, Service, Settings, StoredFile, Testimonial } from "../models.js";
import { fileStream } from "../storage.js";
import { sendValidationErrors } from "../validation.js";

const router = Router();

router.get("/content", async (_req, res) => {
  const [settings, services, projects, testimonials] = await Promise.all([
    Settings.findOne({ key: "main" }).lean(),
    Service.find().sort({ order: 1, _id: 1 }).lean(),
    Project.find({ visible: true, pdfFileId: { $ne: null } }).sort({ order: 1, _id: 1 }).lean(),
    Testimonial.find({ approved: true }).sort({ createdAt: -1 }).lean()
  ]);
  if (!settings) {
    return res.status(503).json({ error: "Portfolio content has not been seeded yet." });
  }
  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  return res.json({
    settings,
    services,
    projects: projects.map((project) => ({
      ...project,
      pdfUrl: `/api/files/${project.pdfFileId}`,
      thumbnailUrl: project.thumbnailFileId ? `/api/files/${project.thumbnailFileId}` : null
    })),
    testimonials
  });
});

router.get("/files/:id", async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: "File not found." });
  }
  const id = new mongoose.Types.ObjectId(req.params.id);
  const [project, settings, file] = await Promise.all([
    Project.findOne({ visible: true, $or: [{ pdfFileId: id }, { thumbnailFileId: id }] }).lean(),
    Settings.findOne({ headshotFileId: id }).lean(),
    StoredFile.findById(id).lean()
  ]);
  if (!file || (!project && !settings)) {
    return res.status(404).json({ error: "File not found." });
  }

  const mimeType = file.metadata?.mimeType;
  if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
    return res.status(415).json({ error: "This file type cannot be served." });
  }
  const stream = await fileStream(file.key);
  const filename = String(file.filename || "portfolio-file").replace(/[\r\n"\\]/g, "_");
  res.set({
    "Content-Type": mimeType,
    "Content-Length": String(file.length),
    "Content-Disposition": `inline; filename="${filename}"`,
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    "X-Content-Type-Options": "nosniff"
  });
  stream.on("error", next);
  return stream.pipe(res);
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
