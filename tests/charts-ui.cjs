const assert = require("node:assert/strict");


module.exports = async function ({ page, button, nav, state, capture }) {
  const home = page.getByRole("img", { name: "学习时长（分钟）" });
  await home.locator("svg").waitFor();
  const records = (await state()).records;
  const studies = records
    .filter((r) => r.type === "study")
    .sort((a, b) => a.data.date.localeCompare(b.data.date));
  await nav("study");
  const minutes = page.getByRole("img", { name: "学习时长（分钟）" });
  const rate = page.getByRole("img", { name: "计划完成率（%）" });
  await minutes.locator("svg").waitFor();
  await page.getByText("累计 365 分钟", { exact: true }).waitFor();
  assert.equal(await page.locator(".workbench-plot").count(), 1);
  await capture("学习时长折线图.png");
  await button("计划完成率").click();
  await rate.locator("svg").waitFor();
  assert.equal(await minutes.count(), 0);
  assert((await rate.textContent()).includes("100%"));
  await rate.getByText("66.7%", { exact: true }).waitFor();
  await capture("计划完成率柱图.png");
  await button("学习时长").click();
  await page.getByRole("combobox", { name: "统计天数" }).click();
  await page.getByRole("option", { name: "近 30 天", exact: true }).click();
  await page.getByText("累计 365 分钟", { exact: true }).waitFor();
  await page.getByRole("combobox", { name: "统计天数" }).click();
  await page.getByRole("option", { name: "单日", exact: true }).click();
  await page.getByLabel("截止日期").fill(studies[0].data.date);
  await page
    .getByText("累计 " + studies[0].data.minutes + " 分钟", { exact: true })
    .waitFor();
  await page.getByLabel("截止日期").fill("2001-01-01");
  await page.getByText("此区间暂无学习记录", { exact: true }).waitFor();
  await button("计划完成率").click();
  await page.getByText("此区间暂无计划", { exact: true }).waitFor();
  await nav("graph");
  const mode = page.getByRole("combobox", { name: "可视化模式" });
  await mode.click();
  await mode.fill("资源使用频率");
  await page.getByRole("option", { name: "资源使用频率" }).click();
  const rank = page.getByRole("img", { name: "资源关联记录数排行（条）" });
  await rank.locator("svg").waitFor();
  await capture("资源使用排行.png");
  await rank.getByText("问答小样本集", { exact: true }).click();
  await page.locator(".inspector .datarow").first().waitFor();
  await button("关闭详情").click();
  await mode.click();
  await page.getByRole("option", { name: "词云", exact: true }).click();
  const cloud = page.getByRole("group", { name: "关键词云图" });
  const word = cloud.getByRole("button").first();
  await word.waitFor();
  const label = await word.innerText();
  const firstRow = page.locator(".frequency-table tbody tr").first();
  assert.equal(await firstRow.locator("td").first().innerText(), label);
  assert(Number(await firstRow.locator("td").nth(1).innerText()) >= Number(await firstRow.locator("td").nth(2).innerText()));
  await word.click();
  await page.locator(".inspector .datarow").first().waitFor();
  await button("关闭详情").click();
  await capture("关键词云.png");
  await page.getByLabel("停用词").fill(label);
  assert.equal(await cloud.getByRole("button", {name:label, exact:true}).count(), 0);
  await mode.click();
  await mode.fill("论文共同点");
  await page.getByRole("option", { name: "论文共同点" }).click();
  const matrix = page.getByRole("table", {name:"论文共同点对照表"});
  const byKind=async name=>{
    const choice=page.getByRole("combobox",{name:"共同点类型"});
    await choice.click();await choice.fill(name);await page.getByRole("option",{name,exact:true}).click();
  };
  await byKind("标签");
  const shared = matrix.getByRole("row").filter({hasText:"检索预算"});
  assert.equal(await shared.locator(".overlap-hit").count(), 3);
  await byKind("分类");
  const category = matrix.getByRole("row").filter({hasText:"证据覆盖不足"});
  assert.equal(await category.locator(".overlap-hit").count(), 2);
  await category.locator(".overlap-hit").first().click();
  await page.locator(".inspector .evidence-note").first().waitFor();
  assert.equal(await page.locator(".paper-evidence section").count(), 0);
  await button("关闭详情").click();
  await byKind("局限性");
  const limitation=matrix.getByRole("row").filter({hasText:"证据覆盖不足"});
  await limitation.getByRole("button",{name:"读局限性"}).first().click();
  await page.locator(".paper-evidence .evidence-note").first().waitFor();
  assert.equal(await page.locator(".paper-evidence h3").count(),1);
  await byKind("全部共同点");
  assert.equal(await page.locator(".paper-evidence").count(),0);
  await matrix.getByRole("row").filter({hasText:"检索预算"}).first().locator(".overlap-hit").first().click();
  await page.locator(".paper-evidence").getByRole("heading",{name:"该论文的局限性"}).waitFor();
  await button("关闭详情").click();
  await byKind("分类");
  await capture("论文共同点.png");
  await category.getByRole("button",{name:"对比原文"}).click();
  const originals = page.getByRole("table",{name:"共同点原文对比"});
  await originals.getByText("首轮证据不能覆盖全部子问题").waitFor();
  assert.equal(await originals.locator("tbody tr").filter({has: page.getByRole("link")}).count(),2);
  await originals.getByRole("link").first().click();
  await page.waitForFunction(() => document.querySelector('[aria-label="页码"]')?.value === "2");
  await nav("graph");
  await mode.click();
  await page.getByRole("option", { name: "综合图谱" }).click();
  await nav("home");
  console.log(
    "通过：工作台柱图、单日和七日时长、计划完成率、空日期、资源排行点击查看关联记录。",
  );
};
