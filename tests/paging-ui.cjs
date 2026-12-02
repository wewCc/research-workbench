const assert = require("node:assert/strict");

module.exports = async function ({ page, app, button, nav, state, capture }) {
  // This suite runs in the disposable desktop fixture's demo workspace.
  await page.evaluate(async () => {
    const directions = [];
    for (let i = 1; i <= 22; i++) {
      const id = await window.workbench.create({
        type: "direction",
        title: "分页方向 " + String(i).padStart(2, "0"),
        data: {},
      });
      directions.push(id);
    }
    for (const id of directions.slice(1, 13)) {
      await window.workbench.link({
        a: directions[21],
        b: id,
        kind: "关联",
        reason: "分页验证",
      });
    }
  });
  await page.reload();
  await nav("knowledge");
  await page.locator(".tabs").getByRole("button",{name:"研究方向",exact:true}).click();
  const rows = page.locator(".datarow");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 10);
  await button("下一页").click();
  assert.equal(await rows.count(), 10);
  await button("下一页").click();
  assert.equal(await rows.count(), 3);
  await page.getByPlaceholder("筛选研究方向").fill("分页方向 22");
  assert.equal(await rows.count(), 1);
  await rows.first().click();
  await button("手动关联").click();
  const combo = page.getByRole("combobox", { name: "目标记录" });
  await combo.fill("分页方向");
  const opts = page.getByRole("option");
  assert.equal(await opts.count(), 10);
  await page
    .locator(".choice-menu")
    .getByRole("button", { name: "下一页" })
    .click();
  assert.equal(await opts.count(), 10);
  await capture("手动关联分页.png");
  await combo.fill("分页方向 01");
  await opts.first().click();
  await page
    .getByRole("dialog", { name: "手动关联" })
    .getByRole("button", { name: "保存" })
    .click();
  await page
    .getByRole("dialog", { name: "手动关联" })
    .waitFor({ state: "hidden" });
  const s = await state(),
    a = s.records.find((x) => x.title === "分页方向 01").id,
    b = s.records.find((x) => x.title === "分页方向 22").id;
  assert(
    s.relations.some((x) => [x.a, x.b].includes(a) && [x.a, x.b].includes(b)),
  );
  await nav("graph");
  const graph = page.locator(".graphcanvas");
  await graph.locator("canvas").first().waitFor();
  await button("适配视图").click();
  const point = await graph.evaluate(
    (host, id) => host._cyreg.cy.getElementById(id).renderedPosition(),
    b,
  );
  await graph.click({ position: point });
  const inspector = page.locator(".inspector");
  await inspector.getByRole("heading", { name: "分页方向 22" }).waitFor();
  assert.equal(await inspector.locator(".datarow").count(), 10);
  await inspector.getByRole("button", { name: "下一页" }).click();
  assert.equal(await inspector.locator(".datarow").count(), 3);
  await capture("图谱详情分页.png");
  await button("关闭详情").click();
  await inspector.waitFor({ state: "hidden" });
  await button("全部来源").click();
  const scope = page.getByRole("dialog", { name: "选择来源范围" });
  await scope.getByLabel("搜索来源").fill("分页方向");
  assert.equal(await scope.getByRole("checkbox").count(), 10);
  await scope.getByRole("checkbox").first().check();
  await scope.getByRole("button", { name: "下一页" }).click();
  await scope.getByRole("checkbox").first().check();
  await button("应用").click();
  await button("已选 2 个来源").waitFor();
  await nav("settings");
  await button("功能与布局").click();
  await button("下一页").click();
  const discoverySwitch = page.locator(".line").filter({ hasText: "前沿论文" }).getByLabel("启用", { exact: true });
  assert.equal(await discoverySwitch.isChecked(), false);
  await discoverySwitch.click();
  await button("确认").click();
  await nav("discovery");
  const term = page.getByRole("combobox", { name: "研究方向或关键词" });
  await term.fill("分页方向");
  assert.equal(await opts.count(), 10);
  await page
    .locator(".choice-menu")
    .getByRole("button", { name: "下一页" })
    .click();
  await capture("前沿论文选框.png");
  await opts.first().click();
  assert((await term.inputValue()).startsWith("分页方向 "));
  await app.evaluate(({ session }) => {
    const ses = session.defaultSession;
    ses.pagingTestOriginalFetch = ses.fetch;
    ses.fetch = async (url) =>
      url.startsWith("https://export.arxiv.org/")
        ? new Response("<feed/>")
        : Response.json(
            Array.from({ length: 23 }, (_, i) => ({
              paper: {
                id: "2601." + String(i).padStart(5, "0"),
                title: "paging study " + i,
                summary: "fixture only",
                publishedAt: "2026-01-10",
              },
            })),
          );
  });
  try {
    await term.fill("paging");
    await button("检索论文").click();
    await page.getByText("找到 23 篇相关论文。").waitFor();
    const papers = page.locator("article.sheet");
    assert.equal(await papers.count(), 10);
    await button("下一页").click();
    assert.equal(await papers.count(), 10);
    await button("下一页").click();
    assert.equal(await papers.count(), 3);
  } finally {
    await app.evaluate(({ session }) => {
      const s = session.defaultSession;
      s.fetch = s.pagingTestOriginalFetch;
      delete s.pagingTestOriginalFetch;
    });
  }
  await nav("home");
  await button("新建计划").click();
  await page.getByLabel("任务名称", { exact: true }).fill("提醒单位验证");
  await page.getByLabel("开始时间", { exact: true }).fill("2032-03-31T09:00");
  await page.getByLabel("结束时间", { exact: true }).fill("2032-03-31T10:00");
  await page.getByLabel("开始前提醒（留空关闭）").fill("1");
  await page.getByRole("combobox", { name: "提醒单位" }).click();
  await page.getByRole("option", { name: "月", exact: true }).click();
  await button("保存").click();
  await page
    .getByRole("dialog", { name: "新建计划" })
    .waitFor({ state: "hidden" });
  const task = (await state()).records.find((x) => x.title === "提醒单位验证");
  assert.equal(task.data.advanceUnit, "月");
  assert.equal(Number(task.data.advance), 1);
  await nav("task");
  await page.getByLabel("计划日期").fill("2032-03-31");
  await page
    .locator(".taskline")
    .filter({ hasText: "提醒单位验证" })
    .getByRole("button", { name: "编辑" })
    .click();
  assert.equal(
    await page.getByRole("combobox", { name: "提醒单位" }).inputValue(),
    "月",
  );
  await capture("提醒单位.png");
  await page.getByLabel("开始前提醒（留空关闭）").fill("");
  await button("保存").click();
  await page
    .getByRole("dialog", { name: "编辑任务" })
    .waitFor({ state: "hidden" });
  assert.equal(
    (await state()).records.find((x) => x.id === task.id).data.advance,
    "",
  );
  await nav("home");
  console.log(
    "通过：23 条记录和模拟论文结果按 10/10/3 翻页、跨页选择、筛选后复位、月提醒保存回显与关闭。",
  );
};
