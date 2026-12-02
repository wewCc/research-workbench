const assert = require("node:assert/strict");

module.exports = async function ({ page, nav, button, state, capture }) {
  await nav("graph");
  const mode = page.getByRole("combobox", { name: "可视化模式" });
  await mode.fill("研究方向树");
  await page.getByRole("option", { name: "研究方向树", exact: true }).click();
  const chooser = page.getByRole("combobox", { name: "选择研究方向" });
  async function choose(title) {
    if ((await chooser.inputValue()) === title) return;
    await chooser.fill(title);
    await page.getByRole("option", { name: title, exact: true }).click();
  }
  await choose("自适应检索");
  const pane = page.getByRole("region", { name: "横向研究方向树" });
  const node = (name) => pane.getByRole("button", { name, exact: true });
  const root = node("自适应检索"),
    question = node("何时追加检索？");
  await question.click();
  await node("局限性").click();
  const issue = node("首轮证据不能覆盖全部子问题");
  const levels = [root, question, node("局限性"), issue];
  const xs = await Promise.all(
    levels.map(async (n) => (await n.boundingBox()).x),
  );
  assert(
    xs.every((x, i) => !i || x > xs[i - 1]),
    "每一层都在上一层的右侧",
  );
  // Two different branches have the same group label. Open only the root's papers.
  const rootPapers = node("相关论文").last();
  await rootPapers.click();
  await issue.waitFor();
  await node("把第二次检索留给难题").waitFor();
  await question.click();
  assert.equal(await issue.count(), 0);
  await node("把第二次检索留给难题").waitFor();
  await question.focus();
  await page.keyboard.press("Enter");
  await issue.waitFor();
  await capture("研究方向树.png");
  await issue.click();
  const inspector = page.locator(".inspector");
  await inspector
    .getByRole("link", { name: /把第二次检索留给难题.*第 2 页/ })
    .click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="页码"]')?.value === "2",
  );
  await button("返回来源").click();
  await issue.waitFor();
  await inspector.getByRole("button", { name: "查看来源记录" }).click();
  await page
    .getByRole("heading", { name: "首轮证据不能覆盖全部子问题", exact: true })
    .waitFor();
  await nav("graph");
  await issue.waitFor();
  await button("关闭详情").click();
  await button("保存成果").click();
  await page.getByLabel("名称", { exact: true }).fill("方向树测试快照");
  await button("保存").click();
  await button("打开交互快照").click();
  await issue.waitFor();
  const snapshot = (await state()).records.find(
    (r) => r.title === "方向树测试快照",
  );
  assert(snapshot.data.preview.startsWith("data:image/png;base64,"));
  assert.equal(snapshot.data.tree.title, "自适应检索");
  await nav("graph");

  // Add a second independent topic and enough direct questions to exercise paging.
  await page.evaluate(async () => {
    const wb = window.workbench;
    const owner = (await wb.state()).records.find(r => r.type === "paper" && !r.deleted).id;
    const id = await wb.create({
      type: "direction",
      title: "测试方向（分页）",
    });
    for (let i = 1; i <= 12; i++) {
      const q = await wb.create({
        type: "knowledge",
        owner,
        title: "分支问题 " + String(i).padStart(2, "0"),
        data: { kind: "研究问题" },
      });
      await wb.link({ a: id, b: q, kind: "关联" });
    }
    await wb.create({ type: "direction", title: "测试方向（空）" });
  });
  await page.reload();
  await nav("graph");
  await mode.fill("研究方向树");
  await page.getByRole("option", { name: "研究方向树", exact: true }).click();
  await choose("测试方向（分页）");
  assert.equal(
    await pane.getByRole("button", { name: /^分支问题/ }).count(),
    10,
  );
  await node("下一页").click();
  assert.equal(
    await pane.getByRole("button", { name: /^分支问题/ }).count(),
    2,
  );
  await node("上一页").click();
  await node("分支问题 01").waitFor();
  await choose("测试方向（空）");
  await page.getByText(/此方向还没有关联内容/).waitFor();
  await node("测试方向（空）").click();
  await button("查看来源记录").waitFor();
  await nav("home");
  console.log(
    "通过：方向树横向层级、独立收展、键盘操作、论文第 2 页溯源、返回保留分支、快照、10/2 分页和空方向。",
  );
};
