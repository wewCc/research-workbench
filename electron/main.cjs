const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  dialog,
  ipcMain,
  session,
  Notification,
  shell,
} = require("electron");
const fs = require("node:fs"),
  fsp = fs.promises,
  path = require("node:path");
const { randomUUID, createHash } = require("node:crypto"),
  { pathToFileURL } = require("node:url");
const { Store, hash } = require("./store.cjs");
const backups = require("./backup.cjs");
const { prepareDemo, demoName } = require("./demo.cjs");
const entry = path.join(__dirname, "../dist/index.html");
let win, store, configPath, timerHeartbeat;
const appId = "ResearchWorkbench.Desktop";
const iconChoices = new Set(["default", "reading"]);
let appIcon = "default";
const closeModes = new Set(["ask", "tray", "quit"]);
let closeMode = "ask", trayHintShown = false;
let tray, quitting = false, choosingClose = false;
let demoOrigin = null;
function demoPath() {
  const parent =
    testing || app.isPackaged ? app.getPath("userData") : app.getAppPath();
  return path.join(parent, demoName);
}
function inDemo() {
  return path.relative(store.root, demoPath()) === "";
}
function iconPath(choice) {
  const icons = app.isPackaged
    ? path.join(process.resourcesPath, "icons")
    : path.join(__dirname, "../public/icons");
  return path.join(icons, choice + ".ico");
}
function saveAppConfig(root, icon, origin = demoOrigin, mode = closeMode, hint = trayHintShown) {
  fs.writeFileSync(
    configPath + ".tmp",
    JSON.stringify({ root, appIcon: icon, demoOrigin: origin, closeMode: mode, trayHintShown: hint }),
  );
  fs.renameSync(configPath + ".tmp", configPath);
}
function applyWindowIcon(choice) {
  const file = iconPath(choice);
  win.setIcon(file);
  tray?.setImage(file);
  if (process.platform === "win32") {
    win.setAppDetails({
      appId,
      appIconPath: file,
      appIconIndex: 0,
      relaunchDisplayName: "研序",
      relaunchCommand: app.isPackaged
        ? `"${process.execPath}"`
        : `"${process.execPath}" "${app.getAppPath()}"`,
    });
  }
}
function setCloseMode(mode) {
  if (!closeModes.has(mode)) throw Error("请选择有效的关闭行为。");
  saveAppConfig(store.root, appIcon, demoOrigin, mode);
  closeMode = mode;
}
function showWorkbench() {
  if (!win || win.isDestroyed() || quitting) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function createTray() {
  tray = new Tray(iconPath(appIcon));
  tray.setToolTip("研序 · 科研工作台");
  tray.on("click", showWorkbench);
  tray.on("balloon-click", showWorkbench);
  tray.on("right-click", () => {
    const items = [{ label: "打开研序", click: showWorkbench }];
    if (store.setting("timer")?.started) {
      items.push({ label: "暂停计时", click: () => {
        if (!store.setting("timer")?.started) return;
        pauseActiveTimer(store, Date.now());
        win.webContents.send("wb:desktop-changed");
      } });
    }
    tray.popUpContextMenu(Menu.buildFromTemplate([...items, { type: "separator" },
      { label: "退出研序", click: () => app.quit() }]));
  });
}
async function handleClose(event) {
  if (quitting || !tray || closeMode === "quit") return;
  event.preventDefault();
  if (choosingClose) return;
  choosingClose = true;
  try {
    let action = closeMode;
    if (action === "ask") {
      const answer = await dialog.showMessageBox(win, {
        type: "question", title: "研序", message: "关闭窗口后，怎样处理研序？",
        detail: "收起后保留当前页面，计划提醒和学习计时继续运行。点击系统托盘图标即可回来。",
        buttons: ["收起到托盘", "退出研序", "取消"], defaultId: 0, cancelId: 2,
        checkboxLabel: "记住我的选择", checkboxChecked: false,
      });
      if (quitting || win.isDestroyed() || answer.response === 2) return;
      action = answer.response === 0 ? "tray" : "quit";
      if (answer.checkboxChecked) {
        setCloseMode(action);
        win.webContents.send("wb:desktop-changed");
      }
    }
    if (action === "quit") return app.quit();
    // Reminders check minute-wide windows even during a long tray session.
    win.webContents.setBackgroundThrottling(false);
    win.hide();
    if (!trayHintShown) {
      tray.displayBalloon({ title: "研序已收起", content: "点击托盘图标继续使用，右键可以退出研序。" });
      saveAppConfig(store.root, appIcon, demoOrigin, closeMode, true);
      trayHintShown = true;
    }
  } catch (error) {
    showWorkbench();
    dialog.showErrorBox("关闭窗口", error.message);
  } finally {
    choosingClose = false;
  }
}
function pauseActiveTimer(s, at) {
  if (s?.setting("timer")?.started) {
    const t = s.setting("timer");
    const end = Math.max(t.started, at || t.started);
    t.segments.push([t.started, end]);
    t.started = null;
    s.set("timer", t);
  }
}
const pending = new Map();
const exportsThisSession = new Set();
const testing = !!process.env.WORKBENCH_TEST_HOME;
if (testing)
  app.setPath("userData", path.resolve(process.env.WORKBENCH_TEST_HOME));
const select = async (properties, filters, title) => {
  const r = await dialog.showOpenDialog(win, { properties, filters, title });
  return r.canceled ? [] : r.filePaths;
};
const pdfFilter = [{ name: "PDF 论文", extensions: ["pdf"] }];
async function walk(dir, found) {
  for (const item of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, item.name);
    if (item.isDirectory()) await walk(p, found);
    else if (item.isFile() && /\.pdf$/i.test(p)) found.push(p);
  }
}
function switchStore(dir, origin = null) {
  const next = new Store(dir);
  try {
    saveAppConfig(dir, appIcon, origin);
  } catch (e) {
    next.close();
    throw e;
  }
  pauseActiveTimer(store, Date.now());
  store?.close();
  store = next;
  demoOrigin = origin;
  pauseActiveTimer(store, store.setting("timerHeartbeat"));
  pending.clear();
}
async function saveBytes(defaultPath, bytes, filters) {
  const result = await dialog.showSaveDialog(win, { defaultPath, filters });
  if (result.canceled) return null;
  await fsp.writeFile(result.filePath, bytes);
  return result.filePath;
}
const commands = {
  copyGuideText: (text) => {
    if (typeof text !== "string" || !text.length || text.length > 100000)
      throw Error("复制内容无效。");
    clipboard.writeText(text);
  },
  state: () => ({ ...store.state(), appIcon, closeMode, version: app.getVersion(), demoActive: inDemo() }),
  setCloseMode,
  demoWorkspace: () => {
    if (inDemo()) {
      const dest =
        demoOrigin || path.join(app.getPath("userData"), "ResearchWorkspace");
      if (demoOrigin && !fs.existsSync(path.join(dest, "research.sqlite")))
        throw Error("原工作空间已移动，请到设置中重新选择目录。");
      switchStore(dest);
    } else {
      switchStore(prepareDemo(demoPath()), store.root);
    }
  },
  setAppIcon: (choice) => {
    if (!iconChoices.has(choice)) throw Error("请选择内置应用图标。");
    if (choice === appIcon) return;
    try {
      applyWindowIcon(choice);
      saveAppConfig(store.root, choice);
    } catch (error) {
      applyWindowIcon(appIcon);
      throw error;
    }
    appIcon = choice;
  },
  fullscreen: () => win.setFullScreen(!win.isFullScreen()),
  revision: ({ key, seq }) => {
    store.active(key);
    const v = store.db
      .prepare("SELECT title,data,at FROM revisions WHERE id=? AND seq=?")
      .get(key, seq);
    if (!v) throw Error("版本不存在。");
    return { ...v, data: JSON.parse(v.data) };
  },
  checkpoint: (key) => {
    store.active(key);
    store.revision(key);
  },
  search: (q) => require("./search.cjs").search(store, q),
  timer: (arg) => require("./study.cjs").timer(store, arg),
  ...Object.fromEntries(
    [
      "create",
      "update",
      "result",
      "version",
      "mergeTag",
      "history",
      "restoreRevision",
      "trash",
      "untrash",
      "link",
      "setEvidence",
      "unlink",
      "dismiss",
      "primary",
      "position",
      "toggle",
    ].map((name) => [
      name,
      (arg) => {
        if (name === "link" && arg.kind === "归属")
          throw Error("请在创建记录时指定归属。");
        const changesProgress =
          [
            "create",
            "version",
            "restoreRevision",
            "trash",
            "untrash",
            "toggle",
          ].includes(name) ||
          (name === "update" &&
            Object.keys(arg.patch || {}).some((k) =>
              [
                "stages",
                "done",
                "status",
                "target",
                "condition",
                "expected",
                "stage",
                "kind",
              ].includes(k),
            ));
        if (!changesProgress) return store[name](arg);
        return store.transaction(() => {
          const result = store[name](arg);
          if (name === "toggle" && !store.enabled("study"))
            pauseActiveTimer(store, Date.now());
          require("./progress.cjs").recompute(store);
          return result;
        });
      },
    ]),
  ),
  purge: async (key) => {
    const r = store.record(key, true);
    if (
      (
        await dialog.showMessageBox(win, {
          type: "warning",
          message: "永久删除「" + r.title + "」及其历史？",
          buttons: ["取消", "永久删除"],
          defaultId: 0,
          cancelId: 0,
        })
      ).response === 1
    )
      store.purge(key);
  },
  pref: ({ key, value }) => {
    if (
      ![
        "hidden",
        "theme",
        "reminderTime",
        "lastReminded",
        "background",
        "backgroundAlpha",
        "readerRecent",
        "remindersOn",
        "primaryNotice",
        "overdueNotice",
        "snoozeUntil",
        "notified",
      ].includes(key)
    )
      throw Error("设置项无效。");
    store.set(key, value);
  },
  choosePapers: async ({ folders = false, refresh = false } = {}) => {
    store.require("paper");
    let paths = [];
    if (folders) {
      const dirs = refresh
        ? store.setting("sources") || []
        : await select(
            ["openDirectory", "multiSelections"],
            undefined,
            "选择论文目录",
          );
      if (dirs.length)
        store.set("sources", [
          ...new Set([...(store.setting("sources") || []), ...dirs]),
        ]);
      for (const dir of dirs) await walk(dir, paths);
    } else
      paths = await select(
        ["openFile", "multiSelections"],
        pdfFilter,
        "选择本地论文",
      );
    const papers = store.db
      .prepare(
        "SELECT id,title,json_extract(data,'$.files') AS files FROM entities WHERE type='paper' AND deleted IS NULL",
      )
      .all()
      .map((r) => ({ ...r, files: Object.values(JSON.parse(r.files)) }));
    pending.clear();
    const results = [],
      seenHashes = new Map(),
      seenTitles = new Map();
    for (const p of [...new Set(paths)]) {
      const title = path.basename(p, path.extname(p)),
        token = randomUUID();
      const digest = createHash("sha256");
      for await (const chunk of fs.createReadStream(p)) digest.update(chunk);
      const fingerprint = digest.digest("hex") + ".pdf";
      const matches = papers
        .filter(
          (r) =>
            r.files.includes(fingerprint) ||
            r.title.trim().toLowerCase() === title.toLowerCase(),
        )
        .map((r) => ({ id: r.id, title: r.title }));
      pending.set(token, { path: p, fingerprint });
      const batchMatch =
        seenHashes.get(fingerprint) || seenTitles.get(title.toLowerCase());
      seenHashes.set(fingerprint, p);
      seenTitles.set(title.toLowerCase(), p);
      results.push({
        token,
        title,
        matches,
        batchMatch,
        folder: path.dirname(p),
      });
    }
    return results;
  },
  previewPaper: async (token) => {
    store.require("paper");
    const item = pending.get(token);
    if (!item) throw Error("请选择 PDF 文件。");
    return fsp.readFile(item.path);
  },
  structuredPaper: (arg) => {
    try { return { result: require("./structured-paper.cjs").structuredPaper(store, arg) }; }
    catch (error) { return { error: error.message }; }
  },
  importPaper: async ({ token, ...options }) => {
    const file = pending.get(token);
    if (!file) throw Error("请选择要导入的文件。");
    const bytes = await fsp.readFile(file.path);
    if (hash(bytes) + ".pdf" !== file.fingerprint)
      throw Error("文件已变化，请重新选择。");
    const key = store.importPaper({
      ...options,
      bytes,
      folder: path.dirname(file.path),
    });
    pending.delete(token);
    return key;
  },
  attachment: async ({ kind }) => {
    const exts = {
      notebook: ["ipynb"],
      image: ["png", "jpg", "webp"],
      log: ["txt", "log"],
    }[kind];
    if (!exts) throw Error("未知附件类型。");
    if (kind === "notebook") store.require("notebook");
    const [p] = await select(
      ["openFile"],
      [{ name: "本地附件", extensions: exts }],
      "选择附件",
    );
    if (!p) return null;
    const bytes = await fsp.readFile(p),
      ext = path.extname(p).slice(1).toLowerCase();
    if (!exts.includes(ext)) throw Error("文件类型不匹配。");
    if (kind === "notebook") {
      const nb = JSON.parse(bytes.toString("utf8"));
      if (nb.nbformat !== 4 || !Array.isArray(nb.cells))
        throw Error("请选择有效的 nbformat 4 Notebook。");
    }
    return { name: path.basename(p), key: store.put(bytes, ext) };
  },
  readFile: (key) => {
    if (typeof key !== "string") throw Error("附件标识无效。");
    if (key.endsWith(".ipynb")) store.require("notebook");
    if (key.endsWith(".pdf")) store.require("paper");
    return fsp.readFile(store.file(key));
  },
  exportFile: async ({ key, name }) =>
    saveBytes(
      path.join(
        store.setting("exportDir") || app.getPath("downloads"),
        path.basename(name),
      ),
      await fsp.readFile(store.file(key)),
    ),
  print: async ({ title }) => {
    const bytes = await win.webContents.printToPDF({
      pageSize: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font-size:8px;width:100%;text-align:center"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
    const saved = await saveBytes(
      path.join(
        store.setting("exportDir") || app.getPath("downloads"),
        String(title)
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
          .slice(0, 100) + ".pdf",
      ),
      bytes,
      [{ name: "PDF 报告", extensions: ["pdf"] }],
    );
    if (saved) exportsThisSession.add(saved);
    return saved;
  },
  openExport: async ({ file, folder }) => {
    if (!exportsThisSession.has(file)) throw Error("本次会话没有导出此文件。");
    if (folder) shell.showItemInFolder(file);
    else {
      const error = await shell.openPath(file);
      if (error) throw Error(error);
    }
  },
  backup: async () => {
    const [dir] = await select(
      ["openDirectory"],
      undefined,
      "选择备份存放目录",
    );
    if (dir) return backups.backup(store, dir);
  },
  restore: async () => {
    const [dir] = await select(
      ["openDirectory"],
      undefined,
      "选择含 manifest.json 的备份",
    );
    if (!dir) return;
    const m = backups.verify(dir);
    if (
      (
        await dialog.showMessageBox(win, {
          message:
            "恢复 " +
            m.created +
            " 的备份（" +
            m.files.length +
            " 个文件）到新工作空间？",
          buttons: ["取消", "选择目标目录"],
          cancelId: 0,
        })
      ).response !== 1
    )
      return;
    const [parent] = await select(["openDirectory"], undefined, "选择恢复位置");
    if (parent) switchStore(backups.restore(dir, parent));
  },
  workspace: async () => {
    const [dir] = await select(
      ["openDirectory", "createDirectory"],
      undefined,
      "打开已有工作空间，或选择空目录",
    );
    if (!dir) return;
    if (
      !fs.existsSync(path.join(dir, "research.sqlite")) &&
      fs.readdirSync(dir).length
    )
      throw Error("新工作空间需要空目录。");
    switchStore(dir);
  },
  directory: async () => {
    const [dir] = await select(
      ["openDirectory"],
      undefined,
      "选择报告默认导出目录",
    );
    if (dir) store.set("exportDir", dir);
  },
  discovery: async (arg) => {
    store.require("discovery");
    return require("./discovery.cjs").search(arg, (url, options) =>
      session.defaultSession.fetch(url, options),
    );
  },
  external: async (url) => {
    const u = new URL(url);
    if (
      u.protocol !== "https:" ||
      !["arxiv.org", "www.arxiv.org"].includes(u.hostname)
    )
      throw Error("只允许打开 arXiv 论文链接。");
    await shell.openExternal(u.href);
  },
  notify: (title) => {
    if (
      store.enabled("reminder") &&
      (store.setting("remindersOn") ||
        store.setting("primaryNotice") ||
        store.setting("overdueNotice") ||
        store.db
          .prepare(
            "SELECT 1 FROM entities WHERE type='task' AND deleted IS NULL AND json_extract(data,'$.advance') IS NOT NULL AND json_extract(data,'$.advance')<>'' LIMIT 1",
          )
          .get()) &&
      Notification.isSupported()
    )
      new Notification({
        title: "科研计划",
        body: String(title).slice(0, 160),
      }).show();
  },
};
if (!testing && !app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(() => {
      configPath = path.join(app.getPath("userData"), "workspace.json");
      fs.mkdirSync(app.getPath("userData"), { recursive: true });
      app.on("second-instance", showWorkbench);
      const config = fs.existsSync(configPath)
        ? JSON.parse(fs.readFileSync(configPath, "utf8"))
        : {};
      if (iconChoices.has(config.appIcon)) appIcon = config.appIcon;
      if (closeModes.has(config.closeMode)) closeMode = config.closeMode;
      trayHintShown = config.trayHintShown === true;
      if (process.platform === "win32") app.setAppUserModelId(appId);
      switchStore(
        config.root || path.join(app.getPath("userData"), "ResearchWorkspace"),
        config.demoOrigin || null,
      );
      timerHeartbeat = setInterval(() => {
        if (store.setting("timer")?.started)
          store.set("timerHeartbeat", Date.now());
      }, 15000);
      session.defaultSession.setPermissionRequestHandler((contents, permission, answer, details) =>
        answer(permission === "fullscreen" && contents === win?.webContents &&
          details.isMainFrame && details.requestingUrl.split("#")[0] === pathToFileURL(entry).href),
      );
      for (const [name, fn] of Object.entries(commands))
        ipcMain.handle("wb:" + name, (event, arg) => {
          if (
            event.sender !== win.webContents ||
            event.senderFrame !== win.webContents.mainFrame ||
            event.senderFrame.url.split("#")[0] !== pathToFileURL(entry).href
          )
            throw Error("无效窗口。");
          return fn(arg);
        });
      win = new BrowserWindow({
        icon: iconPath(appIcon),
        width: 1440,
        height: 940,
        minWidth: 960,
        minHeight: 660,
        show: false,
        backgroundColor: "#f6f8f6",
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, "preload.cjs"),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      applyWindowIcon(appIcon);
      if (process.platform === "win32") {
        createTray();
        win.on("show", () => win.webContents.setBackgroundThrottling(true));
        win.on("close", handleClose);
        win.on("session-end", () => {
          quitting = true;
          pauseActiveTimer(store, Date.now());
        });
      }
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (e) => e.preventDefault());
      win.webContents.on("will-attach-webview", (e) => e.preventDefault());
      win.once("ready-to-show", () => {
        if (!testing) win.show();
      });
      win.loadFile(entry);
    })
    .catch((err) => {
      dialog.showErrorBox("无法打开科研工作台", err.message);
      app.quit();
    });
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => {
  tray?.destroy();
  clearInterval(timerHeartbeat);
  pauseActiveTimer(store, Date.now());
  store?.close();
});
