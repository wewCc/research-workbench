import { Empty, neighbors, useUI, type Edge, type RecordItem } from "./base";
import { facets, splitTerms } from "./research-topics";
import { KnowledgeBadge, knowledgeKinds, PaperLocation, SourceReference, recordType } from "./references";
import { Choice } from "./choice";
import { PAGE_SIZE, Paged, Pager, usePage } from "./pagination";

type Entry = { id: string; title: string };
type Theme = Entry & { type: string; sources: Record<string, string[]> };
export type Overlap = { papers: Entry[]; themes: Theme[] };
const topics = new Set([
  "category",
  "direction",
  "tag",
  "dataset",
  "metric",
  "knowledge",
  "idea",
]);

export function paperOverlap(
  rows: RecordItem[],
  edges: Edge[],
  scope?: string[],
): Overlap {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const adjacent = new Map<string, RecordItem[]>();
  function add(from: string, to: RecordItem) {
    const links = adjacent.get(from) || [];
    links.push(to);
    adjacent.set(from, links);
  }
  for (const { a, b } of edges) {
    const left = byId.get(a),
      right = byId.get(b);
    if (left && right) {
      add(a, right);
      add(b, left);
    }
  }
  const themes = new Map<string, Theme>();
  function addTheme(id:string, title:string, type:string, paper:RecordItem, via:RecordItem) {
    let theme = themes.get(id);
    if (!theme) {
      theme = {
        id, title, type,
        sources: {},
      };
      themes.set(id, theme);
    }
    const evidence = (theme.sources[paper.id] ||= []);
    if (!evidence.includes(via.id)) evidence.push(via.id);
  }
  const papers = rows.filter(
    (r) => r.type === "paper" && (!scope?.length || scope.includes(r.id)),
  );
  for (const paper of papers) {
    const keywords = splitTerms(paper.data.keywords);
    for (const [type,values] of [["作者",splitTerms(paper.data.authors)],["论文关键词",splitTerms(paper.data.keywords)]] as const) {
      for (const name of values) addTheme(JSON.stringify([type,name.toLowerCase()]),name,type,paper,paper);
    }
    for (const item of adjacent.get(paper.id) || []) {
      const kind = recordType(item);
      if (topics.has(item.type)) {
        const id = item.type === "knowledge" ? JSON.stringify([kind,item.title.trim().toLowerCase()]) : item.id;
        addTheme(id,item.title,kind,paper,item);
      }
      if (item.type === "knowledge") {
        // Reuse a recorded keyword only when the actual statement contains it.
        for (const keyword of keywords) {
          if (facets.includes(kind) && item.title.toLowerCase().includes(keyword.toLowerCase()))
            addTheme(JSON.stringify(["topic",kind,keyword.trim().toLowerCase()]),keyword,kind,paper,item);
        }
        for (const topic of adjacent.get(item.id) || []) {
          if (["tag", "category", "direction"].includes(topic.type)) {
            addTheme(topic.id,topic.title,recordType(topic),paper,item);
            if (facets.includes(kind))
              addTheme(JSON.stringify(["topic",kind,topic.title.trim().toLowerCase()]),topic.title,kind,paper,item);
          }
        }
      }
    }
  }
  const coverage = (t: Theme) => Object.keys(t.sources).length;
  return {
    papers: papers.map(({ id, title }) => ({ id, title })),
    themes: [...themes.values()]
      .filter((t) => coverage(t) >= 2)
      .sort(
        (a, b) =>
          Number(facets.includes(b.type)) - Number(facets.includes(a.type)) ||
          coverage(b) - coverage(a) || a.title.localeCompare(b.title, "zh-CN"),
      ),
  };
}

