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

function getConfiguredFrontendOrigins() {
  const configuredOrigins = (process.env.FRONTEND_ORIGINS || "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return [...new Set(["https://booom-gang.github.io", ...configuredOrigins])];
}

export function corsForFrontend(req, res, next) {
  const origin = req.get("origin");
  if (!origin) return next();

  const isSameOrigin = origin === `${req.protocol}://${req.get("host")}`;
  if (!isSameOrigin && !getConfiguredFrontendOrigins().includes(origin)) {
    if (req.method === "OPTIONS") return res.status(403).end();
    return next();
  }

  res.vary("Origin");
  res.set("Access-Control-Allow-Origin", origin);
  if (req.method === "OPTIONS") {
    res.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type, X-Admin-Password");
    res.set("Access-Control-Max-Age", "600");
    return res.status(204).end();
  }
  return next();
}

export function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  const configuredOrigins = getConfiguredFrontendOrigins();
  if (origin && origin !== `${req.protocol}://${req.get("host")}` && !configuredOrigins.includes(origin)) {
    return res.status(403).json({ error: "This request was not accepted." });
  }
  return next();
}
