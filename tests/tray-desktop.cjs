const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { _electron } = require("playwright-core");
const { version } = require("../package.json");
const profile = fs.mkdtempSync(path.resolve(".test-work/tray-"));
const binary = process.argv[2];
const env = { ...process.env, WORKBENCH_TEST_HOME: profile };
delete env.ELECTRON_RUN_AS_NODE;
let app, page;

async function launch() {
  app = await _electron.launch({ executablePath: binary || require("electron"),
    args: binary ? [] : [path.resolve(".")], env });
  page = await app.firstWindow();
  await page.getByRole("heading", { name: "科研工作台", exact: true }).waitFor();
  await app.evaluate(({ BrowserWindow, Tray, dialog, Notification }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.showInactive();
    global.testTrayUI = { w, prompts: 0, balloons: 0 };
    const ui = global.testTrayUI;
    Notification.prototype.show = function () { ui.remindedWhileHidden = !w.isVisible(); };
    const setImage = Tray.prototype.setImage;
    Tray.prototype.setImage = function (image) {
      ui.tray = this;
      return setImage.call(this, image);
    };
    Tray.prototype.displayBalloon = () => { ui.balloons++; };
    Tray.prototype.popUpContextMenu = menu => { ui.menu = menu; };
    dialog.showMessageBox = async (_parent, opts) => {
      ui.prompts++;
      if (opts.buttons[opts.defaultId] !== "收起到托盘" || opts.cancelId !== 2 || !opts.checkboxLabel)
        throw Error("关闭选项不正确");
      return ui.answer;
    };
  });
  await page.evaluate(async () => {
    const wb = window.workbench;
    const s = await wb.state();
    await wb.setAppIcon(s.appIcon === "default" ? "reading" : "default");
  });
}

async function closeWindow(response, checkboxChecked) {
  await app.evaluate((_, answer) => {
    const ui = global.testTrayUI;
    ui.answer = answer;
    ui.w.close();
  }, { response, checkboxChecked });
}
async function run() {
  await launch();
  await page.locator('[data-nav="settings"]').click();
  await page.getByText("研序 v" + version, { exact: true }).waitFor();
  await page.getByRole("button", { name: "外观与提醒", exact: true }).click();
  const mode = page.locator("[data-window-close] input");
  assert.equal(await mode.inputValue(), "每次询问");
  await closeWindow(2, true);
  assert.equal(await app.evaluate(() => global.testTrayUI.w.isVisible()), true);
  await page.evaluate(() => window.workbench.timer({ action: "start", title: "托盘计时测试" }));
  const reminder = await page.evaluate(async () => {
    const wb = window.workbench;
    const localTime = ms => {
      const d = new Date(ms);
      return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    };
    const now = Date.now();
    const id = await wb.create({ type: "task", title: "托盘提醒测试", data: {
      condition: "普通待办", advance: 0, start: localTime(now + 3600000), end: localTime(now + 7200000),
    } });
    await wb.pref({ key: "snoozeUntil", value: { ids: [id], at: now + 3000 } });
    return id;
  });
  await closeWindow(0, true);
  await page.waitForFunction(async () => (await window.workbench.state()).closeMode === "tray");
  assert.equal(await app.evaluate(() => global.testTrayUI.w.isVisible()), false);
  assert.ok((await page.evaluate(() => window.workbench.state())).settings.timer.started);
  await page.getByRole("heading", { name: "科研计划提醒" }).waitFor({ state: "attached", timeout: 35000 });
  assert.ok((await page.evaluate(() => window.workbench.state())).settings.notified[reminder]);
  assert.equal(await app.evaluate(() => global.testTrayUI.remindedWhileHidden), true);
  const labels = await app.evaluate(() => {
    const ui = global.testTrayUI;
    ui.tray.emit("right-click");
    const pause = ui.menu.items.find(item => item.label === "暂停计时");
    pause.click();
    ui.tray.emit("right-click");
    ui.tray.emit("click");
    return ui.menu.items.map(item => item.label);
  });
  assert.ok(!labels.includes("暂停计时") && labels.includes("退出研序"));
  assert.equal((await page.evaluate(() => window.workbench.state())).settings.timer.started, null);
  assert.equal(await mode.inputValue(), "收起到托盘");
  await closeWindow();
  assert.deepEqual(await app.evaluate(() => {
    const ui = global.testTrayUI;
    return [ui.w.isVisible(), ui.prompts, ui.balloons];
  }), [false, 2, 1]);
  const exited = app.waitForEvent("close");
  await app.evaluate(() => {
    const ui = global.testTrayUI;
    setTimeout(() => ui.menu.items.find(item => item.label === "退出研序").click(), 50);
  });
  await exited;
  app = null;
  await launch();
  const saved = await page.evaluate(() => window.workbench.state());
  assert.equal(saved.closeMode, "tray");
  assert.equal(saved.settings.timer.segments.length, 1);
  await closeWindow();
  assert.deepEqual(await app.evaluate(() => {
    const ui = global.testTrayUI;
    ui.tray.emit("right-click");
    ui.menu.items.find(item => item.label === "打开研序").click();
    return [ui.w.isVisible(), ui.prompts, ui.balloons];
  }), [true, 0, 0]);
  await page.locator('[data-nav="settings"]').click();
  await page.getByRole("button", { name: "外观与提醒", exact: true }).click();
  await page.locator("[data-window-close] input").click();
  await page.getByRole("option", { name: "退出研序", exact: true }).click();
  await page.waitForFunction(async () => (await window.workbench.state()).closeMode === "quit");
  const quit = app.waitForEvent("close");
  await app.evaluate(() => { setTimeout(() => global.testTrayUI.w.close(), 50); });
  await quit;
  app = null;
  console.log("通过：版本、关闭提示、取消、记住选择、收起恢复、后台提醒、托盘暂停计时、退出、重启及设置。");
}
run().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(async () => { if (app) await app.close(); });
