const assert = require("node:assert/strict"),
  path = require("node:path");
module.exports = async function ({ page, app, button, nav, state, fixture, capture }) {
  const personal = await state();
  // First launch has no papers. Exercise the actual entry button at the minimum window size.
  const bounds = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0],
      old = w.getBounds();
    w.setSize(960, 660);
    return old;
  });
  await nav("settings");
  await button("帮助与快捷键").click();
  await button("收起侧栏").click();
  await button("启动使用向导").click();
  const tour = page.getByRole("region", { name: "使用向导" });
  for (const title of ["工作台", "主要阅读任务", "导入第一篇论文"]) {
    await tour.getByRole("heading", { name: title, exact: true }).waitFor();
    await page.locator(".tour-dock[data-phase=ready]").waitFor();
    if (title !== "导入第一篇论文")
      await tour.getByRole("button", { name: "下一步" }).click();
  }
  const action = page.locator(".focusaction.tour-target");
  assert.equal((await action.innerText()).trim(), "导入第一篇论文");
  const rect = await action.boundingBox(),
    dock = await tour.boundingBox();
  assert(rect.y > 0 && rect.y + rect.height < dock.y);
  await capture("向导-小窗口.png");
  // Compare rendered pixels at the same locations with and without the shade.
  const samples = [
    [rect.x + 8, rect.y + rect.height / 2],
    [dock.x + 9, dock.y + 10],
    [dock.x + 12, 12], // top bar
    [5, 12], // sidebar
    [dock.x + 12, dock.y + dock.height + 6], // status bar
  ];
  async function greens(style) {
    const screenshot = await page.screenshot({ scale: "css", style });
    return app.evaluate(
      ({ nativeImage }, { png, samples }) => {
        const img = nativeImage.createFromBuffer(Buffer.from(png, "base64"));
        const pixels = img.toBitmap(),
          { width } = img.getSize();
        return samples.map(
          ([x, y]) => pixels[(Math.floor(y) * width + Math.floor(x)) * 4 + 1],
        );
      },
      { png: screenshot.toString("base64"), samples },
    );
  }
  const masked = await greens(),
    normal = await greens(".tour-shade { visibility: hidden !important }");
  assert.deepEqual(
    masked.slice(0, 2),
    normal.slice(0, 2),
    "框选目标与说明栏保持原亮度",
  );
  for (let i = 2; i < samples.length; i++)
    assert(
      Math.abs(masked[i] - (normal[i] * 0.38 + 27 * 0.62)) < 3,
      "背景像素应覆盖黑灰色蒙版",
    );
  await page.locator("main.content").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForFunction(() => {
    const target = document.querySelector(".tour-target").getBoundingClientRect();
    const top = document.querySelector("main.content").getBoundingClientRect().top;
    const hole = document.querySelector(".tour-shade rect[fill=black]");
    const visibleHeight = Math.max(0, target.bottom + 5 - top);
    return target.top < top && Math.abs(Number(hole.getAttribute("height")) - visibleHeight) < 1;
  });
  await app.evaluate(
    ({ BrowserWindow }, rect) =>
      BrowserWindow.getAllWindows()[0].setBounds(rect),
    bounds,
  );
  await action.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForFunction(() => {
    const target = document
      .querySelector(".focusaction.tour-target")
      .getBoundingClientRect();
    const hole = document.querySelector(".tour-shade rect[fill=black]");
    return (
      Math.abs(Number(hole.getAttribute("x")) - target.x + 5) < 1 &&
      Math.abs(Number(hole.getAttribute("y")) - target.y + 5) < 1
    );
  });
  await page.keyboard.press("Escape");
  await button("启动使用向导").waitFor();
  assert.equal(await page.locator(".tour-shade").count(), 0);
  await button("展开侧栏").click();
  await nav("home");
  await button("查看演示数据").click();
  await button("返回个人工作空间").waitFor();
  const demo = await state();
  assert.notEqual(demo.root, personal.root);
  assert.equal(demo.records.filter((x) => x.type === "paper").length, 3);
  assert.ok(demo.relations.length > 10);
  await capture("演示工作台.png");
  await nav("knowledge");
  const kindButtons = page.getByRole("group", {name:"按知识类型筛选"});
  await kindButtons.getByRole("button", {name:"局限性"}).click();
  const cards = page.locator(".record-card");
  const limits = demo.records.filter(r => !r.deleted && r.type === "knowledge" && r.data.kind === "局限性");
  assert.equal(await cards.count(), limits.length);
  assert((await cards.locator(".knowledge-badge").allTextContents()).every(kind => kind === "局限性"));
  const searchKnowledge = page.getByPlaceholder("筛选科研知识");
  await searchKnowledge.fill(limits[0].title);
  assert.equal(await cards.count(), 1);
  await kindButtons.getByRole("button", {name:"创新点"}).click();
  assert.equal(await cards.count(), 0);
  await kindButtons.getByRole("button", {name:"全部类型"}).click();
  assert.equal(await cards.count(), 1);
  await searchKnowledge.fill("");
  assert.equal(await kindButtons.getByRole("button").count(), 12);
  for (const [type, label] of [["dataset","数据集"],["metric","评价指标"],["tag","标签"],["direction","研究方向"]]) {
    await kindButtons.getByRole("button",{name:label,exact:true}).click();
    const expected = demo.records.filter(r => !r.deleted && r.type === type).map(r => r.title).sort();
    assert(expected.length > 0);
    assert.deepEqual((await cards.locator(".record-head strong").allTextContents()).sort(), expected);
    const firstTitle = await cards.first().locator(".record-head strong").innerText();
    await cards.first().click();
    await page.getByRole("heading",{name:firstTitle,exact:true}).first().waitFor();
    await nav("knowledge");
  }
  await nav("idea");
  const ideaCard = page
    .locator(".record-card")
    .filter({ hasText: "用证据缺口决定是否追加检索" });
  await ideaCard.getByText("研究中", { exact: true }).waitFor();
  assert.match(await ideaCard.innerText(), /先核对答案中的事实/);
  assert.match(await ideaCard.innerText(), /预实验/);
  assert.match(await ideaCard.innerText(), /阶段 3\/6/);
  assert.equal(await ideaCard.locator(".record-tags").count(), 0);
  await capture("科研想法列表.png");
  await ideaCard.click();
  await page.getByRole("heading", { name: "研究阶段" }).waitFor();
  await nav("paper");
  const paperCard = page
    .locator(".record-card")
    .filter({ hasText: "把第二次检索留给难题" });
  await paperCard
    .locator(".record-tags")
    .getByText("检索预算", { exact: true })
    .waitFor();
  assert.match(await paperCard.innerText(), /记录首轮检索留下的证据缺口/);
  await capture("论文摘要列表.png");
  await nav("home");
  await require("./charts-ui.cjs")({ page, button, nav, state, capture });
  await button("继续阅读").click();
  await page.locator(".pdfViewer .page canvas").first().waitFor();
  await nav("experiment");
  await page
    .locator(".datarow")
    .filter({ hasText: "固定两轮与按需追加的对照" })
    .click();
  await page.locator(".result-table").scrollIntoViewIfNeeded();
  await capture("实验结果分页.png");
  await button("查看 Notebook").click();
  await page.getByText("[2.0, 1.3]", { exact: true }).waitFor();
  await nav("graph");
  await page.locator(".graphcanvas canvas").first().waitFor();
  await require("./graph-layout-ui.cjs")({page,button,capture});
  await require("./graph-view-ui.cjs")({page,button});
  const before = await button("适配视图").boundingBox();
  await button("全部来源").click();
  const panel = page.getByRole("dialog", { name: "选择来源范围" });
  await panel.waitFor();
  assert.deepEqual(await button("适配视图").boundingBox(), before);
  await capture("来源范围.png");
  await page.getByLabel("搜索来源").fill("把第二次");
  await panel.getByRole("checkbox").check();
  await button("应用").click();
  await button("已选 1 个来源").click();
  await button("恢复全部").click();
  await page.keyboard.press("Escape");
  await button("已选 1 个来源").waitFor();
  await button("已选 1 个来源").click();
  await button("恢复全部").click();
  await button("应用").click();
  await button("全部来源").waitFor();
  await nav("settings");
  await button("帮助与快捷键").click();
  await capture("帮助与快捷键.png");
  const intro = await page.locator(".help-intro p").boundingBox(),
    launchButton = await button("启动使用向导").boundingBox();
  assert(launchButton.y - (intro.y + intro.height) >= 10);
  await nav("home");
  await button("返回个人工作空间").click();
  await button("查看演示数据").waitFor();
  assert.equal((await state()).root, personal.root);
  assert.deepEqual((await state()).records, personal.records);
  await button("查看演示数据").click();
  await button("返回个人工作空间").waitFor();
  assert.equal((await state()).records.length, demo.records.length);
  await require("./guide-tasks.cjs")({
    page,
    app,
    button,
    nav,
    state,
    fixture, capture,
  });
  await require("./paging-ui.cjs")({ page, app, button, nav, state, capture });
  await require("./evidence-ui.cjs")({page, nav, button, state, capture});
  await require("./direction-tree-ui.cjs")({page, nav, button, state, capture});
  await button("返回个人工作空间").click();
  await button("查看演示数据").waitFor();
  console.log(
    "通过：独立演示库、PDF 与 Notebook、来源浮层、多选应用与取消、帮助页间距和返回原资料。",
  );
};
