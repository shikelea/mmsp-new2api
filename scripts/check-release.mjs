import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { parse } from "acorn";
import { parseDocument, visit } from "yaml";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";

const categories = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security", "Migration"];
const parser = unified().use(remarkParse).use(remarkGfm);
const root = fileURLToPath(new URL("../", import.meta.url));
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function check(condition, message) {
  assert.ok(condition, message);
}

function literal(node) {
  if (node?.type === "Literal" && !node.regex && !node.bigint) return node.value;
  if (node?.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "Literal" && typeof node.argument.value === "number") return -node.argument.value;
  if (node?.type === "ArrayExpression") return node.elements.map(literal);
  check(node?.type === "ObjectExpression", "meta must contain only literal values (no variables, calls, templates or spreads)");
  const entries = node.properties.map(property => {
    check(property.type === "Property" && property.kind === "init" && !property.computed && !property.method && !property.shorthand, "meta properties must be plain literal properties");
    const key = property.key.type === "Identifier" ? property.key.name : property.key.value;
    check(typeof key === "string", "meta keys must be strings");
    return [key, literal(property.value)];
  });
  check(new Set(entries.map(([key]) => key)).size === entries.length, "meta must not contain duplicate keys");
  return Object.fromEntries(entries);
}

function walk(node, callback) {
  if (!node || typeof node !== "object") return;
  callback(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, callback));
    else if (value && typeof value === "object") walk(value, callback);
  }
}

export function readMeta(source) {
  check(!source.startsWith("\uFEFF"), "plugin.js must have no BOM");
  check(Buffer.byteLength(source) <= 1024 * 1024, "plugin.js exceeds 1 MiB");
  const ast = parse(source, { ecmaVersion: "latest", sourceType: "module" });
  const declarations = ast.body.filter(node => node.type === "ExportNamedDeclaration")
    .flatMap(node => node.declaration?.declarations || []).filter(node => node.id.name === "meta");
  check(declarations.length === 1, "plugin.js must export one literal meta object");
  walk(ast, node => {
    check(!["ImportDeclaration", "ImportExpression", "AwaitExpression", "ExportAllDeclaration"].includes(node.type), "plugin.js must be self-contained and synchronous");
    check(node.async !== true, "plugin.js cannot contain async functions");
    if (node.type === "CallExpression") check(!["fetch", "require"].includes(node.callee.name), "plugin.js cannot call global fetch or require");
    if (node.type === "Identifier") check(!["process", "Deno", "Bun", "globalThis", "XMLHttpRequest"].includes(node.name), "plugin.js cannot access environment or external runtimes");
  });
  const meta = literal(declarations[0].init);
  check(meta.apiVersion === 1, "meta.apiVersion must be 1");
  check(/^shikelea_[a-z0-9_-]+$/.test(meta.key) && meta.key.length <= 30, "meta.key must use the shikelea_ prefix and fit 30 characters");
  check(meta.key === "shikelea_mmsp", "the published plugin key is fixed to shikelea_mmsp");
  check(semver.test(meta.version), "meta.version must be semver");
  check(meta.author?.name === "shikelea", "meta.author.name must identify shikelea");
  for (const field of ["name", "description"]) {
    check(typeof meta[field]?.en === "string" && meta[field].en.trim(), `meta.${field}.en is required`);
    check(typeof meta[field]?.zh === "string" && meta[field].zh.trim(), `meta.${field}.zh is required`);
  }
  check(meta.relay?.length > 0, "the provider part requires relay routes");
  check(meta.models?.length > 0, "rc.51 compatibility requires a nonempty static model list");
  check(meta.baseUrl === undefined, "generic MMSP must use each channel's Base URL");
  for (const field of ["routes", "protocols", "fetchMode", "usageSchema", "auth", "channelTypes", "upstreams"]) check(meta[field] === undefined, "provider-only plugin cannot declare " + field);
  return meta;
}

function markdown(file, source) {
  check(typeof source === "string", `${file}: file is missing`);
  check(!source.startsWith("\uFEFF") && Buffer.byteLength(source) <= 256 * 1024, `${file}: use UTF-8 without BOM, under 256 KiB`);
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  let frontmatter = {};
  let body = source;
  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    check(end > 0, `${file}: unclosed front matter`);
    const document = parseDocument(lines.slice(1, end).join("\n"), { schema: "core", uniqueKeys: true });
    check(document.errors.length === 0 && document.warnings.length === 0, `${file}: invalid plain YAML`);
    visit(document, (_, node) => { check(!node?.anchor && !node?.tag && node?.constructor?.name !== "Alias", `${file}: YAML tags and anchors are not allowed`); });
    frontmatter = document.toJS({ maxAliasCount: 0 });
    check(frontmatter && typeof frontmatter === "object" && !Array.isArray(frontmatter), `${file}: front matter must be a mapping`);
    body = lines.slice(end + 1).join("\n");
  }
  const tree = parser.parse(body);
  check(tree.children[0]?.type === "heading" && tree.children[0].depth === 1, `${file}: body must start with a level-1 heading`);
  walk(tree, node => {
    check(!["html", "image", "imageReference", "footnoteDefinition", "footnoteReference"].includes(node.type), `${file}: HTML, images and footnotes are not allowed`);
    if (node.type === "link" || node.type === "definition") {
      const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(node.url)?.[1].toLowerCase();
      check(!scheme || ["http", "https", "mailto"].includes(scheme), `${file}: unsupported link scheme`);
      check(!node.url.startsWith("//") && !/[\u0000-\u001f\\]/.test(node.url), `${file}: invalid link`);
    }
  });
  return { frontmatter, tree };
}

