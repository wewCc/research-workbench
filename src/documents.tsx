import { Paged, DocumentView, Pager, usePage, PAGE_SIZE } from "./pagination";
import { SourceReference, RelationGroups } from "./references";
import { flushSync } from "react-dom";
import { Choice } from "./choice";
import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import katex from "katex";
import {
  api,
  Data,
  Empty,
  Header,
  RecordItem,
  names,
  neighbors,
  plain,
  useUI,
} from "./base";
import { Rich, safeMarkdown } from "./editor";
import { parseDiscovery } from "./discovery";
import hljs from "highlight.js/lib/common";
import { Comparison } from "./analysis";
import { EvidenceMatrix } from "./evidence-matrix";
import { Importer } from "./records";
const source = (v: any): string =>
  Array.isArray(v) ? v.join("") : String(v ?? "");
function MathText({ value }: { value: string }) {
  return (
    <span
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(value.replace(/^\$\$?|\$\$?$/g, ""), {
          throwOnError: false,
          trust: false,
        }),
      }}
    />
  );
}
function NotebookOutput({ o }: { o: Data }) {
  if (o.output_type === "stream" || o.output_type === "error")
    return (
      <pre>
        {source(o.text ?? o.traceback ?? o.evalue).replace(
          /\u001b\[[0-9;]*m/g,
          "",
        )}
      </pre>
    );
  const m = o.data || {};
  for (const mime of ["image/png", "image/jpeg"])
    if (m[mime])
      return (
        <img
          alt="Notebook 保存的图像输出"
          src={"data:" + mime + ";base64," + source(m[mime]).replace(/\s/g, "")}
        />
      );
  if (m["text/latex"]) return <MathText value={source(m["text/latex"])} />;
  if (m["text/html"])
    return (
      <div
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(source(m["text/html"]), {
            ALLOWED_TAGS: [
              "table",
              "thead",
              "tbody",
              "tr",
              "th",
              "td",
              "p",
              "div",
              "span",
              "b",
              "i",
              "br",
              "strong",
              "em",
              "pre",
              "code",
              "ul",
              "ol",
              "li",
              "h1",
              "h2",
              "h3",
            ],
            ALLOWED_ATTR: ["colspan", "rowspan"],
          }),
        }}
      />
    );
  if (m["text/markdown"])
    return (
      <div
        dangerouslySetInnerHTML={{
          __html: safeMarkdown(source(m["text/markdown"])),
        }}
      />
    );
  return m["text/plain"] ? (
    <pre>{source(m["text/plain"])}</pre>
  ) : (
    <small>此输出格式需要动态运行，当前仅显示已保存的静态内容。</small>
  );
}
export function Notebook({ rec, file }: { rec: RecordItem; file: string }) {
  const u = useUI(),
    [nb, set] = useState<Data | null>(null),
    [error, err] = useState(""),
    [q, query] = useState(""),
    [mode, view] = useState("完整");
  useEffect(() => {
    let live = true;
    api
      .readFile(file)
      .then((bytes) => {
        const obj = JSON.parse(new TextDecoder().decode(bytes));
        if (live) set(obj);
      })
      .catch((e) => err(String(e)));
    return () => {
      live = false;
    };
  }, [file]);
  const files = [
    ...(rec.data.attachments || []),
    ...(rec.data.versions || []).flatMap(
      (v: Data) => v.content?.attachments || [],
    ),
  ];
  const name = files.find((f: Data) => f.key === file)?.name || "Notebook";
  const cells: Data[] = nb?.cells || [];
  const indices = cells.flatMap((c, i) =>
    (!q || JSON.stringify(c).toLowerCase().includes(q.toLowerCase())) &&
    (mode !== "代码" || c.cell_type === "code") &&
    (mode !== "结果" || c.outputs?.length)
      ? [i]
      : [],
  );
  const page = usePage(indices.length, JSON.stringify([file, mode, q]));
  return (
    <>
      <Header title={name} sub={"只读 Notebook　/　" + rec.title}>
        <button onClick={u.back}>返回来源</button>
        <button onClick={() => api.exportFile({ key: file, name })}>
          导出原件
        </button>
      </Header>
      <div className="listbar">
        <input
          placeholder="查找单元格或输出"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        <Choice label="显示模式" value={mode} onPick={(key) => view(key)}>
          {["完整", "代码", "结果"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </Choice>
      </div>
      {nb && (
        <details className="sheet notebook-directory">
          <summary>Notebook 目录</summary>
          <nav aria-label="Notebook 目录">
          <Paged>
            {nb.cells.map((c: Data, i: number) => {
              const heading =
                c.cell_type === "markdown" &&
                source(c.source).match(/^(#{1,6})\s+(.+)$/m);
              return heading ? (
                <button
                  key={i}
                  className="directory-entry"
                  aria-label={heading[2]}
                  onClick={() => {
                    view("完整");
                    query("");
                    page.change(
                      Math.floor(i / PAGE_SIZE),
                      JSON.stringify([file, "完整", ""]),
                    );
                    requestAnimationFrame(() =>
                      document.getElementById("cell-" + i)?.scrollIntoView(),
                    );
                  }}
                >
                  <small>单元 {i + 1}</small>
                  <span>{heading[2]}</span>
                </button>
              ) : null;
            })}
          </Paged>
          </nav>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {!nb && !error && <p>正在读取本地文件…</p>}
      {indices.slice(page.start, page.start + PAGE_SIZE).map((i) => {
        const c = cells[i];
        return (
          <section key={i} id={"cell-" + i} className="sheet cell">
            {c.cell_type === "markdown" ? (
              <div
                dangerouslySetInnerHTML={{
                  __html: safeMarkdown(source(c.source)),
                }}
              />
            ) : (
              <>
                {mode !== "结果" && (
                  <>
                    <div className="sectionhead">
                      <small>In [{c.execution_count ?? " "}]</small>
                      <button
                        onClick={() =>
                          navigator.clipboard.writeText(source(c.source))
                        }
                      >
                        复制代码
                      </button>
                    </div>
                    <pre>
                      <code
                        dangerouslySetInnerHTML={{
                          __html: hljs.highlightAuto(
                            source(c.source).slice(0, 120000),
                            ["python", "javascript", "r", "bash", "json"],
                          ).value,
                        }}
                      />
                      {source(c.source).slice(120000)}
                    </pre>
                  </>
                )}
                {mode !== "代码" && (
                  <Paged>
                    {c.outputs?.map((o: Data, j: number) => (
                      <details key={j} open={JSON.stringify(o).length < 10000}>
                        <summary>输出 {j + 1}</summary>
                        <NotebookOutput o={o} />
                      </details>
                    ))}
                  </Paged>
                )}
              </>
            )}
          </section>
        );
      })}
      <Pager page={page} />
    </>
  );
}
export function SearchPage() {
  const u = useUI(),
    q = u.r.q || "",
    [type, filt] = useState(""),
    [date, setDate] = useState(""),
    [paper, setPaper] = useState(""),
    [nb, setNb] = useState<
      { key: string; title: string; owner: RecordItem; text: string }[]
    >([]);
  useEffect(() => {
    let active = true;
    (async () => {
      const hits = [];
      if (q && u.enabled("notebook"))
        for (const r of u.rows.filter((r) => r.type === "experiment"))
          for (const a of r.data.attachments || []) {
            if (!a.key.endsWith(".ipynb")) continue;
            try {
              const obj = JSON.parse(
                new TextDecoder().decode(await api.readFile(a.key)),
              );
              hits.push({
                key: a.key,
                title: a.name,
                owner: r,
                text: obj.cells.map((c: Data) => source(c.source)).join(" "),
              });
            } catch {
              continue;
            }
          }
      if (active) setNb(hits);
    })();
    return () => {
      active = false;
    };
  }, [q, u.s]);
  const [indexed, setIndexed] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    setIndexed({});
    if (q)
      api
        .search(q)
        .then((hits: { id: string; snippet: string }[]) => {
          if (live)
            setIndexed(Object.fromEntries(hits.map((x) => [x.id, x.snippet])));
        })
        .catch((e) => u.notice(String(e)));
    return () => {
      live = false;
    };
  }, [q, u.s]);
  const needle = q.trim().toLowerCase();
  const list = u.rows
    .filter(
      (r) =>
        (!type || r.type === type) &&
        (!date || r.updated.startsWith(date)) &&
        (!paper ||
          r.id === paper ||
          neighbors(u.s, r.id).some((x) => x.rec.id === paper)),
    )
    .map((r) => {
      const related = neighbors(u.s, r.id)
        .map((n) => n.rec.title)
        .join(" ");
      const text = [
        r.title,
        u.rows.find((v) => v.id === r.data.venue)?.title || "",
        related,
      ].join(" ");
      const pos = text.toLowerCase().indexOf(needle);
      return {
        r,
        hit:
          indexed[r.id] ??
          (pos >= 0 ? text.slice(Math.max(0, pos - 28), pos + 100) : null),
      };
    })
    .filter((x) => x.hit !== null);
  return (
    <>
      <Header
        title="本地检索"
        sub={needle ? "搜索「" + q + "」" : "在顶部搜索框输入关键词。"}
      />
      <div className="listbar">
        <Choice label="类型筛选" value={type} onPick={(key) => filt(key)}>
          <option value="">全部类型</option>
          {[...new Set(u.rows.map((r) => r.type))].map((t) => (
            <option key={t} value={t}>
              {names[t]}
            </option>
          ))}
          <option value="notebook">Notebook</option>
        </Choice>
        <input
          aria-label="修改日期"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <Choice label="论文筛选" value={paper} onPick={(key) => setPaper(key)}>
          <option value="">全部论文</option>
          {u.rows
            .filter((r) => r.type === "paper")
            .map((r) => (
              <option value={r.id} key={r.id}>
                {r.title}
              </option>
            ))}
        </Choice>
      </div>
      {needle && (
        <>
          {!list.length &&
            !nb.some((n) =>
              (n.title + n.text).toLowerCase().includes(needle),
            ) && <Empty>没有找到匹配记录</Empty>}
          <Paged reset={JSON.stringify([needle, type, date, paper])}>
            {list.map(({ r, hit }) => (
              <button
                className="searchrow"
                key={r.id}
                onClick={() =>
                  u.go({
                    page:
                      r.type === "study"
                        ? "study"
                        : r.type === "task"
                          ? "task"
                          : "detail",
                    id: r.id,
                    q: r.data.start?.slice(0, 10),
                  })
                }
              >
                <small>{names[r.type]}</small>
                <strong>{r.title}</strong>
                <span>{hit}</span>
              </button>
            ))}
            {(!type || type === "notebook") &&
              nb
                .filter(
                  (n) =>
                    (n.title + " " + n.text).toLowerCase().includes(needle) &&
                    (!date || n.owner.updated.startsWith(date)) &&
                    (!paper ||
                      neighbors(u.s, n.owner.id).some(
                        (x) => x.rec.id === paper,
                      )),
                )
                .map((n) => (
                  <button
                    className="searchrow"
                    key={n.key + n.owner.id}
                    onClick={() =>
                      u.go({ page: "notebook", id: n.owner.id, sub: n.key })
                    }
                  >
                    Notebook　{n.title}　{n.owner.title}
                  </button>
                ))}
          </Paged>
        </>
      )}
    </>
  );
}
export function Discovery() {
  const u = useUI(),
    [q, set] = useState(""),
    [list, results] = useState<Data[]>([]),
    [status, msg] = useState(""),
    [busy, work] = useState(false),
    [candidate, choose] = useState<Data | null>(null);
  const [sources, setSources] = useState(["arxiv", "huggingface"]);
  async function run() {
    if (!q.trim() || !sources.length) return;
    work(true);
    msg("正在查询已选择的来源…");
    results([]);
    try {
      const { papers, errors } = parseDiscovery(
        await api.discovery({ query: q, sources }),
        q,
      );
      results(papers);
      msg(
        (papers.length
          ? "找到 " + papers.length + " 篇相关论文。"
          : errors.length === sources.length
            ? "检索失败。"
            : "没有检索到相关论文。") + errors.join("；"),
      );
    } catch (e) {
      msg("检索失败，可稍后重试。" + String(e));
    } finally {
      work(false);
    }
  }
  return (
    <>
      <Header
        title="前沿论文"
        sub="选择研究方向或输入关键词，检索结果按发布日期排列。"
      />
      <form
        className="listbar"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <div className="discovery-query">
          <Choice
            free
            label="研究方向或关键词"
            placeholder="研究方向或关键词"
            value={q}
            onPick={set}
            options={[
              ...new Set(
                u.rows
                  .filter((r) => ["direction", "tag"].includes(r.type))
                  .map((r) => r.title),
              ),
            ]}
          />
        </div>
        {[
          ["arxiv", "arXiv"],
          ["huggingface", "Hugging Face Papers"],
        ].map(([k, label]) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={sources.includes(k)}
              onChange={(e) =>
                setSources(
                  e.target.checked
                    ? [...sources, k]
                    : sources.filter((v) => v !== k),
                )
              }
            />
            {label}
          </label>
        ))}
        <button
          disabled={busy || !q.trim() || !sources.length}
          className="primary"
        >
          检索论文
        </button>
      </form>
      <p role="status">{status}</p>
      <Paged>
        {list.map((v) => (
          <article className="sheet" key={v.url}>
            <small>
              {v.platform}　/　预印本　{v.date || "日期未知"}
            </small>
            <h2>{v.title}</h2>
            <p>{v.authors}</p>
            <p>{v.summary}</p>
            <div className="actions">
              <button onClick={() => api.external(v.url)}>打开原文</button>
              {u.enabled("paper") && (
                <button onClick={() => choose(v)}>选择本地 PDF 并录入</button>
              )}
            </div>
          </article>
        ))}
      </Paged>
      {candidate && <Importer initial={candidate} close={() => choose(null)} />}
    </>
  );
}
export function Report() {
  const [exporting, setExporting] = useState(false);
  const u = useUI(),
    [title, setTitle] = useState("科研工作报告"),
    [selected, select] = useState<string[]>(u.r.id ? [u.r.id] : []),
    [sections, setSections] = useState([
      "基础档案",
      "知识与资源",
      "富文档",
      "框架图",
      "实验结果",
      "可视化",
    ]),
    [filter, find] = useState(""),
    [result, setResult] = useState(""),
    [nbOutputs, setOutputs] = useState<
      { id: string; title: string; outputs: Data[] }[]
    >([]),
    [selectedOutputs, pickOutputs] = useState<string[]>([]);
  const comparison = u.r.sub === "comparison",
    opts = comparison ? JSON.parse(u.r.q || "{}") : {},
    rows = u.rows.filter((r) => selected.includes(r.id));
  useEffect(() => {
    let live = true;
    (async () => {
      const list = [];
      for (const rec of rows.filter((r) => r.type === "experiment"))
        for (const file of rec.data.attachments || []) {
          if (!file.key.endsWith(".ipynb") || !u.enabled("notebook")) continue;
          try {
            const nb = JSON.parse(
              new TextDecoder().decode(await api.readFile(file.key)),
            );
            for (const [i, c] of nb.cells.entries())
              if (c.outputs?.length)
                list.push({
                  id: rec.id + file.key + i,
                  title: file.name + " / 单元格 " + (i + 1),
                  outputs: c.outputs,
                });
          } catch (e) {
            u.notice("无法读取报告附件：" + String(e));
          }
        }
      if (live) setOutputs(list);
    })();
    return () => {
      live = false;
    };
  }, [selected.join("|"), u.s.root]);
  async function output() {
    flushSync(() => setExporting(true));
    try {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.querySelectorAll(".printarea img")).map((img) =>
          (img as HTMLImageElement).decode().catch(() => {}),
        ),
      );
      const path = await api.print({ title });
      if (path) setResult(path);
    } finally {
      setExporting(false);
    }
  }
  return (
    <>
      <Header title="科研报告" sub="选择本地记录并预览 A4 导出内容。">
        <button
          className="primary"
          disabled={exporting || !title.trim() || (!comparison && !rows.length)}
          onClick={output}
        >
          导出 PDF
        </button>
      </Header>
      <section className="sheet noprint">
        <label>
          报告标题
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {!comparison && (
          <>
            <details>
              <summary>选择记录（{selected.length}）</summary>
              <input
                placeholder="筛选可选记录"
                value={filter}
                onChange={(e) => find(e.target.value)}
              />
              <div className="checkgrid">
                <Paged reset={filter}>
                  {u.rows
                    .filter(
                      (r) => r.type !== "venue" && r.title.includes(filter),
                    )
                    .map((r) => (
                      <label key={r.id}>
                        <input
                          type="checkbox"
                          checked={selected.includes(r.id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, r.id]
                                : selected.filter((k) => k !== r.id),
                            )
                          }
                        />
                        {names[r.type]} / {r.title}
                      </label>
                    ))}
                </Paged>
              </div>
            </details>
            <div className="checkgrid">
              {[
                "基础档案",
                "知识与资源",
                "富文档",
                "框架图",
                "实验结果",
                "可视化",
              ].map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={sections.includes(k)}
                    onChange={(e) =>
                      setSections(
                        e.target.checked
                          ? [...sections, k]
                          : sections.filter((s) => s !== k),
                      )
                    }
                  />
                  {k}
                </label>
              ))}
            </div>
            {nbOutputs.length > 0 && (
              <details>
                <summary>选择 Notebook 已保存输出</summary>
                <Paged>
                  {nbOutputs.map((o) => (
                    <label key={o.id}>
                      <input
                        type="checkbox"
                        checked={selectedOutputs.includes(o.id)}
                        onChange={(e) =>
                          pickOutputs(
                            e.target.checked
                              ? [...selectedOutputs, o.id]
                              : selectedOutputs.filter((id) => id !== o.id),
                          )
                        }
                      />
                      {o.title}
                    </label>
                  ))}
                </Paged>
              </details>
            )}
          </>
        )}
      </section>
      {result && (
        <div role="status" className="line">
          <span>已导出至 {result}</span>
          <button onClick={() => api.openExport({ file: result })}>
            打开 PDF
          </button>
          <button
            onClick={() => api.openExport({ file: result, folder: true })}
          >
            打开所在文件夹
          </button>
        </div>
      )}
      <DocumentView.Provider value={exporting ? "export" : "preview"}>
        <article className="printarea">
          <h1>{title}</h1>
          {comparison ? (
            <Comparison {...opts} />
          ) : (
            <Paged>
              {rows.map((r) => (
                <ReportRecord
                  key={r.id + r.updated}
                  r={r}
                  sections={sections}
                />
              ))}
            </Paged>
          )}
          <Paged>
            {nbOutputs
              .filter((o) => selectedOutputs.includes(o.id))
              .map((o) => (
                <section key={o.id}>
                  <h3>{o.title}</h3>
                  <Paged>
                    {o.outputs.map((v, i) => (
                      <NotebookOutput key={i} o={v} />
                    ))}
                  </Paged>
                </section>
              ))}
          </Paged>
        </article>
      </DocumentView.Provider>
    </>
  );
}
const labels: Data = {
  authors: "作者",
  date: "日期",
  preprint: "预印本日期",
  publication: "发表状态",
  url: "原文链接",
  doi: "文献标识",
  method: "方法",
  research: "研究内容",
  source: "实验来源",
  model: "模型",
  objective: "实验目的",
  environment: "实验环境",
  split: "数据划分",
  baseline: "对照",
  status: "过程状态",
  decision: "可行性",
  description: "说明",
  failure: "失败原因",
  kind: "类型",
  sourcePage: "来源位置",
  direction: "优化方向",
  unit: "单位",
  alias: "别名",
};
function ReportRecord({ r, sections }: { r: RecordItem; sections: string[] }) {
  const u = useUI(),
    d = r.data;
  return (
    <section>
      <h2>{r.title}</h2>
      <small>{names[r.type]}</small>
      {sections.includes("基础档案") && (
        <>
          {Object.entries(labels)
            .filter(([k]) => typeof d[k] === "string" && d[k])
            .map(([k, label]) => (
              <p key={k}>
                <b>{label}　</b>
                {k === "sourcePage" ? <SourceReference record={r} /> : d[k]}
              </p>
            ))}
          {d.formula && <MathText value={d.formula} />}
        </>
      )}
      {sections.includes("知识与资源") && <RelationGroups record={r} report />}
      {sections.includes("富文档") && (
        <>
          {d.note && <Rich value={d.note} readonly />}
          <Paged>
            {d.stages
              ?.filter((s: Data) => d["stage_" + s.id])
              .map((s: Data) => (
                <section key={s.id}>
                  <h3>{s.title}</h3>
                  <Rich value={d["stage_" + s.id]} readonly />
                </section>
              ))}
          </Paged>
        </>
      )}
      {sections.includes("框架图") && (
        <>
          <Paged>
            {d.framework?.map((src: string, i: number) => (
              <img key={i} src={src} alt="框架图" />
            ))}
          </Paged>
          {d.frameworkNote && <Rich value={d.frameworkNote} readonly />}
        </>
      )}
      {sections.includes("实验结果") && d.results?.length > 0 && (
        <table>
          <thead>
            <tr>
              {["方法", "数据集", "指标", "值", "评测口径"].map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Paged columns={5}>
              {d.results.map((v: Data, i: number) => (
                <tr key={i}>
                  <td>{v.method}</td>
                  <td>{u.rows.find((x) => x.id === v.datasetId)?.title}</td>
                  <td>
                    {u.rows.find((x) => x.id === v.metricId)?.title ||
                      v.metricName}
                  </td>
                  <td>{v.value || "未测"}</td>
                  <td>{v.protocol}</td>
                </tr>
              ))}
            </Paged>
          </tbody>
        </table>
      )}
      {sections.includes("可视化") &&
        (d.evidenceRows ? <EvidenceMatrix rows={d.evidenceRows}/> : d.preview ? (
          <img src={d.preview} alt={r.title} />
        ) : (
          <Paged>
            {d.series?.map((v: Data) => (
              <span key={v.label}>
                {v.label}（{v.ids.length}）　
              </span>
            ))}
          </Paged>
        ))}
    </section>
  );
}
