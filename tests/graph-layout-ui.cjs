const assert = require("node:assert/strict");

module.exports = async function ({ page, button, capture }) {
  const host = page.locator(".graphcanvas");
  async function check(expected) {
    const report = await host.evaluate((el) => {
      const graph = el._cyreg.cy;
      const boxes = graph
        .nodes()
        .map((n) =>
          n.renderedBoundingBox({ includeLabels: true, useCache: false }),
        );
      const hits = [];
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i],
            b = boxes[j];
          if (a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1)
            hits.push([i, j]);
        }
      return {
        count: boxes.length,
        hits,
        measured: boxes.some((b) => b.w / graph.zoom() > 75),
      };
    });
    assert(report.count >= expected);
    assert(report.measured, "实测包围框包含标题宽度");
    assert.deepEqual(report.hits, [], "所有节点连同标题均有独立空间");
  }
  await check(10);
  await capture("关系图自动舒展.png");
  const original = await host.evaluate((el) => {
    const cy = el._cyreg.cy;
    const saved = {
      nodes: cy
        .nodes()
        .map((n) => ({ id: n.id(), position: { ...n.position() } })),
      zoom: cy.zoom(),
      pan: { ...cy.pan() },
    };
    // Exercise the real layout button on a maximally dense arrangement, without writing to the workspace.
    const count = cy.nodes().length;
    cy.add(
      Array.from({ length: 140 - count }, (_, i) => ({
        data: {
          id: "test-layout-" + i,
          type: "knowledge",
          label: "跨论文关联中的证据覆盖情况与待验证问题 ".repeat(3) + i,
          color: "#89729d",
        },
      })),
    );
    cy.nodes().positions(() => ({ x: 0, y: 0 }));
    return saved;
  });
  try {
    await button("舒展布局").click();
    await check(140);
    for (const zoom of [0.6, 1.5]) {
      await host.evaluate((el, z) => el._cyreg.cy.zoom(z), zoom);
      await check(140);
    }
    await host.evaluate((el) => {
      const nodes = el._cyreg.cy.nodes();
      nodes[1].position({ ...nodes[0].position() });
      nodes[1].emit("dragfree");
    });
    await check(140);
  } finally {
    await host.evaluate((el, saved) => {
      const cy = el._cyreg.cy;
      cy.remove(cy.nodes('[id ^= "test-layout-"]'));
      saved.nodes.forEach((n) => cy.getElementById(n.id).position(n.position));
      cy.viewport({ zoom: saved.zoom, pan: saved.pan });
    }, original);
  }
  console.log(
    "通过：演示关系图自动舒展、140 个含长标题的节点碰撞检查、缩放与拖动后避让。",
  );
};
