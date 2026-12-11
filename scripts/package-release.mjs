import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { validateRelease } from "./check-release.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { meta } = validateRelease(root);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const entries = {};
const roots = ["plugin.js", "README.md", "README.zh-CN.md", "CHANGELOG.md", "CHANGELOG.zh-CN.md", "LICENSE", "NOTICE", "CONTRIBUTING.md", "AGENTS.md", "package.json", "package-lock.json", "fixture.json", ".gitignore", ".gitattributes", ".github", "scripts", "tests", "docs", "compat"];

function collect(relative) {
  const absolute = path.join(root, relative);
  if (readdirSync(path.dirname(absolute), { withFileTypes: true }).find(entry => entry.name === path.basename(absolute))?.isDirectory()) {
    for (const entry of readdirSync(absolute).sort()) collect(relative + "/" + entry);
  } else entries[relative] = readFileSync(absolute);
}
roots.forEach(collect);
const sums = Object.keys(entries).sort().map(name => hash(entries[name]) + "  " + name).join("\n") + "\n";
entries["SHA256SUMS.txt"] = strToU8(sums);
const archive = zipSync(entries, { level: 9 });
const unpacked = unzipSync(archive);
for (const [name, bytes] of Object.entries(entries)) assert.deepEqual(Buffer.from(unpacked[name]), Buffer.from(bytes), "ZIP round-trip mismatch: " + name);

const destination = path.join(root, "dist");
mkdirSync(destination, { recursive: true });
const name = `mmsp-new2api-${meta.version}.zip`;
writeFileSync(path.join(destination, name), archive);
writeFileSync(path.join(destination, name + ".sha256"), hash(archive) + "  " + name + "\n");
console.log(`Packaged ${name}: ${Object.keys(entries).length} files; all ZIP entries verified`);
