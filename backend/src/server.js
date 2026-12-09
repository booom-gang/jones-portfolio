import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import adminRoutes from "./routes/admin.js";
import publicRoutes from "./routes/public.js";
import { ensureInitialAdmin } from "./auth.js";
import { defaultProjects, defaultServices, defaultSettings } from "./defaults.js";
import { HttpError } from "./errors.js";
import { Project, Service, Settings } from "./models.js";
import { maxUploadBytes } from "./uploads.js";
import {
  assertStorageEnvironment,
  cleanupPendingFiles,
  reconcileFileStatuses
} from "./storage.js";

const rootDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const builtFrontend = path.join(rootDirectory, "frontend", "dist");
const app = express();
const port = Number(process.env.PORT || 3000);
const dailyCleanupIntervalMs = 24 * 60 * 60 * 1000;
const r2ConnectOrigin = (() => {
  try {
    return new URL(process.env.R2_ENDPOINT).origin;
  } catch {
    return null;
  }
})();

function assertEnvironment() {
  const required = ["MONGODB_URI", "JWT_SECRET", "ADMIN_EMAIL", "ADMIN_PASSWORD"];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}.`);
  }
  if (process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters.");
  }
  assertStorageEnvironment();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'", ...(r2ConnectOrigin ? [r2ConnectOrigin] : [])],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      frameSrc: ["'self'", "https://www.youtube-nocookie.com", "https://www.youtube.com", "https://player.vimeo.com", "https://www.loom.com"],
      imgSrc: ["'self'", "data:", "blob:"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com"]
    }
  },
  crossOriginEmbedderPolicy: false
}));
app.use(express.json({ limit: "256kb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 240,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));
app.use("/api/contact", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many messages were sent. Please try again later." }
}));
app.use("/api/admin/login", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Please try again later." }
}));
app.use("/api", publicRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));

app.use(express.static(builtFrontend, {
  index: false,
  maxAge: "1y",
  immutable: true
}));

app.get(/.*/, async (req, res, next) => {
  try {
    const indexPath = path.join(builtFrontend, "index.html");
    let html = await fs.readFile(indexPath, "utf8");
    const settings = mongoose.connection.db
      ? await Settings.findOne({ key: "main" }).lean()
      : null;
    const title = req.path === "/projects"
      ? `${settings?.seoTitle || defaultSettings.seoTitle} | Projects`
      : settings?.seoTitle || defaultSettings.seoTitle;
    const description = settings?.seoDescription || defaultSettings.seoDescription;
    const siteUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
    html = html
      .replaceAll("__SEO_TITLE__", escapeHtml(title))
      .replaceAll("__SEO_DESCRIPTION__", escapeHtml(description))
      .replaceAll("__SEO_URL__", escapeHtml(siteUrl));
    if (req.path === "/admin") {
      html = html.replace("</head>", '<meta name="robots" content="noindex,nofollow"></head>');
    }
    return res.type("html").send(html);
  } catch (error) {
    return next(error);
  }
});

app.use((error, _req, res, _next) => {
  if (error?.name === "MulterError") {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      error: status === 413
        ? `The upload exceeds the ${maxUploadBytes / (1024 * 1024)} MB request size limit.`
        : "The upload could not be accepted."
    });
  }
  if (error?.code === 11000) {
    return res.status(409).json({ error: "A record with that value already exists." });
  }
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error("Request failed:", error?.message || "Unknown error");
  if (res.headersSent) return res.end();
  return res.status(500).json({ error: "The request could not be completed. Please try again." });
});

async function start() {
  assertEnvironment();
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 15000
  });
  await ensureInitialAdmin();
  await ensureTemplateContent();
  await reconcileFileStatuses();
  const runCleanup = async (reason) => {
    try {
      const result = await cleanupPendingFiles();
      if (result.deletedCount) {
        console.log(`Pending-file cleanup (${reason}): deleted ${result.deletedCount} file(s), ${result.deletedBytes} bytes.`);
      }
    } catch (error) {
      console.error(`Pending-file cleanup failed (${reason}):`, error.message);
    }
  };
  await runCleanup("startup");
  const cleanupTimer = setInterval(() => { void runCleanup("daily"); }, dailyCleanupIntervalMs);
  cleanupTimer.unref();
  app.listen(port, () => {
    console.log(`Portfolio service listening on port ${port}.`);
  });
}

async function ensureTemplateContent() {
  if (await Settings.exists({ key: "main" })) return;

  for (const service of defaultServices) {
    await Service.updateOne({ title: service.title }, { $setOnInsert: service }, { upsert: true });
  }
  for (const project of defaultProjects) {
    await Project.updateOne({ slug: project.slug }, { $setOnInsert: project }, { upsert: true });
  }
  await Settings.updateOne({ key: "main" }, { $setOnInsert: defaultSettings }, { upsert: true });
  console.log("Created editable portfolio placeholders. Update them from the public site in admin mode.");
}

start().catch((error) => {
  console.error("Portfolio service could not start:", error.message);
  process.exitCode = 1;
});
