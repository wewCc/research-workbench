import { Paged } from "./pagination";
import { PaperExtractionGuide, extractionGuideTitle } from "./paper-extraction-guide";
import { StructuredPaperInput } from "./structured-paper-input";
import { colorField, validatePrimary } from "./plan-fields";
import { Rows } from "./record-list";
import { Choice } from "./choice";
import { useState } from "react";
import {
  FileUp,
  BookOpen,
  FolderSearch,
  ArrowUpRight,
  Check,
  Search,
} from "lucide-react";
import {
  api,
  UI,
  Data,
  RecordItem,
  Field,
  useUI,
  names,
  options,
  ideaStages,
  Header,
  Action,
  Empty,
  Modal,
  neighbors,
  percent,
  plain,
  dateStr,
} from "./base";
import { ResourceResults } from "./resource-results";
import { RelatedPanel } from "./related";
import {
  SourceReference,
  PaperLocation,
  RelationGroups,
  recordType,
  knowledgeKinds as kinds,
} from "./references";
import { Rich } from "./editor";
import datasetTypes from "../electron/dataset-types.json";
const datasetKinds = [...datasetTypes.qa, datasetTypes.fallback];
const paperFields: Field[] = [
  ["authors", "作者"],
  ["keywords", "论文关键词（以顿号或逗号分隔）"],
  ["date", "正式发表日期", "date"],
  ["preprint", "预印本日期", "date"],
  ["publication", "发表状态"],
  ["doi", "DOI / arXiv ID"],
  ["url", "原文链接", "url"],
  ["method", "核心方法", "area"],
  ["research", "研究内容与技术路线", "area"],
].map(([k, label, type]) => ({ k, label, type }));
const resourceDefs: Record<string, string[][]> = {
  dataset: [
    ["alias", "别名"],
    ["url", "来源链接"],
    ["description", "数据集说明", "area"],
  ],
  metric: [
    ["alias", "简称"],
    ["kind", "指标类别"],
    ["unit", "单位与范围"],
    ["direction", "优化方向"],
    ["formula", "LaTeX 公式"],
    ["description", "含义与计算口径", "area"],
  ],
  idea: [
    ["description", "初步描述", "area"],
    ["failure", "失败或暂停原因", "area"],
  ],
  experiment: [
    ["objective", "目的与假设", "area"],
    ["model", "模型与参数"],
    ["environment", "运行环境"],
    ["split", "数据规模与划分"],
    ["baseline", "对照方法"],
    ["date", "执行日期", "date"],
  ],
  knowledge: [
    ["sourcePage", "来源页码或表号"],
    ["description", "原始表述", "area"],
  ],
  category: [["keywords", "匹配关键词（逗号分隔）"]],
  direction: [["description", "研究方向说明", "area"]],
  tag: [],
  venue: [],
  snapshot: [],
};
const resourceFields: Record<string, Field[]> = {};
for (const [k, fields] of Object.entries(resourceDefs))
  resourceFields[k] = fields.map(([k, label, type]) => ({ k, label, type }));
resourceFields.dataset.unshift({ k:"datasetKind", label:"数据集类型", options:datasetKinds, value:datasetTypes.fallback, required:true });
const quickResourceTypes = ["dataset", "metric", "tag", "direction"];
const quickRecordKinds = [...kinds, ...quickResourceTypes.map(type => names[type])];

export function quickFields(page?: number): Field[] {
  return [
    {
      k: "kind",
      label: "记录类型",
      options: quickRecordKinds,
      value: "局限性",
      required: true,
    },
    { k: "title", label: "名称或原始表述", required: true },
    {
      k: "sourcePage",
      label: "来源页码或表号（可选）",
      value: page ? String(page) : "",
      hint: "填写 PDF 页码可跳回原文，例如 2 或第 2 页。只有表号时可填「表 2」。",
    },
  ];
}
export async function quickKnowledge(u: UI, p: RecordItem, source?: { page: number; lang: string }) {
  const lang = source?.lang || (p.data.files?.en ? "en" : "zh");
  const v = await u.ask("快速记录", quickFields(source?.page));
  if (!v) return;
  const t = quickResourceTypes.find(type => names[type] === v.kind);
  if (t) {
    if (!u.enabled(t)) {
      u.notice("请启用相应资源功能。");
      return;
    }
    const candidates = u.rows.filter(
      (r) => r.type === t && r.title === v.title,
    );
    let key;
    if (candidates.length) {
      const pick = await u.ask("选择同名资源", [
        {
          k: "key",
          label: "资源",
          options: [...options(candidates), ["new", "另建同名资源"]],
          value: candidates[0].id,
          required: true,
        },
      ]);
      if (!pick) return;
      key = pick.key;
    }
    if (!key || key === "new")
      key = await u.act("create", { type: t, title: v.title });
    await u.act("link", {
      a: p.id,
      b: key,
      kind: t === "tag" ? "标签" : "使用",
      citation: v.sourcePage?.trim()
        ? { location: v.sourcePage.trim(), lang }
        : undefined,
    });
  } else
    await u.act("create", {
      type: "knowledge",
      title: v.title,
      owner: p.id,
      data: { kind: v.kind, sourcePage: v.sourcePage, sourceLang: lang },
    });
}
const paperExperimentSources = ["作者原始结果", "个人论文复现"];
const experimentSources = [...paperExperimentSources, "个人想法实验"];

