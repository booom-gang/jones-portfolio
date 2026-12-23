import mongoose from "mongoose";

const { Schema } = mongoose;

const settingsSchema = new Schema({
  key: { type: String, unique: true, default: "main" },
  name: { type: String, required: true, maxlength: 120 },
  positioning: { type: String, required: true, maxlength: 500 },
  email: { type: String, required: true, maxlength: 254 },
  phone: { type: String, default: "", maxlength: 32 },
  whatsapp: { type: String, default: "", maxlength: 32 },
  linkedin: { type: String, default: "", maxlength: 500 },
  booking: { type: String, default: "", maxlength: 500 },
  availability: {
    hours: { type: String, default: "", maxlength: 200 },
    overlap: { type: String, default: "", maxlength: 200 }
  },
  headshotFileId: { type: Schema.Types.ObjectId, default: null },
  videoEmbedUrl: { type: String, default: "", maxlength: 500 },
  videoFileId: { type: Schema.Types.ObjectId, default: null },
  seoTitle: { type: String, required: true, maxlength: 200 },
  seoDescription: { type: String, required: true, maxlength: 320 },
  onboardingSteps: { type: [String], default: [] },
  communication: {
    daily: { type: String, default: "", maxlength: 500 },
    weekly: { type: String, default: "", maxlength: 500 },
    responseTime: { type: String, default: "", maxlength: 500 }
  },
  confidentiality: { type: [String], default: [] },
  ndaText: { type: String, default: "", maxlength: 500 },
  tools: { type: [String], default: [] },
  offer: {
    title: { type: String, default: "", maxlength: 120 },
    price: { type: String, default: "", maxlength: 120 },
    slots: { type: String, default: "", maxlength: 240 },
    text: { type: String, default: "", maxlength: 1000 },
    includes: { type: [String], default: [] }
  },
  about: { type: String, default: "", maxlength: 1500 }
}, { timestamps: true });

const serviceSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  outcome: { type: String, required: true, trim: true, maxlength: 300 },
  icon: { type: String, default: "folder", enum: ["mail", "calendar", "plane", "notes", "search", "folder"] },
  order: { type: Number, default: 0 }
}, { timestamps: true });

const projectSchema = new Schema({
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  problem: { type: String, required: true, trim: true, maxlength: 300 },
  whatIDid: { type: String, required: true, trim: true, maxlength: 300 },
  result: { type: String, required: true, trim: true, maxlength: 300 },
  pdfFileId: { type: Schema.Types.ObjectId, default: null },
  thumbnailFileId: { type: Schema.Types.ObjectId, default: null },
  pageCount: { type: Number, default: null, min: 1 },
  fileSize: { type: Number, default: null, min: 1 },
  visible: { type: Boolean, default: false },
  order: { type: Number, default: 0 }
}, { timestamps: true });

const testimonialSchema = new Schema({
  quote: { type: String, required: true, trim: true, maxlength: 1200 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  role: { type: String, required: true, trim: true, maxlength: 160 },
  approved: { type: Boolean, default: false }
}, { timestamps: true });

const messageSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, trim: true, maxlength: 254 },
  message: { type: String, required: true, trim: true, maxlength: 5000 },
  read: { type: Boolean, default: false }
}, { timestamps: true });

const adminSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  failedLoginAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null }
}, { timestamps: true });

const storedFileSchema = new Schema({
  key: { type: String, required: true, unique: true },
  filename: { type: String, required: true, maxlength: 120 },
  length: { type: Number, required: true, min: 1 },
  thumbnailKey: { type: String, default: null },
  thumbnailLength: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ["pending", "attached"], default: "pending", index: true },
  uploadComplete: { type: Boolean, default: true },
  operationLockUntil: { type: Date, default: null },
  metadata: {
    kind: { type: String, required: true, enum: ["pdf", "image", "video"] },
    mimeType: {
      type: String,
      required: true,
      enum: ["application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]
    },
    pageCount: { type: Number, default: null, min: 1 },
    originalName: { type: String, required: true, maxlength: 120 }
  }
}, { timestamps: true });

const appReleaseSchema = new Schema({
  versionCode: { type: Number, required: true, min: 1, unique: true },
  versionName: { type: String, required: true, maxlength: 32 },
  releaseNotes: { type: String, default: "", maxlength: 2000 },
  forceUpdate: { type: Boolean, default: false },
  key: { type: String, required: true, unique: true },
  length: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  uploadedAt: { type: Date, default: Date.now }
}, { timestamps: true });

export const Settings = mongoose.models.Settings || mongoose.model("Settings", settingsSchema);
export const Service = mongoose.models.Service || mongoose.model("Service", serviceSchema);
export const Project = mongoose.models.Project || mongoose.model("Project", projectSchema);
export const Testimonial = mongoose.models.Testimonial || mongoose.model("Testimonial", testimonialSchema);
export const Message = mongoose.models.Message || mongoose.model("Message", messageSchema);
export const Admin = mongoose.models.Admin || mongoose.model("Admin", adminSchema);
export const StoredFile = mongoose.models.StoredFile || mongoose.model("StoredFile", storedFileSchema);
export const AppRelease = mongoose.models.AppRelease || mongoose.model("AppRelease", appReleaseSchema);
