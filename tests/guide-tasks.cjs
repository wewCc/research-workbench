const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = async function ({ page, app, button, nav, fixture, capture }) {
  const manual = page
    .locator(".taskline")
    .filter({ hasText: "核对证据句的来源页码" });
  const checkbox = manual.getByRole("checkbox"),
    was = await checkbox.isChecked();
  await checkbox.click();
  await manual.getByRole("checkbox", { checked: !was }).waitFor();
  await page
    .getByRole("heading", { name: "科研工作台", exact: true })
    .waitFor();
  await checkbox.click();
  await manual.getByRole("checkbox", { checked: was }).waitFor();
  const auto = page
    .locator(".taskline")
    .filter({ hasText: "读完预算路由的对照方法" });
  assert.equal(await auto.getByRole("checkbox").count(), 0);
  await auto.getByText("勾完论文的全部阅读阶段后完成").waitFor();
  await auto.scrollIntoViewIfNeeded();
  await capture("计划完成规则.png");
  await auto.getByRole("button", { name: "查看论文" }).click();
  await button("分屏阅读").waitFor();
  await nav("settings");
  await button("帮助与快捷键").click();
  await button("打开使用手册").click();
  const guide = page.getByRole("dialog", { name: "使用手册" });
  const menu = guide.getByRole("navigation", { name: "手册目录" });
  const titles = await menu.getByRole("button").allTextContents();
  assert.equal(titles.length, 17);
  for (const title of titles) {
    await menu.getByRole("button", { name: title, exact: true }).click();
    await guide.getByRole("heading", { name: title, exact: true }).waitFor();
    assert((await guide.locator("dt").count()) >= 2);
  }
  await guide.getByLabel("查找手册章节").fill("自动完成");
  await menu.getByRole("button", { name: "科研计划", exact: true }).click();
  await guide.getByLabel("查找手册章节").fill("");
  await capture("使用手册.png");
  await page.keyboard.press("Escape");
  await button("启动使用向导").waitFor();
  await button("启动使用向导").click();
  const dock = page.getByRole("region", { name: "使用向导" });
  await dock.getByRole("heading", { name: "工作台", exact: true }).waitFor();
  await dock.getByRole("button", { name: "下一栏目" }).click();
  await dock.getByRole("heading", { name: "论文库", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await button("启动使用向导").click();
  const recentBefore = await page.evaluate(
    async () => (await window.workbench.state()).settings.readerRecent,
  );
  const seen = [];
  for (let i = 0; i < 150; i++) {
    const title = await dock.locator("h2").innerText();
    await page
      .locator(".tour-dock[data-phase=ready]")
      .waitFor({ timeout: 8000 })
      .catch(() => {
        throw Error("未定位到向导目标：" + title);
      });
    const target = page.locator(".tour-target");
    assert.equal(await target.count(), 1, title);
    const targetBox = await target.boundingBox(),
      panelBox = await dock.boundingBox();
    assert(
      targetBox &&
        panelBox &&
        (targetBox.x + targetBox.width <= panelBox.x + 1 ||
          targetBox.y + targetBox.height <= panelBox.y + 1 ||
          (targetBox.height > panelBox.y / 2 && targetBox.y < panelBox.y)),
      "讲解区遮住了目标：" + title,
    );
    seen.push(title);
    if (title === "继续阅读") {
      assert.equal((await target.innerText()).trim(), "继续阅读");
      await capture("向导-继续阅读.png");
      await dock.getByRole("button", { name: "上一步" }).click();
      await dock
        .getByRole("heading", { name: "主要阅读任务", exact: true })
        .waitFor();
      await dock.getByRole("button", { name: "下一步" }).click();
    }
    if (await dock.getByRole("button", { name: "完成", exact: true }).count()) {
      await dock.getByRole("button", { name: "完成", exact: true }).click();
      break;
    }
    await dock.getByRole("button", { name: "下一步", exact: true }).click();
  }
  await button("启动使用向导").waitFor();
  assert.equal(await page.locator(".tour-target").count(), 0);
  for (const required of [
    "继续阅读",
    "阅读工具栏",
    "浏览 Notebook",
    "科研想法",
    "知识图谱",
    "搜索工作空间",
    "查找快捷键",
  ])
    assert(seen.includes(required), required);
  assert.equal(
    await page.evaluate(
      async () => (await window.workbench.state()).settings.readerRecent,
    ),
    recentBefore,
  );
  console.log(
    "通过：17 章独立使用手册、" +
      seen.length +
      " 个真实控件定位、上一项、下一栏目、退出与返回。",
  );
  const stats = await page.evaluate(async () => {
    const a = window.workbench;
    const day = (await a.state()).records
      .filter((r) => r.type === "study")
      .map((r) => r.data.date)
      .sort()
      .at(-1);
    for (let i = 1; i <= 16; i++)
      await a.create({
        type: "study",
        title: "列表验证 " + i,
        data: { date: day, minutes: 1 },
      });
    const key = await a.create({
      type: "metric",
      title: "历史翻页验证",
      data: {},
    });
    for (let i = 0; i < 22; i++) await a.checkpoint(key);
    return { day, revisions: (await a.history(key)).length };
  });
  await page.reload();
  await nav("study");
  await page.getByLabel("截止日期").fill(stats.day);
  const list = page.locator("section.sheet").filter({
    has: page.getByRole("heading", { name: "学习记录", exact: true }),
  });
  for (const n of [10, 10, 3]) {
    await list.locator(".line").first().waitFor();
    assert.equal(await list.locator(".line").count(), n);
    if (n === 10) await list.getByRole("button", { name: "下一页" }).click();
  }
  await nav("metric");
  await page.locator(".datarow").filter({ hasText: "历史翻页验证" }).click();
  await button("历史").click();
  const history = page.getByRole("dialog", { name: "历史版本" });
  await history.getByRole("button", { name: "预览" }).first().waitFor();
  for (let i = 0; i < stats.revisions; i += 10) {
    if (i) await history.getByRole("button", { name: "下一页" }).click();
    assert.equal(
      await history.getByRole("button", { name: "预览" }).count(),
      Math.min(10, stats.revisions - i),
    );
  }
  await history.getByRole("button", { name: "预览" }).last().click();
  await history.getByRole("heading", { name: "历史翻页验证" }).waitFor();
  await history.getByRole("button", { name: "关闭", exact: true }).click();
  const expTitle = await page.evaluate(async () => {
    const a = window.workbench,
      exp = (await a.state()).records.find((r) => r.type === "experiment");
    for (let i = 1; i <= 12; i++)
      await a.result({
        key: exp.id,
        result: {
          ...exp.data.results[0],
          method: "ExportTest" + String(i).padStart(2, "0"),
        },
      });
    return exp.title;
  });
  await page.reload();
  await nav("experiment");
  await page.locator(".datarow").filter({ hasText: expTitle }).click();
  await button("报告").click();
  const reportTable = page.locator(".printarea table").filter({
    has: page.getByRole("columnheader", { name: "方法", exact: true }),
  });
  await reportTable.getByRole("button", { name: "下一页" }).click();
  await reportTable.getByRole("cell", { name: "ExportTest12" }).waitFor();
  assert.doesNotMatch(
    await page.locator(".printarea").innerText(),
    /共\s*\d+\s*条|每页\s*10\s*条|1\s*\/\s*1\s*页/,
  );
  const output = path.join(fixture, "跨页完整报告.pdf");
  await app.evaluate(({ dialog }, filename) => {
    dialog.showSaveDialog = async () => ({
      filePath: filename,
      canceled: false,
    });
  }, output);
  await button("导出 PDF").click();
  await page.getByRole("status").filter({ hasText: "已导出至" }).waitFor();
  assert(require("node:fs").statSync(output).size > 3000);
  await reportTable.getByRole("cell", { name: "ExportTest12" }).waitFor();
  await nav("home");
  console.log(
    "通过：手动完成与撤销、自动来源入口、23 条学习记录及历史版本翻页。",
  );
};
