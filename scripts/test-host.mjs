import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const flag = process.argv.indexOf("--binary");
const binary = flag >= 0 ? process.argv[flag + 1] : process.env.NEW_API_BIN;
if (!binary) {
  console.error("Supply --binary /path/to/new-api or NEW_API_BIN. Download an official release or use the documented Docker command.");
  process.exitCode = 1;
} else {
  for (const args of [["plugin", "lint", "plugin.js"], ["plugin", "test", "plugin.js", "--fixture", "tests/fixture.json"]]) {
    const result = spawnSync(path.resolve(binary), args, { cwd: root, stdio: "inherit", shell: false });
    if (result.error) throw result.error;
    if (result.status !== 0) { process.exitCode = result.status || 1; break; }
  }
}
