import { StudyChart } from "./study-chart";
import { colorField, planColor, validatePlan, validatePrimary } from "./plan-fields";
import { scheduleError } from "../electron/task-schedule.mjs";
import type { CSSProperties } from "react";
import { Rows } from "./record-list";
import { reminderTime, reminderUnits } from "./reminder-time";
import { Paged, Pager, PAGE_SIZE, usePage } from "./pagination";
import { Choice } from "./choice";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Feather,
  FileUp,
  Maximize,
  Minimize,
  Target,
} from "lucide-react";
import {
  Action,
  Data,
  Empty,
  Field,
  Header,
  RecordItem,
  UI,
  dateStr,
  done,
  options,
  percent,
  shiftDay,
  useUI,
} from "./base";
import { Importer, createRecord } from "./records";
const today = () => dateStr();
const monday = (date: string) =>
  shiftDay(date, -((new Date(date + "T12:00").getDay() + 6) % 7));
const weekday = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
export async function choosePrimary(u: UI) {
  const papers = u.rows.filter((r) => r.type === "paper");
  if (!papers.length) {
    u.notice("请先在论文库导入一篇 PDF。");
    return;
  }
  const v = await u.ask("设置主要阅读任务", [
    { k: "key", label: "选择论文", options: options(papers), required: true },
    { k: "title", label: "任务名称（可选）" },
    {
      k: "start",
      label: "计划开始",
      type: "datetime-local",
      value: today() + "T09:00",
      required: true,
    },
    {
      k: "end",
      label: "预计完成",
      type: "datetime-local",
      value: today() + "T18:00",
      required: true,
    },
    colorField({condition:"整篇阅读"}),
  ], "保存", values => validatePrimary(u.rows, values.key, values));
  if (v) await u.act("primary", v);
}
export async function taskForm(u: UI, date: string, old?: RecordItem) {
  const d = old?.data || {};
  const v = await u.ask(old ? "编辑任务" : "新建计划", [
    { k: "title", label: "任务名称", required: true, value: old?.title },
    {
      k: "start",
      label: "开始时间",
      type: "datetime-local",
      value: d.start || date + "T09:00",
      required: true,
    },
    {
      k: "end",
      label: "结束时间",
      type: "datetime-local",
      value: d.end || date + "T10:00",
      required: true,
    },
    {
      k: "condition",
      label: "完成条件",
      options: d.primaryPaper
        ? ["整篇阅读"]
        : [
            "普通待办",
            "整篇阅读",
            "指定阶段",
            "实验状态",
            "想法阶段",
            "知识整理",
          ],
      value: d.condition || "普通待办",
      required: true,
    },
    { k: "notes", label: "备注", type: "area", value: d.notes },
    colorField(d),
    {
      k: "advance",
      label: "开始前提醒（留空关闭）",
      type: "number",
      value: d.advance ?? "",
    },
    {
      k: "advanceUnit",
      label: "提醒单位",
      options: reminderUnits,
      value: d.advanceUnit || "分钟",
      required: true,
    },
  ], "保存", values => validatePlan(u.rows, values, old));
  if (!v) return;
  if (
    v.advance !== "" &&
    (!Number.isSafeInteger(+v.advance) ||
      +v.advance < 0 ||
      !Number.isFinite(reminderTime(v.start, +v.advance, v.advanceUnit)))
  ) {
    u.notice("请输入有效的非负整数提醒时长。");
    return;
  }
  if (new Date(v.end) <= new Date(v.start)) {
    u.notice("结束时间必须晚于开始时间。");
    return;
  }
  const { title, ...patch } = v;
  if (patch.condition !== "普通待办") {
    const type =
      patch.condition === "实验状态"
        ? "experiment"
        : patch.condition === "想法阶段"
          ? "idea"
          : "paper";
    const target = d.primaryPaper
      ? { id: d.primaryPaper }
      : await u.ask("选择关联对象", [
          {
            k: "id",
            label: "数据来源",
            options: options(u.rows.filter((r) => r.type === type)),
            value: d.target,
            required: true,
          },
        ]);
    if (!target) return;
    patch.target = target.id;
    const source = u.rows.find((r) => r.id === target.id);
    if (!source) {
      u.notice("来源记录已移除，请重新选择关联对象。");
      return;
    }
    const fields: Field[] =
      patch.condition === "指定阶段"
        ? [
            {
              k: "stages",
              label: "选择阅读阶段，可多选",
              type: "multiple",
              options: source.data.stages.map((s: Data) => [s.id, s.title]),
              value:
                target.id === d.target
                  ? (d.stages || []).filter((id: string) =>
                      source.data.stages.some((s: Data) => s.id === id),
                    )
                  : [],
              required: true,
            },
          ]
        : patch.condition === "想法阶段"
          ? [
              {
                k: "stage",
                label: "研究阶段",
                options: source.data.stages.map((s: Data) => [s.id, s.title]),
                required: true,
              },
            ]
          : patch.condition === "实验状态" || patch.condition === "知识整理"
            ? [
                {
                  k: "expected",
                  label: "满足以下条件",
                  options:
                    patch.condition === "实验状态"
                      ? ["待开始", "进行中", "完成", "失败", "暂停"]
                      : ["研究问题", "创新点", "优点", "局限性", "改进方向"],
                  required: true,
                },
              ]
            : [];
    if (fields.length) {
      const config = await u.ask("设置完成条件", fields);
      if (!config) return;
      Object.assign(patch, config);
    }
  } else patch.target = null;
  if (old) await u.act("update", { key: old.id, title, patch });
  else await u.act("create", { type: "task", title, data: patch });
}
function completionRule(t: RecordItem, source?: RecordItem) {
  const d = t.data;
  switch (d.condition) {
    case "整篇阅读":
      return "勾完论文的全部阅读阶段后完成";
    case "指定阶段":
      return (
        "完成指定阅读阶段后完成：" +
        (d.stages || [])
          .map(
            (id: string) =>
              source?.data.stages?.find((s: Data) => s.id === id)?.title ||
              "已移除的阶段",
          )
          .join("、")
      );
    case "实验状态":
      return "实验状态达到「" + d.expected + "」时完成";
    case "想法阶段":
      return (
        "勾选想法阶段「" +
        (source?.data.stages?.find((s: Data) => s.id === d.stage)?.title ||
          "已移除的阶段") +
        "」后完成"
      );
    case "知识整理":
      return "在关联论文下记录「" + d.expected + "」后完成";
    default:
      return "随关联记录自动更新";
  }
}
function Tasks({
  tasks,
  page,
}: {
  tasks: RecordItem[];
  page?: ReturnType<typeof usePage>;
}) {
  const u = useUI();
  const scheduled = u.rows.filter(r => r.type === "task");
  return tasks.length ? (
    <div>
      <Paged page={page}>
        {tasks.map((t) => {
          const manual = !t.data.condition || t.data.condition === "普通待办";
          const source = u.rows.find(
            (r) => r.id === t.data.target && u.enabled(r.type),
          );
          const ok = (manual || !!source) && done(t, u.rows, u.s.relations);
          const conflict = scheduleError(scheduled, t.data, t.id);
          return (
            <div className="taskline" key={t.id}>
              {manual ? (
                <label className="task-status manual-task">
                  <input
                    type="checkbox"
                    checked={ok}
                    aria-label={t.title + "，" + (ok ? "撤销完成" : "标记完成")}
                    onChange={() =>
                      u.act("update", {
                        key: t.id,
                        patch: {
                          done: !ok,
                          completedAt: !ok ? new Date().toISOString() : null,
                        },
                      })
                    }
                  />
                  {ok ? "已完成" : "标记完成"}
                </label>
              ) : (
                <span
                  className={"task-status auto-task" + (ok ? " finished" : "")}
                >
                  {ok ? "自动完成" : "待自动完成"}
                </span>
              )}
              <div>
                <strong>{t.title}</strong>
                {conflict && <p className="plan-error">{conflict}</p>}
                <div className="task-meta">
                  <small>
                    {t.data.start.replace("T", " ")} —{" "}
                    {t.data.end.startsWith(t.data.start.slice(0, 10))
                      ? t.data.end.slice(11)
                      : t.data.end.replace("T", " ")}
                  </small>
                  <small>{t.data.condition || "普通待办"}</small>
                  {t.data.completedAt && (
                    <small>
                      实际完成 {new Date(t.data.completedAt).toLocaleString()}
                    </small>
                  )}
                </div>
                {!manual && (
                  <div className="task-rule">
                    <small>{completionRule(t, source)}</small>
                    {source ? (
                      <button
                        className="text"
                        title={source.title}
                        onClick={() => u.go({ page: "detail", id: source.id })}
                      >
                        查看
                        {source.type === "idea"
                          ? "想法"
                          : source.type === "experiment"
                            ? "实验"
                            : "论文"}{" "}
                        <ArrowUpRight size={13} />
                      </button>
                    ) : (
                      <small>来源已移除或停用</small>
                    )}
                  </div>
                )}
              </div>
              <button onClick={() => taskForm(u, t.data.start.slice(0, 10), t)}>
                编辑
              </button>
              <button title="移入回收站" onClick={() => u.act("trash", t.id)}>
                移除
              </button>
            </div>
          );
        })}
      </Paged>
    </div>
  ) : (
    <Empty>这一天还没有计划。</Empty>
  );
}
function spanDay(t: RecordItem, day: string) {
  return t.data.start < day + "T24:00" && t.data.end > day + "T00:00";
}
export function Calendar() {
  const u = useUI(),
    [day, set] = useState(u.r.q || today()),
    [view, mode] = useState("周"),
    [filter, filt] = useState("全部"),
    [full, setFull] = useState(false);
  const timetable = useRef<HTMLDivElement>(null);
  const normalScroll = useRef(0);
  useEffect(() => {
    const grid = timetable.current!;
    const shell = grid.closest(".shell")!;
    function changed() {
      const active = document.fullscreenElement === shell;
      setFull(active);
      grid.scrollTop = active ? 0 : normalScroll.current;
    }
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (document.fullscreenElement === shell) void document.exitFullscreen();
    };
  }, []);
  async function toggleFullscreen() {
    try {
      if (full) await document.exitFullscreen();
      else {
        normalScroll.current = timetable.current!.scrollTop;
        await timetable.current!.closest(".shell")!.requestFullscreen();
      }
    } catch (error) {
      u.notice("无法切换时刻表全屏：" + String(error));
    }
  }
  const days = Array.from({ length: view === "周" ? 7 : 1 }, (_, i) =>
    shiftDay(view === "周" ? monday(day) : day, i),
  );
  const tasks = u.rows.filter(
    (r) =>
      r.type === "task" &&
      (filter === "全部" ||
        (!done(r, u.rows, u.s.relations) &&
          (filter !== "逾期" || new Date(r.data.end) < new Date()))),
  );
  const visible = tasks.filter((t) => days.some((d) => spanDay(t, d)));
  const page = usePage(visible.length, JSON.stringify([day, view, filter]));
  const onCalendar = visible.slice(page.start, page.start + PAGE_SIZE);
  return (
    <>
      <Header title="科研计划" sub="按时段安排任务，阅读与实验进度自动同步。">
        <Action onClick={() => taskForm(u, day)}>新建计划</Action>
      </Header>
      <div className="calendar-view">
        <div className="listbar">
          <button onClick={() => set(shiftDay(day, view === "周" ? -7 : -1))}>
            <ChevronLeft size={16} />
          </button>
          <input
            aria-label="计划日期"
            type="date"
            value={day}
            onChange={(e) => e.target.value && set(e.target.value)}
          />
          <button onClick={() => set(shiftDay(day, view === "周" ? 7 : 1))}>
            <ChevronRight size={16} />
          </button>
          <button onClick={() => set(today())}>今天</button>
          <Choice label="计划视图" value={view} onPick={(key) => mode(key)}>
            <option>周</option>
            <option>日</option>
          </Choice>
          <Choice label="任务筛选" value={filter} onPick={(key) => filt(key)}>
            {["全部", "未完成", "逾期"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Choice>
          <small>
            {visible.length
              ? "已完成 " +
                visible.filter((t) => done(t, u.rows, u.s.relations)).length +
                " / " +
                visible.length
              : "暂无计划"}
          </small>
          <button type="button" onClick={toggleFullscreen}>
            {full ? <Minimize size={16} /> : <Maximize size={16} />}
            {full ? "退出全屏" : "全屏时刻表"}
          </button>
        </div>
        {page.pages > 1 && <Pager page={page} />}
        <div className="calwrap" ref={timetable}>
          <div
            className="cal"
            style={{
              gridTemplateColumns:
                "56px repeat(" + days.length + ",minmax(92px, 1fr))",
            }}
          >
            <div className="calhead">时间</div>
            {days.map((d, i) => (
              <div
                key={d}
                className={"calhead " + (d === today() ? "current" : "")}
              >
                {view === "周" ? weekday[i] : ""} {d.slice(5)}
              </div>
            ))}
            <div className="hours">
              {Array.from({ length: 24 }, (_, i) => (
                <small key={i}>{String(i).padStart(2, "0")}:00</small>
              ))}
            </div>
            {days.map((d) => (
              <div className="daycol" key={d}>
                {onCalendar
                  .filter((t) => spanDay(t, d))
                  .map((t, i, arr) => {
                    const minutes = (s: string) =>
                      Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
                    const start =
                        t.data.start.slice(0, 10) < d
                          ? 0
                          : minutes(t.data.start),
                      end =
                        t.data.end.slice(0, 10) > d
                          ? 1440
                          : minutes(t.data.end);
                    const overlap = arr.filter(
                      (x) =>
                        x.data.start < t.data.end && x.data.end > t.data.start,
                    );
                    return (
                      <button
                        key={t.id}
                        className={
                          "event " +
                          (done(t, u.rows, u.s.relations) ? "complete" : "")
                        }
                        title={
                          t.title +
                          " · " +
                          t.data.start.replace("T", " ") +
                          " — " +
                          t.data.end.replace("T", " ")
                        }
                        style={
                          {
                            "--plan-color": planColor(t.data),
                            top: (start / 1440) * 100 + "%",
                            height: ((end - start) / 1440) * 100 + "%",
                            left:
                              (overlap.indexOf(t) / overlap.length) * 100 + "%",
                            width: 100 / overlap.length + "%",
                            zIndex: i + 1,
                          } as CSSProperties
                        }
                        onClick={() => taskForm(u, d, t)}
                      >
                        <strong>{t.title}</strong>
                        <span>
                          {start === 0 ? "00:00" : t.data.start.slice(11, 16)}–
                          {end === 1440 ? "24:00" : t.data.end.slice(11, 16)}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <h2>时段任务</h2>
      <Tasks tasks={visible} page={page} />
    </>
  );
}
export function Home() {
  const u = useUI(),
    [imp, setImp] = useState(false);
  const day = today(),
    papers = u.rows.filter((r) => r.type === "paper"),
    all = u.rows.filter((r) => r.type === "task"),
    tasks = all.filter((t) => spanDay(t, day)),
    primary = all.find((t) => t.id === u.s.settings.primary),
    p = papers.find((r) => r.id === primary?.data.target),
    recent = papers.find((r) => r.id === u.s.settings.readerRecent);
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(monday(day), i)),
    week = all.filter((t) => days.some((d) => spanDay(t, d)));
  return (
    <>
      <Header
        title="科研工作台"
        sub={new Intl.DateTimeFormat("zh-CN", { dateStyle: "full" }).format(
          new Date(),
        )}
      >
        <button onClick={() => u.act("demoWorkspace")}>
          {u.s.demoActive ? "返回个人工作空间" : "查看演示数据"}
        </button>
        {u.enabled("paper") && (
          <button onClick={() => setImp(true)}>
            <FileUp size={16} />
            导入论文
          </button>
        )}
        {u.enabled("task") && (
          <Action onClick={() => taskForm(u, day)}>新建计划</Action>
        )}
      </Header>
      <div className="dashgrid">
        <div>
          {u.enabled("task") && u.enabled("paper") && (
            <section className="focuscard">
              <div className="sectionhead">
                <span>
                  <Target size={16} />
                  主要阅读任务
                </span>
                {p && (
                  <button onClick={() => choosePrimary(u)}>切换任务</button>
                )}
              </div>
              <div className="focusbody">
                <div>
                  <h2>{p ? primary!.title : "选择一篇论文，开始阅读"}</h2>
                  <p>
                    {p
                      ? "预计完成　" + primary!.data.end.replace("T", " ")
                      : "将当前阅读的论文设为主要任务，随时接着上次的位置读。"}
                  </p>
                  {p && (
                    <div className="progress">
                      <i style={{ width: percent(p) + "%" }} />
                    </div>
                  )}
                  <div className="actions">
                    <button
                      className="focusaction"
                      onClick={() =>
                        p
                          ? u.go({
                              page: u.enabled("reader") && (p.data.files?.en || p.data.files?.zh) ? "reader" : "detail",
                              id: p.id,
                            })
                          : papers.length
                            ? choosePrimary(u)
                            : setImp(true)
                      }
                    >
                      {p
                        ? (p.data.files?.en || p.data.files?.zh ? "继续阅读" : "打开论文档案")
                        : papers.length
                          ? "选择论文"
                          : "导入第一篇论文"}
                      <ArrowUpRight size={15} />
                    </button>
                    {p && (
                      <button onClick={() => u.act("primary", { key: null })}>
                        取消主要任务
                      </button>
                    )}
                  </div>
                </div>
                <div className="bookart" aria-hidden="true">
                  <div />
                  <div />
                  <div>
                    <BookOpen size={34} strokeWidth={1.25} />
                    <i />
                    <i />
                  </div>
                </div>
              </div>
            </section>
          )}
          {u.enabled("task") && (
            <section className="sheet" data-tour="today-plan">
              <div className="sectionhead">
                <h2>
                  <CalendarDays size={19} />
                  今日计划
                </h2>
                <button className="text" onClick={() => u.go({ page: "task" })}>
                  查看日历 <ChevronRight size={15} />
                </button>
              </div>
              <Tasks tasks={tasks} />
            </section>
          )}
          {u.enabled("paper") && (
            <section className="sheet" data-tour="recent-paper">
              <div className="sectionhead">
                <h2>
                  <BookOpen size={18} />
                  最近阅读
                </h2>
                <button
                  className="text"
                  onClick={() => u.go({ page: "paper" })}
                >
                  论文库 <ChevronRight size={15} />
                </button>
              </div>
              {recent ? (
                <Rows items={[recent]} openPage={u.enabled("reader") ? "reader" : "detail"} />
              ) : (
                <Empty>打开论文阅读后，可从这里继续。</Empty>
              )}
            </section>
          )}
        </div>
        <aside>
          {u.enabled("task") && (
            <section className="sheet weekcard">
              <div className="sectionhead">
                <h2>本周计划</h2>
                <CalendarDays size={17} />
              </div>
              <small>
                {days[0].slice(5)} 至 {days[6].slice(5)}
              </small>
              <div className="weekstrip">
                {days.map((d, i) => (
                  <button
                    key={d}
                    className={d === day ? "current" : ""}
                    onClick={() => {
                      u.go({ page: "task", q: d });
                    }}
                  >
                    <small>{weekday[i].slice(1)}</small>
                    <strong>{Number(d.slice(-2))}</strong>
                    <i
                      style={{
                        opacity: all.some((t) => spanDay(t, d)) ? 1 : 0,
                      }}
                    />
                  </button>
                ))}
              </div>
              <div className="statline">
                <span>已完成任务</span>
                <strong>
                  {week.length
                    ? week.filter((t) => done(t, u.rows, u.s.relations))
                        .length +
                      " / " +
                      week.length
                    : "无计划"}
                </strong>
              </div>
            </section>
          )}
          {u.enabled("study") && (
            <section className="sheet" data-tour="week-study">
              <div className="sectionhead">
                <h2>
                  <Clock3 size={18} />
                  学习记录
                </h2>
                <button
                  className="text"
                  onClick={() => u.go({ page: "study" })}
                >
                  查看
                </button>
              </div>
              <StudyChart days={days} rows={u.rows} compact />
            </section>
          )}
          {u.enabled("idea") && (
            <button
              className="idealink"
              onClick={() => createRecord(u, "idea")}
            >
              <Feather size={21} />
              <div>
                <strong>记下一个想法</strong>
                <small>保存灵感，逐步验证</small>
              </div>
              <ArrowUpRight size={17} />
            </button>
          )}
        </aside>
      </div>
      {imp && <Importer close={() => setImp(false)} />}
    </>
  );
}
function TimerControl() {
  const u = useUI(),
    t = u.s.settings.timer,
    [now, tick] = useState(Date.now());
  useEffect(() => {
    if (!t?.started) return;
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [t?.started]);
  const total =
    ((t?.segments || []).reduce(
      (a: number, p: number[]) => a + p[1] - p[0],
      0,
    ) +
      (t?.started ? Math.max(0, now - t.started) : 0)) /
    1000;
  return (
    <div className="actions">
      {t ? (
        <>
          <strong>
            {t.title}　{Math.floor(total / 60)} 分 {Math.floor(total % 60)} 秒
          </strong>
          <button
            onClick={() =>
              u.act("timer", { action: t.started ? "pause" : "resume" })
            }
          >
            {t.started ? "暂停" : "继续"}计时
          </button>
          <button onClick={() => u.act("timer", { action: "finish" })}>
            结束并记录
          </button>
        </>
      ) : (
        <button
          onClick={async () => {
            const v = await u.ask("开始学习计时", [
              {
                k: "title",
                label: "学习活动",
                value: "科研学习",
                required: true,
              },
            ]);
            if (v) {
              tick(Date.now());
              await u.act("timer", { action: "start", title: v.title });
            }
          }}
        >
          开始计时
        </button>
      )}
    </div>
  );
}
export function Study() {
  const u = useUI(),
    [daysN, setN] = useState(7),
    [end, setEnd] = useState(today());
  const days = Array.from({ length: daysN }, (_, i) =>
    shiftDay(end, i - daysN + 1),
  );
  async function edit(r?: RecordItem) {
    const v = await u.ask("学习时长记录", [
      {
        k: "title",
        label: "活动名称",
        value: r?.title || "科研学习",
        required: true,
      },
      {
        k: "date",
        label: "日期",
        value: r?.data.date || today(),
        type: "date",
        required: true,
      },
      {
        k: "minutes",
        label: "实际学习分钟数",
        value: String(r?.data.minutes ?? ""),
        type: "number",
        required: true,
      },
    ]);
    if (v) {
      const { title, date, minutes } = v;
      const data = { date, minutes: Number(minutes) };
      if (!r) await u.act("create", { type: "study", title, data });
      else await u.act("update", { key: r.id, title, patch: data });
    }
  }
  const list = u.rows.filter(
    (r) => r.type === "study" && days.includes(r.data.date),
  );
  const tasks = u.rows.filter(
    (r) => r.type === "task" && days.some((d) => spanDay(r, d)),
  );
  const completed = new Set(
    tasks.filter((t) => done(t, u.rows, u.s.relations)).map((t) => t.id),
  );
  const plans = u.enabled("statistics")
    ? {
        total: tasks.length,
        finished: completed.size,
        days: days.map((day) => {
          const daily = tasks.filter((t) => spanDay(t, day));
          return {
            total: daily.length,
            finished: daily.filter((t) => completed.has(t.id)).length,
          };
        }),
      }
    : undefined;
  return (
    <>
      <Header title="学习曲线" sub="按实际学习时间记录，修改后自动重算。">
        <TimerControl />
        <Action onClick={() => edit()}>记录时长</Action>
      </Header>
      <div className="listbar">
        <Choice
          label="统计天数"
          value={daysN}
          onPick={(key) => setN(Number(key))}
        >
          <option value="1">单日</option>
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
        </Choice>
        <input
          aria-label="截止日期"
          type="date"
          value={end}
          onChange={(e) => e.target.value && setEnd(e.target.value)}
        />
      </div>
      <section className="sheet">
        <StudyChart days={days} rows={list} plans={plans} />
      </section>
      <section className="sheet">
        <h2>学习记录</h2>
        {!list.length && <Empty>所选日期没有学习记录</Empty>}
        <Paged reset={JSON.stringify([end, daysN])}>
          {list.map((r) => (
            <div key={r.id} className="line">
              <strong>{r.title}</strong>
              <small>{r.data.date}</small>
              <span>{r.data.minutes} 分钟</span>
              <button onClick={() => edit(r)}>编辑</button>
              <button onClick={() => u.act("trash", r.id)}>移除</button>
            </div>
          ))}
        </Paged>
      </section>
    </>
  );
}
