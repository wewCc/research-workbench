const assert = require("node:assert/strict");

module.exports = async function ({ page, button, nav, state, capture }) {
  await nav("graph");
  const mode = page.getByRole("combobox", { name: "可视化模式" });
  async function pick(combo, text) {
    await combo.fill(text);
    await page.getByRole("option", { name: text, exact: true }).click();
  }
  await mode.fill("论文与方向");
  assert.equal(
    await page.getByRole("option", { name: "论文与方向", exact: true }).count(),
    0,
  );
  await pick(mode, "综合图谱");
  const scoped = page.getByRole("button", {name:/^已选 \d+ 个来源$/});
  if (await scoped.count()) {
    await scoped.click();
    await button("恢复全部").click();
    await button("应用").click();
  }
  const filter = page.getByRole("combobox", { name: "图谱类型范围" });
  const scope = page.getByRole("dialog",{name:"选择来源范围"});
  await pick(filter,"标签");
  await button("全部标签").click();
  await scope.getByLabel("搜索来源").fill("检索预算");
  assert.equal(await scope.getByRole("checkbox").count(),1);
  await scope.getByRole("checkbox").check();
  await button("应用").click();
  await page.waitForFunction(() => {
    const cy = document.querySelector(".graphcanvas")?._cyreg?.cy;
    return cy?.nodes("[scopeRoot]").length === 1 && cy.nodes("[scopeRoot]").data("label") === "检索预算" &&
      cy.nodes('[type="paper"]').length === 3 && !cy.nodes('[type="dataset"]').length;
  });
  const depth = page.getByRole("combobox",{name:"关系层数"});
  await pick(depth,"两层关系");
  await page.waitForFunction(() => document.querySelector(".graphcanvas")?._cyreg?.cy.nodes('[type="dataset"]').length > 0);
  await pick(depth,"一层关系");
  await pick(filter,"全部类型");
  await scoped.click();
  await scope.getByLabel("搜索来源").fill("把第二次检索留给难题");
  await scope.getByRole("checkbox").check();
  await button("应用").click();
  await button("已选 2 个来源").waitFor();
  await pick(filter, "论文与方向");
  await button("已选 1 个来源").click();
  await scope.getByLabel("搜索来源").fill("检索预算");
  assert.equal(await scope.getByRole("checkbox").count(),0);
  await button("恢复全部").click();
  await button("应用").click();
  await button("全部论文与方向").waitFor();
  await page.waitForFunction(() => {
    const cy = document.querySelector(".graphcanvas")?._cyreg?.cy;
    return (
      cy &&
      cy.nodes().length &&
      cy
        .nodes()
        .every((n) =>
          ["paper", "direction", "knowledge", "category"].includes(
            n.data("type"),
          ),
        )
    );
  });
  await pick(filter, "全部类型");

  await pick(mode, "论文关联图");
  await page.waitForFunction(
    () =>
      document
        .querySelector(".graphcanvas")
        ?._cyreg?.cy.edges('[id ^= "shared-"]').length > 0,
  );
  await page
    .locator(".graphcanvas")
    .evaluate((el) =>
      el._cyreg.cy.edges('[id ^= "shared-"]').first().emit("tap"),
    );
  await button("对比这两篇论文").click();
  const matrix = page.getByRole("table", { name: "论文共同点对照表" });
  assert.equal(await matrix.locator("thead th").count(), 3);
  await button("查看全部论文").click();
  assert.equal(await matrix.locator("thead th").count(), 4);

  await pick(mode, "研究问题证据表");
  const table = page.getByRole("table", { name: "研究问题证据对照表" });
  const row = table.getByRole("row").filter({ hasText: "何时追加检索？" });
  const supporting = row.locator("td").nth(0),
    limited = row.locator("td").nth(1),
    pending = row.locator("td").nth(2),
    experiments = row.locator("td").nth(3);
  await supporting.getByText(/两组均答对/).waitFor();
  await limited.getByRole("link", { name: /第 2 页/ }).waitFor();
  await pending.getByText(/预测追加检索/).waitFor();
  await experiments
    .getByRole("button", { name: "固定两轮与按需追加的对照", exact:true })
    .waitFor();
  await capture("研究问题证据表.png");

  await row.getByRole("button", { name: "添加判断" }).click();
  const form = page.getByRole("dialog", { name: "添加证据判断" });
  await pick(
    form.getByLabel("来源记录"),
    "局限性 / 首轮证据不能覆盖全部子问题",
  );
  await pick(form.getByLabel("归入栏目"), "待验证");
  await form.getByLabel("判断说明").fill("核对每个子问题的证据");
  await button("保存").click();
  const item = pending
    .locator(".evidence-item")
    .filter({ hasText: "核对每个子问题的证据" });
  await item.getByRole("button", { name: "调整" }).click();
  const edit = page.getByRole("dialog", { name: "调整证据判断" });
  await pick(edit.getByLabel("归入栏目"), "相反或受限");
  await edit.getByLabel("判断说明").fill("样本只覆盖首轮检索");
  await button("保存").click();
  await limited.getByText("样本只覆盖首轮检索").waitFor();
  assert.equal(await pending.getByText("核对每个子问题的证据").count(), 0);
  await button("保存成果").click();
  await page.getByLabel("名称", { exact: true }).fill("问题证据快照");
  await button("保存").click();
  await button("打开交互快照").click();
  await limited.getByText("样本只覆盖首轮检索").waitFor();
  assert.equal(await button("添加判断").count(), 0);
  await nav("graph");
  await limited
    .getByRole("button", { name: "移除首轮证据不能覆盖全部子问题的相反或受限" })
    .click();
  const s = await state(),
    q = s.records.find((r) => r.title === "何时追加检索？"),
    src = s.records.find((r) => r.title === "首轮证据不能覆盖全部子问题");
  assert(
    s.relations.some(
      (e) => e.a === q.id && e.b === src.id && e.kind === "关联",
    ),
  );
  assert(
    !s.relations.some(
      (e) => e.a === q.id && e.b === src.id && e.kind === "相反或受限",
    ),
  );
  await experiments
    .getByRole("button", { name: "移除固定两轮与按需追加的对照的相关实验" })
    .click();
  await supporting.getByText(/两组均答对/).waitFor();
  await row.getByRole("button", { name: "关联实验" }).click();
  await pick(
    page.getByRole("dialog").getByLabel("实验记录"),
    "固定两轮与按需追加的对照",
  );
  await button("保存").click();
  await experiments
    .getByRole("button", { name: "固定两轮与按需追加的对照", exact:true })
    .waitFor();
  await page
    .locator(".record-card")
    .filter({ hasText: "问题证据快照" })
    .click();
  await button("打开交互快照").click();
  await limited.getByText("样本只覆盖首轮检索").waitFor();
  await nav("graph");
  await page.locator(".record-card").filter({hasText:"问题证据快照"}).click();
  await button("报告").click();
  await page.locator(".printarea").getByText("样本只覆盖首轮检索").waitFor();
  await page.evaluate(async () => {
    await window.workbench.create({type:"snapshot",title:"旧版方向快照",data:{mode:"论文与方向",elements:[
      {data:{id:"legacy-paper",label:"旧论文",type:"paper",color:"#327b70"},position:{x:0,y:0}},
      {data:{id:"legacy-dir",label:"旧方向",type:"direction",color:"#758775"},position:{x:120,y:0}},
      {data:{id:"legacy-edge",source:"legacy-paper",target:"legacy-dir",label:"关联"}},
    ]}});
  });
  await nav("graph");
  await page.locator(".record-card").filter({hasText:"旧版方向快照"}).click();
  await button("打开交互快照").click();
  await page.waitForFunction(()=>document.querySelector(".graphcanvas")?._cyreg?.cy.getElementById("legacy-edge").length===1);
  await nav("home");
  console.log(
    "通过：专题筛选、两篇论文定向对比、证据添加改类撤销、实验关联、只读快照与冻结内容。",
  );
};
