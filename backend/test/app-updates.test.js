import assert from "node:assert/strict";
import test from "node:test";
import { isAndroidApk, parseAppReleaseFields } from "../src/app-updates.js";

function makeZip(entries) {
  const localRecords = [];
  const centralRecords = [];
  let localOffset = 0;

  for (const [filename, value] of entries) {
    const name = Buffer.from(filename);
    const content = Buffer.from(value);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt32LE(content.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(name.length, 26);
    localRecords.push(localHeader, name, content);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt32LE(content.length, 20);
    centralHeader.writeUInt32LE(content.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt32LE(localOffset, 42);
    centralRecords.push(centralHeader, name);
    localOffset += localHeader.length + name.length + content.length;
  }

  const centralDirectory = Buffer.concat(centralRecords);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, centralDirectory, endRecord]);
}

test("parses app release metadata and defaults optional values", () => {
  assert.deepEqual(parseAppReleaseFields({
    versionCode: "2",
    versionName: "1.1.0",
    releaseNotes: "  Better performance  "
  }), {
    versionCode: 2,
    versionName: "1.1.0",
    releaseNotes: "Better performance",
    forceUpdate: false
  });
});

test("rejects malformed or unsafe release metadata", () => {
  assert.throws(() => parseAppReleaseFields({ versionCode: "1.2", versionName: "1.0" }), /versionCode/);
  assert.throws(() => parseAppReleaseFields({ versionCode: "2", versionName: "../update.apk" }), /versionName/);
  assert.throws(() => parseAppReleaseFields({ versionCode: "2", versionName: "1.1", forceUpdate: "yes" }), /forceUpdate/);
});

test("accepts ZIP archives with APK manifest and dex entries only", () => {
  assert.equal(isAndroidApk(makeZip([
    ["AndroidManifest.xml", "manifest"],
    ["classes.dex", "dex"]
  ])), true);
  assert.equal(isAndroidApk(makeZip([
    ["AndroidManifest.xml", "manifest"],
    ["classes.dex", "dex"]
  ]).subarray(0, -3)), false);
  assert.equal(isAndroidApk(makeZip([
    ["AndroidManifest.xml", "manifest"],
    ["readme.txt", "not an APK"]
  ])), false);
});
