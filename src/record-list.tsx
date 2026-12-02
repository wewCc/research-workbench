import { useMemo } from "react";
import { Tag } from "lucide-react";
import {
  Empty,
  icon,
  names,
  plain,
  useUI,
  type Data,
  type RecordItem,
  type State,
} from "./base";
import { Paged } from "./pagination";
import datasetTypes from "../electron/dataset-types.json";
import { KnowledgeBadge } from "./references";

function indexRecords(records: RecordItem[], relations: State["relations"]) {
  const active = new Map(
    records.filter((r) => !r.deleted).map((r) => [r.id, r]),
  );
  const links = new Map<string, Set<RecordItem>>();
  const owners = new Map<string, RecordItem>();
  const venuePapers = new Map<string, number>();
  for (const r of active.values()) {
    if (r.type === "paper" && r.data.venue)
      venuePapers.set(r.data.venue, (venuePapers.get(r.data.venue) || 0) + 1);
  }
  for (const { a, b, kind } of relations) {
    const left = active.get(a),
      right = active.get(b);
    if (!left || !right) continue;
    if (!links.has(a)) links.set(a, new Set());
    if (!links.has(b)) links.set(b, new Set());
    links.get(a)!.add(right);
    links.get(b)!.add(left);
    if (kind === "归属") owners.set(a, right);
  }
  return { active, links, owners, venuePapers };
}

function RecordCard({
  r,
  index,
  showType,
  open,
}: {
  r: RecordItem;
  index: ReturnType<typeof indexRecords>;
  showType: boolean;
  open: () => void;
}) {
  const d = r.data,
    related = [...(index.links.get(r.id) || [])];
  const tags = related.filter((x) => x.type === "tag");
  const owner = index.owners.get(r.id);
  const facts: [string, string][] = [];
  function fact(label: string, value: unknown) {
    if (typeof value === "string" && value.trim())
      facts.push([label, value.trim()]);
  }
  let summary = d.description,
    status = "";
  const stages: Data[] =
    ["idea", "paper"].includes(r.type) && Array.isArray(d.stages)
      ? d.stages
      : [];
  const complete = stages.filter((s) => s.done).length;
  switch (r.type) {
    case "idea":
      status = d.status;
      fact("下一阶段", stages.find((s) => !s.done)?.title);
      fact("可行性", d.decision);
      break;
    case "paper":
      summary = d.research || d.method;
      status = d.publication;
      fact("作者", d.authors);
      fact("会议 / 期刊", index.active.get(d.venue)?.title);
      fact(
        "版本",
        [d.files?.en && "英文", d.files?.zh && "中文"]
          .filter(Boolean)
          .join("、"),
      );
      break;
    case "experiment":
      status = d.status;
      summary = d.objective;
      fact("来源", d.source);
      if (d.results?.length) fact("实验结果", d.results.length + " 条");
      break;
    case "knowledge":
      status = d.kind;
      fact("出处", d.sourcePage);
      fact(
        "分类",
        related
          .filter((x) => x.type === "category")
          .map((x) => x.title)
          .join("、"),
      );
      break;
    case "dataset":
    case "metric":
      fact("别名", d.alias);
      fact("单位", d.unit);
      fact("优化方向", d.direction);
      status = r.type === "dataset" ? d.datasetKind ?? datasetTypes.fallback : d.kind;
      break;
    case "category":
      fact("匹配关键词", d.keywords);
      break;
    case "snapshot":
      fact("视图", d.mode);
      if (d.elements?.length) {
        const edges = d.elements.filter((e: Data) => e.data?.source).length;
        fact(
          "图谱规模",
          d.elements.length - edges + " 个节点，" + edges + " 条关系",
        );
      } else if (d.series?.length) fact("保存项目", d.series.length + " 项");
      break;
    case "venue":
      fact("收录论文", (index.venuePapers.get(r.id) || 0) + " 篇");
      break;
  }
  if (owner)
    fact(owner.type === "paper" ? "来源论文" : "所属想法", owner.title);
  else if (
    ["direction", "tag", "category", "dataset", "metric", "idea"].includes(
      r.type,
    )
  ) {
    const counts = new Map<string, number>();
    for (const x of related.filter((x) => x.type !== "tag"))
      counts.set(x.type, (counts.get(x.type) || 0) + 1);
    const labels: Record<string, string> = {
      paper: "篇论文",
      experiment: "项实验",
      knowledge: "条知识",
      idea: "个想法",
    };
    const countText = [...counts]
      .map(
        ([type, n]) =>
          n + " " + (labels[type] || "条" + (names[type] || "记录")),
      )
      .join("、");
    fact("关联", countText || (!related.length ? "暂无关联记录" : ""));
  }
  const excerpt = plain(summary).trim() || plain(d.note).trim();
  return (
    <button
      type="button"
      className="datarow record-card"
      title={r.title}
      onClick={open}
    >
      <span className="record-head">
        <span className="record-icon" aria-hidden="true">
          {icon(r.type, 19)}
        </span>
        <strong>{r.title}</strong>
        {status && (["knowledge","dataset"].includes(r.type) ? <KnowledgeBadge kind={status} /> : <span className="record-status">{status}</span>)}
      </span>
      {excerpt && excerpt !== r.title && (
        <span className="record-excerpt">{excerpt}</span>
      )}
      {facts.length > 0 && (
        <span className="record-facts">
          {facts.map(([label, value]) => (
            <span key={label}>
              <small>{label}</small>
              {value}
            </span>
          ))}
        </span>
      )}
      {tags.length > 0 && (
        <span className="record-tags" aria-label="标签">
          <Tag size={14} aria-hidden="true" />
          {tags.slice(0, 4).map((t) => (
            <span key={t.id}>{t.title}</span>
          ))}
          {tags.length > 4 && <small>另有 {tags.length - 4} 个标签</small>}
        </span>
      )}
      <span className="record-foot">
        {stages.length > 0 && (
          <span className="record-progress">
            <span className="record-track" aria-hidden="true">
              <i style={{ width: (complete / stages.length) * 100 + "%" }} />
            </span>
            {r.type === "paper" ? "阅读" : "阶段"} {complete}/{stages.length}
          </span>
        )}
        {showType && <small>{names[r.type]}</small>}
        <time dateTime={r.updated}>更新于 {r.updated.slice(0, 10)}</time>
      </span>
    </button>
  );
}

export function Rows({
  items,
  collection = false,
  showResourceType = false,
  openPage = "detail",
}: {
  items: RecordItem[];
  collection?: boolean;
  showResourceType?: boolean;
  openPage?: string;
}) {
  const { s, go } = useUI();
  const index = useMemo(
    () => indexRecords(s.records, s.relations),
    [s.records, s.relations],
  );
  if (!items.length) return <Empty>暂无记录</Empty>;
  return (
    <div className={"record-list" + (collection ? " record-collection" : "")}>
      <Paged>
        {items.map((r) => (
          <RecordCard
            key={r.id}
            r={r}
            index={index}
            showType={!collection || (showResourceType && r.type !== "knowledge")}
            open={() => go({ page: openPage, id: r.id })}
          />
        ))}
      </Paged>
    </div>
  );
}
