import { useContext } from "react";
import { names, neighbors, useUI, type RecordItem } from "./base";
import { DocumentView, Paged } from "./pagination";
export const knowledgeKinds = ["研究问题", "创新点", "优点", "局限性", "缺点", "改进方向", "个人理解"];

export function KnowledgeBadge({ kind }: { kind: string }) {
  return <span className="knowledge-badge" data-kind={kind}>{kind}</span>;
}

export function recordType(r: RecordItem): string {
  if (r.type === "knowledge") return r.data.kind || "科研知识";
  return r.type === "paper" ? "论文" : names[r.type] || r.type;
}

export function PaperLocation({
  paper,
  location,
  lang,
}: {
  paper?: RecordItem;
  location: string;
  lang?: string;
}) {
  const u = useUI(),
    mode = useContext(DocumentView);
  const text = String(location ?? "").trim();
  if (!text) return null;
  if (!paper) return <>{text}</>;
  const normalized = text.normalize("NFKC");
  const match = normalized.match(
    /^(?:第\s*|pp?\.?\s*)?(\d+)(?:\s*[-–—至]\s*(\d+))?\s*(?:页)?(?:$|(?=[，,、；;（(\s]))/i,
  );
  const page = Number(match?.[1]);
  const source = lang || (paper.data.files?.en ? "en" : "zh");
  const simple = match && match[0].trim() === normalized && page > 0;
  const label =
    "《" +
    paper.title +
    "》" +
    (simple
      ? "第 " + page + (match[2] ? "–" + match[2] : "") + " 页"
      : " " + text);
  if (
    mode === "export" ||
    !page ||
    !Number.isSafeInteger(page) ||
    !u.enabled("reader") ||
    !paper.data.files?.[source]
  )
    return <>{label}</>;
  return (
    <button
      type="button"
      role="link"
      className="source-reference"
      onClick={() =>
        u.go({ page: "reader", id: paper.id, pdfLang: source, pdfPage: page })
      }
    >
      {label}
    </button>
  );
}

export function SourceReference({ record }: { record: RecordItem }) {
  const u = useUI();
  const owner = neighbors(u.s, record.id).find(
    ({ rec, edge }) =>
      rec.type === "paper" && edge.kind === "归属" && edge.a === record.id,
  )?.rec;
  return (
    <PaperLocation
      paper={owner}
      location={record.data.sourcePage}
      lang={record.data.sourceLang}
    />
  );
}

export function RelationGroups({
  record,
  report = false,
}: {
  record: RecordItem;
  report?: boolean;
}) {
  const u = useUI();
  const links = neighbors(u.s, record.id);
  const groups = new Map<string, typeof links>();
  for (const link of links) {
    const type = recordType(link.rec);
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type)!.push(link);
  }
  return (
    <div className="relation-groups">
      {[...groups]
        .sort(([a], [b]) =>
          a === "论文" ? -1 : b === "论文" ? 1 : a.localeCompare(b, "zh-CN"),
        )
        .map(([type, items]) => (
          <section className="relation-group" key={type}>
            <h3>关联{type}</h3>
            <Paged>
              {items.map(({ rec, edge }) => (
                <div
                  className="relation-entry"
                  key={edge.a + edge.b + edge.kind}
                >
                  <div className="relation-content">
                    {report ? (
                      <strong>{rec.title}</strong>
                    ) : (
                      <button
                        className="text"
                        onClick={() => u.go({ page: "detail", id: rec.id })}
                      >
                        {rec.title}
                      </button>
                    )}
                    {rec.type === "knowledge" && rec.data.sourcePage && (
                      <div>
                        <SourceReference record={rec} />
                      </div>
                    )}
                    {edge.citations?.map((c) => (
                      <div key={c.lang + c.location}>
                        <PaperLocation
                          paper={rec.type === "paper" ? rec : record}
                          location={c.location}
                          lang={c.lang}
                        />
                      </div>
                    ))}
                  </div>
                  {!report && <small>{edge.kind}</small>}
                  <span className="record-status">{type}</span>
                  {!report && edge.kind !== "归属" && (
                    <button onClick={() => u.act("unlink", edge)}>解除</button>
                  )}
                </div>
              ))}
            </Paged>
          </section>
        ))}
    </div>
  );
}