export function PaperOverlap({
  data,
  select,
  kind,
  setKind,
}: {
  data: Overlap;
  kind: string;
  setKind: (kind: string) => void;
  select: (detail: { label: string; reason: string; ids: string[]; paperId:string; kind:string }) => void;
}) {
  const u = useUI();
  const themes = data.themes.filter((t) => !kind || t.type === kind);
  const rowPage = usePage(themes.length, kind);
  const colPage = usePage(data.papers.length, "");
  const columns = data.papers.slice(colPage.start, colPage.start + PAGE_SIZE);
  if (!data.themes.length)
    return (
      <Empty>
        当至少两篇论文关联了同一条记录，这里会显示共同点。可以先给两篇论文关联同一个研究方向、标签或知识分类。
      </Empty>
    );
  return (
    <>
      <p>
        每行至少涉及两篇论文。创新点、优点和局限性按相同表述或共同标注的主题归组。点击单元格可查看该论文的具体内容与出处。
      </p>
      <div className="listbar">
        <Choice
          label="共同点类型"
          value={kind}
          onPick={setKind}
          options={[
            ["", "全部共同点"],
            ...new Set([...facets, "作者", "论文关键词", ...data.themes.map((t) => t.type)]),
          ]}
        />
      </div>
      {!themes.length && <Empty>当前范围内尚无两篇论文共享这一类型的记录或主题。</Empty>}
      <div className="overlap-scroll">
        <table className="overlap-table" aria-label="论文共同点对照表">
          <thead>
            <tr>
              <th scope="col">共同点</th>
              {columns.map((p) => (
                <th scope="col" key={p.id}>
                  {p.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {themes.slice(rowPage.start, rowPage.start + PAGE_SIZE).map((t) => (
              <tr key={t.id}>
                <th scope="row">
                  <strong>{t.title}</strong>
                  <small>
                    {t.type} · {Object.keys(t.sources).length} 篇论文
                  </small>
                  {u.enabled("knowledge") && (
                    <button
                      className="text"
                      onClick={() =>
                        u.go({
                          page: "knowledge",
                          sub: "跨论文对比",
                          q: t.id,
                          comparePapers: Object.keys(t.sources),
                        })
                      }
                    >
                      对比原文
                    </button>
                  )}
                </th>
                {columns.map((p) => (
                  <td key={p.id}>
                    {t.sources[p.id] ? (
                      <button
                        className="overlap-hit"
                        title={p.title + " · " + t.title}
                        onClick={() =>
                          select({
                            label: t.title,
                            reason: p.title,
                            paperId:p.id, kind:t.type,
                            ids: t.sources[p.id],
                          })
                        }
                      >
                        {facets.includes(t.type) ? "读" + t.type : "查看" + t.type + (!kind && t.type !== "作者" ? "与论文要点" : "")}
                      </button>
                    ) : (
                      <span aria-label="暂无关联">—</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rowPage.pages > 1 && (
        <div className="overlap-pager">
          共同点
          <Pager page={rowPage} />
        </div>
      )}
      {colPage.pages > 1 && (
        <div className="overlap-pager">
          论文
          <Pager page={colPage} />
        </div>
      )}
    </>
  );
}

export function PaperEvidence({paperId,ids,kind,theme,showAll}:{paperId:string;ids:string[];kind:string;theme:string;showAll:boolean}) {
  const u=useUI(), paper=u.rows.find(r=>r.id===paperId);
  if(!paper) return <Empty>来源论文已移除。</Empty>;
  const linked=neighbors(u.s,paperId);
  const notes=linked.filter(({rec,edge}) =>
    rec.type==="knowledge" && edge.kind==="归属" && edge.a===rec.id).map(({rec})=>rec);
  const matched=u.rows.filter(r=>ids.includes(r.id));
  const showNote=(r:RecordItem)=><article key={r.id} className="evidence-note">
    <strong>{r.title}</strong>{r.data.description && r.data.description!==r.title && <p>{r.data.description}</p>}
    {r.data.sourcePage && <small>出处　<SourceReference record={r}/></small>}
  </article>;
  return <div className="paper-evidence">
    {(showAll || kind==="作者") && paper.data.authors && <small>作者　{paper.data.authors}</small>}
    <h3>{knowledgeKinds.includes(kind) ? <KnowledgeBadge kind={kind} /> : kind} · {theme}</h3>
    <Paged>{matched.map(r=>{
      if(r.type==="knowledge") return showNote(r);
      const citations=linked.filter(x=>x.rec.id===r.id).flatMap(x=>x.edge.citations||[]);
      return <div key={r.id}>{r.type==="paper" ? (kind==="作者" ? "论文署名包含该作者。" : "论文关键词中已记录此主题。") : "论文关联了"+recordType(r)+"「"+r.title+"」。"}
      {citations.map(c=><p key={c.lang+c.location}><PaperLocation paper={paper} location={c.location} lang={c.lang}/></p>)}</div>;
    })}</Paged>
    {showAll && ["创新点","优点","局限性","缺点"].map(k=>{
      const group=notes.filter(r=>r.data.kind===k && !ids.includes(r.id));
      if(!group.length) return null;
      return <section key={k}><h3 aria-label={"该论文的"+k}><KnowledgeBadge kind={k} /></h3><Paged>{group.map(showNote)}</Paged></section>;
    })}
    {showAll && !notes.some(n=>["优点","缺点","局限性"].includes(n.data.kind)) && <small>尚未记录这篇论文的优点或局限性。</small>}
    <button onClick={()=>u.go({page:"detail",id:paperId})}>打开论文档案</button>
  </div>;
}

export function SharedOriginals({
  themeId,
  paperIds,
}: {
  themeId: string;
  paperIds?: string[];
}) {
  const u = useUI();
  const themes = paperOverlap(u.rows, u.s.relations, paperIds).themes;
  const oldRecord = u.rows.find(r => r.id === themeId && r.type === "knowledge");
  const theme = themes.find(t => t.id === themeId) || (oldRecord && themes.find(t =>
    t.type === recordType(oldRecord) && t.title === oldRecord.title && Object.values(t.sources).some(ids => ids.includes(themeId))));
  if (!theme)
    return <Empty>当前工作空间中，此记录已没有两篇共同关联的论文。</Empty>;
  const records = new Map(u.rows.map((r) => [r.id, r]));
  return (
    <section className="sheet">
      <h2>{theme.title}</h2>
      <table aria-label="共同点原文对比">
        <thead>
          <tr>
            <th>论文</th>
            <th>已记录的表述</th>
            <th>来源位置</th>
          </tr>
        </thead>
        <tbody>
          <Paged columns={3}>
            {Object.entries(theme.sources).flatMap(([paperId, ids]) => {
              const paper = records.get(paperId)!;
              return ids.map((id) => {
                const item = records.get(id)!;
                const notes = item.type === "knowledge";
                const citations = u.s.relations
                  .filter((e) => e.a === paperId && e.b === id)
                  .flatMap((e) => e.citations || []);
                return (
                  <tr key={paperId + "-" + id}>
                    <td>
                      <button
                        className="text"
                        onClick={() => u.go({ page: "detail", id: paperId })}
                      >
                        {paper.title}
                      </button>
                    </td>
                    <td>
                      {notes ? (
                        <>
                          <strong>{item.title}</strong>
                          {item.data.description && (
                            <p>{item.data.description}</p>
                          )}
                        </>
                      ) : item.type === "paper" ? (
                        <>{theme.type} · {theme.title}</>
                      ) : (
                        <>
                          已关联{theme.type}「{theme.title}
                          」。尚未记录对应原文摘录。
                        </>
                      )}
                    </td>
                    <td>
                      {notes && <SourceReference record={item} />}
                      {citations.map((c, i) => (
                        <div key={i}>
                          <PaperLocation
                            paper={paper}
                            location={c.location}
                            lang={c.lang}
                          />
                        </div>
                      ))}
                      {!citations.length &&
                        !(notes && item.data.sourcePage) &&
                        "尚未记录页码"}
                    </td>
                  </tr>
                );
              });
            })}
          </Paged>
        </tbody>
      </table>
    </section>
  );
}
