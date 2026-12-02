import { Tour } from "./tour";
import { buildPaperTour, PaperTutorial, paperTourTitle } from "./paper-tour";
import { buildTour, type TourStep } from "./tour-steps";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ChevronRight,
  FolderLock,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SquareLibrary,
  ArrowLeft,
  X,
} from "lucide-react";
import {
  api,
  Context,
  Data,
  Field,
  Form,
  Route,
  State,
  UI,
  dateStr,
  done,
  icon,
  names,
} from "./base";
import { Library, Detail } from "./records";
import { Home, Calendar, Study } from "./planning";
const Reader = React.lazy(() =>
  import("./reader").then((m) => ({ default: m.Reader })),
);
import { Knowledge, Graph } from "./analysis";
import { Discovery, Report, Notebook, SearchPage } from "./documents";
import { Reminders } from "./reminders";
import { Background, Settings } from "./settings";
import "./style.css";
const groups = [
  ["工作空间", ["home", "paper", "knowledge", "idea", "experiment"]],
  ["分析与资源", ["dataset", "metric", "graph", "discovery"]],
  ["时间管理", ["task", "study"]],
] as const;
function App() {
  const [s, setState] = useState<State | null>(null),
    [error, setError] = useState(""),
    [route, setRoute] = useState<Route>({ page: "home" }),
    [q, query] = useState(""),
    [compact, collapse] = useState(false),
    [systemDark, setSystemDark] = useState(
      matchMedia("(prefers-color-scheme: dark)").matches,
    ),
    [toast, tell] = useState(""),
    [form, setForm] = useState<{
      title: string;
      fields: Field[];
      submit: string;
      finish: (d: Data | null) => void;
      validate?: (data: Data) => string;
    } | null>(null),
    [tour, setTour] = useState(-1),
    [tourSteps, setTourSteps] = useState<TourStep[]>([]);
  const tourOrigin = useRef<{ r: Route; top: number; compact: boolean } | null>(
    null,
  );
  const input = useRef<HTMLInputElement>(null),
    trail = useRef<{ r: Route; top: number }[]>([]),
    area = useRef<HTMLElement>(null),
    restoreScroll = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: dark)");
    const change = () => setSystemDark(q.matches);
    q.addEventListener("change", change);
    return () => q.removeEventListener("change", change);
  }, []);
  async function refresh() {
    setState(await api.state());
  }
  function notice(msg: string) {
    tell(
      msg.replace(/^Error: Error invoking remote method 'wb:\w+': Error: /, ""),
    );
    clearTimeout(timer.current);
    timer.current = setTimeout(() => tell(""), 7000);
  }
  async function act(method: string, arg?: any) {
    const res = await api[method](arg);
    if (method === "demoWorkspace") {
      trail.current = [];
      restoreScroll.current = 0;
      query("");
      setRoute({ page: "home" });
    }
    await refresh();
    return res;
  }
  function go(r: Route) {
    trail.current.push({ r: route, top: area.current?.scrollTop || 0 });
    restoreScroll.current = 0;
    setRoute(r);
    refresh();
  }
  function back() {
    const prev = trail.current.pop();
    restoreScroll.current = prev?.top || 0;
    setRoute(prev?.r || { page: "home" });
    refresh();
  }
  useEffect(() => {
    if (area.current && tour < 0) area.current.scrollTop = restoreScroll.current;
  }, [route, tour]);
  function ask(title: string, fields: Field[], submit = "保存", validate?: (data: Data) => string) {
    return new Promise<Data | null>((resolve) =>
      setForm({
        title,
        fields,
        submit,
        validate,
        finish: (d) => {
          setForm(null);
          resolve(d);
        },
      }),
    );
  }
  useEffect(() => {
    refresh().catch((e) => setError(String(e)));
    const stop = api.onDesktopChange(() => refresh().catch((e) => notice(String(e))));
    const report = (e: PromiseRejectionEvent) => {
      e.preventDefault();
      notice(String(e.reason));
    };
    window.addEventListener("unhandledrejection", report);
    return () => { stop(); window.removeEventListener("unhandledrejection", report); };
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (document.fullscreenElement?.matches(".pdf-column, .shell:has(.graph-view, .calendar-view)") && (e.key === "Escape" || e.key === "F11") && !form) {
        e.preventDefault();
        void document.exitFullscreen();
        return;
      }
      if (tour >= 0 && e.key !== "F11") {
        if (e.key === "Escape") { e.preventDefault(); endTour(); }
        return;
      }
      if (document.querySelector("dialog[open]") && e.key !== "F11") return;
      if (e.key === "F11") {
        e.preventDefault();
        api.fullscreen();
        return;
      }
      if (
        e.ctrlKey &&
        (e.key.toLowerCase() === "k" ||
          (e.shiftKey && e.key.toLowerCase() === "f"))
      ) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
      if (e.ctrlKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (route.id && ["reader", "detail"].includes(route.page))
          api.checkpoint(route.id).then(() => notice("已保存当前历史版本。"));
      }
      if (e.key === "Escape") {
        if (form) form.finish(null);
        else
          document
            .querySelector<HTMLButtonElement>(
              '.veil header button[title="关闭"]',
            )
            ?.click();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [form, tour, route]);
  if (!s)
    return (
      <main>
        <h1>科研工作台</h1>
        <p>{error || "正在打开本地工作空间…"}</p>
        {error && <button onClick={() => location.reload()}>重试</button>}
      </main>
    );
  const rows = s.records.filter((r) => !r.deleted),
    enabled = (k: string) => !(s.settings.disabled || []).includes(k),
    r = rows.find((x) => x.id === route.id);
  const ui: UI = {
    s,
    rows,
    r: route,
    go,
    back,
    refresh,
    act,
    ask,
    notice,
    enabled,
  };
  const tab =
    route.page === "detail"
      ? r?.type || "home"
      : route.page === "reader"
        ? "paper"
        : route.page === "notebook"
          ? "experiment"
          : route.page;
  const inPaperTutorial = tour >= 0 && tourSteps[0]?.route.sub === "start";
  function stepTour(index: number, specialized = false) {
    const steps = tour < 0 ? (specialized ? buildPaperTour(enabled) : buildTour(ui)) : tourSteps;
    if (index < 0 || index >= steps.length) {
      endTour();
      return;
    }
    if (tour < 0) {
      setTourSteps(steps);
      tourOrigin.current = {
        r: specialized ? { ...route } : { ...route, sub: "帮助与快捷键" },
        top: area.current?.scrollTop || 0,
        compact,
      };
      collapse(false);
    }
    restoreScroll.current = 0;
    setTour(index);
    setRoute(steps[index].route);
  }
  function endTour() {
    const old = tourOrigin.current;
    if (old) {
      restoreScroll.current = old.top;
      setRoute(old.r);
      collapse(old.compact);
      tourOrigin.current = null;
      requestAnimationFrame(() => document.querySelector<HTMLElement>(inPaperTutorial ? "[data-paper-tour-start]" : "[data-tour-start]")?.focus({preventScroll:true}));
    }
    setTour(-1);
  }
  const nav = (k: string) => {
    if ((tour < 0 && (s.settings.hidden || []).includes(k)) || !enabled(k))
      return null;
    return (
      <button
        key={k}
        data-nav={k}
        className={"navitem " + (tab === k ? "active" : "")}
        onClick={() => go({ page: k })}
        title={names[k]}
      >
        {icon(k)}
        <span>{names[k]}</span>
        {tab === k && <i />}
      </button>
    );
  };
  let content: React.ReactNode;
  if (!enabled(route.page) || (route.page === "detail" && !r))
    content = (
      <p>
        记录已移除或功能已停用。<button onClick={back}>返回</button>
      </p>
    );
  else
    switch (route.page) {
      case "home":
        content = <Home />;
        break;
      case "detail":
        content = r && <Detail key={r.id} r={r} />;
        break;
      case "reader":
        content = r && (r.data.files?.en || r.data.files?.zh
          ? <Reader key={r.id} p={r} preview={tour >= 0} />
          : <Detail key={r.id} r={r} />);
        break;
      case "knowledge":
        content = <Knowledge key={route.sub} />;
        break;
      case "graph":
        content = <Graph key={route.sub || route.id || "new"} previewMode={tour >= 0 ? route.sub || "综合图谱" : undefined} />;
        break;
      case "task":
        content = <Calendar key={route.q} />;
        break;
      case "study":
        content = <Study />;
        break;
      case "notebook":
        content = r && route.sub && (
          <Notebook key={route.sub} rec={r} file={route.sub} />
        );
        break;
      case "search":
        content = <SearchPage />;
        break;
      case "report":
        content = <Report key={route.id} />;
        break;
      case "discovery":
        content = <Discovery />;
        break;
      case "settings":
        content = <Settings key={route.sub} tour={() => stepTour(0)} />;
        break;
      case "paper":
        content = <>
          <div hidden={inPaperTutorial}><Library type="paper" paperTour={() => stepTour(0, true)} /></div>
          {inPaperTutorial && <PaperTutorial scene={route.sub || "start"} />}
        </>;
        break;
      default:
        content = <Library key={route.page} type={route.page} />;
    }
  return (
    <Context.Provider value={ui}>
      <div
        className={
          "shell " +
          (compact ? "compact " : "") +
          (s.settings.theme === "dark" ||
          (s.settings.theme === "system" && systemDark)
            ? "dark"
            : "")
        }
      >
        <aside className="sidebar" inert={tour >= 0}>
          <div className="brand">
            <img
              className="brandmark"
              src={`./icons/${s.appIcon}.ico`}
              alt="研序应用图标"
              width="40"
              height="40"
            />
            <div>
              <strong>研序</strong>
              <small>Research Workbench</small>
            </div>
          </div>
          <div className="navscroll">
            {groups.map(([label, keys]) => (
              <div className="navgroup" key={label}>
                <small>{label}</small>
                {keys.map(nav)}
              </div>
            ))}
          </div>
          <div className="navfoot">
            {nav("settings")}
            <button
              className="collapse"
              aria-label={compact ? "展开侧栏" : "收起侧栏"}
              onClick={() => collapse(!compact)}
            >
              {compact ? (
                <PanelLeftOpen size={17} />
              ) : (
                <PanelLeftClose size={17} />
              )}
              <span>收起侧栏</span>
            </button>
          </div>
        </aside>
        <Reminders />
        <div className="workspace">
          <header className="topbar" inert={tour >= 0}>
            {trail.current.length > 0 && (
              <button className="iconbtn" aria-label="返回" onClick={back}>
                <ArrowLeft size={16} />
              </button>
            )}
            <span className="crumb">
              <SquareLibrary size={17} />
              {s.demoActive ? "演示工作空间" : "个人工作空间"}{" "}
              <ChevronRight size={13} />{" "}
              <b>{names[tab] || names[route.page] || "记录详情"}</b>
            </span>
            <form
              className="searchbox"
              onSubmit={(e) => {
                e.preventDefault();
                go({ page: "search", q });
              }}
            >
              <Search size={15} />
              <input
                ref={input}
                aria-label="全局搜索"
                placeholder="搜索工作空间"
                value={q}
                onChange={(e) => query(e.target.value)}
              />
              <kbd>Ctrl K</kbd>
            </form>
          </header>
          <Background />
          <main ref={area} className="content" key={s.root} inert={tour >= 0}>
            <React.Suspense fallback={<p>正在打开阅读器…</p>}>
              {content}
            </React.Suspense>
          </main>
          {tour >= 0 && <Tour label={inPaperTutorial ? paperTourTitle : "使用向导"} steps={tourSteps} index={tour} move={stepTour} close={endTour} />}
          <footer className="statusbar">
            <span>
              <i />
              本地工作空间
            </span>
            <small>
              <FolderLock size={12} />
              数据保存在本机
            </small>
          </footer>
        </div>
        {form && <Form {...form} />}{" "}
        {toast && (
          <div role="status" className="toast">
            {toast}
            <button aria-label="关闭提示" onClick={() => tell("")}>
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
