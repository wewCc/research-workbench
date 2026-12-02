import { Choice } from "./choice";
import React, { createContext, useContext, useState } from "react";
import {
  FileText,
  Lightbulb,
  FlaskConical,
  Tags,
  Database,
  Ruler,
  Network,
  CalendarDays,
  Timer,
  LibraryBig,
  LayoutDashboard,
  Compass,
  Settings2,
  BookOpen,
  FolderTree,
  NotebookPen,
  Layers3,
  Search,
  X,
  Plus,
} from "lucide-react";
export type Data = Record<string, any>;
export type RecordItem = {
  id: string;
  type: string;
  title: string;
  data: Data;
  created: string;
  updated: string;
  deleted: string | null;
};
export type Edge = {
  a: string;
  b: string;
  kind: string;
  reason: string;
  citations?: { location: string; lang: string }[];
};
export type State = {
  demoActive: boolean;
  version: string;
  closeMode: "ask" | "tray" | "quit";
  appIcon: "default" | "reading";
  records: RecordItem[];
  relations: Edge[];
  settings: Data;
  root: string;
  features: Record<string, string[]>;
  dismissed: string[];
};
export type Route = {
  page: string;
  id?: string;
  sub?: string;
  q?: string;
  pdfPage?: number;
  pdfLang?: string;
  comparePapers?: string[];
};
export const names: Record<string, string> = {
  home: "工作台",
  paper: "论文库",
  reader: "分屏阅读",
  quickrecord: "阅读时快速记录",
  knowledge: "科研知识",
  idea: "科研想法",
  experiment: "实验记录",
  dataset: "数据集",
  metric: "评价指标",
  graph: "知识图谱",
  task: "科研计划",
  study: "学习曲线",
  discovery: "前沿论文",
  settings: "系统设置",
  tag: "标签",
  category: "分类",
  direction: "研究方向",
  snapshot: "可视化成果",
  venue: "会议期刊",
  notebook: "Notebook",
  reminder: "日历提醒",
  statistics: "计划统计",
  search: "本地检索",
  report: "科研报告",
};
export const icons: Record<string, typeof FileText> = {
  home: LayoutDashboard,
  paper: LibraryBig,
  reader: BookOpen,
  idea: Lightbulb,
  experiment: FlaskConical,
  knowledge: NotebookPen,
  tag: Tags,
  category: FolderTree,
  direction: Compass,
  dataset: Database,
  metric: Ruler,
  graph: Network,
  task: CalendarDays,
  study: Timer,
  discovery: Compass,
  settings: Settings2,
  snapshot: Layers3,
  search: Search,
};
export const icon = (key: string, size = 18) => {
  const Icon = icons[key] || FileText;
  return <Icon size={size} strokeWidth={1.7} />;
};
declare global {
  interface Window {
    workbench: Record<string, (arg?: any) => Promise<any>> & { onDesktopChange(listener: () => void): () => void };
  }
}
export const api = window.workbench;
export type Field = {
  k: string;
  label: string;
  type?: string;
  options?: (string | [string, string])[];
  value?: string | string[];
  required?: boolean;
  hint?: string;
  maxLength?: number;
};
export type UI = {
  s: State;
  rows: RecordItem[];
  r: Route;
  go: (r: Route) => void;
  back: () => void;
  refresh: () => Promise<void>;
  act: (method: string, arg?: any) => Promise<any>;
  notice: (s: string) => void;
  ask: (
    title: string,
    fields: Field[],
    submit?: string,
    validate?: (data: Data) => string,
  ) => Promise<Data | null>;
  enabled: (key: string) => boolean;
};
export const Context = createContext<UI>(null!);
export const useUI = () => useContext(Context);
export const dateStr = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const shiftDay = (date: string, n: number) => {
  const d = new Date(date + "T12:00");
  d.setDate(d.getDate() + n);
  return dateStr(d);
};
export const percent = (r?: RecordItem) => {
  const st = r?.data.stages || [];
  return st.length
    ? Math.floor((100 * st.filter((v: Data) => v.done).length) / st.length)
    : 0;
};
export const neighbors = (s: State, id: string) =>
  s.relations
    .filter((e) => e.a === id || e.b === id)
    .map((e) => ({
      edge: e,
      rec: s.records.find((r) => r.id === (e.a === id ? e.b : e.a))!,
    }))
    .filter((x) => x.rec && !x.rec.deleted);
