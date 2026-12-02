import { useContext } from "react";
import { Empty, options, useUI, type Edge, type RecordItem } from "./base";
import { DocumentView, Paged } from "./pagination";
import { PaperLocation, recordType } from "./references";

const judgments = ["支持证据", "相反或受限", "待验证"];
const columns = [...judgments, "相关实验"];
const sourceTypes = [
  "paper",
  "knowledge",
  "experiment",
  "idea",
  "dataset",
  "metric",
];
type Ref = {
  id: string;
  title: string;
  type: string;
  location?: string;
  lang?: string;
  paper?: string;
  paperTitle?: string;
};
type Item = Ref & {
  column: string;
  note: string;
  edge: Pick<Edge, "a" | "b" | "kind">;
};
export type EvidenceRow = { question: Ref; items: Item[] };

export function collectEvidence(
  rows: RecordItem[],
  edges: Edge[],
): EvidenceRow[] {
  const records = new Map(rows.map((r) => [r.id, r]));
  const owners = new Map(
    edges.filter((e) => e.kind === "归属").map((e) => [e.a, e.b]),
  );
  function ref(r: RecordItem): Ref {
    const paper = records.get(owners.get(r.id) || "");
    return {
      id: r.id,
      title: r.title,
      type: recordType(r),
      ...(r.type === "knowledge" &&
        paper?.type === "paper" &&
        r.data.sourcePage && {
          paper: paper.id,
          paperTitle: paper.title,
          location: r.data.sourcePage,
          lang: r.data.sourceLang || (paper.data.files?.en ? "en" : "zh"),
        }),
    };
  }
  const questions = new Map<string, EvidenceRow>();
  for (const r of rows)
    if (r.type === "knowledge" && r.data.kind === "研究问题")
      questions.set(r.id, { question: ref(r), items: [] });
  for (const edge of edges) {
    const isJudgment = judgments.includes(edge.kind);
    if (!isJudgment && edge.kind !== "关联") continue;
    const forward = questions.has(edge.a);
    const q = questions.get(forward ? edge.a : edge.b);
    const item = records.get(forward ? edge.b : edge.a);
    if (!q || !item || (isJudgment ? !forward : item.type !== "experiment"))
      continue;
    const column = isJudgment ? edge.kind : "相关实验";
    if (!q.items.some((e) => e.id === item.id && e.column === column))
      q.items.push({
        ...ref(item),
        column,
        note: isJudgment ? edge.reason : "",
        edge: { a: edge.a, b: edge.b, kind: edge.kind },
      });
  }
  return [...questions.values()];
}

export function EvidenceMatrix({
  rows,
  editable = false,
}: {
  rows: EvidenceRow[];
  editable?: boolean;
}) {
  const u = useUI(),
    documentMode = useContext(DocumentView);
  const live = new Map(u.rows.map((r) => [r.id, r]));
  function reference(r: Ref) {
    const paper = live.get(r.paper || "");
    return (
      <>
        {documentMode === "list" && live.has(r.id) ? (
          <button
            className="text evidence-title"
            onClick={() => u.go({ page: "detail", id: r.id })}
          >
            {r.title}
          </button>
        ) : (
          <strong>{r.title}</strong>
        )}
        {r.location && (
          <div className="evidence-location">
            {paper ? (
              <PaperLocation
                paper={paper}
                location={r.location}
                lang={r.lang}
              />
            ) : (
              <>
                《{r.paperTitle}》 {r.location}
              </>
            )}
          </div>
        )}
      </>
    );
  }
  async function judge(row: EvidenceRow, entry?: Item) {
    const used = new Set(
      row.items.filter((i) => i.column !== "相关实验").map((i) => i.id),
    );
    const choices = u.rows.filter(
      (r) =>
        r.id !== row.question.id &&
        sourceTypes.includes(r.type) &&
        !used.has(r.id),
    );
    if (!entry && !choices.length) {
      u.notice("暂无可添加的来源。请先记录论文、想法、实验或知识条目。");
      return;
    }
    const result = await u.ask(entry ? "调整证据判断" : "添加证据判断", [
      ...(!entry
        ? [
            {
              k: "source",
              label: "来源记录",
              options: choices.map(
                (r) =>
                  [r.id, recordType(r) + " / " + r.title] as [string, string],
              ),
              required: true,
            },
          ]
        : []),
      {
        k: "kind",
        label: "归入栏目",
        options: judgments,
        value: entry?.column,
        required: true,
      },
      {
        k: "reason",
        label: "判断说明",
        type: "area",
        value: entry?.note,
        maxLength: 600,
        hint: "可记录支持的条件、观察到的反例或下一步要验证的问题。",
      },
    ]);
    if (result)
      await u.act("setEvidence", {
        question: row.question.id,
        source: entry?.id || result.source,
        kind: result.kind,
        reason: result.reason,
      });
  }
  async function experiment(row: EvidenceRow) {
    const linked = new Set(
      row.items.filter((i) => i.column === "相关实验").map((i) => i.id),
    );
    const choices = u.rows.filter(
      (r) => r.type === "experiment" && !linked.has(r.id),
    );
    if (!choices.length) {
      u.notice("暂无可添加的实验。请先在实验记录中创建实验。");
      return;
    }
    const v = await u.ask("关联实验", [
      { k: "id", label: "实验记录", required: true, options: options(choices) },
    ]);
    if (v) await u.act("link", { a: row.question.id, b: v.id, kind: "关联" });
  }
  if (!rows.length)
    return (
      <Empty>
        在论文中点「快速记录」，选择「研究问题」，即可开始整理论据。
      </Empty>
    );
  return (
    <div className="evidence-scroll">
      <table className="evidence-table" aria-label="研究问题证据对照表">
        <thead>
          <tr>
            <th scope="col">研究问题</th>
            {columns.map((c) => (
              <th scope="col" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <Paged columns={5}>
            {rows.map((row) => (
              <tr key={row.question.id}>
                <th scope="row">
                  {reference(row.question)}
                  {editable && (
                    <div className="evidence-actions">
                      <button onClick={() => judge(row)}>添加判断</button>
                      {u.enabled("experiment") && (
                        <button onClick={() => experiment(row)}>
                          关联实验
                        </button>
                      )}
                    </div>
                  )}
                </th>
                {columns.map((column) => {
                  const items = row.items.filter((i) => i.column === column);
                  return (
                    <td key={column}>
                      {items.length ? (
                        <Paged>
                          {items.map((i) => (
                            <div className="evidence-item" key={i.id}>
                              <small>{i.type}</small>
                              {reference(i)}
                              {i.note && <p>{i.note}</p>}
                              {editable && (
                                <div className="evidence-actions">
                                  {column !== "相关实验" && (
                                    <button
                                      className="text"
                                      onClick={() => judge(row, i)}
                                    >
                                      调整
                                    </button>
                                  )}
                                  <button
                                    className="text"
                                    aria-label={
                                      "移除" + i.title + "的" + column
                                    }
                                    onClick={() => u.act("unlink", i.edge)}
                                  >
                                    移除
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </Paged>
                      ) : (
                        <span className="muted" aria-label="尚未记录">
                          —
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </Paged>
        </tbody>
      </table>
    </div>
  );
}