export async function createRecord(u: UI, type: string, owner?: RecordItem) {
  if (type === "experiment") {
    const source =
      owner?.type === "idea"
        ? "个人想法实验"
        : (
            await u.ask("选择实验来源", [
              {
                k: "source",
                label: "实验来源",
                options: owner ? paperExperimentSources : experimentSources,
                required: true,
              },
            ])
          )?.source;
    if (!source) return;
    const targets = u.rows.filter(
      (r) => r.type === (source === "个人想法实验" ? "idea" : "paper"),
    );
    if (!targets.length) {
      u.notice(
        "请先创建所属" + (source === "个人想法实验" ? "想法" : "论文") + "。",
      );
      return;
    }
    const v = await u.ask("新建实验", [
      { k: "title", label: "实验名称", required: true },
      ...(owner
        ? []
        : [
            {
              k: "owner",
              label: "所属对象",
              options: options(targets),
              required: true,
            },
          ]),
    ]);
    if (!v) return;
    const key = await u.act("create", {
      type,
      title: v.title,
      owner: owner?.id || v.owner,
      data: {
        source,
        status: "待开始",
        versions: [],
        results: [],
        attachments: [],
      },
    });
    u.go({ page: "detail", id: key });
    return;
  }
  if (type === "knowledge") {
    const v = await u.ask("选择来源论文", [
      {
        k: "key",
        label: "论文",
        options: options(u.rows.filter((r) => r.type === "paper")),
        required: true,
      },
    ]);
    if (v)
      await quickKnowledge(
        u,
        u.rows.find((r) => r.id === v.key)!,
      );
    return;
  }
  const v = await u.ask("新建" + names[type], [
    { k: "title", label: "名称", required: true },
    ...(resourceFields[type] || []),
  ]);
  if (!v) return;
  const { title, ...data } = v;
  if (type === "idea")
    Object.assign(data, {
      stages: ideaStages.map((title) => ({
        id: crypto.randomUUID(),
        title,
        done: false,
      })),
      decision: "未判断",
      status: "研究中",
      decisions: [],
    });
  const key = await u.act("create", { type, title, data });
  u.go({ page: "detail", id: key });
}
type Candidate = {
  batchMatch?: string;
  token: string;
  title: string;
  folder: string;
  matches: { id: string; title: string }[];
};
export function Importer({
  existing,
  close,
  initial,
  example,
}: {
  existing?: RecordItem;
  close: () => void;
  initial?: Data;
  example?: { candidate: Candidate; values: Data };
}) {
  const u = useUI(),
    [list, set] = useState<Candidate[]>(example ? [example.candidate] : []),
    [draft, change] = useState<Record<string, Data>>(example ? { [example.candidate.token]: example.values } : {}),
    [busy, setBusy] = useState(""),
    [error, err] = useState("");
  async function choose(folders = false, refresh = false) {
    if (example) return;
    setBusy("正在检查文件…");
    err("");
    try {
      const rows: Candidate[] = await api.choosePapers({ folders, refresh });
      set(rows);
      change(
        Object.fromEntries(
          rows.map((x, i) => [
            x.token,
            {
              doi: initial?.url?.split("/abs/")[1] || "",
              selected: existing ? i === 0 : !x.matches.length && !x.batchMatch,
              title: initial?.title || x.title,
              lang: existing?.data.files.en ? "zh" : "en",
              venue: "",
              date: "",
              target: existing?.id || "",
            },
          ]),
        ),
      );
      if (!rows.length) err("未选择文件，或目录中没有 PDF。");
    } catch (e) {
      err(String(e));
    } finally {
      setBusy("");
    }
  }
  async function commit() {
    if (example) return;
    err("");
    let n = 0;
    try {
      const selected = list.filter((c) => draft[c.token].selected);
      for (const c of selected) {
        const d = draft[c.token];
        setBusy("正在导入 " + ++n + " / " + selected.length);
        const { verifyPdf } = await import("./verify-pdf");
        await verifyPdf(c.token);
        const key = await api.importPaper({
          token: c.token,
          title: d.title,
          lang: d.lang,
          existing: d.target || undefined,
          venue: d.venue,
          date: d.date,
          doi: d.doi,
        });
        if (initial && !d.target)
          await api.update({
            key,
            patch: {
              url: initial.url,
              preprint: initial.date,
              authors: initial.authors,
            },
          });
        set((prev) => prev.filter((x) => x.token !== c.token));
      }
      await u.refresh();
      u.notice("已保存 " + n + " 篇论文。");
      close();
    } catch (e) {
      err(String(e));
      await u.refresh();
    } finally {
      setBusy("");
    }
  }
  function update(token: string, patch: Data) {
    change({ ...draft, [token]: { ...draft[token], ...patch } });
  }
  return (
    <Modal
      title={existing ? "补充或替换论文 PDF" : "导入本地论文"}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="actions">
        <button disabled={!!busy} onClick={() => choose()}>
          <FileUp size={16} />
          选择 PDF
        </button>
        {!existing && (
          <>
            <button disabled={!!busy} onClick={() => choose(true)}>
              <FolderSearch size={16} />
              扫描目录
            </button>
            {!!u.s.settings.sources?.length && (
              <button disabled={!!busy} onClick={() => choose(true, true)}>
                刷新已选目录
              </button>
            )}
          </>
        )}
      </div>
      <p className="muted">
        文件复制到本机工作空间。您可以逐项确认标题和语言。
      </p>
      <Paged>
        {list.map((c) => {
          const d = draft[c.token];
          const norm = (s: string) => s.trim().toLowerCase();
          const matches = u.rows.filter(
            (r) =>
              r.type === "paper" &&
              (c.matches.some((m) => m.id === r.id) ||
                norm(r.title) === norm(d.title) ||
                (d.doi && r.data.doi && norm(d.doi) === norm(r.data.doi))),
          );
          return (
            <div className="importitem" key={c.token}>
              <label data-import="include">
                <input
                  type="checkbox"
                  checked={d.selected}
                  onChange={(e) =>
                    update(c.token, { selected: e.target.checked })
                  }
                />{" "}
                {c.title}
              </label>
              <label data-import="title">
                论文标题
                <input
                  value={d.title}
                  onChange={(e) => update(c.token, { title: e.target.value })}
                />
              </label>
              <div className="inlinefields">
                <label data-import="language">
                  语言
                  <Choice
                    value={d.lang}
                    onPick={(key) => update(c.token, { lang: key })}
                  >
                    <option value="en">英文原版</option>
                    <option value="zh">中文版</option>
                  </Choice>
                </label>
                <label data-import="venue">
                  会议 / 期刊
                  <Choice
                    value={d.venue}
                    onPick={(key) => update(c.token, { venue: key })}
                  >
                    <option value="">暂缺</option>
                    {u.rows
                      .filter((r) => r.type === "venue")
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                  </Choice>
                </label>
                <label data-import="date">
                  发表日期
                  <input
                    type="date"
                    value={d.date}
                    onChange={(e) => update(c.token, { date: e.target.value })}
                  />
                </label>
              </div>
              <label data-import="doi">
                DOI / arXiv ID（可选）
                <input
                  value={d.doi}
                  onChange={(e) => update(c.token, { doi: e.target.value })}
                />
              </label>
              {c.batchMatch && (
                <p>
                  本批次有相同文件或标题：{c.batchMatch}。勾选此项会另存一篇。
                </p>
              )}
              {!!matches.length && !existing && (
                <label data-import="match">
                  发现相同文件、标题或文献标识，请确认
                  <Choice
                    value={d.target}
                    onPick={(key) => update(c.token, { target: key })}
                  >
                    <option value="">保留为独立论文</option>
                    {matches.map((r) => (
                      <option key={r.id} value={r.id}>
                        补充 / 替换《{r.title}》的对应语言
                      </option>
                    ))}
                  </Choice>
                </label>
              )}
            </div>
          );
        })}
      </Paged>
      {error && <p role="alert">{error}</p>}
      <footer>
        <span>{busy}</span>
        <button
          className="primary"
          disabled={
            !!busy ||
            !list.some((c) => draft[c.token]?.selected) ||
            list.some(
              (c) => draft[c.token]?.selected && !draft[c.token].title.trim(),
            )
          }
          onClick={commit}
        >
          确认导入
        </button>
      </footer>
    </Modal>
  );
}
export function Library({ type, paperTour }: { type: string; paperTour?: () => void }) {
  const u = useUI(),
    [query, filter] = useState(""),
    [selectedKind, setSelectedKind] = useState(""),
    [venue, setVenue] = useState(""),
    [year, setYear] = useState(""),
    [folder, setFolder] = useState(""),
    [imp, show] = useState(false),
    [extractionGuide, showExtractionGuide] = useState(false),
    [structuredInput, showStructuredInput] = useState(false);
  const isKnowledge = type === "knowledge",
    all = u.rows.filter(r => r.type === type || (isKnowledge && quickResourceTypes.includes(r.type) && u.enabled(r.type))),
    isExperiment = type === "experiment",
    knowledgeKind = (r: RecordItem) => r.type === "knowledge" ? String(r.data.kind || "未分类") : names[r.type],
    filterKinds = type === "dataset" ? datasetKinds : isExperiment ? experimentSources : isKnowledge
      ? [...new Set([...quickRecordKinds, ...all.map(knowledgeKind)])]
      : [],
    items = all.filter(
      (r) =>
        (r.title + " " + plain(r.data))
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (!selectedKind || (type === "dataset" ? r.data.datasetKind ?? datasetTypes.fallback : isExperiment ? r.data.source : knowledgeKind(r)) === selectedKind) &&
        (!venue || r.data.venue === venue) &&
        (!year || r.data.date?.startsWith(year)) &&
        (!folder || r.data.folder === folder),
    );
  return (
    <>
      <Header
        title={names[type]}
        sub={
          type === "paper" ? "管理本地论文、阅读进度与研究笔记。" : undefined
        }
      >
        {type === "paper" && paperTour && <button data-paper-tour-start onClick={paperTour}><BookOpen size={16} />论文录入与关联教程</button>}
        {type === "paper" && paperTour && <button onClick={() => showExtractionGuide(true)}>{extractionGuideTitle}</button>}
        {type === "paper" && paperTour && <button onClick={() => showStructuredInput(true)}>JSON 结构化录入</button>}
        <Action
          onClick={() =>
            type === "paper" ? show(true) : createRecord(u, type)
          }
        >
          {type === "paper" ? "导入论文" : "新建记录"}
        </Action>
      </Header>
      <div className="listbar">
        <div className="inputicon">
          <Search size={16} />
          <input
            placeholder={"筛选" + names[type]}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        {type === "paper" && (
          <>
            <Choice
              label="会议筛选"
              value={venue}
              onPick={(key) => setVenue(key)}
            >
              <option value="">全部会议</option>
              {u.rows
                .filter((r) => r.type === "venue")
                .map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.title}
                  </option>
                ))}
            </Choice>
            <Choice
              label="年份筛选"
              value={year}
              onPick={(key) => setYear(key)}
            >
              <option value="">全部年份</option>
              {[
                ...new Set(
                  all.map((r) => r.data.date?.slice(0, 4)).filter(Boolean),
                ),
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Choice>
            <Choice
              label="目录筛选"
              value={folder}
              onPick={(key) => setFolder(key)}
            >
              <option value="">全部目录</option>
              {[...new Set(all.map((r) => r.data.folder).filter(Boolean))].map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </Choice>
          </>
        )}
        <small>{items.length} 条记录</small>
      </div>
      {filterKinds.length > 0 && (
        <div role="group" aria-label={type === "dataset" ? "按数据集类型筛选" : isExperiment ? "按实验来源筛选" : "按知识类型筛选"} className="knowledge-filters">
          {["", ...filterKinds].map(kind => (
            <button key={kind} type="button" className="knowledge-badge" data-kind={kind}
              aria-pressed={selectedKind === kind} onClick={() => setSelectedKind(kind)}>
              {kind || (isExperiment ? "全部来源" : "全部类型")}
            </button>
          ))}
        </div>
      )}
      <Rows
        key={JSON.stringify([query, year, folder, venue, selectedKind])}
        items={items}
        collection
        showResourceType={isKnowledge}
      />
      {imp && <Importer close={() => show(false)} />}
      {extractionGuide && <PaperExtractionGuide close={() => showExtractionGuide(false)} />}
      {structuredInput && <StructuredPaperInput close={() => showStructuredInput(false)} />}
    </>
  );
}
export function editFields(u: UI, r: RecordItem): Field[] {
  const fields =
    r.type === "paper"
      ? [
          {
            k: "venue",
            label: "会议 / 期刊",
            options: options(u.rows.filter((r) => r.type === "venue")),
          },
          ...paperFields,
        ]
      : resourceFields[r.type] || [];
  return [
    { k: "title", label: "名称", value: r.title, required: true },
    ...fields.map((f) => ({ ...f, value: r.data[f.k] ?? f.value })),
  ];
}
export async function editRecord(u: UI, r: RecordItem) {
  const v = await u.ask("编辑" + (names[r.type] || "记录"), editFields(u, r));
  if (v) {
    const { title, ...patch } = v;
    await u.act("update", { key: r.id, title, patch });
  }
}
export function LinkRecord({ r, close, exampleTarget }: { r: RecordItem; close: () => void; exampleTarget?: RecordItem }) {
  const u = useUI(),
    [type, setType] = useState(exampleTarget ? recordType(exampleTarget) : ""),
    [id, setId] = useState(exampleTarget?.id || ""),
    [saving, setSaving] = useState(false);
  const targets = u.rows.filter(
    (x) => x.id !== r.id && !["venue", "study", "task"].includes(x.type),
  );
  const types = [...new Set([...kinds, ...targets.map(recordType)])];
  const matches = targets.filter((x) => !type || recordType(x) === type);
  async function save() {
    if (exampleTarget) return;
    const t = matches.find((x) => x.id === id);
    if (!t || saving) return;
    setSaving(true);
    try {
      await u.act("link", {
        a: r.id,
        b: id,
        kind:
          (
            {
              category: "分类",
              tag: "标签",
              metric: "使用",
              dataset: "使用",
            } as Data
          )[t.type] || "关联",
      });
      close();
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title="手动关联" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          关联类型
          <Choice
            label="关联类型"
            value={type}
            options={[["", "全部类型"], ...types]}
            onPick={(v) => {
              setType(v);
              setId("");
            }}
          />
        </label>
        <label>
          目标记录
          <Choice
            label="目标记录"
            value={id}
            required
            options={matches.map((x) => [
              x.id,
              recordType(x) + " / " + x.title,
            ])}
            onPick={setId}
          />
        </label>
        {!matches.length && (
          <p className="muted">
            还没有可关联的{type || "记录"}
            。可先在论文中用「快速记录」添加知识条目。
          </p>
        )}
        <footer>
          <button type="button" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={!id || saving}>
            保存
          </button>
        </footer>
      </form>
    </Modal>
  );
}
const sentences = new Intl.Segmenter("zh", { granularity: "sentence" });

function FactText({ text, paper }: { text: string; paper?: RecordItem }) {
  const findings: Data[] = paper?.data.extraction?.研究内容?.主要发现 || [];
  return text.split(/\r?\n/).filter(line => line.trim()).map((line, i) => {
    // Recognize only the exact citation suffix produced by structured paper import.
    const finding = findings.find(f => {
      const position = [f.出处?.PDF页码, f.出处?.图表编号].filter(Boolean).join("，");
      return position && [f.表述, f.适用条件, position].filter(Boolean).join(" · ") === line;
    });
    const body = finding ? [finding.表述, finding.适用条件].filter(Boolean).join(" · ") : line;
    const clauses = Array.from(sentences.segment(body), s => s.segment)
      .flatMap(s => s.split(/(?<=[；;])/u)).map(s => s.trim()).filter(Boolean);
    return <div className="fact-paragraph" key={i}>
      {clauses.map((clause, n) => <p key={n}>{clause}</p>)}
      {finding && <small>出处　<PaperLocation paper={paper}
        location={[finding.出处.PDF页码 && `第 ${finding.出处.PDF页码} 页`, finding.出处.图表编号].filter(Boolean).join("，")}
        lang={/^(en|英文|英语|english)/i.test(finding.出处.语言版本 || "") ? "en" :
          /^(zh|中文|汉语|chinese)/i.test(finding.出处.语言版本 || "") ? "zh" : undefined} /></small>}
    </div>;
  });
}
export function Detail({ r }: { r: RecordItem }) {
  const u = useUI(),
    [imp, show] = useState(false),
    [linking, setLinking] = useState(false),
    [history, setHistory] = useState<any[] | null>(null),
    [stage, select] = useState(0),
    [docKey, renew] = useState(0),
    [oldRev, preview] = useState<Data | null>(null);
  const d: Data = r.type === "dataset" ? { ...r.data, datasetKind: r.data.datasetKind ?? datasetTypes.fallback } : r.data,
    links = neighbors(u.s, r.id),
    update = (patch: Data) => u.act("update", { key: r.id, patch });
  async function recordVersion() {
    const v = await u.ask("保存实验版本", [
      {
        k: "title",
        label: "版本名称",
        value: "V" + (1 + (d.versions?.length || 0)) + ".0",
        required: true,
      },
    ]);
    if (v) await u.act("version", { key: r.id, title: v.title });
  }
  async function attachment(kind: string) {
    const a = await api.attachment({ kind });
    if (a) await update({ attachments: [...(d.attachments || []), a] });
  }
  const docSave = (field: string) => (doc: Data) => {
    api
      .update({ key: r.id, patch: { [field]: doc }, snapshot: false })
      .catch((e) => u.notice(String(e)));
  };
  const stageList: Data[] = d.stages || [];
  async function editStages() {
    const v = await u.ask("编辑阅读阶段", [
      {
        k: "stages",
        label: "每行一个阶段，可调整顺序。重命名请在阶段旁编辑。",
        type: "area",
        value: stageList.map((s) => s.title).join("\n"),
      },
    ]);
    if (v) {
      const titles: string[] = v.stages
        .split("\n")
        .map((t: string) => t.trim())
        .filter(Boolean);
      if (new Set(titles).size !== titles.length) {
        u.notice("阶段名称须互不重复。");
        return;
      }
      await update({
        stages: titles.map(
          (t) =>
            stageList.find((s) => s.title === t) || {
              id: crypto.randomUUID(),
              title: t,
              done: false,
            },
        ),
      });
    }
  }
  return (
    <>
      <Header title={r.title} sub={names[r.type]} stacked>
        {r.type === "paper" && (d.files.en || d.files.zh) && u.enabled("reader") && (
          <button
            className="primary"
            onClick={() => u.go({ page: "reader", id: r.id })}
          >
            分屏阅读 <ArrowUpRight size={16} />
          </button>
        )}
        <button onClick={() => editRecord(u, r)}>编辑档案</button>
        <button onClick={() => u.go({ page: "report", id: r.id })}>报告</button>
        <button onClick={async () => setHistory(await api.history(r.id))}>
          历史
        </button>
      </Header>
      <section className="sheet">
        <div className="facts">
          {[
            ...(r.type === "paper"
              ? paperFields
              : resourceFields[r.type] || []),
            { k: "source", label: "来源" },
            { k: "decision", label: "可行性判断" },
            { k: "status", label: "过程状态" },
            { k: "venue", label: "会议 / 期刊" },
          ]
            .filter((f) => d[f.k])
            .sort((a, b) => Number("type" in a && a.type === "area") - Number("type" in b && b.type === "area"))
            .map((f) => (
              <div key={f.k} className={"type" in f && f.type === "area" ? "fact-narrative" : undefined}>
                <small>{f.label}</small>
                {"type" in f && f.type === "area" ? <FactText text={String(d[f.k])} paper={f.k === "research" ? r : undefined} /> : <p>
                  {f.k === "sourcePage" ? (
                    <SourceReference record={r} />
                  ) : f.k === "venue" ? (
                    u.rows.find((x) => x.id === d.venue)?.title || "已移除会议"
                  ) : (
                    d[f.k]
                  )}
                </p>}
              </div>
            ))}
        </div>
        {r.type === "paper" && (
          <>
            <div className="sectionhead">
              <h2>
                阅读进度 <small>{percent(r)}%</small>
              </h2>
              <div className="actions">
                {u.enabled("task") && (
                  <button
                    onClick={async () => {
                      const v = await u.ask("设为主要阅读任务", [
                        {
                          k: "title",
                          label: "任务名称",
                          value: r.title,
                          required: true,
                        },
                        {
                          k: "start",
                          label: "开始时间",
                          type: "datetime-local",
                          value: dateStr() + "T09:00",
                          required: true,
                        },
                        {
                          k: "end",
                          label: "预计完成",
                          type: "datetime-local",
                          value: dateStr() + "T18:00",
                          required: true,
                        },
                        colorField({condition:"整篇阅读"}),
                      ], "保存", values => validatePrimary(u.rows, r.id, values));
                      if (v) {
                        await u.act("primary", { key: r.id, ...v });
                        u.notice("已设为主要阅读任务。");
                      }
                    }}
                  >
                    设为主要任务
                  </button>
                )}
                <button onClick={editStages}>编辑阶段</button>
                <button onClick={() => show(true)}>管理语言版本</button>
                {u.enabled("knowledge") && (
                  <button onClick={() => quickKnowledge(u, r)}>快速记录</button>
                )}
              </div>
            </div>
            <div className="stages">
              <Paged>
                {stageList.map((s, i) => (
                  <div key={s.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!s.done}
                        onChange={() =>
                          update({
                            stages: stageList.map((x, j) =>
                              i === j ? { ...x, done: !x.done } : x,
                            ),
                          })
                        }
                      />
                      {s.title}
                    </label>
                    <button
                      title="重命名阶段"
                      onClick={async () => {
                        const v = await u.ask("重命名阶段", [
                          {
                            k: "title",
                            label: "名称",
                            value: s.title,
                            required: true,
                          },
                        ]);
                        if (v)
                          await update({
                            stages: stageList.map((x, j) =>
                              i === j ? { ...x, title: v.title } : x,
                            ),
                          });
                      }}
                    >
                      ✎
                    </button>
                  </div>
                ))}
              </Paged>
            </div>
            <p className="muted">
              本地版本　
              {[d.files.en && "英文原版", d.files.zh && "中文版"]
                .filter(Boolean)
                .join(" / ") || "待添加 PDF · 可在「管理语言版本」中补充"}
            </p>
            {d.extraction && <details className="extraction-original">
              <summary>查看结构化录入原文{d.extraction.待核实?.length ? `（${d.extraction.待核实.length} 项待核实）` : ""}</summary>
              <pre>{JSON.stringify(d.extraction, null, 2)}</pre>
            </details>}
          </>
        )}
        {r.type === "idea" && (
          <>
            <div className="sectionhead">
              <h2>研究阶段</h2>
              <button
                onClick={async () => {
                  const v = await u.ask("记录可行性判断", [
                    {
                      k: "decision",
                      label: "判断",
                      options: ["未判断", "初步可行", "尚不确定", "暂不可行"],
                      value: d.decision,
                      required: true,
                    },
                    {
                      k: "status",
                      label: "过程",
                      options: ["研究中", "暂停", "终止"],
                      value: d.status,
                      required: true,
                    },
                    { k: "reason", label: "理由、证据与下一步", type: "area" },
                  ]);
                  if (v)
                    await update({
                      ...v,
                      decisions: [
                        ...(d.decisions || []),
                        { ...v, date: dateStr() },
                      ],
                    });
                }}
              >
                追加判断
              </button>
            </div>
            <div className="tabs">
              <Paged>
                {stageList.map((s, i) => (
                  <button
                    className={stage === i ? "selected" : ""}
                    key={s.id}
                    onClick={() => select(i)}
                  >
                    {s.done && <Check size={14} />} {s.title}
                  </button>
                ))}
              </Paged>
            </div>
            {stageList[stage] && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={!!stageList[stage].done}
                    onChange={() =>
                      update({
                        stages: stageList.map((s, i) =>
                          i === stage ? { ...s, done: !s.done } : s,
                        ),
                      })
                    }
                  />
                  此阶段已完成
                </label>
                <Rich
                  key={stage + "-" + docKey}
                  value={d["stage_" + stageList[stage].id]}
                  save={docSave("stage_" + stageList[stage].id)}
                />
              </>
            )}
            <Paged>
              {d.decisions?.map((v: Data, i: number) => (
                <p key={i}>
                  {v.date}　{v.decision}　{v.reason}
                </p>
              ))}
            </Paged>
          </>
        )}
        {r.type === "experiment" && (
          <>
            <div className="sectionhead">
              <h2>实验结果</h2>
              <Choice
                aria-label="实验状态"
                value={d.status}
                onPick={(key) => update({ status: key })}
              >
                {["待开始", "进行中", "完成", "失败", "暂停"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Choice>
            </div>
            <button
              onClick={async () => {
                const v = await u.ask("记录结果", [
                  { k: "method", label: "方法 / 模型", required: true },
                  {
                    k: "datasetId",
                    label: "复用数据集（可选）",
                    options: options(
                      u.rows.filter((x) => x.type === "dataset"),
                    ),
                  },
                  {
                    k: "metricId",
                    label: "复用指标（可选）",
                    options: options(u.rows.filter((x) => x.type === "metric")),
                  },
                  { k: "metricName", label: "指标或观察项" },
                  { k: "value", label: "结果值（留空表示未测）" },
                  { k: "protocol", label: "划分、样本量、单位与口径" },
                  { k: "sourcePage", label: "页码 / 表号" },
                ]);
                if (v) {
                  await u.act("result", { key: r.id, result: v });
                }
              }}
            >
              添加结果
            </button>
            {!!d.results?.length && (
              <div className="result-table">
                <table>
                  <caption className="sr-only">实验结果</caption>
                  <thead>
                    <tr>
                      {[
                        "方法 / 模型",
                        "数据集",
                        "指标",
                        "结果值",
                        "评测口径",
                        "来源位置",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <Paged columns={6}>
                      {d.results.map((v: Data, i: number) => (
                        <tr key={i}>
                          <td>{v.method || "—"}</td>
                          <td>
                            {u.rows.find((x) => x.id === v.datasetId)?.title ||
                              "—"}
                          </td>
                          <td>
                            {u.rows.find((x) => x.id === v.metricId)?.title ||
                              v.metricName ||
                              "—"}
                          </td>
                          <td>
                            <strong>
                              {v.value === "" || v.value == null
                                ? "未测"
                                : v.value}
                            </strong>
                          </td>
                          <td>{v.protocol || "—"}</td>
                          <td>{v.sourcePage || "—"}</td>
                        </tr>
                      ))}
                    </Paged>
                  </tbody>
                </table>
              </div>
            )}
            <div className="sectionhead">
              <h2>版本与附件</h2>
              <div className="actions">
                <button onClick={recordVersion}>保存命名版本</button>
                {u.enabled("notebook") && (
                  <button onClick={() => attachment("notebook")}>
                    添加 Notebook
                  </button>
                )}
                <button onClick={() => attachment("log")}>添加日志</button>
                <button onClick={() => attachment("image")}>添加图片</button>
              </div>
            </div>
            <Paged>
              {(d.versions || []).map((v: Data, i: number) => (
                <details key={i}>
                  <summary>
                    {v.title}　{v.date.slice(0, 10)}
                  </summary>
                  <p>{plain(v.content)}</p>
                  {v.content.note && <Rich value={v.content.note} readonly />}
                  <Paged>
                    {(v.content.attachments || []).map((f: Data) => (
                      <div className="line" key={f.key}>
                        <strong>{f.name}</strong>
                        {f.key.endsWith(".ipynb") && u.enabled("notebook") && (
                          <button
                            onClick={() =>
                              u.go({ page: "notebook", id: r.id, sub: f.key })
                            }
                          >
                            查看 Notebook
                          </button>
                        )}
                        <button onClick={() => api.exportFile(f)}>
                          导出原件
                        </button>
                      </div>
                    ))}
                  </Paged>
                  <button
                    onClick={async () => {
                      await u.act("version", {
                        key: r.id,
                        title: v.title + " 恢复副本",
                        index: i,
                      });
                      renew(docKey + 1);
                    }}
                  >
                    恢复为新版本
                  </button>
                </details>
              ))}
            </Paged>
            <Paged>
              {(d.attachments || []).map((a: Data, i: number) => (
                <div className="line" key={i}>
                  <strong>{a.name}</strong>
                  {a.key.endsWith(".ipynb") && u.enabled("notebook") && (
                    <button
                      onClick={() =>
                        u.go({ page: "notebook", id: r.id, sub: a.key })
                      }
                    >
                      查看 Notebook
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      const v = await u.ask("附件显示名称", [
                        {
                          k: "name",
                          label: "名称",
                          value: a.name,
                          required: true,
                        },
                      ]);
                      if (v)
                        await update({
                          attachments: d.attachments.map(
                            (x: Data, j: number) =>
                              i === j ? { ...x, name: v.name } : x,
                          ),
                        });
                    }}
                  >
                    重命名
                  </button>
                  <button
                    onClick={async () => {
                      const file = await api.attachment({
                        kind: a.key.endsWith(".ipynb")
                          ? "notebook"
                          : /\.(png|jpg|webp)$/.test(a.key)
                            ? "image"
                            : "log",
                      });
                      if (file)
                        await update({
                          attachments: d.attachments.map(
                            (x: Data, j: number) => (i === j ? file : x),
                          ),
                        });
                    }}
                  >
                    替换
                  </button>
                  <button onClick={() => api.exportFile(a)}>导出原件</button>
                  <button
                    onClick={() =>
                      update({
                        attachments: d.attachments.filter(
                          (_: Data, j: number) => i !== j,
                        ),
                      })
                    }
                  >
                    移除
                  </button>
                </div>
              ))}
            </Paged>
          </>
        )}
        {r.type !== "idea" && (
          <>
            <h2>{r.type === "paper" ? "阅读笔记" : "详细记录"}</h2>
            <Rich key={docKey} value={d.note} save={docSave("note")} />
          </>
        )}
        {["idea", "experiment"].includes(r.type) && <RelatedPanel r={r} />}{" "}
        {r.type === "paper" && <Framework r={r} update={update} />}
        <div className="sectionhead">
          <h2>关联记录</h2>
          <div className="actions">
            {["idea", "paper"].includes(r.type) && u.enabled("experiment") && (
              <button onClick={() => createRecord(u, "experiment", r)}>
                新建实验
              </button>
            )}
            <button onClick={() => setLinking(true)}>手动关联</button>
          </div>
        </div>
        <Paged>
          {r.type === "paper" &&
            u.enabled("notebook") &&
            links
              .filter((v) => v.rec.type === "experiment")
              .flatMap(({ rec }) =>
                (rec.data.attachments || [])
                  .filter((a: Data) => a.key.endsWith(".ipynb"))
                  .map((a: Data) => (
                    <div key={rec.id + a.key} className="line">
                      <strong>{a.name}</strong>
                      <small>{rec.title}</small>
                      <button
                        onClick={() =>
                          u.go({ page: "notebook", id: rec.id, sub: a.key })
                        }
                      >
                        查看 Notebook
                      </button>
                    </div>
                  )),
              )}
        </Paged>
        {["dataset", "metric"].includes(r.type) && <ResourceResults r={r} />}{" "}
        {!links.length && <Empty>暂无关联记录</Empty>}
        <RelationGroups record={r} />
        {linking && <LinkRecord r={r} close={() => setLinking(false)} />}
        {r.type === "snapshot" && (
          <button onClick={() => u.go({ page: "graph", id: r.id })}>
            打开交互快照
          </button>
        )}
        <footer>
          {r.type === "tag" && (
            <button
              onClick={async () => {
                const v = await u.ask(
                  "合并标签，将所有引用复制到目标标签，旧标签移入回收站。",
                  [
                    {
                      k: "target",
                      label: "保留的标签",
                      options: options(
                        u.rows.filter((x) => x.type === "tag" && x.id !== r.id),
                      ),
                      required: true,
                    },
                  ],
                );
                if (v) {
                  await u.act("mergeTag", { key: r.id, target: v.target });
                  u.back();
                }
              }}
            >
              合并标签
            </button>
          )}
          <button
            className="danger"
            onClick={async () => {
              if (
                await u.ask(
                  "移入回收站？相关的 " +
                    links.length +
                    " 个连接将从常规视图隐藏。",
                  [],
                  "移入回收站",
                )
              ) {
                await u.act("trash", r.id);
                u.back();
              }
            }}
          >
            移入回收站
          </button>
        </footer>
      </section>
      {imp && <Importer existing={r} close={() => show(false)} />}
      {history && (
        <Modal
          title="历史版本"
          close={() => {
            setHistory(null);
            preview(null);
          }}
        >
          {oldRev && (
            <section>
              <h3>{oldRev.title}</h3>
              <p>{plain(oldRev.data).slice(0, 5000)}</p>
              {oldRev.data.note && (
                <Rich key={oldRev.at} value={oldRev.data.note} readonly />
              )}
            </section>
          )}
          <Paged>
            {history.map((v) => (
              <div className="line" key={v.seq}>
                <span>
                  {new Date(v.at).toLocaleString()}　{v.title}
                </span>
                <button
                  onClick={async () =>
                    preview(await api.revision({ key: r.id, seq: v.seq }))
                  }
                >
                  预览
                </button>
                <button
                  onClick={async () => {
                    await u.act("restoreRevision", { key: r.id, seq: v.seq });
                    renew(docKey + 1);
                    setHistory(null);
                  }}
                >
                  恢复为新版本
                </button>
              </div>
            ))}
          </Paged>
        </Modal>
      )}
    </>
  );
}
function Framework({
  r,
  update,
}: {
  r: RecordItem;
  update: (d: Data) => Promise<any>;
}) {
  const u = useUI(),
    [zoom, set] = useState("");
  async function add(file?: File, at?: number) {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const imgs = [...(r.data.framework || [])];
      imgs[at ?? imgs.length] = reader.result;
      update({ framework: imgs });
    };
    reader.readAsDataURL(file);
  }
  return (
    <details
      onPaste={(e) => {
        const f = e.clipboardData.files[0];
        if (f) {
          e.preventDefault();
          add(f);
        }
      }}
    >
      <summary>核心框架图</summary>
      <label>
        添加框架图
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => add(e.target.files?.[0])}
        />
      </label>
      <div className="framework">
        <Paged>
          {r.data.framework?.map((src: string, i: number) => (
            <div key={i}>
              <button onClick={() => set(src)}>
                <img src={src} alt={"框架图 " + (i + 1)} />
              </button>
              <label>
                替换
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => add(e.target.files?.[0], i)}
                />
              </label>
            </div>
          ))}
        </Paged>
      </div>
      <Rich
        value={r.data.frameworkNote}
        save={(doc) =>
          api
            .update({
              key: r.id,
              patch: { frameworkNote: doc },
              snapshot: false,
            })
            .catch((e) => u.notice(String(e)))
        }
      />
      {zoom && (
        <Modal title="框架图" close={() => set("")}>
          <img src={zoom} alt="放大框架图" />
        </Modal>
      )}
    </details>
  );
}