export const done = (t: RecordItem, rows: RecordItem[], edges: Edge[] = []) => {
  const d = t.data,
    p = rows.find((r) => r.id === d.target);
  if (d.condition === "普通待办" || !d.condition) return !!d.done;
  if (!p) return false;
  switch (d.condition) {
    case "整篇阅读":
      return (
        !!p.data.stages?.length && p.data.stages.every((s: Data) => s.done)
      );
    case "指定阶段":
      return (
        !!d.stages?.length &&
        d.stages.every((id: string) =>
          p.data.stages?.some((s: Data) => s.id === id && s.done),
        )
      );
    case "实验状态":
      return p.data.status === d.expected;
    case "想法阶段":
      return !!p.data.stages?.find((s: Data) => s.id === d.stage)?.done;
    case "知识整理":
      return edges.some(
        (e) =>
          e.b === p.id &&
          e.kind === "归属" &&
          rows.some((r) => r.id === e.a && r.data.kind === d.expected),
      );
    default:
      return false;
  }
};
export function plain(data: any): string {
  if (data == null) return "";
  if (typeof data === "string") return data;
  if (Array.isArray(data)) return data.map(plain).join(" ");
  if (typeof data === "object") {
    if (data.type === "text") return data.text;
    if (data.type === "image") return data.attrs?.alt || "";
    if (data.attrs?.latex) return data.attrs.latex;
    if (data.content) return plain(data.content);
    return Object.entries(data)
      .filter(
        ([k]) =>
          ![
            "id",
            "files",
            "src",
            "key",
            "preview",
            "framework",
            "elements",
            "versions",
            "graph",
            "type",
            "attrs",
          ].includes(k),
      )
      .map(([, v]) => plain(v))
      .join(" ");
  }
  return "";
}
export function Header({
  title,
  children,
  sub,
  stacked = false,
}: {
  title: string;
  children?: React.ReactNode;
  sub?: string;
  stacked?: boolean;
}) {
  return (
    <header className={stacked ? "pagehead pagehead-stacked" : "pagehead"}>
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="actions">{children}</div>
    </header>
  );
}
export function Action({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="primary" onClick={onClick}>
      <Plus size={16} />
      {children}
    </button>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section role="dialog" aria-label={title} className="modal">
        <header>
          <h2>{title}</h2>
          <button title="关闭" onClick={close}>
            <X size={17} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Form({
  title,
  fields,
  submit,
  finish,
  validate,
}: {
  title: string;
  fields: Field[];
  submit: string;
  finish: (data: Data | null) => void;
  validate?: (data: Data) => string;
}) {
  const [error, setError] = useState("");
  const [values, set] = useState<Data>(
    Object.fromEntries(
      fields.map((f) => [f.k, f.value ?? (f.type === "multiple" ? [] : "")]),
    ),
  );
  return (
    <Modal title={title} close={() => finish(null)}>
      <form
        onChange={() => setError("")}
        onSubmit={(e) => {
          e.preventDefault();
          const issue = validate?.(values);
          if (issue) return setError(issue);
          finish(values);
        }}
      >
        {fields.map((f, i) => {
          if (f.type === "color" && f.options) return (
            <fieldset className="plan-colors" key={f.k}>
              <legend>{f.label}</legend>
              {f.options.map(option => {
                const [hex, label] = Array.isArray(option) ? option : [option, option];
                return <button key={hex} type="button" title={label} aria-label={label}
                  aria-pressed={values[f.k] === hex} style={{backgroundColor: hex}}
                  onClick={() => set({...values, [f.k]: hex})}>{values[f.k] === hex ? "✓" : ""}</button>;
              })}
              <label>自定义颜色<input type="color" aria-label="自定义颜色" value={values[f.k]}
                onChange={e => set({...values, [f.k]: e.target.value})} /></label>
            </fieldset>
          );
          const props = {
            id: "field-" + f.k,
            autoFocus: i === 0,
            value: values[f.k],
            required: f.required,
            onChange: (
              e: React.ChangeEvent<
                HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
              >,
            ) => set({ ...values, [f.k]: e.target.value }),
          };
          return (
            <label key={f.k}>
              {f.label}
              {f.options ? (
                <Choice
                  id={props.id}
                  label={f.label}
                  multiple={f.type === "multiple"}
                  required={f.required}
                  autoFocus={props.autoFocus}
                  value={values[f.k]}
                  options={
                    !f.required && f.type !== "multiple"
                      ? [["", "不选择"], ...f.options]
                      : f.options
                  }
                  onPick={(key) =>
                    set((prev) => ({
                      ...prev,
                      [f.k]:
                        f.type === "multiple"
                          ? prev[f.k].includes(key)
                            ? prev[f.k].filter((id: string) => id !== key)
                            : [...prev[f.k], key]
                          : key,
                    }))
                  }
                />
              ) : f.type === "area" ? (
                <textarea {...props} maxLength={f.maxLength} rows={4} />
              ) : (
                <input {...props} type={f.type || "text"} />
              )}{" "}
              {f.hint && <small>{f.hint}</small>}
            </label>
          );
        })}
        {error && <p role="alert" className="plan-error">{error}</p>}
        <footer>
          <button type="button" onClick={() => finish(null)}>
            取消
          </button>
          <button className="primary">{submit}</button>
        </footer>
      </form>
    </Modal>
  );
}
export function options(rows: RecordItem[]): [string, string][] {
  return rows.map((r) => [r.id, r.title]);
}
export const ideaStages = [
  "初步想法",
  "想法细化",
  "想法落实",
  "预实验",
  "实验结果",
  "初步可行性判断",
];
