import { validationResult } from "express-validator";

export function sendValidationErrors(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return res.status(400).json({
      error: "Please check the highlighted information and try again.",
      details: result.array().map(({ path, msg }) => ({ field: path, message: msg }))
    });
  }
  return next();
}

export function validateTextArray(value, maxLength, maxItems = 40) {
  return Array.isArray(value)
    && value.length <= maxItems
    && value.every((item) => typeof item === "string" && item.trim().length <= maxLength);
}

export function validVideoUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const path = url.pathname.split("/").filter(Boolean);
    if (["www.youtube.com", "youtube.com"].includes(url.hostname)) {
      return (url.pathname === "/watch" && Boolean(url.searchParams.get("v")))
        || (["embed", "shorts"].includes(path[0]) && Boolean(path[1]));
    }
    if (url.hostname === "www.youtube-nocookie.com") {
      return path[0] === "embed" && Boolean(path[1]);
    }
    if (url.hostname === "player.vimeo.com") {
      return path[0] === "video" && /^\d+$/.test(path[1] || "");
    }
    if (["www.loom.com", "loom.com"].includes(url.hostname)) {
      return ["embed", "share"].includes(path[0]) && Boolean(path[1]);
    }
    return false;
  } catch {
    return false;
  }
}

export function validHttpsLink(value) {
  if (!value || value.startsWith("[")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function validContactNumber(value) {
  if (typeof value !== "string" || value.length > 32) return false;
  if (!value || (value.startsWith("[") && value.endsWith("]"))) return true;
  const digits = value.replace(/\D/g, "");
  return /^\+?[\d\s().-]+$/.test(value) && digits.length >= 7 && digits.length <= 15;
}
