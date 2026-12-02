const assert = require("node:assert/strict");

module.exports = async function ({ app, page, nav, state }) {
  await nav("paper");
  const before = await state();
  const trigger = page.getByRole("button", {
    name: "AI 论文提取指南",
    exact: true,
  });
  await trigger.click();
  const guide = page.getByRole("dialog", { name: "AI 论文提取指南" });
  const button = (name) => guide.getByRole("button", { name, exact: true });
  await guide.getByText("知识与出处", { exact: true }).waitFor();
  // Exercise the renderer-to-main path without overwriting the host clipboard in routine tests.
  await app.evaluate(({ clipboard }) => {
    global.originalGuideWrite = clipboard.writeText;
    clipboard.writeText = text => { global.copiedGuideText = text; };
  });
  try {
    await button("复制提示词和模板").click();
    await guide.getByText("已复制完整提示词和 JSON 模板。").waitFor();
    const combined = await app.evaluate(() => global.copiedGuideText);
    await button("JSON 模板").click();
    await button("仅复制 JSON 模板").click();
    await guide.getByText("已复制 JSON 模板。").waitFor();
    const json = await app.evaluate(() => global.copiedGuideText);
    const parsed = JSON.parse(json);
    assert(
      combined.endsWith(json) && combined.includes("PDF 页码从文件第一页算 1"),
    );
    assert.equal(json, await guide.locator("pre").innerText());
    assert(
      parsed.实验结果[0].出处 &&
        parsed.知识条目[0].出处 &&
        parsed.建议关联[0].理由 === null,
    );
    await button("提取提示词").click();
    assert(combined.startsWith(await guide.locator("pre").innerText()));
    await button("核对与录入").click();
    assert.equal(
      JSON.parse(await guide.locator("pre").innerText()).出处.PDF页码,
      8,
    );
    await app.evaluate(({ clipboard }) => {
      clipboard.writeText = () => {
        throw Error("denied");
      };
    });
    await button("复制提示词和模板").click();
    await guide.getByText("写入系统剪贴板失败，请再点一次复制。").waitFor();
    await page.keyboard.press("Escape");
    await guide.waitFor({ state: "hidden" });
    assert.equal(
      await trigger.evaluate((el) => document.activeElement === el),
      true,
    );
    assert.deepEqual(await state(), before);
  } finally {
    await app.evaluate(({ clipboard }) => {
      clipboard.writeText = global.originalGuideWrite;
      delete global.originalGuideWrite;
      delete global.copiedGuideText;
    });
  }
  await nav("home");
  console.log("通过：AI 提取指南、系统剪贴板写入接口和错误提示。");
};
