import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { validateRelease } from "./check-release.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { meta } = validateRelease(root);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const files = ["plugin.js", "README.md", "README.zh-CN.md", "CHANGELOG.md", "CHANGELOG.zh-CN.md", "LICENSE", "NOTICE"];
const entries = Object.fromEntries(files.map(name => [name, readFileSync(path.join(root, name))]));
const sums = Object.keys(entries).sort().map(name => hash(entries[name]) + "  " + name).join("\n") + "\n";
entries["SHA256SUMS.txt"] = strToU8(sums);
const archive = zipSync(entries, { level: 9 });
const unpacked = unzipSync(archive);
assert.deepEqual(Object.keys(unpacked).sort(), Object.keys(entries).sort());
for (const [name, bytes] of Object.entries(entries)) assert.deepEqual(Buffer.from(unpacked[name]), Buffer.from(bytes), "ZIP round-trip mismatch: " + name);

const destination = path.join(root, "dist");
mkdirSync(destination, { recursive: true });
const name = `mmsp-new2api-${meta.version}.zip`;
writeFileSync(path.join(destination, name), archive);
writeFileSync(path.join(destination, name + ".sha256"), hash(archive) + "  " + name + "\n");
console.log(`Packaged ${name}: ${Object.keys(entries).length} files; all ZIP entries verified`);
