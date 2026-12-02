import { Paged } from "./pagination";
import { Choice } from "./choice";
import { useEffect, useState } from "react";
import { api, Empty, Header, names, useUI } from "./base";
import { Rows } from "./record-list";
import { Manual } from "./guide";
import { createRecord, editRecord } from "./records";
export function Settings({ tour }: { tour: () => void }) {
  const u = useUI(),
    [tab, set] = useState(u.r.sub || "工作空间"),
    [filter, setFilter] = useState(""),
    [manual, setManual] = useState(false);
  async function change(method: string) {
    const result = await u.act(method);
    if (result) u.notice("已保存至 " + result);
  }
  async function bg() {
    const a = await api.attachment({ kind: "image" });
    if (a) await u.act("pref", { key: "background", value: a.key });
  }
  const keyList = [
    ["全局搜索", "Ctrl + K / Ctrl + Shift + F"],
    ["切换全屏", "F11"],
    ["保存当前档案的历史版本", "Ctrl + S"],
    ["粗体、斜体、下划线", "Ctrl + B / I / U"],
    ["撤销与重做", "Ctrl + Z / Ctrl + Shift + Z"],
    ["文档插入菜单（空白正文段落）", "/"],
    ["插入独立公式", "Ctrl + Alt + M"],
    ["在空白正文段落输入独立公式指令", "$$$$"],
    ["退出当前弹层或向导", "Esc"],
    ["PDF 查找（阅读器内）", "Ctrl + F / Enter"],
  ];
  return (
    <>
      <Header title="系统设置" sub={`研序 v${u.s.version}`} />
      <div className="tabs">
        {[
          "工作空间",
          "功能与布局",
          "会议期刊",
          "回收站",
          "外观与提醒",
          "帮助与快捷键",
        ].map((t) => (
          <button
            key={t}
            className={t === tab ? "selected" : ""}
            onClick={() => {
              set(t);
              setFilter("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <section className="sheet settings-sheet">
        <h2>{tab}</h2>
        {tab === "工作空间" && (
          <>
            <label>
              当前科研工作空间<code>{u.s.root}</code>
            </label>
            <div className="actions">
              <button onClick={() => change("workspace")}>
                打开或新建工作空间
              </button>
              <button onClick={() => u.act("demoWorkspace")}>
                {u.s.demoActive ? "返回个人工作空间" : "查看演示数据"}
              </button>
              <button onClick={() => change("backup")}>备份到目录</button>
              <button onClick={() => change("restore")}>
                从备份恢复到新位置
              </button>
            </div>
            <hr />
            <label>
              报告导出目录
              <code>{u.s.settings.exportDir || "系统下载目录"}</code>
            </label>
            <button onClick={() => change("directory")}>选择导出目录</button>
            {u.s.settings.sources?.length > 0 && (
              <>
                <h3>论文扫描目录</h3>
                <Paged>
                  {u.s.settings.sources.map((s: string) => (
                    <p key={s}>{s}</p>
                  ))}
                </Paged>
              </>
            )}
          </>
        )}
        {tab === "功能与布局" && (
          <>
            <p className="muted">
              隐藏入口只改变侧栏。停用功能前可预览依赖，已有数据保存在本机。
            </p>
            <Paged>
              {Object.keys(u.s.features).map((k) => (
                <div className="line" key={k}>
                  <strong>{names[k] || k}</strong>
                  {[
                    "paper",
                    "knowledge",
                    "idea",
                    "experiment",
                    "dataset",
                    "metric",
                    "graph",
                    "task",
                    "study",
                    "discovery",
                  ].includes(k) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!(u.s.settings.hidden || []).includes(k)}
                        onChange={(e) =>
                          u.act("pref", {
                            key: "hidden",
                            value: e.target.checked
                              ? (u.s.settings.hidden || []).filter(
                                  (v: string) => v !== k,
                                )
                              : [...(u.s.settings.hidden || []), k],
                          })
                        }
                      />
                      侧栏显示
                    </label>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      checked={u.enabled(k)}
                      onChange={async (e) => {
                        const enable = e.target.checked;
                        const affected = await api.toggle({
                          feature: k,
                          enable,
                        });
                        if (
                          await u.ask(
                            (enable ? "启用" : "停用") +
                              "以下功能：" +
                              affected
                                .map((f: string) => names[f] || f)
                                .join("、"),
                            [],
                            "确认",
                          )
                        )
                          await u.act("toggle", {
                            feature: k,
                            enable,
                            apply: true,
                          });
                      }}
                    />
                    启用
                  </label>
                </div>
              ))}
            </Paged>
          </>
        )}
        {tab === "会议期刊" && (
          <>
            <button onClick={() => createRecord(u, "venue")}>
              新增会议 / 期刊
            </button>
            <Rows items={u.rows.filter((r) => r.type === "venue")} />
          </>
        )}
        {tab === "回收站" && (
          <>
            <input
              placeholder="按名称或类型筛选"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <Paged reset={filter}>
              {u.s.records
                .filter(
                  (r) =>
                    r.deleted && (r.title + names[r.type]).includes(filter),
                )
                .map((r) => (
                  <div key={r.id} className="line">
                    <strong>{r.title}</strong>
                    <small>{names[r.type]}</small>
                    <button onClick={() => u.act("untrash", r.id)}>恢复</button>
                    <button
                      className="danger"
                      onClick={() => u.act("purge", r.id)}
                    >
                      彻底删除
                    </button>
                  </div>
                ))}
            </Paged>
            {!u.s.records.some((r) => r.deleted) && <Empty>回收站为空</Empty>}
          </>
        )}
        {tab === "外观与提醒" && (
          <>
            <label data-window-close>
              关闭窗口时
              <Choice value={u.s.closeMode} onPick={(mode) => u.act("setCloseMode", mode)}>
                <option value="ask">每次询问</option>
                <option value="tray">收起到托盘</option>
                <option value="quit">退出研序</option>
              </Choice>
              <small>收起后继续计时和提醒。单击托盘图标恢复窗口，右键可暂停正在运行的计时或退出研序。</small>
            </label>
            <fieldset className="app-icon-picker">
              <legend>应用图标</legend>
              <p className="muted">
                所选图标同时用于软件侧栏、Windows 窗口、任务栏和系统托盘。
              </p>
              <div>
                {(
                  [
                    ["default", "科研好帮手（默认）"],
                    ["reading", "阅读研究"],
                  ] as const
                ).map(([id, label]) => (
                  <label key={id}>
                    <input
                      type="radio"
                      name="app-icon"
                      checked={u.s.appIcon === id}
                      onChange={() => u.act("setAppIcon", id)}
                    />
                    <img
                      src={`./icons/${id}.png`}
                      width="48"
                      height="48"
                      alt=""
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label>
              主题
              <Choice
                value={u.s.settings.theme || "light"}
                onPick={(key) => u.act("pref", { key: "theme", value: key })}
              >
                <option value="light">浅色</option>
                <option value="dark">深色</option>
                <option value="system">跟随系统</option>
              </Choice>
            </label>
            <div className="actions">
              <button onClick={bg}>选择本地背景图</button>
              <button
                onClick={() =>
                  u.act("pref", { key: "background", value: null })
                }
              >
                移除背景
              </button>
            </div>
            <label>
              背景不透明度 {u.s.settings.backgroundAlpha ?? 25}%
              <input
                type="range"
                min="0"
                max="100"
                value={u.s.settings.backgroundAlpha ?? 25}
                onChange={(e) =>
                  u.act("pref", {
                    key: "backgroundAlpha",
                    value: Number(e.target.value),
                  })
                }
              />
            </label>
            <hr />
            <label>
              <input
                type="checkbox"
                checked={!!u.s.settings.remindersOn}
                disabled={!u.enabled("reminder")}
                onChange={(e) =>
                  u.act("pref", { key: "remindersOn", value: e.target.checked })
                }
              />
              在应用运行时提醒当日未完成计划
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!u.s.settings.overdueNotice}
                disabled={!u.enabled("reminder")}
                onChange={(e) =>
                  u.act("pref", {
                    key: "overdueNotice",
                    value: e.target.checked,
                  })
                }
              />
              在每日提醒时间检查逾期计划
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!u.s.settings.primaryNotice}
                disabled={!u.enabled("reminder")}
                onChange={(e) =>
                  u.act("pref", {
                    key: "primaryNotice",
                    value: e.target.checked ? { minutes: 30 } : null,
                  })
                }
              />
              主要任务截止提醒
            </label>
            {u.s.settings.primaryNotice && (
              <label>
                截止前分钟数
                <input
                  type="number"
                  min="0"
                  max="10080"
                  value={u.s.settings.primaryNotice.minutes}
                  onChange={(e) =>
                    u.act("pref", {
                      key: "primaryNotice",
                      value: {
                        minutes: Math.max(
                          0,
                          Math.min(10080, Number(e.target.value)),
                        ),
                      },
                    })
                  }
                />
              </label>
            )}
            <label>
              每日提醒时间
              <input
                type="time"
                value={u.s.settings.reminderTime || "18:00"}
                onChange={(e) =>
                  u.act("pref", { key: "reminderTime", value: e.target.value })
                }
              />
            </label>
          </>
        )}
        {tab === "帮助与快捷键" && (
          <>
            <div className="help-intro">
              <p>
                第一次使用，可以跟着向导在界面上逐项认识功能。想查某个操作时，打开使用手册按关键词搜索。
              </p>
              <div className="actions"><button data-tour-start className="primary" onClick={tour}>
                启动使用向导
              </button>
              <button onClick={() => setManual(true)}>打开使用手册</button></div>
            </div>
            <input
              className="shortcut-search"
              aria-label="查找快捷键"
              placeholder="查找快捷键"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <div className="shortcut-list">
              <Paged reset={filter}>
                {keyList
                  .filter((x) =>
                    x.join(" ").toLowerCase().includes(filter.toLowerCase()),
                  )
                  .map(([k, v]) => (
                    <div className="line" key={k}>
                      <span>{k}</span>
                      <kbd>{v}</kbd>
                    </div>
                  ))}
              </Paged>
            </div>
          </>
        )}
      </section>
      {manual && <Manual enabled={u.enabled} close={() => setManual(false)} />}
    </>
  );
}
export function Background() {
  const u = useUI(),
    [url, set] = useState("");
  useEffect(() => {
    let live = true,
      blob = "";
    set("");
    const key = u.s.settings.background;
    if (key)
      api
        .readFile(key)
        .then((bytes) => {
          if (live) {
            blob = URL.createObjectURL(new Blob([bytes]));
            set(blob);
          }
        })
        .catch((e) => u.notice(String(e)));
    return () => {
      live = false;
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [u.s.root, u.s.settings.background]);
  return url ? (
    <div
      className="background"
      style={{
        backgroundImage: "url(" + url + ")",
        opacity: (u.s.settings.backgroundAlpha ?? 25) / 100,
      }}
    />
  ) : null;
}
