import { validateAdminLogin } from "./auth.js";

export function createAdminPasswordGuard(validatePassword) {
  return async (req, res, next) => {
    const password = req.get("x-admin-password");
    if (typeof password !== "string" || password.length < 1 || password.length > 200) {
      return res.status(401).json({ error: "Enter the admin password to continue." });
    }
    const result = await validatePassword(password);
    if (!result.ok) {
      return res.status(result.locked ? 423 : 401).json({
        error: result.locked
          ? "Too many unsuccessful attempts. Try again in 15 minutes."
          : "Admin password is incorrect."
      });
    }
    req.admin = { sub: String(result.admin._id), email: result.admin.email };
    return next();
  };
}

export const requireAdmin = createAdminPasswordGuard(validateAdminLogin);

export function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  const configuredOrigins = (process.env.FRONTEND_ORIGINS || "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (origin && origin !== `${req.protocol}://${req.get("host")}` && !configuredOrigins.includes(origin)) {
    return res.status(403).json({ error: "This request was not accepted." });
  }
  return next();
}
