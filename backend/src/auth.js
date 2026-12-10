import bcrypt from "bcrypt";
import { Admin } from "./models.js";

let dummyPasswordHash;

export async function ensureInitialAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD before starting the server.");
  }
  if (ADMIN_PASSWORD.length < 12) {
    throw new Error("ADMIN_PASSWORD must be at least 12 characters.");
  }

  const adminCount = await Admin.countDocuments();
  if (adminCount > 1) {
    throw new Error("The database contains more than one admin account. Remove extras before starting.");
  }
  const existing = await Admin.findOne();
  if (existing) return;
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await Admin.create({ email: ADMIN_EMAIL.toLowerCase(), passwordHash });
}

export async function validateAdminLogin(password) {
  const admin = await Admin.findOne();
  if (!admin) {
    dummyPasswordHash ??= bcrypt.hash("not-an-admin-password", 12);
    await bcrypt.compare(password, await dummyPasswordHash);
    return { ok: false, locked: false };
  }

  if (admin.lockUntil && admin.lockUntil > new Date()) {
    return { ok: false, locked: true };
  }
  if (admin.lockUntil && admin.lockUntil <= new Date()) {
    admin.failedLoginAttempts = 0;
    admin.lockUntil = null;
  }

  const valid = await bcrypt.compare(password, admin.passwordHash);
  if (!valid) {
    admin.failedLoginAttempts += 1;
    if (admin.failedLoginAttempts >= 5) {
      admin.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    await admin.save();
    return { ok: false, locked: Boolean(admin.lockUntil) };
  }

  admin.failedLoginAttempts = 0;
  admin.lockUntil = null;
  admin.lastLoginAt = new Date();
  await admin.save();
  return { ok: true, admin };
}
