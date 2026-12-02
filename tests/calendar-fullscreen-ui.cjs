const assert = require("node:assert/strict");

module.exports = async function ({ page, button, nav }) {
  await nav("task");
  const grid = page.locator(".calwrap");
  const scroll = await grid.evaluate((el) => {
    el.scrollTop = 300;
    return el.scrollTop;
  });
  assert(scroll > 0);
  await button("全屏时刻表").click();
  await button("退出全屏").waitFor();
  async function checkFit(columns) {
    await page.waitForFunction((n) => {
      const grid = document.querySelector(".calwrap");
      const cols = grid.querySelectorAll(".daycol");
      const hours = grid.querySelectorAll(".hours small");
      const rect = grid.getBoundingClientRect();
      const content = document.querySelector("main");
      return (
        document.fullscreenElement &&
        cols.length === n &&
        hours.length === 24 &&
        grid.scrollHeight <= grid.clientHeight + 1 &&
        grid.scrollTop === 0 &&
        content.scrollHeight <= content.clientHeight + 1 &&
        hours[0].getBoundingClientRect().top >= rect.top &&
        hours[23].getBoundingClientRect().bottom <= rect.bottom + 1 &&
        cols[0].getBoundingClientRect().bottom <= window.innerHeight
      );
    }, columns);
  }
  await checkFit(7);
  const mode = page.getByRole("combobox", { name: "计划视图" });
  await mode.click();
  await page.getByRole("option", { name: "日", exact: true }).click();
  await checkFit(1);
  await page.keyboard.press("Escape");
  await button("全屏时刻表").waitFor();
  assert.equal(await grid.evaluate((el) => el.scrollTop), scroll);
  assert.equal(await mode.inputValue(), "日");
  await button("全屏时刻表").click();
  await button("退出全屏").click();
  await button("全屏时刻表").waitFor();
  console.log("通过：日、周时刻表均可全屏显示全天，退出恢复滚动位置。");
};
