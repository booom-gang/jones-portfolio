import { authCookieName, verifyAdminToken } from "./auth.js";

export function requireAdmin(req, res, next) {
  const token = req.cookies[authCookieName];
  if (!token) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }
  try {
    req.admin = verifyAdminToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
}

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
