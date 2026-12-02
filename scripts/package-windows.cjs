const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { name, version, main, description } = require("../package.json");

const root = path.resolve(__dirname, "..");
const stage = path.join(root, ".test-work", "windows-package");
const compiler = process.env.ISCC_PATH || path.join(root, ".test-work/inno-compiler/ISCC.exe");
const editIcon = process.env.RCEDIT_PATH || path.join(root, ".test-work/package/bin/rcedit-x64.exe");
fs.mkdirSync(stage, { recursive: true });
fs.writeFileSync(path.join(stage, "package.json"), JSON.stringify({ name, version, main, description }));
const binary = path.join(stage, "ResearchWorkbench.exe");
fs.copyFileSync(require("electron"), binary);
execFileSync(editIcon, [binary, "--set-icon", path.join(root, "public/icons/default.ico"),
  "--set-version-string", "ProductName", "研序", "--set-version-string", "FileDescription", "研序科研工作台",
  "--set-version-string", "OriginalFilename", "ResearchWorkbench.exe",
  "--set-file-version", version, "--set-product-version", version], { stdio: "inherit" });
execFileSync(compiler, ["/Qp", "/DAppRelease=" + version, path.join(__dirname, "windows.iss")], { stdio: "inherit" });
