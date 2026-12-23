import { HttpError } from "./errors.js";

export const maxAppApkBytes = 100 * 1024 * 1024;

export function parseAppReleaseFields(fields) {
  const versionCodeText = fields?.versionCode;
  const versionCode = typeof versionCodeText === "string" && /^\d+$/.test(versionCodeText)
    ? Number(versionCodeText)
    : NaN;
  const versionName = typeof fields?.versionName === "string" ? fields.versionName.trim() : "";
  const releaseNotes = typeof fields?.releaseNotes === "string" ? fields.releaseNotes.trim() : "";
  const forceUpdateText = fields?.forceUpdate;

  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    throw new HttpError(400, "versionCode must be a positive whole number.");
  }
  if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$/.test(versionName)) {
    throw new HttpError(400, "versionName must be 1–32 letters, numbers, dots, plus signs, underscores, or hyphens.");
  }
  if (releaseNotes.length > 2000) {
    throw new HttpError(400, "Release notes must be 2000 characters or fewer.");
  }
  if (forceUpdateText !== undefined && forceUpdateText !== "true" && forceUpdateText !== "false") {
    throw new HttpError(400, "forceUpdate must be true or false.");
  }

  return {
    versionCode,
    versionName,
    releaseNotes,
    forceUpdate: forceUpdateText === "true"
  };
}

export function isAndroidApk(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.length > maxAppApkBytes) return false;
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) return false;

  const minimumEndOffset = Math.max(0, buffer.length - 22 - 0xffff);
  let endOffset = -1;
  for (let offset = buffer.length - 22; offset >= minimumEndOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50
        && offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) return false;

  const diskNumber = buffer.readUInt16LE(endOffset + 4);
  const centralDirectoryDisk = buffer.readUInt16LE(endOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(endOffset + 8);
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const directorySize = buffer.readUInt32LE(endOffset + 12);
  const directoryOffset = buffer.readUInt32LE(endOffset + 16);
  const directoryEnd = directoryOffset + directorySize;
  if (diskNumber !== 0 || centralDirectoryDisk !== 0 || entriesOnDisk !== entryCount
      || entryCount < 2 || directoryEnd !== endOffset || directoryEnd > buffer.length) return false;

  const names = new Set();
  let offset = directoryOffset;
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (offset + 46 > directoryEnd || buffer.readUInt32LE(offset) !== 0x02014b50) return false;
    const flags = buffer.readUInt16LE(offset + 8);
    const filenameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const entryEnd = offset + 46 + filenameLength + extraLength + commentLength;
    if (entryEnd > directoryEnd || (flags & 1) !== 0) return false;
    names.add(buffer.toString("utf8", offset + 46, offset + 46 + filenameLength));
    offset = entryEnd;
  }

  return offset === directoryEnd
    && names.has("AndroidManifest.xml")
    && [...names].some((name) => /^classes(?:\d+)?\.dex$/.test(name));
}
