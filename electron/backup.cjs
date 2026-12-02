const fs = require("node:fs");
const path = require("node:path");
const { Store, hash, hasFileKey } = require("./store.cjs");
function backup(store, parent) {
  const dest = fs.mkdtempSync(path.join(parent, "Workbench-backup-"));
  fs.mkdirSync(path.join(dest, "attachments"));
  store.db.prepare("VACUUM INTO ?").run(path.join(dest, "research.sqlite"));
  const files = ["research.sqlite"];
  for (const name of fs.readdirSync(path.join(store.root, "attachments"))) {
    if (!hasFileKey(name)) continue;
    const relative = "attachments/" + name;
    fs.copyFileSync(path.join(store.root, relative), path.join(dest, relative));
    files.push(relative);
  }
  fs.writeFileSync(
    path.join(dest, "manifest.json"),
    JSON.stringify(
      {
        version: 1,
        created: new Date().toISOString(),
        files: files.map((name) => ({
          name,
          sha256: hash(fs.readFileSync(path.join(dest, name))),
        })),
      },
      null,
      2,
    ),
  );
  return dest;
}
function verify(dir) {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
  );
  if (
    manifest.version !== 1 ||
    !Array.isArray(manifest.files) ||
    !manifest.files.some((f) => f.name === "research.sqlite")
  )
    throw Error("不支持的备份清单。");
  for (const f of manifest.files) {
    if (
      f.name !== "research.sqlite" &&
      !(
        typeof f.name === "string" &&
        f.name.startsWith("attachments/") &&
        hasFileKey(f.name.slice(12))
      )
    )
      throw Error("清单包含无效附件名。");
    const resolved = fs.realpathSync(path.join(dir, f.name));
    if (
      path.relative(fs.realpathSync(dir), resolved).startsWith("..") ||
      hash(fs.readFileSync(resolved)) !== f.sha256
    )
      throw Error("备份校验失败：" + f.name);
  }
  return manifest;
}
function restore(dir, parent) {
  const manifest = verify(dir),
    dest = fs.mkdtempSync(path.join(parent, "ResearchWorkspace-"));
  fs.mkdirSync(path.join(dest, "attachments"));
  for (const f of manifest.files)
    fs.copyFileSync(path.join(dir, f.name), path.join(dest, f.name));
  const probe = new Store(dest);
  try {
    if (
      probe.db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok"
    )
      throw Error("数据库完整性检查失败。");
  } finally {
    probe.close();
  }
  return dest;
}
module.exports = { backup, verify, restore };
