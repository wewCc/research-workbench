const assert = require("node:assert/strict");

module.exports = async function ({ page, nav, button, state }) {
  await nav("paper");
  const title = "论文录入与关联教程";
  const search = page.getByPlaceholder("筛选论文库");
  await search.fill("保留这个筛选词");
  const before = await state();
  await button(title).click();
  const dock = page.getByRole("region", { name: title });
  const ready = () =>
    page.locator('.tour-dock[data-phase="ready"]').waitFor({ timeout: 7000 });
  await ready();
  await button("下一栏目").click();
  await dock.getByRole("heading", { name: "同一篇论文的两个版本" }).waitFor();
  await ready();
  await button("上一步").click();
  await dock.getByRole("heading", { name: "确认保存" }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await search.inputValue(), "保留这个筛选词");
  await button(title).click();
  let count = 0;
  for (; count < 60; count++) {
    const heading = await dock.locator("h2").innerText();
    await ready().catch(() => {
      throw Error("教程未定位：" + heading);
    });
    assert.equal(
      await page.locator(".paper-tour-page .tour-target").count(),
      1,
      heading,
    );
    await page.waitForFunction(() => {
      const mask = document.querySelector("#tour-spotlight-mask rect[fill=black]");
      if (!mask) return false;
      const width = +mask.getAttribute("width"), height = +mask.getAttribute("height");
      const top = +mask.getAttribute("y"), bottom = top + height;
      const panel = document.querySelector(".tour-dock").getBoundingClientRect();
      const target = document.querySelector(".tour-target").getBoundingClientRect();
      return width > 0 && height > 0 && bottom <= panel.top + 1 &&
        Math.min(target.bottom, bottom) > Math.max(target.top, top);
    }, undefined, {timeout:3000}).catch(async () => {
      const info = await page.evaluate(() => [".tour-target",".tour-dock","#tour-spotlight-mask rect[fill=black]","main.content"].map(s=>document.querySelector(s)?.getBoundingClientRect().toJSON()));
      throw Error(heading + " 高亮区域异常 " + JSON.stringify(info));
    });
    if (await button("完成").count()) {
      await button("完成").click();
      break;
    }
    await button("下一步").click();
  }
  assert(count > 25 && count < 60);
  await button(title).waitFor();
  assert.equal(await search.inputValue(), "保留这个筛选词");
  assert.deepEqual(await state(), before);
  await search.fill("");
  await nav("home");
  console.log(
    "通过：独立论文教程全部 " +
      (count + 1) +
      " 步、字段高亮、跨章节、后退、退出与资料保护。",
  );
};
