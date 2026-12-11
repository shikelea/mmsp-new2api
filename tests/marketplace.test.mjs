import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { readMeta, checkReleaseFiles, validateRelease } from "../scripts/check-release.mjs";

const source = readFileSync(new URL("../plugin.js", import.meta.url), "utf8");
const meta = readMeta(source);
const files = Object.fromEntries(["README.md", "README.zh-CN.md", "CHANGELOG.md", "CHANGELOG.zh-CN.md"].map(file => [file, readFileSync(new URL("../" + file, import.meta.url), "utf8")]));

test("marketplace can read the published metadata without running JavaScript", async () => {
  const runtime = await import("../plugin.js");
  assert.deepEqual(meta, runtime.meta);
  assert.equal(meta.key, "shikelea_mmsp");
  assert.equal(meta.baseUrl, undefined);
  assert.equal(validateRelease(undefined, "v" + meta.version).guides, 2);
});

test("marketplace checks reject the previously used variable-valued models metadata", () => {
  assert.throws(() => readMeta(source.replace('models: ["mmsp-fetch-models-first"]', "models: [SETUP_MODEL]")), /literal/);
  assert.throws(() => readMeta(source.replace('key: "shikelea_mmsp"', 'key: "mmsp"')), /shikelea_/);
  assert.throws(() => readMeta(source + "\nimport x from 'x';"), /self-contained/);
});

test("release checks reject version mismatches and translated category drift", () => {
  assert.throws(() => checkReleaseFiles({ ...meta, version: "99.0.0" }, files), /metadata/);
  const changed = { ...files, "CHANGELOG.zh-CN.md": files["CHANGELOG.zh-CN.md"].replace("### Fixed", "### Changed") };
  assert.throws(() => checkReleaseFiles(meta, changed), /translated categories/);
  assert.throws(() => validateRelease(undefined, "v99.0.0"), /tag must equal/);
});

test("release Markdown checks reject hidden HTML, images, unsafe links and nested entries", () => {
  for (const suffix of ["\n<!-- hidden -->", "\n![image](x.png)", "\n[x](javascript:alert)"]) {
    assert.throws(() => checkReleaseFiles(meta, { ...files, "README.md": files["README.md"] + suffix }), /HTML|images|link scheme/);
  }
  const nested = files["CHANGELOG.md"].replace("- Connect independent", "- Parent\n  - Connect independent");
  assert.throws(() => checkReleaseFiles(meta, { ...files, "CHANGELOG.md": nested }), /inline paragraph/);
});
