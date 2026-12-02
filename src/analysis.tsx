import { Paged } from "./pagination";
import { Rows } from "./record-list";
import { KnowledgeBadge, knowledgeKinds, SourceReference } from "./references";
import { ResourceChart } from "./resource-chart";
import { KeywordCloud, cloudPreview } from "./keyword-cloud";
import { PaperOverlap, paperOverlap, SharedOriginals, PaperEvidence } from "./paper-overlap";
import { researchTerms, facets } from "./research-topics";
import {
  collectEvidence,
  EvidenceMatrix,
  type EvidenceRow,
} from "./evidence-matrix";
import {
  buildDirectionTree,
  DirectionTree,
  initialTree,
  treePreview,
  type Branch,
  type TreeView,
} from "./direction-tree";
import { Choice } from "./choice";
import { Maximize, Minimize, Mouse, X } from "lucide-react";
import { GraphSurface } from "./graph-surface";
import { SourceScope } from "./source-scope";
import { graphFilters, graphScope, graphNeighborhood, groups, paperTopics, validScope } from "./graph-scope";
import { useEffect, useMemo, useRef, useState } from "react";
import cytoscape from "cytoscape";
import { spaceGraph, unfoldGraph } from "./graph-layout";
import {
  Action,
  Data,
  Empty,
  Header,
  RecordItem,
  names,
  neighbors,
  options,
  plain,
  useUI,
} from "./base";
import { Library, createRecord } from "./records";
export function Knowledge() {
  const u = useUI(),
    [tab, set] = useState(u.r.sub || "knowledge"),
    [filter, change] = useState(""),
    [paper, setPaper] = useState(""),
    [dimension, dim] = useState("category"),
    [year, setYear] = useState(""),
    [venue, setVenue] = useState(""),
    [folder, dir] = useState(""),
    [tag, setTag] = useState("");
  const themeId = u.r.sub === "跨论文对比" ? u.r.q : undefined;
  const items = u.rows.filter((r) => r.type === "knowledge"),
    cats = u.rows.filter((r) => r.type === "category"),
    papers = u.rows.filter((r) => r.type === "paper"),
    norm = (s: string) => s.normalize("NFKC").toLowerCase().trim();
  const candidates = items.flatMap((item) =>
    cats.flatMap((c) => {
      const words = [c.title, ...String(c.data.keywords || "").split(/[,，]/)]
        .map(norm)
        .filter(Boolean);
      const tokens = words.filter((w) =>
        norm(item.title + " " + plain(item.data)).includes(w),
      );
      const pair = [item.id, c.id].sort().join("|");
      return tokens.length &&
        !u.s.dismissed.includes(pair) &&
        !u.s.relations.some(
          (e) => e.a === item.id && e.b === c.id && e.kind === "分类",
        )
        ? [{ item, c, tokens }]
        : [];
    }),
  );
  return (
    <>
      <div className="tabs">
        {[
          "knowledge",
          "category",
          "direction",
          "tag",
          "候选匹配",
          "跨论文对比",
        ].map((k) => (
          <button
            key={k}
            className={tab === k ? "selected" : ""}
            onClick={() => set(k)}
          >
            {names[k] || k}
          </button>
        ))}
      </div>
      {!["候选匹配", "跨论文对比"].includes(tab) ? (
        <Library key={tab} type={tab} />
      ) : tab === "候选匹配" ? (
        <>
          <Header
            title="候选匹配"
            sub="以分类名称和自定义关键词匹配原文。确认后才会归入分类。"
          />
          {!candidates.length && (
            <Empty>
              暂无候选。可在分类中填写关键词，或直接在知识条目中手动关联。
            </Empty>
          )}
          <Paged>
            {candidates.map(({ item, c, tokens }) => (
              <section className="sheet" key={item.id + c.id}>
                <h3>{item.title}</h3>
                <p>
                  建议分类　{c.title}　　命中词　{tokens.join("、")}
                </p>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() =>
                      u.act("link", {
                        a: item.id,
                        b: c.id,
                        kind: "分类",
                        reason: "已确认关键词：" + tokens.join("、"),
                      })
                    }
                  >
                    确认归类
                  </button>
                  <button
                    onClick={async () => {
                      const v = await u.ask("调整建议分类", [
                        {
                          k: "key",
                          label: "分类",
                          options: options(cats),
                          value: c.id,
                          required: true,
                        },
                      ]);
                      if (v) {
                        await u.act("link", {
                          a: item.id,
                          b: v.key,
                          kind: "分类",
                          reason: "人工改类",
                        });
                        if (v.key !== c.id)
                          await u.act("dismiss", { a: item.id, b: c.id });
                      }
                    }}
                  >
                    改类
                  </button>
                  <button
                    onClick={() => u.act("dismiss", { a: item.id, b: c.id })}
                  >
                    拒绝
                  </button>
                </div>
              </section>
            ))}
          </Paged>
        </>
      ) : (
        <>
          <Header
            title="跨论文对比"
            sub={
              themeId
                ? "按所选共同点并列查看各篇论文的记录和原文位置。"
                : "按已确认分类并列展示原始表述及论文来源。"
            }
          >
            {themeId && (
              <button
                onClick={() => u.go({ page: "knowledge", sub: "跨论文对比" })}
              >
                查看全部对比
              </button>
            )}
            <button
              onClick={() =>
                u.go({
                  page: "report",
                  sub: "comparison",
                  q: JSON.stringify({
                    themeId,
                    paperIds: u.r.comparePapers,
                    filter,
                    paper,
                    dimension,
                    year,
                    venue,
                    folder,
                    tag,
                  }),
                })
              }
            >
              导出当前对比
            </button>
          </Header>
          {!themeId && (
            <div className="listbar">
              <Choice
                aria-label="对比维度"
                value={dimension}
                onPick={(key) => dim(key)}
              >
                {[
                  "category",
                  "direction",
                  "tag",
                  "dataset",
                  "metric",
                  "研究问题",
                  "局限性",
                  "优点",
                  "创新点",
                ].map((k) => (
                  <option value={k} key={k}>
                    {names[k] || k}
                  </option>
                ))}
              </Choice>
              <Choice
                aria-label="会议筛选"
                value={venue}
                onPick={(key) => setVenue(key)}
              >
                <option value="">全部会议</option>
                {u.rows
                  .filter((x) => x.type === "venue")
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
              </Choice>
              <input
                placeholder="发表年份"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
              <Choice
                aria-label="目录筛选"
                value={folder}
                onPick={(key) => dir(key)}
              >
                <option value="">全部目录</option>
                {[
                  ...new Set(papers.map((p) => p.data.folder).filter(Boolean)),
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Choice>
              <Choice
                aria-label="标签筛选"
                value={tag}
                onPick={(key) => setTag(key)}
              >
                <option value="">全部标签</option>
                {u.rows
                  .filter((x) => x.type === "tag")
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
              </Choice>
              <input
                placeholder="筛选名称"
                value={filter}
                onChange={(e) => change(e.target.value)}
              />
              <Choice
                label="论文筛选"
                value={paper}
                onPick={(key) => setPaper(key)}
              >
                <option value="">全部论文</option>
                {papers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </Choice>
            </div>
          )}
          <Comparison
            {...{
              filter,
              paper,
              dimension,
              year,
              venue,
              folder,
              tag,
              themeId,
              paperIds: u.r.comparePapers,
            }}
          />
        </>
      )}
    </>
  );
}
export function Comparison({
  themeId,
  paperIds,
  filter = "",
  paper = "",
  dimension = "category",
  year = "",
  venue = "",
  folder = "",
  tag = "",
}: Partial<
  Record<
    | "filter"
    | "paper"
    | "dimension"
    | "year"
    | "venue"
    | "folder"
    | "tag"
    | "themeId",
    string
  >
> & { paperIds?: string[] }) {
  const u = useUI(),
    table = new Map<string, { source: RecordItem; item: RecordItem }[]>();
  if (themeId) return <SharedOriginals themeId={themeId} paperIds={paperIds} />;
  const add = (label: string, source: RecordItem, item: RecordItem) => {
    if (!label.includes(filter)) return;
    const list = table.get(label) || [];
    if (!list.some((x) => x.source.id === source.id && x.item.id === item.id))
      list.push({ source, item });
    table.set(label, list);
  };
  for (const p of u.rows.filter(
    (x) =>
      x.type === "paper" &&
      (!paper || x.id === paper) &&
      (!year || x.data.date?.startsWith(year)) &&
      (!venue || x.data.venue === venue) &&
      (!folder || x.data.folder === folder),
  )) {
    const related = neighbors(u.s, p.id);
    if (tag && !related.some((x) => x.rec.id === tag)) continue;
    for (const { rec: k } of related) {
      if (k.type === dimension) add(k.title, p, k);
      if (k.type === "knowledge") {
        if (k.data.kind === dimension) add(dimension, p, k);
        for (const { rec: c, edge } of neighbors(u.s, k.id))
          if (
            c.type === dimension &&
            (dimension !== "category" || edge.kind === "分类")
          )
            add(c.title, p, k);
      }
    }
  }
  return !table.size ? (
    <Empty>当前选择没有已确认的关联记录。</Empty>
  ) : (
    <>
      <Paged>
        {[...table].map(([title, items]) => (
          <section className="sheet" key={title}>
            <h2>{title}</h2>
            <table>
              <thead>
                <tr>
                  <th>论文来源</th>
                  <th>类型</th>
                  <th>原始表述</th>
                  <th>位置</th>
                </tr>
              </thead>
              <tbody>
                <Paged columns={4}>
                  {items.map(({ item, source }) => (
                    <tr key={source.id + item.id}>
                      <td>
                        <button
                          className="text"
                          onClick={() =>
                            u.go({ page: "detail", id: source.id })
                          }
                        >
                          {source.title}
                        </button>
                      </td>
                      <td>{item.data.kind || names[item.type]}</td>
                      <td>
                        {item.title} {item.data.description}
                      </td>
                      <td>
                        <SourceReference record={item} />
                      </td>
                    </tr>
                  ))}
                </Paged>
              </tbody>
            </table>
          </section>
        ))}
      </Paged>
    </>
  );
}
function seriesPreview(
  series: { label: string; ids: string[]; count?: number }[],
) {
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 70 + Math.min(24, series.length) * 34;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  const max = Math.max(1, ...series.map((w) => w.count ?? w.ids.length));
  g.font = "18px Microsoft YaHei";
  series.slice(0, 24).forEach((w, i) => {
    const n = w.count ?? w.ids.length;
    g.fillStyle = "#23443b";
    g.fillText(w.label, 16, 42 + i * 34, 320);
    g.fillStyle = "#6a9d8b";
    g.fillRect(355, 25 + i * 34, (540 * n) / max, 19);
    g.fillText(String(n), 910, 42 + i * 34);
  });
  return canvas.toDataURL("image/png");
}
const graphSession = new Map<
  string,
  {
    mode: string;
    graphFilter: string;
    pair?: string[];
    center: string;
    depth: number;
    wordSrc: string;
    overlapKind: string;
    stop: string;
    alias: string;
    view?: any;
    tree?: TreeView;
    picked: Data | null;
  }
>();
export function Graph({ previewMode }: { previewMode?: string }) {
  const u = useUI(),
    sessionKey =
      u.s.root + "|" + (previewMode ? "tour:" + previewMode : u.r.id || "live"),
    saved = graphSession.get(sessionKey),
    snap = u.rows.find((r) => r.id === u.r.id && r.type === "snapshot"),
    [mode, change] = useState(
      previewMode || snap?.data.mode || saved?.mode || "综合图谱",
    ),
    [graphFilter, setGraphFilter] = useState<string>(
      snap?.data.graphFilter || saved?.graphFilter || "全部类型",
    ),
    [pair, setPair] = useState<string[] | undefined>(saved?.pair),
    [center, setCenter] = useState(saved?.center || ""),
    [depth, level] = useState(saved?.depth || 1),
    [wordSrc, setWordSrc] = useState(saved?.wordSrc || "全部"),
    [overlapKind, setOverlapKind] = useState(saved?.overlapKind || ""),
    [stop, setStop] = useState(
      saved?.stop ?? "研究,论文,方法,这个,以及,the,and,for",
    ),
    [alias, setAlias] = useState(saved?.alias || ""),
    [picked, pick] = useState<Data | null>(saved?.picked || null),
    [wheelZoom, setWheelZoom] = useState(false),
    [full, setFull] = useState(false),
    [treeView, setTreeView] = useState<TreeView>(
      () => saved?.tree ?? snap?.data.treeView ?? initialTree(),
    ),
    treeSvg = useRef<SVGSVGElement>(null),
    host = useRef<HTMLDivElement>(null),
    view = useRef<HTMLDivElement>(null),
    cy = useRef<cytoscape.Core | null>(null);
  useEffect(() => {
    const shell = view.current!.closest(".shell")!;
    let frame = 0;
    function changed() {
      setFull(document.fullscreenElement === shell);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        cy.current?.resize().fit(undefined, 28);
      });
    }
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      cancelAnimationFrame(frame);
      if (document.fullscreenElement === shell) void document.exitFullscreen();
    };
  }, []);
  async function toggleFull() {
    try {
      if (full) await document.exitFullscreen();
      else await view.current!.closest(".shell")!.requestFullscreen();
    } catch (error) {
      u.notice("无法切换图表全屏：" + String(error));
    }
  }
  useEffect(() => {
    graphSession.set(sessionKey, {
      mode,
      graphFilter,
      pair,
      center,
      depth,
      wordSrc,
      overlapKind,
      stop,
      alias,
      picked,
      tree: treeView,
      view: graphSession.get(sessionKey)?.view,
    });
  }, [
    sessionKey,
    mode,
    graphFilter,
    pair,
    center,
    depth,
    wordSrc,
    overlapKind,
    stop,
    alias,
    picked,
    treeView,
  ]);
  const evidence = useMemo<EvidenceRow[] | null>(
    () =>
      mode === "研究问题证据表"
        ? (snap?.data.evidenceRows ?? collectEvidence(u.rows, u.s.relations))
        : null,
    [mode, snap, u.rows, u.s.relations],
  );
  const scope = graphScope(u.rows, mode, graphFilter);
  const appliedCenter = validScope(center, scope.sources);
  function switchScope(nextMode: string, nextFilter: string) {
    if (groups[nextMode]) setCenter(validScope(center, graphScope(u.rows, nextMode, nextFilter).sources));
    pick(null);
  }
  const treeMode = mode === "研究方向树";
  const directions = treeMode
    ? u.rows
        .filter((r) => r.type === "direction")
        .sort((a, b) => a.title.localeCompare(b.title, "zh-CN"))
    : [];
  const direction =
    directions.find((r) => r.id === treeView.direction) || directions[0];
  const tree = useMemo<Branch | undefined>(() => {
    if (!treeMode) return;
    if (snap) return snap.data.tree;
    if (direction) return buildDirectionTree(direction, u.rows, u.s.relations);
  }, [treeMode, snap, direction, u.rows, u.s.relations]);
  const pickedRecord =
    picked?.id && !picked.source && (!snap || treeMode) ? u.rows.find((r) => r.id === picked.id) : undefined;
  // Earlier saved graphs stored the knowledge type at the start of their plain-text summary.
  const legacyKind = picked?.type === "knowledge" && !picked.knowledgeKind
    ? knowledgeKinds.find(k => picked.summary === k || picked.summary?.startsWith(k + " "))
    : undefined;
  const knowledgeKind = picked?.knowledgeKind || (pickedRecord?.type === "knowledge" && pickedRecord.data.kind) || legacyKind;
  const sourcePage = picked?.sourcePage ?? pickedRecord?.data.sourcePage;
  const sourceLang = picked?.sourceLang ?? pickedRecord?.data.sourceLang;
  const nodeSummary = legacyKind && !pickedRecord ? picked?.summary?.slice(legacyKind.length).trim()
    : knowledgeKind && pickedRecord ? pickedRecord.data.description : picked?.summary;
  const terms = mode === "论文关联图" && !snap ? paperTopics(u.rows, u.s.relations) : new Map<string, Set<string>>();
  const resultEdges = !snap && ["综合图谱", "指标图谱", "数据集图谱"].includes(mode)
    ? u.rows.filter(r => r.type === "experiment").flatMap(exp =>
        (exp.data.results || []).map((v: Data, i: number) => ({
          id: "result-" + exp.id + "-" + i, source: v.datasetId, target: v.metricId,
          label: "实际评测", reason: [exp.title,v.method,v.protocol,v.value ?? "未测"].join(" / "),
        })))
    : [];
  const {nodes, truncated, seedIds} = graphNeighborhood(scope, appliedCenter, depth, u.s.relations, resultEdges, terms);
  const ids = new Set(nodes.map((n) => n.id));
  const palette: Data = {
    paper: "#327b70",
    idea: "#ad7445",
    experiment: "#586d9a",
    knowledge: "#89729d",
    dataset: "#55849a",
    metric: "#8d7759",
  };
  const elements = snap?.data.elements || [
    ...nodes.map((n) => ({
      data: {
        id: n.id,
        label: n.title,
        type: n.type,
        summary: n.type === "knowledge" ? n.data.description : plain(n.data).slice(0, 200),
        ...(n.type === "knowledge" && {
          knowledgeKind: n.data.kind || "科研知识",
          sourcePage: n.data.sourcePage,
          sourceLang: n.data.sourceLang,
        }),
        ...(seedIds.has(n.id) && { scopeRoot: 1 }),
        color: palette[n.type] || "#758775",
      },
    })),
    ...u.s.relations
      .filter((e) => ids.has(e.a) && ids.has(e.b))
      .map((e) => ({
        data: {
          id: [e.a, e.b, e.kind].join(":"),
          source: e.a,
          target: e.b,
          label: e.kind,
          reason: e.reason,
        },
      })),
  ];
  for (const data of resultEdges)
    if (ids.has(data.source) && ids.has(data.target)) elements.push({data});
  if (!snap && mode === "论文关联图") {
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const common = [...(terms.get(nodes[i].id) || [])].filter((k) =>
          terms.get(nodes[j].id)?.has(k),
        );
        if (common.length)
          elements.push({
            data: {
              id: "shared-" + nodes[i].id + nodes[j].id,
              source: nodes[i].id,
              target: nodes[j].id,
              label: "共同分类",
              reason:
                "共同的已确认记录：" +
                common
                  .map((id) => u.rows.find((x) => x.id === id)?.title)
                  .join("、"),
            },
          });
      }
  }
  const signature = JSON.stringify(elements),
    isGraph = !!groups[mode];
  const overlap = useMemo(
    () =>
      mode === "论文共同点"
        ? (snap?.data.overlap ?? paperOverlap(u.rows, u.s.relations, pair))
        : null,
    [mode, snap, u.s, u.rows, pair],
  );
  useEffect(() => {
    if (!host.current || !isGraph) return;
    const graph = cytoscape({
      container: host.current,
      elements: JSON.parse(signature),
      layout: { name: "preset", fit: false },
      minZoom: 0.15,
      maxZoom: 4,
      userZoomingEnabled: false,
      style: [
        {
          selector: "node",
          style: {
            label: (n: cytoscape.NodeSingular) => {
              const title = Array.from(String(n.data("label") || ""));
              return title.length > 32
                ? title.slice(0, 31).join("") + "…"
                : title.join("");
            },
            "background-color": "data(color)",
            width: 24,
            height: 24,
            "font-size": 13,
            "font-family": '"Segoe UI","Microsoft YaHei",sans-serif',
            color: "#233832",
            "text-valign": "bottom",
            "text-margin-y": 4,
            "text-max-width": "148px",
            "text-wrap": "wrap",
            "text-overflow-wrap": "anywhere",
            "text-background-color": "#ffffff",
            "text-background-opacity": 0.92,
            "text-background-padding": "1px",
          },
        },
        {
          selector: "node[scopeRoot]",
          style: { "border-color": "#193e42", "border-width": 2.5, "border-style": "solid" },
        },
        {
          selector: "edge",
          style: {
            width: 1.5,
            "line-color": "#a8bdb6",
            "target-arrow-color": "#a8bdb6",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
          },
        },
      ],
    });
    cy.current = graph;
    const previous = graphSession.get(sessionKey)?.view;
    if (previous?.signature === signature) {
      graph.nodes().forEach((n) => {
        if (previous.coords[n.id()]) n.position(previous.coords[n.id()]);
      });
      graph.viewport(previous.viewport);
    } else if (snap) {
      if (snap.data.viewport) graph.viewport(snap.data.viewport);
      else graph.fit(undefined, 28);
    } else if (graph.nodes().length) {
      graph
        .layout({
          name: "cose",
          animate: false,
          fit: false,
          randomize: true,
          nodeDimensionsIncludeLabels: true,
          idealEdgeLength: 70,
        })
        .run();
      unfoldGraph(graph);
    }
    graph.on("dragfree", "node", (e) =>
      spaceGraph(graph, false, e.target.id()),
    );
    graph.on("tap", "node,edge", (e) => pick(e.target.data()));
    graph.on("mouseover", "node", (e) => {
      if (host.current)
        host.current.title =
          e.target.data("label") + " / " + (names[e.target.data("type")] || "");
    });
    return () => {
      const entry = graphSession.get(sessionKey);
      if (entry)
        entry.view = {
          signature,
          coords: Object.fromEntries(
            graph.nodes().map((n) => [n.id(), n.position()]),
          ),
          viewport: { zoom: graph.zoom(), pan: graph.pan() },
        };
      graph.destroy();
      cy.current = null;
    };
  }, [signature, isGraph, snap?.id]);
  useEffect(() => {
    cy.current?.userZoomingEnabled(wheelZoom);
  }, [wheelZoom, signature, isGraph, snap?.id]);
  const series = useMemo(() => {
    if (snap) return snap.data.series || [];
    const frequencies = new Map<string, number>(),
      aliases = new Map(
        alias
          .split(/[,，]/)
          .map((pair: string) =>
            pair.split("=").map((v) => v.trim().toLowerCase()),
          )
          .filter((p: string[]) => p.length === 2 && p.every(Boolean)) as [
          string,
          string,
        ][],
      );
    const words = new Map<string, Set<string>>(),
      excludedWords = new Set(stop.toLowerCase().split(/[,，\s]+/));
    if (mode === "词云") {
      const spellings = new Map<string,string>();
      for (const { label,id } of researchTerms(u.rows, u.s.relations, wordSrc)) {
        const canonical = aliases.get(label.toLowerCase()) || label;
        const key = canonical.toLowerCase();
        if (excludedWords.has(key)) continue;
        const w = spellings.get(key) || canonical;
        spellings.set(key,w);
        frequencies.set(w,(frequencies.get(w) || 0) + 1);
        if (!words.has(w)) words.set(w,new Set());
        words.get(w)!.add(id);
      }
    } else if (mode === "资源使用频率") {
      for (const rec of u.rows.filter(r=>["dataset","metric"].includes(r.type))) {
          words.set(
            rec.title + " · " + rec.id.slice(0, 4),
            new Set(
              neighbors(u.s, rec.id)
                .filter((x) => ["paper", "experiment"].includes(x.rec.type))
                .map((x) => x.rec.id),
            ),
          );
      }
    }
    return [...words]
      .map(([label, ids]) => ({
        label,
        ids: [...ids],
        count: frequencies.get(label) ?? ids.size,
      }))
      .sort((a, b) => b.count - a.count);
  }, [snap, u.s, u.rows, alias, stop, mode, wordSrc]);
  async function save() {
    const v = await u.ask("保存可视化成果", [
      { k: "title", label: "名称", value: mode, required: true },
      { k: "description", label: "说明", type: "area" },
      {
        k: "links",
        label: "关联论文或研究方向（可选，可多选）",
        type: "multiple",
        options: options(
          u.rows.filter((x) => ["paper", "direction"].includes(x.type)),
        ),
      },
    ]);
    if (!v) return;
    const key = await u.act("create", {
      type: "snapshot",
      title: v.title,
      data: {
        description: v.description,
        mode,
        graphFilter,
        ...(evidence && { evidenceRows: evidence }),
        center: appliedCenter,
        depth,
        wordSrc,
        stop,
        alias,
        series,
        ...(tree && { tree, treeView: { ...treeView, direction: tree.key } }),
        overlap: overlap ?? undefined,
        elements: cy.current?.elements().jsons() || [],
        viewport: cy.current
          ? { zoom: cy.current.zoom(), pan: cy.current.pan() }
          : null,
        preview:
          cy.current?.png({ bg: "#ffffff", maxWidth: 1500, maxHeight: 1000 }) ||
          (treeSvg.current
            ? await treePreview(treeSvg.current)
            : mode === "词云"
              ? cloudPreview(series)
              : overlap
                ? seriesPreview(
                    overlap.themes.map(
                      (t: {
                        title: string;
                        sources: Record<string, string[]>;
                      }) => ({ label: t.title, ids: Object.keys(t.sources) }),
                    ),
                  )
                : !isGraph && !evidence
                  ? seriesPreview(series)
                  : null),
      },
    });
    for (const id of v.links || [])
      await u.act("link", { a: key, b: id, kind: "成果" });
    u.go({ page: "detail", id: key });
  }
  return (
    <>
      <Header
        title={snap ? snap.title : "知识可视化"}
        sub={
          snap
            ? "已保存快照　" + new Date(snap.created).toLocaleString()
            : "从已记录的来源与已确认的关系查看研究脉络。"
        }
      >
        {!snap && (
          <button
            className="primary"
            onClick={save}
            disabled={(treeMode && !tree) || evidence?.length === 0}
          >
            保存成果
          </button>
        )}
      </Header>
      <div ref={view} className="graph-view">
        <div className="listbar">
          {!snap && (
            <Choice
              aria-label="可视化模式"
              value={mode}
              onPick={(key) => {
                switchScope(key, graphFilter);
                change(key);
                setPair(undefined);
              }}
            >
              {[
                "综合图谱",
                "研究方向树",
                "研究问题证据表",
                "论文共同点",
                ...Object.keys(groups).filter(
                  (k) => k !== "综合图谱" && k !== "论文与方向",
                ),
                "词云",
                "资源使用频率",
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Choice>
          )}
          {!snap && mode === "综合图谱" && (
            <Choice
              label="图谱类型范围"
              value={graphFilter}
              options={graphFilters}
              onPick={(key) => {
                switchScope(mode, key);
                setGraphFilter(key);
              }}
            />
          )}
          {!snap && treeMode && directions.length > 0 && (
            <Choice
              label="选择研究方向"
              value={direction?.id}
              options={options(directions)}
              onPick={(id) => {
                setTreeView(initialTree(id));
                pick(null);
              }}
            />
          )}
          {!snap && mode === "论文共同点" && pair && (
            <button
              onClick={() => {
                setPair(undefined);
                pick(null);
              }}
            >
              查看全部论文
            </button>
          )}
          {!snap && isGraph && (
            <>
              <SourceScope
                key={mode + graphFilter}
                rows={scope.sources}
                allLabel={scope.label}
                value={appliedCenter}
                onChange={value => { setCenter(value); pick(null); }}
              />
              <Choice
                label="关系层数"
                value={depth}
                onPick={(key) => { level(+key); pick(null); }}
              >
                <option value="1">一层关系</option>
                <option value="2">两层关系</option>
              </Choice>
            </>
          )}
          {isGraph && (
            <button onClick={() => cy.current && unfoldGraph(cy.current)}>
              舒展布局
            </button>
          )}
          {isGraph && (
            <button onClick={() => cy.current?.fit(undefined, 35)}>
              适配视图
            </button>
          )}
          {!snap && mode === "词云" && (
            <>
              <Choice
                label="词云来源"
                value={wordSrc}
                onPick={(key) => {
                  setWordSrc(key);
                  pick(null);
                }}
              >
                {["全部", "论文关键词", "阅读主题", ...facets].map(
                  (t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ),
                )}
              </Choice>
              <input
                aria-label="停用词"
                value={stop}
                onChange={(e) => {
                  setStop(e.target.value);
                  pick(null);
                }}
              />
              <input
                placeholder="别名合并：旧词=新词"
                value={alias}
                onChange={(e) => {
                  setAlias(e.target.value);
                  pick(null);
                }}
              />
            </>
          )}
          <div className="graph-view-actions">
            <button
              type="button"
              aria-pressed={wheelZoom}
              onClick={() => setWheelZoom(!wheelZoom)}
            >
              <Mouse size={16} />
              滚轮缩放{wheelZoom ? "已开启" : "已关闭"}
            </button>
            <button type="button" onClick={toggleFull}>
              {full ? <Minimize size={16} /> : <Maximize size={16} />}
              {full ? "退出全屏" : "全屏图表"}
            </button>
          </div>
        </div>
        <GraphSurface
          key={isGraph ? "network" : mode}
          nativeGraph={isGraph || treeMode}
          wheelZoom={wheelZoom}
        >
          {evidence ? (
            <section className="sheet evidence-sheet">
              <h2>研究问题 × 证据对照表</h2>
              <p className="muted">
                每行一个研究问题。选择来源记录，再标明它支持什么、有什么限制，或接下来需要验证什么。横线表示尚未记录。
              </p>
              <EvidenceMatrix
                rows={evidence}
                editable={!snap && !previewMode}
              />
            </section>
          ) : treeMode ? (
            <section className="sheet direction-tree-sheet">
              <h2>研究方向树</h2>
              <DirectionTree
                key={tree?.key}
                wheelZoom={wheelZoom}
                root={tree}
                view={treeView}
                change={setTreeView}
                svgRef={treeSvg}
                inspect={(node) =>
                  pick({
                    id: node.record,
                    label: node.title,
                    summary: node.kind,
                    knowledgeKind: knowledgeKinds.includes(node.kind) ? node.kind : undefined,
                  })
                }
              />
            </section>
          ) : isGraph ? (
            <div className="graphbox">
              <div className="legend">
                {elements.some((e: Data) => e.data.scopeRoot) && <span><i className="scope-root-symbol" />来源节点</span>}
                {[
                  ...new Set<string>(
                    elements
                      .filter((e: any) => e.data.type)
                      .map((e: any) => e.data.type),
                  ),
                ].map((k) => (
                  <span key={k}>
                    <i style={{ background: palette[k] || "#758775" }} />
                    {names[k]}
                  </span>
                ))}
              </div>
              <div ref={host} className="graphcanvas" />
              {!elements.length && (
                <div className="graphhint">
                  {!snap && scope.label !== "全部来源" ? "当前类型没有可展示的来源，可切换类型或视图。" : "记录论文、想法或资源后，即可在这里查看关系。"}
                </div>
              )}
              {truncated && !snap && (
                <small>当前最多展示 140 个节点，请选择中心节点缩小范围。</small>
              )}
            </div>
          ) : (
            <section className="sheet">
              <h2>
                {overlap
                  ? "论文共同点"
                  : mode === "词云"
                    ? "关键词云"
                    : "关联论文与实验数"}
              </h2>
              {overlap ? (
                <PaperOverlap data={overlap} select={pick} kind={overlapKind}
                  setKind={kind => { setOverlapKind(kind); pick(null); }} />
              ) : mode === "资源使用频率" ? (
                <ResourceChart
                  rows={series}
                  onPick={(w) => pick({ label: w.label, ids: w.ids })}
                />
              ) : (
                <KeywordCloud
                  rows={series}
                  onPick={(w) => pick({ label: w.label, ids: w.ids })}
                />
              )}
            </section>
          )}
        </GraphSurface>
        {picked && (
          <section className="sheet inspector">
            <div className="sectionhead">
              <h2>{picked.label}</h2>
              <button
                className="inspector-close"
                aria-label="关闭详情"
                title="关闭详情"
                onClick={() => pick(null)}
              >
                <X size={18} />
              </button>
            </div>
            {knowledgeKind && <div className="node-metadata">
              <KnowledgeBadge kind={knowledgeKind} />
              {sourceLang && <small>{sourceLang === "en" ? "英文版" : sourceLang === "zh" ? "中文版" : sourceLang}</small>}
            </div>}
            {(picked.reason || (nodeSummary && nodeSummary !== knowledgeKind && nodeSummary !== picked.label)) &&
              <p>{picked.reason || nodeSummary}</p>}
            {sourcePage && <p className="node-source">出处　{pickedRecord
              ? <SourceReference record={pickedRecord} />
              : /^\d+$/.test(sourcePage) ? "第 " + sourcePage + " 页" : sourcePage}</p>}
            {picked.source && (
              <p>
                {
                  elements.find((x: any) => x.data.id === picked.source)?.data
                    .label
                }{" "}
                →{" "}
                {
                  elements.find((x: any) => x.data.id === picked.target)?.data
                    .label
                }
              </p>
            )}
            {picked.id && !picked.source && !snap && (
              <Rows
                key={picked.id}
                items={[
                  ...new Map(
                    neighbors(u.s, picked.id).map(({ rec }) => [rec.id, rec]),
                  ).values(),
                ]}
              />
            )}{" "}
            {!snap &&
              mode === "论文关联图" &&
              picked.source &&
              picked.target && (
                <button
                  onClick={() => {
                    setPair([picked.source, picked.target]);
                    change("论文共同点");
                    pick(null);
                  }}
                >
                  对比这两篇论文
                </button>
              )}
            {picked.id &&
              !picked.source &&
              (u.rows.some((r) => r.id === picked.id) ? (
                <button onClick={() => u.go({ page: "detail", id: picked.id })}>
                  查看来源记录
                </button>
              ) : (
                <p>来源记录已移除</p>
              ))}
            {picked.paperId ? <PaperEvidence paperId={picked.paperId} ids={picked.ids || []} kind={picked.kind} theme={picked.label} showAll={!overlapKind} /> : picked.ids && (
              <Rows items={u.rows.filter((r) => picked.ids.includes(r.id))} />
            )}
          </section>
        )}
      </div>
      {!snap && (
        <>
          <h2>已保存成果</h2>
          <Rows items={u.rows.filter((r) => r.type === "snapshot")} />
        </>
      )}
    </>
  );
}
