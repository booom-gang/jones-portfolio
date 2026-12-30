const contentCacheKey = "eva-portfolio-public-content-v1";
const apiBaseUrl = (
  import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV ? "" : "https://executive-va-portfolio.onrender.com")
).replace(/\/+$/, "");
export const isSupabaseBackend = apiBaseUrl.includes(".supabase.co/functions/v1");
export const apiHeaders = isSupabaseBackend && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  ? { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY }
  : {};

export function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${apiBaseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

export function projectWithUrls(project) {
  return {
    ...project,
    pdfUrl: project.pdfFileId ? apiUrl(`/api/files/${project.pdfFileId}`) : null,
    thumbnailUrl: project.thumbnailFileId ? apiUrl(`/api/files/${project.thumbnailFileId}?variant=thumbnail`) : null
  };
}

function normalizePublicContent(content) {
  return { ...content, projects: content.projects.map(projectWithUrls) };
}

export function readCachedContent() {
  try {
    const stored = window.localStorage.getItem(contentCacheKey);
    const parsed = stored ? JSON.parse(stored) : null;
    return parsed
      && parsed.settings
      && Array.isArray(parsed.services)
      && Array.isArray(parsed.projects)
      && Array.isArray(parsed.testimonials)
      ? normalizePublicContent(parsed)
      : null;
  } catch {
    return null;
  }
}

export function writeCachedContent(content) {
  try {
    window.localStorage.setItem(contentCacheKey, JSON.stringify(content));
  } catch {
    // The in-memory content remains available when browser storage is unavailable or full.
  }
}

export async function fetchPublicContent() {
  const response = await fetch(apiUrl("/api/content"), {
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json", ...apiHeaders }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Portfolio content could not be loaded.");
  if (!payload.settings || !Array.isArray(payload.services) || !Array.isArray(payload.projects) || !Array.isArray(payload.testimonials)) {
    throw new Error("The server returned incomplete portfolio content.");
  }
  const content = normalizePublicContent(payload);
  writeCachedContent(content);
  return content;
}

export async function apiRequest(url, options = {}) {
  let response;
  try {
    response = await fetch(apiUrl(url), {
      credentials: "omit",
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        Accept: "application/json",
        ...apiHeaders,
        ...options.headers
      }
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Could not reach the portfolio server. Check this device's connection and try again.");
    }
    throw error;
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "The request could not be completed.");
    error.status = response.status;
    error.details = payload.details || [];
    error.messageSaved = payload.messageSaved === true;
    throw error;
  }
  return payload;
}

export function jsonOptions(method, body) {
  return { method, body: JSON.stringify(body) };
}
