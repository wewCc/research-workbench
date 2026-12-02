const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
module.exports = async function extended({
  app,
  page,
  nav,
  button,
  state,
  fixture,
  launchAgain,
  capture,
}) {
  const ids = await page.evaluate(async () => {
    const a = window.workbench,
      s = await a.state(),
      paper = s.records.find((r) => r.type === "paper"),
      idea = s.records.find((r) => r.type === "idea");
    const k = await a.create({
      type: "knowledge",
      owner: paper.id,
      title: "计算预算受限",
      data: { kind: "局限性", sourcePage: "第 5 页" },
    });
    const cat = await a.create({
      type: "category",
      title: "资源限制",
      data: { keywords: "预算" },
    });
    return { k, cat, paper: paper.id, idea: idea.id };
  });
  await nav("knowledge");
  await button("候选匹配").click();
  await page.getByText("建议分类", { exact: false }).waitFor();
  assert(
    !(await state()).relations.some((e) => e.a === ids.k && e.b === ids.cat),
  );
  await button("确认归类").click();
  await button("跨论文对比").click();
  await page.getByRole("cell", { name: "计算预算受限" }).waitFor();
  await nav("graph");
  await button("保存成果").click();
  await page.getByLabel("名称", { exact: true }).fill("研究关系快照");
  await page.getByRole("combobox", { name: /关联论文或研究方向/ }).click();
  await page
    .getByRole("option", {
      name: (await state()).records.find((r) => r.id === ids.paper).title,
      exact: true,
    })
    .click();
  await page.keyboard.press("Escape");
  await button("保存").click();
  await button("打开交互快照").click();
  await page.locator(".graphcanvas canvas").first().waitFor();
  await capture("已保存图谱.png");
  const snap = (await state()).records.find((r) => r.type === "snapshot");
  assert(snap.data.preview.startsWith("data:image/png"));
  assert(snap.data.elements.some((e) => e.data.reason));
  await nav("settings");
  await button("功能与布局").click();
  const paperRow = page
    .locator(".line")
    .filter({ has: page.getByText("论文库", { exact: true }) });
  await paperRow.getByLabel("启用", { exact: true }).click();
  await page
    .getByRole("dialog")
    .getByText(/阅读时快速记录/)
    .waitFor();
  await button("取消").click();
  assert(!(await state()).settings.disabled?.includes("paper"));
  await paperRow.getByLabel("启用", { exact: true }).click();
  await button("确认").click();
  assert((await state()).settings.disabled.includes("quickrecord"));
  assert((await state()).records.some((r) => r.id === ids.idea));
  await paperRow.getByLabel("启用", { exact: true }).click();
  await button("确认").click();
  await nav("study");
  await button("记录时长").click();
  await page.getByLabel("实际学习分钟数").fill("25");
  await button("保存").click();
  await page.getByText("累计 25 分钟").waitFor();
  await page.getByLabel("全局搜索").fill("首轮预实验");
  await page.getByLabel("全局搜索").press("Enter");
  await page
    .locator(".searchrow")
    .filter({ hasText: "首轮预实验" })
    .first()
    .waitFor();
  if (process.env.WORKBENCH_TEST_DISCOVERY === "1") {
    await page.evaluate(() => window.workbench.toggle({feature: "discovery", enable: true, apply: true}));
    await page.reload();
    await nav("discovery");
    await page.getByPlaceholder("研究方向或关键词").fill("retrieval");
    await button("检索论文").click();
    await page
      .getByRole("status")
      .filter({ hasText: /找到|检索失败|没有检索到/ })
      .waitFor({ timeout: 30000 });
    const msg = await page.getByRole("status").first().innerText(),
      n = await page.locator("article.sheet").count();
    console.log("联网检索结果：" + msg + "，显示 " + n + " 条。");
    assert(n > 0 && n <= 10);
    fs.writeFileSync(
      path.join(fixture, "检索核验.json"),
      JSON.stringify(
        {
          query: "retrieval",
          status: msg,
          displayed: n,
          titles: await page.locator("article.sheet h2").allTextContents(),
        },
        null,
        2,
      ),
    );
  }
  await nav("settings");
  const backupRoot = path.join(fixture, "备份目标");
  fs.mkdirSync(backupRoot);
  const outRoot = path.join(fixture, "迁移位置");
  fs.mkdirSync(outRoot);
  const oldRoot = (await state()).root;
  await app.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [root],
    });
  }, backupRoot);
  await button("备份到目录").click();
  await page
    .getByRole("status")
    .filter({ hasText: "Workbench-backup-" })
    .waitFor();
  const backupDir = path.join(backupRoot, fs.readdirSync(backupRoot)[0]);
  await app.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [paths.shift()],
      });
      dialog.showMessageBox = async () => ({ response: 1 });
    },
    [backupDir, outRoot],
  );
  await button("从备份恢复到新位置").click();
  await page.waitForFunction(
    (old) => window.workbench.state().then((s) => s.root !== old),
    oldRoot,
  );
  const restored = await state();
  const paper = restored.records.find((r) => r.id === ids.paper),
    exp = restored.records.find((r) => r.type === "experiment");
  assert(paper.data.note);
  assert(
    fs.existsSync(path.join(restored.root, "attachments", paper.data.files.zh)),
  );
  assert(
    fs.existsSync(
      path.join(restored.root, "attachments", exp.data.attachments[0].key),
    ),
  );
  console.log(
    "通过：桌面备份与恢复到新的中文路径，论文、Notebook、笔记与图谱均保留。",
  );
  ({ app, page } = await launchAgain());
  await nav("graph");
  await page.locator(".datarow").filter({ hasText: "研究关系快照" }).click();
  await button("打开交互快照").click();
  await page.locator(".graphcanvas canvas").first().waitFor();
  assert(
    (await state()).relations.some((e) => e.a === snap.id && e.b === ids.paper),
  );
  console.log(
    "通过：候选确认与对比、快照关联及重启重开、两级依赖取消与确认、学习曲线、全局搜索。",
  );
};
