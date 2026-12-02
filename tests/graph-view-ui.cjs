const assert = require("node:assert/strict");

module.exports = async function ({ page, button }) {
  const host = page.locator(".graphcanvas");
  const zoom = () => host.evaluate((el) => el._cyreg.cy.zoom());
  const wheelSwitch = page.getByRole("button", { name: /^滚轮缩放/ });
  const sidebar = page.locator(".sidebar");
  assert.equal(await wheelSwitch.getAttribute("aria-pressed"), "false");
  const initial = await zoom();
  // A cancelled wheel event cannot perform the normal page scroll.
  assert(
    await host.evaluate((el) =>
      el.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 100,
          bubbles: true,
          cancelable: true,
        }),
      ),
    ),
  );
  assert.equal(await zoom(), initial);
  const originalHeight = (await host.boundingBox()).height;
  await host.evaluate(el => el._cyreg.cy.nodes('[knowledgeKind = "局限性"]').first().emit("tap"));
  const detail = page.locator(".inspector");
  await detail.locator(".node-metadata").getByText("局限性", {exact:true}).waitFor();
  await detail.locator(".node-source").getByRole("link").waitFor();
  await button("关闭详情").click();
  await button("全屏图表").click();
  await button("退出全屏").waitFor();
  await sidebar.waitFor({ state: "hidden" });
  await page.waitForFunction(
    (h) => document.querySelector(".graphcanvas").clientHeight > h,
    originalHeight,
  );
  await wheelSwitch.click();
  await host.hover();
  const before = await zoom();
  await page.mouse.wheel(0, before > 2 ? 120 : -120);
  await page.waitForFunction(
    (z) => document.querySelector(".graphcanvas")._cyreg.cy.zoom() !== z,
    before,
  );
  await wheelSwitch.click();
  assert.equal(
    await host.evaluate((el) => el._cyreg.cy.userZoomingEnabled()),
    false,
  );
  const mode = page.getByRole("combobox", { name: "可视化模式" });
  await mode.click();
  await page.getByRole("option", { name: "研究方向树", exact: true }).click();
  const tree = page.locator(".direction-tree-scroll");
  await tree.waitFor();
  async function checkDrag(fromNode) {
    const root = tree.locator("[aria-expanded]").first();
    const expanded = await root.getAttribute("aria-expanded");
    const point = await root.boundingBox();
    const frame = await tree.boundingBox();
    const x = fromNode ? point.x + 30 : frame.x + frame.width - 45;
    const y = fromNode ? point.y + 30 : frame.y + 25;
    const dx = fromNode ? 52 : -42,
      dy = fromNode ? 26 : 20;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
    const moved = await root.boundingBox();
    assert(
      Math.abs(moved.x - point.x - dx) < 2 &&
        Math.abs(moved.y - point.y - dy) < 2,
      "树应跟随指针平移",
    );
    assert.equal(await root.getAttribute("aria-expanded"), expanded);
    assert.deepEqual(await tree.boundingBox(), frame);
    if (fromNode) {
      await root.click();
      assert.notEqual(await root.getAttribute("aria-expanded"), expanded);
      await root.click();
    }
  }
  await checkDrag(true);
  await wheelSwitch.click();
  async function checkCanvasOnly(delta) {
    const measure = () =>
      tree.evaluate((el) => {
        const sheet = el.closest(".direction-tree-sheet");
        const heading = sheet.querySelector("h2");
        const rect = heading.getBoundingClientRect();
        return {
          canvas: [el.offsetWidth, el.offsetHeight],
          heading: [rect.width, rect.height],
          button: document.querySelector(".graph-view-actions button")
            .offsetWidth,
          node: el.querySelector("svg rect").getBoundingClientRect().width,
        };
      });
    const initial = await measure();
    assert(
      await page.locator(".direction-tree-sheet h2").evaluate(
        (el, amount) =>
          el.dispatchEvent(
            new WheelEvent("wheel", {
              deltaY: amount,
              bubbles: true,
              cancelable: true,
            }),
          ),
        delta,
      ),
    );
    assert.deepEqual(await measure(), initial);
    await tree.hover({ position: { x: 80, y: 60 } });
    await page.mouse.wheel(0, delta);
    await page.waitForFunction(
      ({ w, delta }) => {
        const width = document
          .querySelector(".direction-tree-scroll svg rect")
          .getBoundingClientRect().width;
        return delta < 0 ? width > w : width < w;
      },
      { w: initial.node, delta },
    );
    const next = await measure();
    assert.deepEqual(next.canvas, initial.canvas);
    assert.deepEqual(next.heading, initial.heading);
    assert.equal(next.button, initial.button);
  }
  await checkCanvasOnly(-120);
  await page.keyboard.press("Escape");
  await sidebar.waitFor();
  await checkCanvasOnly(120);
  await checkDrag(false);
  await wheelSwitch.click();
  assert(
    await tree.evaluate((el) =>
      el.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: -120,
          bubbles: true,
          cancelable: true,
        }),
      ),
    ),
  );
  await button("全屏图表").click();
  await button("退出全屏").click();
  await sidebar.waitFor();
  await mode.click();
  await page.getByRole("option", { name: "综合图谱", exact: true }).click();
  await host.waitFor();
  assert.equal(
    await host.evaluate((el) => el._cyreg.cy.userZoomingEnabled()),
    false,
  );
  console.log(
    "通过：知识图谱全屏、退出按钮与 Esc、滚轮默认关闭、关系图及方向树缩放。",
  );
};
