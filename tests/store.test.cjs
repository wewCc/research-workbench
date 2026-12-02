const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { Store } = require("../electron/store.cjs"),
  { backup, restore, verify } = require("../electron/backup.cjs");
test("新旧工作空间默认关闭前沿论文，重新打开时保留用户选择", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "前沿开关-"));
  let s = new Store(dir);
  t.after(() => {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  assert.throws(() => s.require("discovery"), /此功能已停用/);
  // Recreate a workspace written before discovery became opt-in.
  s.set("disabled", ["idea"]);
  s.db.prepare("DELETE FROM settings WHERE key=?").run("discoveryDefaultApplied");
  s.close();
  s = new Store(dir);
  assert.deepEqual(s.state().settings.disabled.sort(), ["discovery", "idea"]);
  s.toggle({ feature: "discovery", enable: true, apply: true });
  s.close();
  s = new Store(dir);
  assert(s.enabled("discovery"));
  assert(!s.enabled("idea"));
});
test("数据库、位置、记录来源、撤回与一致备份", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "科研测试-"));
  let s = new Store(path.join(dir, "工作空间"));
  t.after(() => {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const pdf = Buffer.from("%PDF-1.4\n"),
    p = s.importPaper({ bytes: pdf, title: "实验 A" });
  s.importPaper({ existing: p, bytes: pdf, lang: "zh" });
  const tag = s.create({ type: "tag", title: "阅读标记" });
  const edge = { a: p, b: tag, kind: "标签" };
  for (const lang of ["zh", "en", "zh"])
    s.link({ ...edge, citation: { lang, location: "2" } });
  assert.equal(
    s.state().relations.find((e) => e.b === tag).citations.length,
    2,
  );
  s.position({ key: p, lang: "en", pos: { page: 5 } });
  s.position({ key: p, lang: "zh", pos: { page: 8 } });
  const i = s.create({ type: "idea", title: "独立想法" }),
    e = s.create({
      type: "experiment",
      title: "试验",
      data: { source: "个人想法实验" },
      owner: i,
    });
  assert.throws(() =>
    s.create({
      type: "experiment",
      title: "无效归属",
      data: { source: "个人想法实验" },
      owner: p,
    }),
  );
  const a = s.primary({
    key: p,
    start: "2026-12-01T09:00",
    end: "2026-12-01T10:00",
  });
  s.primary({ key: null });
  assert.equal(s.primary({ key: p }), a);
  s.update({ key: i, title: "修改" });
  s.restoreRevision({ key: i, seq: s.history(i).at(-1).seq });
  assert.equal(s.record(i).title, "独立想法");
  s.trash(i);
  assert(!s.state().relations.some((r) => r.a === e));
  s.untrash(i);
  assert(s.state().relations.some((r) => r.a === e));
  assert.deepEqual(
    new Set(s.toggle({ feature: "paper", enable: false })),
    new Set(["paper", "reader", "knowledge", "quickrecord"]),
  );
  assert(s.enabled("reader"));
  s.toggle({ feature: "paper", enable: false, apply: true });
  assert(!s.enabled("reader"));
  assert(s.enabled("idea"));
  s.toggle({ feature: "reader", enable: true, apply: true });
  const b = backup(s, dir),
    copy = restore(b, dir);
  s.close();
  s = new Store(copy);
  assert.equal(
    s.state().relations.find((e) => e.b === tag).citations.length,
    2,
  );
  s.unlink(edge);
  s.link(edge);
  assert.equal(
    s.state().relations.find((e) => e.b === tag).citations,
    undefined,
  );
  assert.equal(s.position({ key: p, lang: "zh" }).page, 8);
  assert.equal(s.position({ key: p, lang: "en" }).page, 5);
  assert.equal(s.record(i).title, "独立想法");
  fs.appendFileSync(path.join(b, "research.sqlite"), "x");
  assert.throws(() => verify(b), /校验失败/);
});