const text = node => node.value ?? node.children?.map(text).join("") ?? "";
const canonicalLocale = locale => { try { return Intl.getCanonicalLocales(locale)[0] === locale; } catch { return false; } };

function translations(file, data, prefix) {
  const entries = Object.entries(data.translations || {});
  check(entries.length <= 10, `${file}: at most 10 translations`);
  for (const [locale, name] of entries) check(locale !== "en" && canonicalLocale(locale) && name === `${prefix}.${locale}.md`, `${file}: translations must name canonical sibling files`);
  return entries;
}

export function checkReleaseFiles(meta, files) {
  const read = file => markdown(file, files[file]);
  const readme = read("README.md");
  const guides = [["README.md", "en", readme], ...translations("README.md", readme.frontmatter, "README").map(([locale, file]) => [file, locale, read(file)])];
  for (const [file, locale, document] of guides) {
    const allowed = locale === "en" ? ["locale", "translations"] : ["locale"];
    check(Object.keys(document.frontmatter).every(key => allowed.includes(key)), `${file}: unknown front matter key`);
    check(document.frontmatter.locale === undefined || document.frontmatter.locale === locale, `${file}: locale must be ${locale}`);
  }
  const changelog = read("CHANGELOG.md");
  const logs = [["CHANGELOG.md", "en", changelog], ...translations("CHANGELOG.md", changelog.frontmatter, "CHANGELOG").map(([locale, file]) => [file, locale, read(file)])];
  let primaryCategories;
  for (const [file, locale, document] of logs) {
    const { frontmatter: fm, tree } = document;
    const allowed = ["changelogVersion", "plugin", "version", "locale", ...(locale === "en" ? ["translations"] : [])];
    check(Object.keys(fm).every(key => allowed.includes(key)), `${file}: unknown front matter key`);
    check(fm.changelogVersion === 1 && fm.plugin === meta.key && fm.version === meta.version && fm.locale === locale, `${file}: metadata does not match plugin/version/locale`);
    const [title, release, ...blocks] = tree.children;
    check(text(title) === "Changelog" && release?.type === "heading" && release.depth === 2 && text(release) === `[${meta.version}]`, `${file}: use # Changelog and one matching version heading`);
    check(blocks.length > 0 && blocks.length % 2 === 0, `${file}: categories must each contain one bullet list`);
    const used = [];
    for (let index = 0; index < blocks.length; index += 2) {
      const heading = blocks[index], list = blocks[index + 1], category = text(heading);
      check(heading.type === "heading" && heading.depth === 3 && categories.includes(category), `${file}: unsupported category ${category}`);
      check(list.type === "list" && !list.ordered && list.children.length > 0, `${file}: categories require nonempty unordered lists`);
      for (const item of list.children) {
        check(item.children.length === 1 && item.children[0].type === "paragraph", `${file}: each entry must be one inline paragraph`);
        walk(item, node => check(!["delete", "linkReference", "definition"].includes(node.type), `${file}: changelog entries cannot use strikethrough or reference links`));
      }
      used.push(category);
    }
    check(new Set(used).size === used.length && used.every((category, index) => index === 0 || categories.indexOf(category) > categories.indexOf(used[index - 1])), `${file}: categories are duplicated or out of order`);
    check(used.some(category => category !== "Migration"), `${file}: at least one non-Migration category is required`);
    if (locale === "en") primaryCategories = used;
    else assert.deepEqual(used, primaryCategories, `${file}: translated categories must match English`);
  }
  return { guides: guides.length, changelogs: logs.length };
}

export function validateRelease(directory = root, tag) {
  const source = readFileSync(path.join(directory, "plugin.js"), "utf8");
  const meta = readMeta(source);
  const names = ["README.md", "README.zh-CN.md", "CHANGELOG.md", "CHANGELOG.zh-CN.md"];
  const files = Object.fromEntries(names.map(name => [name, readFileSync(path.join(directory, name), "utf8")]));
  const result = checkReleaseFiles(meta, files);
  const pkg = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
  check(pkg.version === meta.version, "package version differs from meta.version");
  const lock = JSON.parse(readFileSync(path.join(directory, "package-lock.json"), "utf8"));
  check(lock.version === meta.version && lock.packages[""].version === meta.version, "lockfile version differs from meta.version");
  if (tag) check(tag === `v${meta.version}`, "tag must equal v" + meta.version);
  return { meta, ...result };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const flag = process.argv.indexOf("--tag");
    check(flag < 0 || typeof process.argv[flag + 1] === "string", "--tag requires a value");
    const { meta, guides, changelogs } = validateRelease(root, flag >= 0 ? process.argv[flag + 1] : undefined);
    console.log(`Release checks passed: ${meta.key}@${meta.version}; literal metadata, ${guides} guides, ${changelogs} changelogs`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
