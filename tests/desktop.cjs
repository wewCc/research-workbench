const { _electron } = require("playwright-core");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.resolve(".test-work");
fs.mkdirSync(root, { recursive: true });
const fixture = fs.mkdtempSync(path.join(root, "桌面-")),
  home = path.join(fixture, "配置"),
  pdf = path.join(fixture, "测试论文.pdf"),
  report = path.join(fixture, "导出报告.pdf");
delete process.env.ELECTRON_RUN_AS_NODE;
let app, page;
const errors = [];
const capture = name => app.evaluate(async ({BrowserWindow}, filename) => {
    const image = await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, {stayAwake:true});
    if (image.isEmpty()) throw new Error("窗口截图为空");
    process.getBuiltinModule("fs").writeFileSync(filename, image.toPNG());
  }, path.join(fixture, name));

async function launch() {
  app = await _electron.launch({
    executablePath: require("electron"),
    args: [path.resolve(".")],
    env: { ...process.env, WORKBENCH_TEST_HOME: home },
    timeout: 35000,
  });
  page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].showInactive(),
  );
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("页面错误", e.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log("控制台", msg.text().slice(0, 260));
  });
  await page
    .getByRole("heading", { name: "科研工作台", exact: true })
    .waitFor();
}
const button = (text) => page.getByRole("button", { name: text, exact: true });
const nav = (k) => page.locator('[data-nav="' + k + '"]').click();
const state = () => page.evaluate(() => window.workbench.state());
async function selectFile(p) {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
  }, p);
}
async function nativeIconHash() {
  const handle = await app.evaluate(({ BrowserWindow }) => {
    const bytes = BrowserWindow.getAllWindows()[0].getNativeWindowHandle();
    return (
      bytes.length === 8 ? bytes.readBigUInt64LE() : bytes.readUInt32LE()
    ).toString();
  });
  return require("node:child_process")
    .execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(__dirname, "window-icon.ps1"),
        handle,
      ],
      { encoding: "utf8", windowsHide: true },
    )
    .trim();
}
async function checkSidebarIcon(id) {
  const image = page.getByRole("img", { name: "研序应用图标" });
  await image.waitFor();
  const icon = await image.evaluate(async (el) => {
    await el.decode();
    const { width, height } = el.getBoundingClientRect();
    return {
      src: el.getAttribute("src"),
      width,
      height,
      loaded: el.naturalWidth > 0,
    };
  });
  assert.deepEqual(icon, {
    src: `./icons/${id}.ico`,
    width: 40,
    height: 40,
    loaded: true,
  });
  assert(
    fs
      .readFileSync(path.join("dist", icon.src))
      .equals(fs.readFileSync(path.join("public", icon.src))),
  );
}
async function test() {
  await launch();
  assert.equal(await page.locator('[data-nav="discovery"]').count(), 0);
  await assert.rejects(
    page.evaluate(() => window.workbench.discovery({ query: "", sources: [] })),
    /此功能已停用/,
  );
  await require("./extraction-guide-ui.cjs")({app, page, nav, state});
  await require("./paper-tour-ui.cjs")({page, nav, button, state});
  await require("./demo-ui.cjs")({ page, app, button, nav, state, fixture, capture });
  await nav("settings");
  await button("外观与提醒").click();
  const defaultRadio = page.getByRole("radio", { name: "科研好帮手（默认）" });
  assert(await defaultRadio.isChecked());
  await checkSidebarIcon("default");
  const firstIcon = await nativeIconHash();
  await page.getByRole("radio", { name: "阅读研究" }).click();
  await page.getByRole("radio", { name: "阅读研究", checked: true }).waitFor();
  const alternateIcon = await nativeIconHash();
  assert.notEqual(firstIcon, alternateIcon);
  await checkSidebarIcon("reading");
  await button("收起侧栏").click();
  await checkSidebarIcon("reading");
  await button("展开侧栏").click();
  await nav("home");
  await capture("工作台.png");
  await app.evaluate(async ({ BrowserWindow }, pdf) => {
    const w = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await w.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          "<meta charset=utf-8>" +
            Array.from(
              { length: 9 },
              (_, i) =>
                '<section style="break-after:page"><h1>研究样本 ' +
                (i + 1) +
                "</h1><p>Reading research document</p></section>",
            ).join(""),
        ),
    );
    process
      .getBuiltinModule("fs")
      .writeFileSync(pdf, await w.webContents.printToPDF({ pageSize: "A4" }));
    w.destroy();
  }, pdf);
  await selectFile(pdf);
  await nav("paper");
  await button("导入论文").click();
  await button("选择 PDF").click();
  await button("确认导入").click();
  await page.locator(".datarow").filter({ hasText: "测试论文" }).click();
  await button("分屏阅读").click();
  assert.equal(await button("英文原版").getAttribute("aria-pressed"), "true");
  await button("补充中文版").click();
  await button("选择 PDF").click();
  await page.getByRole("dialog").locator("input[type=checkbox]").check();
  await button("确认导入").click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.locator(".pdfViewer .page canvas").first().waitFor();
  await page.getByLabel("页码").fill("5");
  await page.getByLabel("页码").press("Enter");
  await page.waitForFunction(
    () => document.querySelector(".pdfscroll").scrollTop > 500,
  );
  await page.waitForTimeout(300);
  const beforeWidth = await page.locator(".pdfViewer .page").first().evaluate(el => el.clientWidth);
  await button("全屏阅读").click();
  await page.waitForFunction(width => document.fullscreenElement?.matches(".pdf-column") &&
    document.querySelector(".pdfViewer .page").clientWidth > width &&
    document.querySelector('[aria-label="页码"]').value === "5", beforeWidth);
  await page.getByRole("combobox", { name: "缩放" }).click();
  await page.getByRole("option", { name: "适合宽度" }).click();
  await button("中文版").click();
  await page.locator(".pdfViewer .page canvas").first().waitFor();
  await button("退出全屏").click();
  await page.waitForFunction(() => !document.fullscreenElement);
  await button("全屏阅读").click();
  await button("退出全屏").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.fullscreenElement);
  await button("全屏阅读").waitFor();
  await page.getByRole("heading", {name: "阅读笔记"}).waitFor();
  await page.getByLabel("页码").fill("8");
  await page.getByLabel("页码").press("Enter");
  await page.waitForTimeout(350);
  const ed = page.locator(".tiptap[contenteditable=true]").first();
  await ed.fill("跨会话阅读笔记");
  const sourceUrl = "https://example.org/paper";
  const noteUrl = "https://example.org/notes";
  const addLink = async (url, label) => {
    await button("更多").click();
    await button("链接").click();
    const dialog = page.getByRole("dialog", {name:"插入链接"});
    await dialog.getByLabel("网址", {exact:true}).fill(url);
    if (label) await dialog.getByLabel("显示文字", {exact:false}).fill(label);
    await dialog.getByRole("button", {name:"保存"}).click();
  };
  await ed.press("Control+a");
  await ed.press("Control+b");
  await addLink(sourceUrl);
  await ed.getByRole("link",{name:"跨会话阅读笔记"}).waitFor();
  await ed.press("Control+End");
  await ed.press("Enter");
  await addLink(noteUrl);
  const insertedLink = ed.getByRole("link", {name:noteUrl, exact:true});
  await insertedLink.waitFor();
  await ed.press("Control+z");
  await insertedLink.waitFor({state:"detached"});
  await ed.press("Control+Shift+z");
  await insertedLink.waitFor();
  await ed.press("Control+End");
  await ed.press("Enter");
  await addLink("https://example.org/appendix", "论文附录");
  await ed.getByRole("link",{name:"论文附录"}).waitFor();
  await ed.press("Control+End");
  await ed.press("Enter");
  await button("公式").click();
  await page.getByLabel("公式源码").fill("\\frac{a}{b}");
  await button("保存公式").click();
  await page.locator(".katex").first().waitFor();
  await button("表格").click();
  await ed.locator("table").waitFor();
  await page
    .locator('.toolbar input[type=file][accept^="image"]')
    .setInputFiles({
      name: "图像.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        await page.evaluate(() => {
          const c = document.createElement("canvas");
          c.width = 120;
          c.height = 54;
          const g = c.getContext("2d");
          g.fillStyle = "#d9e8df";
          g.fillRect(0, 0, 120, 54);
          g.fillStyle = "#255b4d";
          g.fillRect(8, 12, 23, 28);
          g.fillRect(41, 20, 23, 20);
          g.fillRect(74, 7, 23, 33);
          return c.toDataURL().split(",")[1];
        }),
        "base64",
      ),
    });
  await ed.locator('img[src^="data:image"]').waitFor();
  await ed.press("Control+End");
  await ed.press("Enter");
  await ed.press("Control+Alt+2");
  await ed.pressSequentially("Heading");
  await page.locator(".toc").waitFor();
  const w = await ed.evaluate((el) => el.clientWidth);
  await page.getByTitle("固定或收起目录").click();
  assert.equal(await ed.evaluate((el) => el.clientWidth), w);
  await ed.press("Control+a");
  await page.locator(".toolbar input[type=color]").first().fill("#882255");
  await page.waitForFunction(() =>
    document.querySelector('.tiptap span[style*="color"]'),
  );
  await capture("分屏阅读.png");
  const data = await state(),
    p = data.records.find((x) => x.type === "paper");
  assert(p.data.note);
  const mdPath = path.join(fixture, "富文档.md");
  const mdInput = page.locator('input[type=file][accept=".md,.markdown"]');
  const beforeInvalidImport = await ed.innerHTML();
  await mdInput.setInputFiles({name:"损坏的笔记.md",mimeType:"text/markdown",
    buffer:Buffer.from("<!-- research-workbench-v1:!!! -->")});
  await page.getByText("未能导入 Markdown，请检查文件中的富文档扩展是否完整。",{exact:true}).waitFor();
  assert.equal(await ed.innerHTML(), beforeInvalidImport);
  await app.evaluate(({ session }, dest) => {
    session.defaultSession.once("will-download", (_e, item) =>
      item.setSavePath(dest),
    );
  }, mdPath);
  await button("更多").click();
  await button("导出 Markdown").click();
  for (let i = 0; i < 50 && !fs.existsSync(mdPath); i++)
    await new Promise((r) => setTimeout(r, 100));
  assert(fs.readFileSync(mdPath, "utf8").includes("research-workbench-v1:"));
  await ed.press("Control+a");
  await ed.press("Backspace");
  await page
    .locator('input[type=file][accept=".md,.markdown"]')
    .setInputFiles(mdPath);
  await ed.locator("table").waitFor();
  await ed.locator(".katex").first().waitFor();
  assert((await ed.textContent()).includes("跨会话阅读笔记"));
  assert.equal(await ed.getByRole("link",{name:"跨会话阅读笔记"}).getAttribute("href"), sourceUrl);
  await insertedLink.waitFor();
  await ed.locator('img[src^="data:image"]').waitFor();
  assert.equal(
    (
      await page.evaluate(
        (id) => window.workbench.position({ key: id, lang: "en" }),
        p.id,
      )
    ).page,
    5,
  );
  await nav("home");
  await app.close();
  app = null;
  await launch();
  assert.equal((await state()).appIcon, "reading");
  assert.equal(await nativeIconHash(), alternateIcon);
  await checkSidebarIcon("reading");
  await nav("settings");
  await button("外观与提醒").click();
  assert(await page.getByRole("radio", { name: "阅读研究" }).isChecked());
  await page.getByRole("radio", { name: "科研好帮手（默认）" }).click();
  await page
    .getByRole("radio", { name: "科研好帮手（默认）", checked: true })
    .waitFor();
  assert.equal(await nativeIconHash(), firstIcon);
  await checkSidebarIcon("default");
  console.log(
    "通过：从 Windows 窗口读回两个不同的图标，重启保留备选图标，可恢复默认图标。",
  );
  await nav("paper");
  await page.locator(".datarow").filter({ hasText: "测试论文" }).click();
  await button("分屏阅读").click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="页码"]')?.value === "5",
  );
  await button("中文版").click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="页码"]')?.value === "8",
  );
  await page.locator(".tiptap table").waitFor();
  await page.locator(".tiptap").getByRole("link",{name:"论文附录"}).waitFor();
  assert(
    (
      await page.locator(".tiptap[contenteditable=true]").first().textContent()
    ).includes("跨会话阅读笔记"),
  );
  await button("快速记录").click();
  const quick = page.getByRole("dialog", { name: "快速记录" });
  assert.equal(await quick.locator("#field-sourcePage").inputValue(), "8");
  await quick.getByLabel("名称或原始表述").fill("页码跳转核对");
  await quick.locator("#field-sourcePage").fill("2");
  await quick.getByRole("button", { name: "保存" }).click();
  await quick.waitFor({ state: "hidden" });
  await nav("knowledge");
  await page
    .locator(".record-card")
    .filter({ hasText: "页码跳转核对" })
    .click();
  const citation = page.getByRole("link", { name: /《.*测试论文.*》第 2 页/ });
  await page.getByRole("heading", { name: "关联论文", exact: true }).waitFor();
  await citation.click();
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="页码"]')?.value === "2" &&
      document.querySelector('.reader-languages [aria-pressed="true"]')?.textContent === "中文版",
  );
  await page.waitForFunction(() => {
    const pane = document.querySelector(".pdfscroll").getBoundingClientRect();
    const sheet = document
      .querySelector('.pdfViewer [data-page-number="2"]')
      .getBoundingClientRect();
    return Math.abs(sheet.top - pane.top) < 20;
  });
  await button("返回来源").click();
  await citation.waitFor();
  await page
    .getByRole("heading", { name: "关联论文", exact: true })
    .locator("..")
    .getByRole("button", { name: /测试论文/ })
    .click();
  await page
    .getByRole("heading", { name: "关联局限性", exact: true })
    .waitFor();
  await button("快速记录").click();
  const strengthForm = page.getByRole("dialog", {name:"快速记录"});
  await strengthForm.getByRole("combobox", {name:"记录类型"}).click();
  await page.getByRole("option", {name:"优点", exact:true}).click();
  await strengthForm.getByLabel("名称或原始表述").fill("逐句追溯证据");
  await strengthForm.getByRole("button", {name:"保存"}).click();
  await page.getByRole("heading", {name:"关联优点"}).waitFor();
  await button("报告").click();
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ filePath: path, canceled: false });
  }, report);
  await button("导出 PDF").click();
  await page.getByRole("status").filter({ hasText: "已导出至" }).waitFor();
  assert(fs.statSync(report).size > 3000);
  await page.locator(".printarea .katex").first().waitFor();
  await page.locator('.printarea img[src^="data:image"]').first().waitFor();
  await nav("idea");
  await button("新建记录").click();
  await page.getByLabel("名称", { exact: true }).fill("无论文依赖的想法");
  await page.getByLabel("初步描述").fill("先检验假设");
  await button("保存").click();
  await button("手动关联").click();
  const link = page.getByRole("dialog", {name:"手动关联"});
  await link.getByRole("combobox", {name:"关联类型"}).click();
  await page.getByRole("option", {name:"优点", exact:true}).click();
  await link.getByRole("combobox", {name:"目标记录"}).click();
  await page.getByRole("option", {name:"优点 / 逐句追溯证据"}).click();
  await link.getByRole("button", {name:"保存"}).click();
  await page.getByRole("heading", {name:"关联优点"}).waitFor();
  await button("新建实验").click();
  await page.getByLabel("实验名称").fill("首轮预实验");
  await button("保存").click();
  await page.getByRole("heading", { name: "首轮预实验" }).waitFor();
  const nb = path.join(fixture, "实验记录.ipynb");
  fs.writeFileSync(
    nb,
    JSON.stringify({
      nbformat: 4,
      cells: [
        { cell_type: "markdown", source: ["# Notebook 标题"] },
        {
          cell_type: "code",
          source: ["print(42)"],
          execution_count: 1,
          outputs: [
            { output_type: "stream", text: "42" },
            {
              output_type: "display_data",
              data: {
                "text/html": "<table><tr><td>已保存结果</td></tr></table>",
              },
            },
          ],
        },
        ...Array.from({ length: 9 }, (_, i) => ({
          cell_type: "code",
          source: ["x = " + i],
          outputs: [],
        })),
        { cell_type: "markdown", source: ["# 跨页章节"] },
      ],
    }),
  );
  await selectFile(nb);
  await button("添加 Notebook").click();
  await button("查看 Notebook").click();
  await page.getByText("已保存结果", { exact: true }).waitFor();
  assert.equal(await page.locator(".cell").count(), 10);
  await page.getByText("Notebook 目录", { exact: true }).click();
  await page.getByRole("button", { name: "跨页章节", exact: true }).click();
  await page.locator("#cell-11").waitFor();
  assert.equal(await page.locator(".cell").count(), 2);
  await button("返回来源").click();
  await page.getByRole("heading", { name: "首轮预实验" }).waitFor();
  for (const k of [
    "home",
    "knowledge",
    "experiment",
    "dataset",
    "metric",
    "graph",
    "task",
    "study",
    "settings",
  ]) {
    await nav(k);
    await page.locator("main h1").first().waitFor();
  }
  await require("./calendar-fullscreen-ui.cjs")({ page, button, nav });
  await require("./extended.cjs")({
    app,
    page,
    nav,
    button,
    state,
    fixture,
    capture,
    launchAgain: async () => {
      await app.close();
      await launch();
      return { app, page };
    },
  });
  assert.deepEqual(errors, []);
  console.log(
    "通过：真实 PDF 导入、双语页面 5/8、笔记/公式/表格、进程重启、PDF 导出、独立想法与实验、静态 Notebook、导航。",
  );
  console.log("隔离测试产物：" + fixture);
}
test()
  .catch(async (e) => {
    console.error(e);
    if (page) {
      console.log(
        (
          await page
            .locator("body")
            .innerText()
            .catch(() => "")
        ).slice(-1500),
      );
      await page
        .screenshot({ path: path.join(fixture, "失败窗口.png") })
        .catch(() => {});
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    if (app) await app.close();
  });
